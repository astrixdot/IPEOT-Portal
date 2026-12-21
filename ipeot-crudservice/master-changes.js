// Saves a master data change, or holds it for the approver named in master.change_rule.
import { pool, recordAudit } from "./db.js";
import { httpError } from "./http.js";
import { applyItems } from "./master-registers.js";
import { approverName, heldKeys } from "./authz.js";

/** Runs the work so that a refusal leaves nothing behind. The request itself still commits on a 4xx. */
export async function atomically(work) {
  await pool.query("SAVEPOINT master_change");
  try {
    const result = await work();
    await pool.query("RELEASE SAVEPOINT master_change");
    return result;
  } catch (err) {
    await pool.query("ROLLBACK TO SAVEPOINT master_change");
    throw err;
  }
}

export function canDecide(user, request) {
  if (!user || Number(user.id) === Number(request.requestedBy)) return false;
  const keys = heldKeys(user);
  return keys.has(request.approverRole) || Boolean(request.seniorRole && keys.has(request.seniorRole));
}

async function notify(institute, userIds, { event, subject, body, entityId, from }) {
  if (!userIds.length) return;
  await pool.query(
    `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type, from_label)
     SELECT $1, u, $3, 'IN_APP', $4, $5, 'MASTER_CHANGE', $6, 'UNREAD', 'Master data', $7 FROM unnest($2::bigint[]) AS u`,
    [institute, userIds, event, subject, body, entityId, from],
  );
}

/** Everyone holding `key`: a role code, or ROLE@DEPARTMENT for a role held for that department. */
async function holdersOf(institute, key, exceptUserId) {
  const [roleCode, departmentCode] = String(key).split("@");
  const { rows } = await pool.query(
    `SELECT DISTINCT a.user_id AS id FROM core.user_role_assignment a JOIN core.role r ON r.role_id = a.role_id
     LEFT JOIN master.department d ON d.department_id = a.department_id
     WHERE a.institute_id = $1 AND r.role_code = $2 AND a.is_active AND a.revoked_at IS NULL
       AND ($4::text IS NULL OR d.department_code = $4)
       AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE) AND a.user_id <> $3`,
    [institute, roleCode, exceptUserId, departmentCode || null],
  );
  return rows.map((row) => row.id);
}

/** Raises or saves the items. Returns { status: "SAVED" | "PENDING", approver, id }. */
export async function submitChange({ registerKey, register, institute, user, items, action, summary, fileName = null }) {
  const { rows } = await pool.query(
    `SELECT c.approver_role_code AS approver, c.senior_role_code AS senior, c.on_create AS "onCreate"
     FROM master.change_rule c WHERE c.institute_id = $1 AND c.register = $2`,
    [institute, registerKey],
  );
  const rule = rows[0];
  const needsApproval = rule && (rule.onCreate || items.some((item) => item.action !== "create"));

  if (!needsApproval) {
    return atomically(async () => {
      const ids = await applyItems(register, institute, items, user.id);
      await recordAudit({ entity: register.entity, entityId: ids.length === 1 ? ids[0] : null, action, actorId: user.id, instituteId: institute, payload: { summary, items: items.map(brief) } });
      return { status: "SAVED", id: ids[0] ?? null, approver: null };
    });
  }

  return atomically(async () => {
    // A row waits for one decision at a time, whichever way the change was raised.
    const touched = items.map((item) => item.entityId).filter(Boolean);
    const newKeys = items.filter((item) => item.action === "create").map((item) => item.key);
    const clash = await pool.query(
      `SELECT i.item ->> 'key' AS key FROM master.change_request r CROSS JOIN LATERAL jsonb_array_elements(r.items) AS i(item)
       WHERE r.institute_id = $1 AND r.register = $2 AND r.status = 'PENDING'
         AND ((i.item ->> 'entityId')::bigint = ANY ($3::bigint[]) OR (i.item ->> 'action' = 'create' AND i.item ->> 'key' = ANY ($4::text[]))) LIMIT 1`,
      [institute, registerKey, touched, newKeys],
    );
    if (clash.rows[0]) throw Object.assign(httpError(409, "change_pending"), { detail: `${clash.rows[0].key} already has a change waiting for approval` });
    const single = action === "create" || action === "update" ? items[0] : null;
    const inserted = await pool.query(
      `INSERT INTO master.change_request (institute_id, register, entity_id, natural_key, action, summary, items, file_name, approver_role_code, senior_role_code, requested_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11) RETURNING change_request_id AS id`,
      [institute, registerKey, single?.entityId ?? null, single?.key ?? null, action, summary, JSON.stringify(items), fileName, rule.approver, rule.senior, user.id],
    );
    const id = inserted.rows[0].id;
    await recordAudit({ entity: register.entity, entityId: single?.entityId ?? null, action: "request", actorId: user.id, instituteId: institute, payload: { summary, changeRequestId: id } });
    await notify(institute, await holdersOf(institute, rule.approver, user.id), { event: "MASTER_CHANGE_REQUEST", subject: `Approval needed: ${summary}`, body: `${user.name} has asked for this change in Master data.`, entityId: id, from: user.name });
    return { status: "PENDING", id, approver: approverName(rule.approver) };
  });
}

const brief = (item) => ({ action: item.action, key: item.key, detail: item.detail });

export async function decideChange({ request, register, institute, user, approve, remarks }) {
  if (!canDecide(user, request)) throw httpError(403, Number(user.id) === Number(request.requestedBy) ? "own_request" : "forbidden");
  return atomically(async () => {
    if (approve) await applyItems(register, institute, request.items, user.id);
    const status = approve ? "APPROVED" : "REJECTED";
    await pool.query(`UPDATE master.change_request SET status = $2, decided_by = $3, decided_at = now(), remarks = $4 WHERE change_request_id = $1`, [request.id, status, user.id, remarks]);
    await recordAudit({ entity: register.entity, entityId: request.entityId, action: approve ? "approve" : "reject", actorId: user.id, instituteId: institute, payload: { summary: request.summary, remarks, changeRequestId: request.id, items: request.items.map(brief) } });
    await notify(institute, [request.requestedBy], {
      event: "MASTER_CHANGE_DECISION",
      subject: `${approve ? "Approved" : "Not approved"}: ${request.summary}`,
      body: remarks || (approve ? "The change is now in use." : "No change was made."),
      entityId: request.id,
      from: user.name,
    });
    return { status };
  });
}

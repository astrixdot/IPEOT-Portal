// Master data page: single changes, bulk files, and the approvals that hold them.
import { Router } from "express";
import { pool, recordAudit } from "../db.js";
import { approverName, instituteId, isApprover, isKeeper, requireKeeper, requireMasterReader } from "../authz.js";
import { httpError, idParam } from "../http.js";
import { REGISTERS, loadRows, planRow, refReader, registerFor } from "../master-registers.js";
import { atomically, canDecide, decideChange, submitChange } from "../master-changes.js";

const masters = Router();
const MAX_BULK = 1000;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function refuse(res, err) {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message, ...(err.detail ? { message: err.detail } : {}) });
  throw err;
}

const routeName = (workflow) => workflow.replace(/^AWP_/, "").replace(/_/g, " ").toLowerCase();

function summaryFor(register, item) {
  // A stage code means little on its own, so a stage is named with its route.
  const what = register === REGISTERS.stages ? `${item.name} in the ${routeName(item.key.split(" ")[0])} route` : item.key;
  if (item.action === "create") return `Add ${register.noun} ${what}${register !== REGISTERS.stages && item.name !== item.key ? `, ${item.name}` : ""}`;
  if (item.detail.length === 1 && item.detail[0].key === "active") return `${item.value.active ? "Restore" : "Withdraw"} ${register.noun} ${what}`;
  return `Edit ${register.noun} ${what}`;
}

/** Shared by this page and the older admin screens, so neither can skip the approval. */
export async function saveOne(req, res, registerKey, raw, id = null) {
  const register = registerFor(registerKey);
  const institute = instituteId(req);
  try {
    const item = await planRow(register, { institute, raw, id, rows: await loadRows(register, institute), refs: refReader(institute) });
    if (item.errors) return res.status(item.conflict ? 409 : 400).json({ error: item.conflict ? "already_in_register" : "invalid_row", message: `${item.errors.join(". ")}.` });
    if (item.action === "same") throw httpError(400, "no_changes");
    const change = await submitChange({ registerKey, register, institute, user: req.session.user, items: [item], action: item.action, summary: summaryFor(register, item) });
    return res.status(change.status === "PENDING" ? 202 : id ? 200 : 201).json({ data: { id: change.status === "SAVED" ? change.id : id }, change });
  } catch (err) {
    return refuse(res, err);
  }
}

masters.get("/admin/registers", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT c.register, c.on_create AS "onCreate", c.approver_role_code AS approver FROM master.change_rule c WHERE c.institute_id = $1`,
    [institute],
  );
  const rules = new Map(rows.map((row) => [row.register, { ...row, approver: approverName(row.approver) }]));
  res.json({
    canEdit: isKeeper(req.session.user),
    canApprove: isApprover(req.session.user),
    registers: Object.fromEntries(
      Object.entries(REGISTERS).map(([key, register]) => [
        key,
        {
          noun: register.noun,
          approver: rules.get(key)?.approver || null,
          bulk: !register.noBulk,
          columns: register.columns
            .filter((column) => column.bulk !== false)
            .map(({ key: name, label, kind, required, sample, options }) => ({ key: name, label, kind: kind || "text", required: Boolean(required), sample: sample || "", options: options || null })),
        },
      ]),
    ),
  });
});

masters.post("/admin/registers/:register", requireKeeper(), (req, res) => saveOne(req, res, req.params.register, req.body));
masters.patch("/admin/registers/:register/:id", requireKeeper(), (req, res) => saveOne(req, res, req.params.register, req.body, idParam(req.params.id)));

masters.delete("/admin/registers/:register/:id", requireKeeper(), async (req, res) => {
  const register = registerFor(req.params.register);
  const institute = instituteId(req);
  const id = idParam(req.params.id);
  // Only a holiday can be deleted. Everything else is referred to by proposals and is withdrawn instead.
  if (!register.remove) throw httpError(400, "invalid_action");
  const row = (await loadRows(register, institute)).find((item) => item.id === id);
  if (!row) throw httpError(404, "not_found");
  await register.remove(institute, id);
  await recordAudit({ entity: register.entity, entityId: id, action: "delete", actorId: req.session.user.id, instituteId: institute, payload: { summary: `Delete ${register.noun} ${row.name}` } });
  res.json({ ok: true });
});

// One call checks the file, a second with commit: true sends exactly the rows that were shown.
masters.post("/admin/registers/:register/bulk", requireKeeper(), async (req, res) => {
  const registerKey = req.params.register;
  const register = registerFor(registerKey);
  if (register.noBulk) throw httpError(400, "invalid_action");
  const institute = instituteId(req);
  const incoming = req.body?.rows;
  if (!Array.isArray(incoming) || !incoming.length) return res.status(400).json({ error: "empty_file", message: "The file has no rows." });
  if (incoming.length > MAX_BULK) return res.status(400).json({ error: "too_many_rows", message: `Upload at most ${MAX_BULK} rows at a time.` });

  const rows = await loadRows(register, institute);
  const refs = refReader(institute);
  const seen = new Map();
  const items = [];
  for (const [index, raw] of incoming.entries()) {
    const plan = await planRow(register, { institute, raw, rows, refs, bulk: true });
    if (!plan.errors) {
      if (seen.has(plan.key)) plan.errors = [`Same as row ${seen.get(plan.key)} in this file`];
      else seen.set(plan.key, index + 1);
    }
    items.push(plan.errors ? { row: index + 1, action: "error", errors: plan.errors } : { row: index + 1, ...plan });
  }
  const count = (action) => items.filter((item) => item.action === action).length;
  const totals = { create: count("create"), update: count("update"), same: count("same"), error: count("error") };
  if (req.body.commit !== true) return res.json({ totals, rows: items.map(({ row, action, key, name, detail, errors }) => ({ row, action, key, name, detail, errors })) });
  if (totals.error) return res.status(400).json({ error: "invalid_rows", message: "Some rows have errors. Check the file again." });

  const ready = items.filter((item) => item.action !== "same").map(({ row: _row, ...item }) => item);
  if (!ready.length) throw httpError(400, "no_changes");
  const parts = [totals.create && `${totals.create} new`, totals.update && `${totals.update} changed`].filter(Boolean).join(", ");
  try {
    const change = await submitChange({
      registerKey, register, institute, user: req.session.user, items: ready, action: "bulk",
      summary: `${capital(register.noun)} upload: ${parts}`,
      fileName: String(req.body.fileName || "").slice(0, 200) || null,
    });
    return res.status(change.status === "PENDING" ? 202 : 201).json({ totals, change });
  } catch (err) {
    return refuse(res, err);
  }
});

// A new order for one route is one request, not one per stage.
masters.post("/admin/routes/:workflow/order", requireKeeper(), async (req, res) => {
  const register = REGISTERS.stages;
  const institute = instituteId(req);
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
  const stages = (await loadRows(register, institute)).filter((row) => row.workflow === req.params.workflow).sort((a, b) => a.order - b.order);
  const sameSet = ids.length === stages.length && new Set(ids).size === ids.length && stages.every((stage) => ids.includes(stage.id));
  if (!stages.length || !sameSet) throw httpError(409, "route_changed");
  const items = [];
  ids.forEach((id, index) => {
    const stage = stages.find((row) => row.id === id);
    if (stage.order === index + 1) return;
    items.push({
      action: "update", entityId: id, key: register.keyOf(stage), name: stage.name, value: { order: index + 1 }, before: { order: stage.order },
      detail: [{ key: "order", label: stage.name, from: String(stage.order), to: String(index + 1) }],
    });
  });
  if (!items.length) throw httpError(400, "no_changes");
  try {
    const change = await submitChange({ registerKey: "stages", register, institute, user: req.session.user, items, action: "reorder", summary: `Reorder the ${routeName(req.params.workflow)} route` });
    return res.status(change.status === "PENDING" ? 202 : 200).json({ change });
  } catch (err) {
    return refuse(res, err);
  }
});

const REQUEST_SQL = `
  SELECT c.change_request_id AS id, c.register, c.entity_id AS "entityId", c.action, c.summary, c.items, c.file_name AS "fileName", c.status,
         c.approver_role_code AS "approverRole", c.senior_role_code AS "seniorRole",
         c.requested_by AS "requestedBy", ru.full_name AS "requestedByName", c.requested_at AS "requestedAt",
         du.full_name AS "decidedByName", c.decided_at AS "decidedAt", c.remarks
  FROM master.change_request c
  JOIN core.user_account ru ON ru.user_id = c.requested_by
  LEFT JOIN core.user_account du ON du.user_id = c.decided_by`;

masters.get("/admin/changes", requireMasterReader(), async (req, res) => {
  const user = req.session.user;
  const { rows } = await pool.query(
    `${REQUEST_SQL} WHERE c.institute_id = $1 AND (c.status = 'PENDING' OR c.decided_at > now() - interval '1 year')
     ORDER BY (c.status = 'PENDING') DESC, COALESCE(c.decided_at, c.requested_at) DESC LIMIT 300`,
    [instituteId(req)],
  );
  res.json({
    data: rows.map((row) => ({
      ...row,
      approver: approverName(row.approverRole),
      mine: Number(row.requestedBy) === Number(user.id),
      canDecide: row.status === "PENDING" && !req.session.impersonator && canDecide(user, row),
    })),
  });
});

async function pendingRequest(req) {
  const { rows } = await pool.query(`${REQUEST_SQL} WHERE c.institute_id = $1 AND c.change_request_id = $2 FOR UPDATE OF c`, [instituteId(req), idParam(req.params.id)]);
  if (!rows[0]) throw httpError(404, "not_found");
  if (rows[0].status !== "PENDING") throw httpError(409, "task_closed");
  return rows[0];
}

masters.post("/admin/changes/:id/decision", requireMasterReader(), async (req, res) => {
  // An administrator viewing the portal as the approver must not approve in their name.
  if (req.session.impersonator || !isApprover(req.session.user)) throw httpError(403, "forbidden");
  const { decision } = req.body || {};
  if (decision !== "approve" && decision !== "reject") throw httpError(400, "invalid_action");
  const remarks = String(req.body?.remarks || "").trim().slice(0, 1000) || null;
  if (decision === "reject" && !remarks) throw httpError(400, "remarks_required");
  const request = await pendingRequest(req);
  try {
    const result = await decideChange({ request, register: registerFor(request.register), institute: instituteId(req), user: req.session.user, approve: decision === "approve", remarks });
    return res.json(result);
  } catch (err) {
    return refuse(res, err);
  }
});

masters.post("/admin/changes/:id/withdraw", requireKeeper(), async (req, res) => {
  const request = await pendingRequest(req);
  if (Number(request.requestedBy) !== Number(req.session.user.id)) throw httpError(403, "forbidden");
  await atomically(async () => {
    await pool.query(`UPDATE master.change_request SET status = 'WITHDRAWN', decided_by = $2, decided_at = now() WHERE change_request_id = $1`, [request.id, req.session.user.id]);
    await recordAudit({ entity: registerFor(request.register).entity, entityId: request.entityId, action: "withdraw_request", actorId: req.session.user.id, instituteId: instituteId(req), payload: { summary: request.summary, changeRequestId: request.id } });
  });
  res.json({ status: "WITHDRAWN" });
});

// Officers are read from the employee master by CPF. There is no typed-in alternative.
masters.get("/admin/officers/:cpf", requireMasterReader(), async (req, res) => {
  const cpf = String(req.params.cpf).trim();
  if (!/^\d{4,12}$/.test(cpf)) return res.status(400).json({ error: "invalid_cpf", message: "Enter the CPF number, digits only." });
  const { rows } = await pool.query(
    `SELECT u.user_id AS id, u.cpf_no AS cpf, u.full_name AS name, u.designation, COALESCE(w.work_centre_name, u.org_unit_name) AS place,
            COALESCE((SELECT jsonb_agg(jsonb_build_object('id', a.assignment_id, 'roleCode', r.role_code, 'roleName', r.role_name,
                        'unit', COALESCE(d.department_code, wc.work_centre_name)) ORDER BY r.role_name)
                      FROM core.user_role_assignment a JOIN core.role r ON r.role_id = a.role_id
                      LEFT JOIN master.department d ON d.department_id = a.department_id AND d.institute_id = a.institute_id
                      LEFT JOIN master.work_centre wc ON wc.work_centre_id = a.work_centre_id
                      WHERE a.user_id = u.user_id AND a.institute_id = $2 AND a.is_active AND a.revoked_at IS NULL AND NOT a.is_delegation
                        AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)), '[]'::jsonb) AS assignments
     FROM core.user_account u
     JOIN core.user_institute_membership m ON m.user_id = u.user_id AND m.institute_id = $2 AND m.status = 'ACTIVE'
     LEFT JOIN master.work_centre w ON w.work_centre_id = u.work_centre_id
     WHERE u.cpf_no = $1 AND u.is_active`,
    [cpf, instituteId(req)],
  );
  if (!rows[0]) return res.status(404).json({ error: "officer_not_found", message: `No officer with CPF ${cpf} in the employee master.` });
  res.json({ data: rows[0] });
});

export default masters;

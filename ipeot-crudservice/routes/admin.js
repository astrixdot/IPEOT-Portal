import { Router } from "express";
import { pool, recordAudit } from "../db.js";
import { canManagePeople, instituteId, isRestrictedRole, isSysAdmin, requireKeeper, requireMasterReader, validateAssignment } from "../authz.js";
import { cleanCode, cleanName, httpError, idParam, page } from "../http.js";
import { isoDate } from "../master-registers.js";
import { saveOne } from "./masters.js";

const admin = Router();

function optionalId(value) {
  if (value == null || value === "") return null;
  return idParam(value);
}

function optionalDate(value) {
  if (value == null || value === "") return null;
  const date = isoDate(value);
  if (!date) throw httpError(400, "invalid_date");
  if (date < today()) throw httpError(400, "date_passed");
  return date;
}

function today() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

async function cpfOf(userId) {
  const { rows } = await pool.query("SELECT cpf_no AS cpf FROM core.user_account WHERE user_id = $1", [userId]);
  return rows[0]?.cpf ?? userId;
}

/** Removing or lending an approver's role would let the coordinator choose who checks the work. */
async function refuseRestrictedAssignment(req, institute, assignmentId, { holderMay = false } = {}) {
  if (isSysAdmin(req.session.user)) return;
  const { rows } = await pool.query(
    `SELECT r.role_code AS code, d.department_code AS "departmentCode", a.user_id AS "userId" FROM core.user_role_assignment a JOIN core.role r ON r.role_id = a.role_id
     LEFT JOIN master.department d ON d.department_id = a.department_id
     WHERE a.assignment_id = $1 AND a.institute_id = $2`,
    [assignmentId, institute],
  );
  if (!rows[0] || !isRestrictedRole(rows[0].code, rows[0].departmentCode)) return;
  if (holderMay && Number(rows[0].userId) === Number(req.session.user.id) && !req.session.impersonator) return;
  throw httpError(403, "approver_role_restricted");
}

function workflowCode(projectCategory, appliesTo) {
  if (appliesTo !== "proposal") return null;
  if (projectCategory === "scheduled") return "AWP_SCHEDULED";
  if (projectCategory === "unscheduled") return "AWP_UNSCHEDULED";
  return null;
}

function pick(body, keys) {
  return Object.fromEntries(keys.filter((key) => body?.[key] != null).map((key) => [key, body[key]]));
}

function stageValues(body) {
  const days = body?.targetDays == null ? null : Number(body.targetDays);
  if (days != null && (!Number.isInteger(days) || days < 1)) throw httpError(400, "invalid_target_days");
  const value = { name: body?.stageName, order: body?.stageOrder, roleCode: body?.assigneeRoleCode, hours: days == null ? null : days * 24, active: body?.active };
  return pick(value, Object.keys(value));
}

admin.get("/admin/departments", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT d.department_id AS id, d.department_code AS code, d.department_name AS name, d.section_name AS section, d.is_active AS active, d.created_at AS "createdAt",
            (SELECT count(*)::int FROM master.project_type t
             WHERE t.department_id = d.department_id AND t.institute_id = d.institute_id AND t.is_active) AS "studyCount",
            (SELECT u.full_name
             FROM core.user_role_assignment a
             JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'DEPT_HOD'
             JOIN core.user_account u ON u.user_id = a.user_id
             WHERE a.department_id = d.department_id AND a.institute_id = d.institute_id
               AND a.is_active AND a.revoked_at IS NULL AND a.is_delegation = false
             ORDER BY u.full_name
             LIMIT 1) AS head,
            (SELECT u.cpf_no
             FROM core.user_role_assignment a
             JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'DEPT_HOD'
             JOIN core.user_account u ON u.user_id = a.user_id
             WHERE a.department_id = d.department_id AND a.institute_id = d.institute_id
               AND a.is_active AND a.revoked_at IS NULL AND a.is_delegation = false
             ORDER BY u.full_name
             LIMIT 1) AS "headCpf",
            (SELECT count(*)::int FROM master.laboratory l
             WHERE l.department_id = d.department_id AND l.institute_id = d.institute_id AND l.is_active) AS "labCount"
     FROM master.department d
     WHERE d.institute_id = $1
     ORDER BY d.department_code`,
    [institute],
  );
  res.json({ data: rows });
});

// Departments, study types and approval stages are controlled registers, so these
// older routes go through the same approval as the master data page.
admin.post("/admin/departments", requireKeeper(), (req, res) => saveOne(req, res, "departments", { code: req.body?.code, name: req.body?.name }));

admin.patch("/admin/departments/:id", requireKeeper(), (req, res) => saveOne(req, res, "departments", pick(req.body, ["name", "active"]), idParam(req.params.id)));

admin.get("/admin/work-centres", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT w.work_centre_id AS id, w.work_centre_code AS code, w.work_centre_name AS name,
            w.work_centre_type AS type, w.is_active AS active,
            NULL::bigint AS "departmentId", NULL::text AS "departmentCode",
            (SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name)
             FROM core.user_role_assignment a
             JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'WC_COORDINATOR'
             JOIN core.user_account u ON u.user_id = a.user_id
             WHERE a.work_centre_id = w.work_centre_id AND a.institute_id = $1
               AND a.is_active AND a.revoked_at IS NULL AND a.is_delegation = false) AS coordinator,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'id', i.installation_id, 'code', i.installation_code, 'name', i.installation_name, 'kind', i.installation_type, 'active', i.is_active
              ) ORDER BY i.installation_name)
              FROM master.installation i
              WHERE i.work_centre_id = w.work_centre_id AND i.is_active
            ), '[]'::jsonb) AS installations
     FROM master.work_centre w
     ORDER BY w.work_centre_code`,
    [institute],
  );
  res.json({ data: rows });
});

admin.post("/admin/work-centres", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const code = cleanCode(req.body?.code);
  const name = cleanName(req.body?.name);
  const { rows } = await pool.query(
    `INSERT INTO master.work_centre (work_centre_code, work_centre_name, work_centre_type)
     VALUES ($1, $2, 'ASSET')
     RETURNING work_centre_id AS id, work_centre_code AS code, work_centre_name AS name, work_centre_type AS type, is_active AS active`,
    [code, name],
  );
  await recordAudit({
    entity: "work_centre",
    entityId: rows[0].id,
    action: "create",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: rows[0],
  });
  res.status(201).json({ data: rows[0] });
});

admin.patch("/admin/work-centres/:id", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const id = idParam(req.params.id);
  const name = req.body?.name == null ? null : cleanName(req.body.name);
  const active = typeof req.body?.active === "boolean" ? req.body.active : null;
  if (name == null && active == null) throw httpError(400, "no_changes");
  const { rows } = await pool.query(
    `UPDATE master.work_centre
     SET work_centre_name = COALESCE($2, work_centre_name), is_active = COALESCE($3, is_active), updated_at = now()
     WHERE work_centre_id = $1
     RETURNING work_centre_id AS id, work_centre_code AS code, work_centre_name AS name, is_active AS active`,
    [id, name, active],
  );
  if (!rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "work_centre",
    entityId: id,
    action: "update",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: rows[0],
  });
  res.json({ data: rows[0] });
});

admin.get("/admin/project-types", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT t.project_type_id AS id, t.type_code AS code, t.type_name AS name, t.is_active AS active,
            t.department_id AS "departmentId", d.department_code AS "departmentCode",
            NULL::bigint AS "workCentreId", NULL::text AS "workCentreCode"
     FROM master.project_type t
     LEFT JOIN master.department d ON d.department_id = t.department_id AND d.institute_id = t.institute_id
     WHERE t.institute_id = $1
     ORDER BY t.type_code`,
    [institute],
  );
  res.json({ data: rows });
});

admin.post("/admin/project-types", requireKeeper(), async (req, res) => {
  const { rows } = await pool.query(`SELECT department_code AS code FROM master.department WHERE institute_id = $1 AND department_id = $2`, [instituteId(req), optionalId(req.body?.departmentId)]);
  if (!rows[0]) throw httpError(400, "invalid_reference");
  return saveOne(req, res, "types", { departmentCode: rows[0].code, code: req.body?.code, name: req.body?.name });
});

admin.patch("/admin/project-types/:id", requireKeeper(), (req, res) => saveOne(req, res, "types", pick(req.body, ["name", "active"]), idParam(req.params.id)));

admin.get("/admin/roles", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT r.role_id AS id, r.role_code AS code, r.role_name AS name, r.description, r.role_scope AS scope,
            COALESCE((
              SELECT jsonb_agg(p.permission_code ORDER BY p.permission_code)
              FROM core.role_permission rp JOIN core.permission p ON p.permission_id = rp.permission_id
              WHERE rp.role_id = r.role_id
            ), '[]'::jsonb) AS permissions,
            (SELECT count(DISTINCT a.user_id)::int FROM core.user_role_assignment a
             WHERE a.role_id = r.role_id AND a.institute_id = $1 AND a.is_active AND a.revoked_at IS NULL
               AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)) AS holders
     FROM core.role r
     WHERE r.is_active
       AND (r.institute_id IS NULL OR r.institute_id = $1)
       AND NOT EXISTS (
         SELECT 1 FROM core.role own
         WHERE own.role_code = r.role_code AND own.institute_id = $1 AND own.is_active AND r.institute_id IS NULL
       )
     ORDER BY r.role_code`,
    [institute],
  );
  const admin = isSysAdmin(req.session.user);
  res.json({ data: rows.map((row) => ({ ...row, grantable: admin || !isRestrictedRole(row.code) })) });
});

/** The privileges this workflow's roles use: what an administrator can add to or take from one assignment. */
admin.get("/admin/permissions", requireMasterReader(), async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.permission_code AS code, p.description, p.module_code AS module, m.module_name AS "moduleName"
     FROM core.permission p
     LEFT JOIN core.module m ON m.module_code = p.module_code
     WHERE EXISTS (
       SELECT 1 FROM core.role_permission rp JOIN core.role r ON r.role_id = rp.role_id
       WHERE rp.permission_id = p.permission_id AND r.is_active AND (r.institute_id IS NULL OR r.institute_id = $1)
     )
     ORDER BY p.module_code NULLS LAST, p.permission_code`,
    [instituteId(req)],
  );
  res.json({ data: rows });
});

admin.get("/admin/users", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT u.user_id AS id, u.cpf_no AS cpf, u.full_name AS name, u.email, u.designation, u.is_active AS active,
            NULL::bigint AS "departmentId", u.org_unit_name AS "departmentName",
            COALESCE(w.work_centre_name, u.org_unit_name) AS place,
            u.mobile_no AS mobile, u.grade_level AS grade, u.work_centre_id AS "workCentreId",
            u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt", u.password_hash IS NOT NULL AS "localPassword",
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'id', a.assignment_id,
                'roleCode', r.role_code,
                'roleName', r.role_name,
                'scope', CASE
                  WHEN a.work_centre_id IS NOT NULL THEN 'work_centre'
                  WHEN a.department_id IS NOT NULL THEN 'department'
                  ELSE 'global'
                END,
                'departmentId', a.department_id,
                'workCentreId', a.work_centre_id,
                'unit', COALESCE(d.department_code, wc.work_centre_name),
                'unitName', COALESCE(d.department_name, wc.work_centre_name),
                'from', to_char(a.valid_from, 'YYYY-MM-DD'),
                'till', to_char(a.valid_to, 'YYYY-MM-DD'),
                'delegated', a.is_delegation,
                'scopeLabel', a.scope_label,
                'installationIds', COALESCE(a.scope_installation_ids, '{}'::bigint[]),
                'grantedAt', a.created_at,
                'grantedBy', g.full_name,
                'status', CASE WHEN a.valid_from > CURRENT_DATE THEN 'SCHEDULED'
                               WHEN a.valid_to IS NOT NULL AND a.valid_to <= CURRENT_DATE + 30 THEN 'EXPIRING'
                               ELSE 'ACTIVE' END,
                'added', COALESCE((SELECT jsonb_agg(p.permission_code ORDER BY p.permission_code)
                                   FROM core.assignment_permission_override o JOIN core.permission p ON p.permission_id = o.permission_id
                                   WHERE o.assignment_id = a.assignment_id AND o.is_granted), '[]'::jsonb),
                'removed', COALESCE((SELECT jsonb_agg(p.permission_code ORDER BY p.permission_code)
                                     FROM core.assignment_permission_override o JOIN core.permission p ON p.permission_id = o.permission_id
                                     WHERE o.assignment_id = a.assignment_id AND NOT o.is_granted), '[]'::jsonb)
              ) ORDER BY r.role_code)
              FROM core.user_role_assignment a
              JOIN core.role r ON r.role_id = a.role_id
              LEFT JOIN master.department d ON d.department_id = a.department_id AND d.institute_id = a.institute_id
              LEFT JOIN master.work_centre wc ON wc.work_centre_id = a.work_centre_id
              LEFT JOIN core.user_account g ON g.user_id = a.granted_by_user_id
              WHERE a.user_id = u.user_id AND a.institute_id = $1 AND a.is_active AND a.revoked_at IS NULL
                AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
            ), '[]'::jsonb) AS assignments
     FROM core.user_account u
     JOIN core.user_institute_membership m ON m.user_id = u.user_id AND m.institute_id = $1 AND m.status = 'ACTIVE'
     LEFT JOIN master.work_centre w ON w.work_centre_id = u.work_centre_id
     ORDER BY u.full_name, u.cpf_no`,
    [institute],
  );
  res.json({ data: rows });
});

function codeList(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw httpError(400, "invalid_permissions");
  return [...new Set(value.map((code) => cleanCode(code)).filter(Boolean))];
}

function idList(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw httpError(400, "invalid_reference");
  return [...new Set(value.map((id) => idParam(id)))];
}

/** Reads one grant from a request body. Scope follows the place: department, work centre, or the whole workflow. */
function readGrant(body) {
  const roleCode = cleanCode(body?.roleCode);
  if (!roleCode) throw httpError(400, "role_required");
  const departmentId = optionalId(body?.departmentId);
  const workCentreId = optionalId(body?.workCentreId);
  const scope = String(body?.scope || (departmentId ? "department" : workCentreId ? "work_centre" : "global"));
  const problem = validateAssignment({ scope, departmentId, workCentreId });
  if (problem) throw httpError(400, problem);
  const from = body?.validFrom ? isoDate(body.validFrom) : null;
  if (body?.validFrom && !from) throw httpError(400, "invalid_date");
  const till = optionalDate(body?.validTo);
  if (from && till && till < from) throw httpError(400, "invalid_date");
  const installationIds = idList(body?.installationIds);
  if (installationIds.length && !workCentreId) throw httpError(400, "work_centre_required");
  return {
    roleCode,
    scope,
    departmentId,
    workCentreId,
    from,
    till,
    installationIds,
    scopeLabel: body?.scopeLabel ? cleanName(body.scopeLabel) : null,
    added: codeList(body?.added),
    removed: codeList(body?.removed),
  };
}

async function refuseRestrictedRole(req, client, grant) {
  if (isSysAdmin(req.session.user)) return;
  const dept = grant.departmentId
    ? (await client.query("SELECT department_code AS code FROM master.department WHERE department_id = $1", [grant.departmentId])).rows[0]?.code
    : null;
  if (isRestrictedRole(grant.roleCode, dept)) throw httpError(403, "approver_role_restricted");
}

/** Replaces the privileges added to or taken from one assignment. Only a change against the role counts. */
async function saveOverrides(client, institute, assignmentId, added, removed, actorId) {
  const unknown = await client.query(
    `SELECT code FROM unnest($1::text[]) code WHERE NOT EXISTS (SELECT 1 FROM core.permission p WHERE p.permission_code = code)`,
    [[...added, ...removed]],
  );
  if (unknown.rows[0]) throw httpError(400, "invalid_permissions");
  await client.query("DELETE FROM core.assignment_permission_override WHERE assignment_id = $1 AND institute_id = $2", [assignmentId, institute]);
  await client.query(
    `INSERT INTO core.assignment_permission_override (institute_id, assignment_id, permission_id, is_granted, granted_by)
     SELECT $1, a.assignment_id, p.permission_id, want.granted, $5
     FROM core.user_role_assignment a
     CROSS JOIN LATERAL (
       SELECT code, true AS granted FROM unnest($3::text[]) code
       UNION ALL
       SELECT code, false FROM unnest($4::text[]) code
     ) want
     JOIN core.permission p ON p.permission_code = want.code
     WHERE a.assignment_id = $2 AND a.institute_id = $1
       AND want.granted <> EXISTS (SELECT 1 FROM core.role_permission rp WHERE rp.role_id = a.role_id AND rp.permission_id = p.permission_id)`,
    [institute, assignmentId, added, removed, actorId],
  );
}

/** System administration is held only as a role. The administrator and the PCC coordinator may add other privileges. */
function refuseAddedPrivileges(req, added) {
  if (added.includes("SYS_ADMIN")) throw httpError(400, "invalid_permissions");
  if (added.length && (!canManagePeople(req.session.user) || req.session.impersonator)) throw httpError(403, "forbidden");
}

async function grantRole(req, client, institute, userId, grant) {
  await refuseRestrictedRole(req, client, grant);
  refuseAddedPrivileges(req, grant.added);
  const { rows } = await client.query(
    `INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id, work_centre_id, valid_from, valid_to,
                                            scope_installation_ids, scope_label, granted_by_user_id)
     SELECT $1, u.user_id, picked.role_id, $4, $5, COALESCE($6::date, CURRENT_DATE), $7::date, $8::bigint[], $9, $10
     FROM core.user_account u
     JOIN core.user_institute_membership m ON m.user_id = u.user_id AND m.institute_id = $1 AND m.status = 'ACTIVE'
     JOIN LATERAL (
       SELECT r.role_id
       FROM core.role r
       WHERE r.role_code = $2 AND r.is_active
         AND (r.institute_id = $1 OR (r.institute_id IS NULL AND NOT EXISTS (
           SELECT 1 FROM core.role own WHERE own.role_code = r.role_code AND own.institute_id = $1 AND own.is_active
         )))
       ORDER BY r.institute_id NULLS LAST
       LIMIT 1
     ) picked ON true
     WHERE u.user_id = $3
       AND ($4::bigint IS NULL OR EXISTS (SELECT 1 FROM master.department d WHERE d.department_id = $4 AND d.institute_id = $1))
       AND ($5::bigint IS NULL OR EXISTS (SELECT 1 FROM master.work_centre w WHERE w.work_centre_id = $5))
       AND NOT EXISTS (
         SELECT 1 FROM unnest($8::bigint[]) inst
         WHERE NOT EXISTS (SELECT 1 FROM master.installation i WHERE i.installation_id = inst AND i.work_centre_id = $5)
       )
       AND NOT EXISTS (
         SELECT 1 FROM core.user_role_assignment a
         WHERE a.user_id = u.user_id AND a.role_id = picked.role_id AND a.institute_id = $1
           AND a.is_active AND a.revoked_at IS NULL AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
           AND a.department_id IS NOT DISTINCT FROM $4 AND a.work_centre_id IS NOT DISTINCT FROM $5
       )
     RETURNING assignment_id AS id`,
    [institute, grant.roleCode, userId, grant.departmentId, grant.workCentreId, grant.from, grant.till, grant.installationIds, grant.scopeLabel, req.session.user.id],
  );
  if (!rows[0]) throw httpError(400, "role_not_granted");
  await saveOverrides(client, institute, rows[0].id, grant.added, grant.removed, req.session.user.id);
  return rows[0].id;
}

function grantSummary(grant) {
  const { roleCode, scope, departmentId, workCentreId, from, till, installationIds, added, removed } = grant;
  return { roleCode, scope, departmentId, workCentreId, from, till, installationIds, added, removed };
}

admin.post("/admin/users", requireKeeper(), async (req, res) => {
  if (!canManagePeople(req.session.user) || req.session.impersonator) throw httpError(403, "forbidden");
  const institute = instituteId(req);
  const cpf = String(req.body?.cpf || "").trim();
  const name = cleanName(req.body?.name);
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(cpf)) throw httpError(400, "invalid_cpf");
  if (!name) throw httpError(400, "invalid_name");
  const workCentreId = optionalId(req.body?.workCentreId);
  const password = String(req.body?.password || "");
  if (password && password.length < 8) throw httpError(400, "password_short");
  const grants = (Array.isArray(req.body?.grants) ? req.body.grants : []).map(readGrant);
  const text = (value) => (value == null || String(value).trim() === "" ? null : String(value).trim().slice(0, 200));
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.institute_id', $1, true)", [String(institute)]);
    const existing = await client.query(
      `SELECT u.user_id AS id,
              EXISTS (SELECT 1 FROM core.user_institute_membership m
                      WHERE m.user_id = u.user_id AND m.institute_id = $2 AND m.status = 'ACTIVE') AS member
       FROM core.user_account u WHERE u.cpf_no = $1`,
      [cpf, institute],
    );
    if (existing.rows[0]?.member) throw httpError(409, "already_exists");
    let userId = existing.rows[0]?.id;
    if (!userId) {
      const created = await client.query(
        `INSERT INTO core.user_account (cpf_no, full_name, email, mobile_no, designation, work_centre_id, home_institute_id, org_unit_name, is_active, password_hash, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true, CASE WHEN $9 = '' THEN NULL ELSE crypt($9, gen_salt('bf', 10)) END, $10)
         RETURNING user_id AS id`,
        [cpf, name, text(req.body?.email), text(req.body?.mobile), text(req.body?.designation), workCentreId, institute, text(req.body?.orgUnitName), password, req.session.user.id],
      );
      userId = created.rows[0].id;
    }
    // A person already in another workflow keeps one account and joins this one.
    await client.query(
      `INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
       VALUES ($1,$2,$3,'ACTIVE')
       ON CONFLICT (user_id, institute_id) DO UPDATE SET status = 'ACTIVE'`,
      [userId, institute, !existing.rows[0]],
    );
    const assignmentIds = [];
    for (const grant of grants) assignmentIds.push(await grantRole(req, client, institute, userId, grant));
    await client.query("COMMIT");
    await recordAudit({
      entity: "user_account",
      entityId: userId,
      action: existing.rows[0] ? "join" : "create",
      actorId: req.session.user.id,
      instituteId: institute,
      payload: { summary: `${existing.rows[0] ? "Bring" : "Add"} CPF ${cpf}${grants.length ? ` as ${grants.map((g) => g.roleCode).join(", ")}` : ""}`, cpf, source: req.body?.source || null, grants: grants.map(grantSummary) },
    });
    res.status(201).json({ data: { id: userId, cpf, assignmentIds, joined: Boolean(existing.rows[0]) } });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
});

admin.patch("/admin/users/:id", requireKeeper(), async (req, res) => {
  if (!canManagePeople(req.session.user) || req.session.impersonator) throw httpError(403, "forbidden");
  const institute = instituteId(req);
  const userId = idParam(req.params.id);
  if (req.body?.active === false && Number(userId) === Number(req.session.user.id)) throw httpError(400, "cannot_deactivate_self");
  if (!isSysAdmin(req.session.user)) {
    const keys = Object.keys(req.body || {});
    if (keys.some((key) => key !== "active") || typeof req.body?.active !== "boolean") throw httpError(403, "forbidden");
    const held = await pool.query(
      `SELECT 1
       FROM core.user_role_assignment a
       JOIN core.role r ON r.role_id = a.role_id
       WHERE a.user_id = $1 AND a.institute_id = $2 AND a.is_active AND a.revoked_at IS NULL
         AND r.role_code IN ('SYS_ADMIN', 'ADMIN')
       LIMIT 1`,
      [userId, institute],
    );
    if (held.rows[0]) throw httpError(403, "forbidden");
  }
  const { rows } = await pool.query(
    `UPDATE core.user_account u
     SET full_name = COALESCE($3, full_name),
         email = COALESCE($4, email),
         designation = COALESCE($5, designation),
         mobile_no = COALESCE($10, mobile_no),
         org_unit_name = COALESCE($11, org_unit_name),
         work_centre_id = COALESCE($6, work_centre_id),
         is_active = COALESCE($7, is_active),
         password_hash = CASE WHEN $8::text IS NULL OR $8 = '' THEN password_hash ELSE crypt($8, gen_salt('bf', 10)) END,
         updated_at = now(),
         updated_by = $9
     FROM core.user_institute_membership m
     WHERE u.user_id = $1 AND m.user_id = u.user_id AND m.institute_id = $2
     RETURNING u.user_id AS id, u.cpf_no AS cpf, u.is_active AS active`,
    [
      userId,
      institute,
      req.body?.name ? cleanName(req.body.name) : null,
      req.body?.email ?? null,
      req.body?.designation ?? null,
      optionalId(req.body?.workCentreId),
      typeof req.body?.active === "boolean" ? req.body.active : null,
      req.body?.password ? String(req.body.password) : null,
      req.session.user.id,
      req.body?.mobile ?? null,
      req.body?.orgUnitName ?? null,
    ],
  );
  if (!rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "user_account",
    entityId: userId,
    action: req.body?.active === false ? "deactivate" : "update",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { summary: `Update CPF ${rows[0].cpf}`, active: rows[0].active },
  });
  res.json({ data: rows[0] });
});

admin.post("/admin/users/:id/assignments", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const userId = idParam(req.params.id);
  const grant = readGrant(req.body);
  const client = await pool.connect();
  let id;
  try {
    await client.query("BEGIN");
    id = await grantRole(req, client, institute, userId, grant);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await recordAudit({
    entity: "user_role_assignment",
    entityId: id,
    action: "assign",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { summary: `Grant ${grant.roleCode} to CPF ${await cpfOf(userId)}`, userId, ...grantSummary(grant) },
  });
  res.status(201).json({ data: { id } });
});

/** Changes the dates, installation scope and privileges of one grant. The role and place stay: revoke and grant again to move someone. */
admin.patch("/admin/users/:id/assignments/:assignmentId", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const userId = idParam(req.params.id);
  const assignmentId = idParam(req.params.assignmentId);
  await refuseRestrictedAssignment(req, institute, assignmentId);
  const from = req.body?.validFrom ? isoDate(req.body.validFrom) : null;
  if (req.body?.validFrom && !from) throw httpError(400, "invalid_date");
  const clearTill = req.body?.validTo === null || req.body?.validTo === "";
  const till = clearTill ? null : optionalDate(req.body?.validTo);
  const installationIds = req.body?.installationIds === undefined ? null : idList(req.body.installationIds);
  const added = codeList(req.body?.added);
  const removed = codeList(req.body?.removed);
  if (from && till && till < from) throw httpError(400, "invalid_date");
  refuseAddedPrivileges(req, added);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `UPDATE core.user_role_assignment a
       SET valid_from = CASE WHEN $4::date IS NOT NULL AND a.valid_from > CURRENT_DATE THEN $4::date ELSE a.valid_from END,
           valid_to = CASE WHEN $6 THEN NULL ELSE COALESCE($5::date, a.valid_to) END,
           scope_installation_ids = COALESCE($7::bigint[], a.scope_installation_ids),
           scope_label = CASE WHEN $8::boolean THEN $9 ELSE a.scope_label END,
           updated_at = now(),
           updated_by = $10
       WHERE a.assignment_id = $1 AND a.user_id = $2 AND a.institute_id = $3 AND a.is_active AND a.revoked_at IS NULL
         AND ($7::bigint[] IS NULL OR cardinality($7::bigint[]) = 0 OR (
           a.work_centre_id IS NOT NULL AND NOT EXISTS (
             SELECT 1 FROM unnest($7::bigint[]) inst
             WHERE NOT EXISTS (SELECT 1 FROM master.installation i WHERE i.installation_id = inst AND i.work_centre_id = a.work_centre_id)
           )
         ))
       RETURNING a.assignment_id AS id`,
      [assignmentId, userId, institute, from, till, clearTill, installationIds, req.body?.scopeLabel !== undefined, req.body?.scopeLabel ? cleanName(req.body.scopeLabel) : null, req.session.user.id],
    );
    if (!rows[0]) throw httpError(400, "assignment_not_changed");
    if (req.body?.added !== undefined || req.body?.removed !== undefined) {
      await saveOverrides(client, institute, assignmentId, added, removed, req.session.user.id);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await recordAudit({
    entity: "user_role_assignment",
    entityId: assignmentId,
    action: "update",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { summary: `Change access of CPF ${await cpfOf(userId)}`, userId, from, till: clearTill ? "until revoked" : till, installationIds, added, removed },
  });
  res.json({ data: { id: assignmentId } });
});

admin.delete("/admin/users/:id/assignments/:assignmentId", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const userId = idParam(req.params.id);
  const assignmentId = idParam(req.params.assignmentId);
  const reason = String(req.body?.reason || req.query?.reason || "").trim().slice(0, 500) || "Removed by administrator";
  await refuseRestrictedAssignment(req, institute, assignmentId);
  const current = await pool.query(
    `UPDATE core.user_role_assignment a
     SET is_active = false, revoked_at = now(), revoked_by = $4, revoke_reason = $5, updated_at = now()
     FROM core.role r
     WHERE a.assignment_id = $1 AND a.user_id = $2 AND a.institute_id = $3 AND a.role_id = r.role_id AND a.is_active
     RETURNING r.role_code`,
    [assignmentId, userId, institute, req.session.user.id, reason],
  );
  if (!current.rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "user_role_assignment",
    entityId: assignmentId,
    action: "revoke",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { summary: `Remove ${current.rows[0].role_code} from CPF ${await cpfOf(userId)}`, userId, roleCode: current.rows[0].role_code, reason },
  });
  res.json({ ok: true });
});

admin.get("/admin/matrix", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT s.stage_id AS id,
            CASE w.workflow_code
              WHEN 'AWP_SCHEDULED' THEN 'scheduled'
              WHEN 'AWP_UNSCHEDULED' THEN 'unscheduled'
              ELSE lower(w.workflow_code)
            END AS "projectCategory",
            lower(w.entity_type) AS "appliesTo",
            s.stage_code AS "stageCode", s.stage_name AS "stageName", s.seq_no AS "stageOrder",
            COALESCE(r.role_code, '') AS "assigneeRoleCode",
            s.is_active AS active, NULL::text AS "departmentCode",
            w.workflow_code AS workflow, r.role_name AS "roleName", s.tat_hours AS hours, s.reminder_before_hours AS "remindHours",
            e.role_code AS "escalateRole", e.role_name AS "escalateName",
            CASE WHEN s.tat_hours IS NULL THEN NULL ELSE GREATEST(1, round(s.tat_hours / 24.0))::int END AS "targetDays"
     FROM wf.workflow_stage s
     JOIN wf.workflow_definition w ON w.workflow_id = s.workflow_id AND w.institute_id = s.institute_id
     LEFT JOIN core.role r ON r.role_id = s.approver_role_id
     LEFT JOIN core.role e ON e.role_id = s.escalate_to_role_id
     WHERE s.institute_id = $1 AND w.status = 'ACTIVE'
     ORDER BY w.workflow_code, s.seq_no`,
    [institute],
  );
  res.json({ data: rows });
});

admin.post("/admin/matrix", requireKeeper(), (req, res) => {
  const workflow = workflowCode(req.body?.projectCategory, req.body?.appliesTo === "report" ? "report" : "proposal");
  if (!workflow) throw httpError(400, "no_workflow");
  return saveOne(req, res, "stages", { workflow, ...stageValues(req.body), code: req.body?.stageCode });
});

admin.patch("/admin/matrix/:id", requireKeeper(), (req, res) => saveOne(req, res, "stages", stageValues(req.body), idParam(req.params.id)));

admin.get("/admin/audit", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { limit, offset } = page(req);
  // The master data change log leaves out what happened to proposals, meetings and projects.
  const skip = req.query.masters ? ["proposal", "awp_cycle", "awp_consolidation", "tac_meeting", "project"] : [];
  // Sign-in and sign-out stay in the administrator's sign-in log. They are not master-data changes.
  const skipActions = req.query.masters ? ["login", "logout", "login_failed"] : [];
  const { rows } = await pool.query(
    `SELECT a.audit_id AS id, a.entity_type AS entity, a.entity_id AS "entityId", a.action,
            a.actor_user_id AS "actorId", u.full_name AS "actorName", a.new_values AS payload, a.occurred_at AS "createdAt"
     FROM audit.audit_log a
     LEFT JOIN core.user_account u ON u.user_id = a.actor_user_id
     WHERE (a.institute_id = $1 OR a.institute_id IS NULL)
       AND a.entity_type <> ALL ($4::text[])
       AND a.action <> ALL ($5::text[])
     ORDER BY a.occurred_at DESC
     LIMIT $2 OFFSET $3`,
    [institute, limit, offset, skip, skipActions],
  );
  const total = await pool.query(
    `SELECT count(*)::int AS total FROM audit.audit_log
     WHERE (institute_id = $1 OR institute_id IS NULL) AND entity_type <> ALL ($2::text[]) AND action <> ALL ($3::text[])`,
    [institute, skip, skipActions],
  );
  res.json({ data: rows, total: total.rows[0].total });
});

admin.get("/admin/institutes", async (req, res) => {
  if (!isSysAdmin(req.session?.user) || req.session?.impersonator) throw httpError(403, "forbidden");
  const { rows } = await pool.query(
    `SELECT institute_id AS id, institute_code AS code, institute_name AS name, members
     FROM core.admin_institutes()
     ORDER BY institute_code`,
  );
  res.json({ data: rows });
});

admin.get("/admin/form-fields", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT f.field_id AS id, f.field_key AS code, f.name, f.label, f.required, f.placeholder, f.field_type AS type,
            p.name AS page, p.applies_to AS "appliesTo"
     FROM master.form_field f
     JOIN master.form_section s ON s.section_id = f.section_id AND s.institute_id = f.institute_id
     JOIN master.form_page p ON p.page_id = s.page_id AND p.institute_id = f.institute_id
     WHERE f.institute_id = $1
     ORDER BY p.position, s.position, f.position`,
    [institute],
  );
  res.json({ data: rows });
});

admin.get("/admin/delegations", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT a.assignment_id AS id, uf.full_name AS "fromName", ut.full_name AS "toName",
            r.role_name AS role, to_char(a.valid_to, 'YYYY-MM-DD') AS until, a.delegation_reason AS reason,
            uf.cpf_no AS "fromCpf", ut.cpf_no AS "toCpf", to_char(a.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS since
     FROM core.user_role_assignment a
     JOIN core.role r ON r.role_id = a.role_id
     JOIN core.user_account ut ON ut.user_id = a.user_id
     LEFT JOIN core.user_role_assignment src ON src.assignment_id = a.delegated_from_assignment_id AND src.institute_id = a.institute_id
     LEFT JOIN core.user_account uf ON uf.user_id = src.user_id
     WHERE a.institute_id = $1 AND a.is_delegation AND a.is_active AND a.revoked_at IS NULL
     ORDER BY a.valid_to NULLS LAST, ut.full_name`,
    [institute],
  );
  res.json({ data: rows });
});

admin.post("/admin/delegations", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const fromAssignmentId = idParam(req.body?.fromAssignmentId);
  const toUserId = idParam(req.body?.toUserId);
  const until = optionalDate(req.body?.until);
  if (!until) throw httpError(400, "until_required");
  const reason = String(req.body?.reason || "").trim();
  if (!reason) throw httpError(400, "reason_required");
  if (reason.length > 1000) throw httpError(400, "reason_too_long");
  await refuseRestrictedAssignment(req, institute, fromAssignmentId, { holderMay: true });
  const { rows } = await pool.query(
    `INSERT INTO core.user_role_assignment (
       institute_id, user_id, role_id, department_id, work_centre_id,
       valid_to, is_delegation, delegated_from_assignment_id, delegation_reason, granted_by_user_id
     )
     SELECT a.institute_id, $2, a.role_id, a.department_id, a.work_centre_id,
            $3::date, true, a.assignment_id, $4, $5
     FROM core.user_role_assignment a
     JOIN core.user_institute_membership m ON m.user_id = $2 AND m.institute_id = a.institute_id AND m.status = 'ACTIVE'
     WHERE a.assignment_id = $1 AND a.institute_id = $6 AND a.is_active AND a.revoked_at IS NULL AND a.is_delegation = false
       AND a.user_id <> $2
       AND $3::date >= CURRENT_DATE
       AND NOT EXISTS (
         SELECT 1 FROM core.user_role_assignment x
         WHERE x.user_id = $2 AND x.role_id = a.role_id AND x.institute_id = a.institute_id
           AND x.is_active AND x.revoked_at IS NULL AND (x.valid_to IS NULL OR x.valid_to >= CURRENT_DATE)
           AND x.department_id IS NOT DISTINCT FROM a.department_id
           AND x.work_centre_id IS NOT DISTINCT FROM a.work_centre_id
       )
     RETURNING assignment_id AS id`,
    [fromAssignmentId, toUserId, until, reason, req.session.user.id, institute],
  );
  if (!rows[0]) throw httpError(400, "delegation_not_possible");
  await recordAudit({
    entity: "user_role_assignment",
    entityId: rows[0].id,
    action: "delegate",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { summary: `Delegate a role to CPF ${await cpfOf(toUserId)} until ${until.split("-").reverse().join("-")}`, fromAssignmentId, toUserId, until, reason },
  });
  res.status(201).json({ data: rows[0] });
});

admin.delete("/admin/delegations/:id", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const id = idParam(req.params.id);
  const { rows } = await pool.query(
    `UPDATE core.user_role_assignment SET is_active = false, revoked_at = now(), revoked_by = $3, revoke_reason = 'Delegation ended', updated_at = now()
     WHERE assignment_id = $1 AND institute_id = $2 AND is_delegation AND is_active AND revoked_at IS NULL
     RETURNING user_id AS "userId"`,
    [id, institute, req.session.user.id],
  );
  if (!rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "user_role_assignment",
    entityId: id,
    action: "end_delegation",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { summary: `End the delegation to CPF ${await cpfOf(rows[0].userId)}` },
  });
  res.json({ ok: true });
});

admin.post("/admin/installations", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const workCentreId = idParam(req.body?.workCentreId);
  const code = cleanCode(req.body?.code);
  const name = cleanName(req.body?.name);
  const kind = req.body?.kind ? cleanName(req.body.kind) : null;
  const { rows } = await pool.query(
    `INSERT INTO master.installation (work_centre_id, installation_code, installation_name, installation_type)
     SELECT w.work_centre_id, $2, $3, $4
     FROM master.work_centre w
     WHERE w.work_centre_id = $1 AND w.is_active
     RETURNING installation_id AS id, installation_code AS code, installation_name AS name, installation_type AS kind`,
    [workCentreId, code, name, kind],
  );
  if (!rows[0]) throw httpError(400, "invalid_reference");
  await recordAudit({
    entity: "installation",
    entityId: rows[0].id,
    action: "create",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: rows[0],
  });
  res.status(201).json({ data: rows[0] });
});

admin.get("/admin/catalogues", requireMasterReader(), async (req, res) => {
  const institute = instituteId(req);
  const [categories, committees, members, holidays, years, lookups, labs, tests, files] = await Promise.all([
    pool.query(
      `SELECT c.category_id AS id, c.category_code AS code, c.category_name AS name,
              c.requires_awp_cycle AS "needsCycle", c.selectable_at_submission AS selectable, c.is_active AS active,
              COALESCE((
                SELECT string_agg(r.role_name, ', ' ORDER BY r.role_name)
                FROM master.category_submitter_role s
                JOIN core.role r ON r.role_id = s.role_id
                WHERE s.category_id = c.category_id AND s.institute_id = c.institute_id
              ), '') AS submitters,
              COALESCE((
                SELECT jsonb_agg(r.role_code)
                FROM master.category_submitter_role s
                JOIN core.role r ON r.role_id = s.role_id
                WHERE s.category_id = c.category_id AND s.institute_id = c.institute_id
              ), '[]'::jsonb) AS "submitterRoles"
       FROM master.project_category c
       WHERE c.institute_id = $1
       ORDER BY c.category_code`,
      [institute],
    ),
    pool.query(
      `SELECT c.committee_id AS id, c.committee_code AS code, c.committee_name AS name, c.is_active AS active,
              COALESCE((
                SELECT m.member_role FROM master.committee_member m
                WHERE m.committee_id = c.committee_id AND m.institute_id = c.institute_id
                ORDER BY m.member_role LIMIT 1
              ), 'MEMBER') AS holder,
              (SELECT count(*)::int FROM master.committee_member m
               WHERE m.committee_id = c.committee_id AND m.institute_id = c.institute_id) AS members
       FROM master.committee c
       WHERE c.institute_id = $1
       ORDER BY c.committee_code`,
      [institute],
    ),
    pool.query(
      `SELECT m.committee_member_id AS id, c.committee_code AS committee, u.full_name AS person, u.cpf_no AS cpf,
              m.member_role AS role, to_char(m.valid_from, 'YYYY-MM-DD') AS starts, to_char(m.valid_to, 'YYYY-MM-DD') AS ends
       FROM master.committee_member m
       JOIN master.committee c ON c.committee_id = m.committee_id AND c.institute_id = m.institute_id
       JOIN core.user_account u ON u.user_id = m.user_id
       WHERE m.institute_id = $1
       ORDER BY c.committee_code, u.full_name`,
      [institute],
    ),
    pool.query(
      `SELECT holiday_id AS id, to_char(holiday_date, 'YYYY-MM-DD') AS date, description AS name
       FROM master.holiday
       WHERE institute_id = $1
       ORDER BY holiday_date`,
      [institute],
    ),
    pool.query(
      `SELECT fy.fy_id AS id, fy.fy_label AS name, to_char(fy.start_date, 'YYYY-MM-DD') AS start, to_char(fy.end_date, 'YYYY-MM-DD') AS "end",
              CASE
                WHEN CURRENT_DATE BETWEEN fy.start_date AND fy.end_date THEN 'Current'
                WHEN fy.start_date > CURRENT_DATE THEN 'Upcoming'
                ELSE 'Closed'
              END AS status,
              CASE WHEN upper(COALESCE(c.status, '')) = 'OPEN' THEN 'Open' ELSE 'Closed' END AS window
       FROM master.financial_year fy
       LEFT JOIN LATERAL (
         SELECT status FROM pragati.awp_cycle
         WHERE fy_id = fy.fy_id AND institute_id = $1
         ORDER BY CASE WHEN upper(status) = 'OPEN' THEN 0 ELSE 1 END, cycle_id DESC
         LIMIT 1
       ) c ON true
       ORDER BY fy.start_date`,
      [institute],
    ),
    pool.query(
      `SELECT lookup_value_id AS id, lookup_type_code AS "group", value_code AS code, value_label AS name,
              display_order AS "order", is_active AS active, institute_id IS NULL AS shared
       FROM master.lookup_value
       WHERE institute_id = $1 OR institute_id IS NULL
       ORDER BY lookup_type_code, display_order, value_code`,
      [institute],
    ),
    pool.query(
      `SELECT l.laboratory_id AS id, l.laboratory_code AS code, l.laboratory_name AS name, l.is_active AS active,
              d.department_code AS "departmentCode", d.department_name AS "departmentName",
              u.full_name AS incharge, u.cpf_no AS "inchargeCpf", u.designation AS "inchargeDesignation"
       FROM master.laboratory l
       JOIN master.department d ON d.department_id = l.department_id AND d.institute_id = l.institute_id
       LEFT JOIN core.user_account u ON u.user_id = l.incharge_user_id
       WHERE l.institute_id = $1
       ORDER BY d.department_code, l.laboratory_name`,
      [institute],
    ),
    pool.query(
      `SELECT t.lab_test_id AS id, t.test_code AS code, t.test_name AS name, t.method_standard AS standard, t.is_active AS active,
              l.laboratory_code AS "labCode", p.type_code AS "studyCode", p.type_name AS "studyName"
       FROM master.lab_test t
       JOIN master.laboratory l ON l.laboratory_id = t.laboratory_id AND l.institute_id = t.institute_id
       LEFT JOIN master.project_type p ON p.project_type_id = t.project_type_id AND p.institute_id = t.institute_id
       WHERE t.institute_id = $1
       ORDER BY t.test_code`,
      [institute],
    ),
    pool.query(
      `SELECT f.template_file_id AS id, f.template_code AS code, f.template_name AS name, f.version_no AS version, f.is_active AS active,
              f.document_id AS "documentId", v.file_name AS "fileName",
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object('version', h.version_no, 'documentId', h.document_id, 'approvedAt', h.approved_at, 'approvedBy', u.full_name)
                                 ORDER BY h.version_no DESC)
                FROM master.template_file_version h
                LEFT JOIN core.user_account u ON u.user_id = h.approved_by
                WHERE h.template_file_id = f.template_file_id AND h.institute_id = f.institute_id
              ), '[]'::jsonb) AS versions
       FROM master.template_file f
       LEFT JOIN doc.document d ON d.document_id = f.document_id
       LEFT JOIN doc.document_version v ON v.version_id = d.current_version_id
       WHERE f.institute_id = $1
       ORDER BY f.template_file_id`,
      [institute],
    ),
  ]);
  res.json({
    categories: categories.rows,
    committees: committees.rows,
    members: members.rows,
    holidays: holidays.rows,
    years: years.rows,
    lookups: lookups.rows,
    labs: labs.rows,
    tests: tests.rows,
    files: files.rows,
  });
});

export default admin;

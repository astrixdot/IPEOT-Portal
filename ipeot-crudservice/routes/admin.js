import { Router } from "express";
import { pool, recordAudit } from "../db.js";
import { requireKeeper, validateAssignment } from "../authz.js";
import { cleanCode, cleanName, httpError, idParam, page } from "../http.js";

const admin = Router();

function optionalId(value) {
  if (value == null || value === "") return null;
  return idParam(value);
}

function isSysAdmin(user) {
  return (user?.roles || []).some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN");
}

function instituteId(req) {
  const user = req.session?.user;
  if (isSysAdmin(user) && !req.session?.impersonator && req.session?.managingInstituteId) {
    const managed = Number(req.session.managingInstituteId);
    if (Number.isInteger(managed) && managed > 0) return managed;
  }
  const id = Number(user?.instituteId);
  if (!Number.isInteger(id) || id <= 0) throw httpError(403, "not_a_member");
  return id;
}

function workflowCode(projectCategory, appliesTo) {
  if (appliesTo !== "proposal") return null;
  if (projectCategory === "scheduled") return "AWP_SCHEDULED";
  if (projectCategory === "unscheduled") return "AWP_UNSCHEDULED";
  return null;
}

admin.get("/admin/departments", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT d.department_id AS id, d.department_code AS code, d.department_name AS name, d.is_active AS active, d.created_at AS "createdAt",
            (SELECT count(*)::int FROM master.project_type t
             WHERE t.department_id = d.department_id AND t.institute_id = d.institute_id AND t.is_active) AS "studyCount",
            (SELECT u.full_name
             FROM core.user_role_assignment a
             JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'DEPT_HOD'
             JOIN core.user_account u ON u.user_id = a.user_id
             WHERE a.department_id = d.department_id AND a.institute_id = d.institute_id
               AND a.is_active AND a.revoked_at IS NULL AND a.is_delegation = false
             ORDER BY u.full_name
             LIMIT 1) AS head
     FROM master.department d
     WHERE d.institute_id = $1
     ORDER BY d.department_code`,
    [institute],
  );
  res.json({ data: rows });
});

admin.post("/admin/departments", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const code = cleanCode(req.body?.code);
  const name = cleanName(req.body?.name);
  const { rows } = await pool.query(
    `INSERT INTO master.department (institute_id, department_code, department_name, department_kind)
     VALUES ($1, $2, $3, 'TECHNICAL')
     RETURNING department_id AS id, department_code AS code, department_name AS name, is_active AS active`,
    [institute, code, name],
  );
  await recordAudit({
    entity: "department",
    entityId: rows[0].id,
    action: "create",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: rows[0],
  });
  res.status(201).json({ data: rows[0] });
});

admin.patch("/admin/departments/:id", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const id = idParam(req.params.id);
  const name = req.body?.name == null ? null : cleanName(req.body.name);
  const active = typeof req.body?.active === "boolean" ? req.body.active : null;
  if (name == null && active == null) throw httpError(400, "no_changes");
  const { rows } = await pool.query(
    `UPDATE master.department
     SET department_name = COALESCE($3, department_name), is_active = COALESCE($4, is_active), updated_at = now()
     WHERE department_id = $1 AND institute_id = $2
     RETURNING department_id AS id, department_code AS code, department_name AS name, is_active AS active`,
    [id, institute, name, active],
  );
  if (!rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "department",
    entityId: id,
    action: "update",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: rows[0],
  });
  res.json({ data: rows[0] });
});

admin.get("/admin/work-centres", requireKeeper(), async (req, res) => {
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
                'id', i.installation_id, 'code', i.installation_code, 'name', i.installation_name, 'kind', i.installation_type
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

admin.get("/admin/project-types", requireKeeper(), async (req, res) => {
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
  const institute = instituteId(req);
  const code = cleanCode(req.body?.code);
  const name = cleanName(req.body?.name);
  const departmentId = optionalId(req.body?.departmentId);
  const { rows } = await pool.query(
    `INSERT INTO master.project_type (institute_id, department_id, type_code, type_name, is_active)
     SELECT $1, d.department_id, $3, $4, true
     FROM master.department d
     WHERE d.department_id = $2 AND d.institute_id = $1
     RETURNING project_type_id AS id, type_code AS code, type_name AS name, is_active AS active, department_id AS "departmentId"`,
    [institute, departmentId, code, name],
  );
  if (!rows[0]) throw httpError(400, "invalid_reference");
  await recordAudit({
    entity: "project_type",
    entityId: rows[0].id,
    action: "create",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: rows[0],
  });
  res.status(201).json({ data: rows[0] });
});

admin.patch("/admin/project-types/:id", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const id = idParam(req.params.id);
  const name = req.body?.name == null ? null : cleanName(req.body.name);
  const active = typeof req.body?.active === "boolean" ? req.body.active : null;
  if (name == null && active == null) throw httpError(400, "no_changes");
  const { rows } = await pool.query(
    `UPDATE master.project_type
     SET type_name = COALESCE($3, type_name), is_active = COALESCE($4, is_active)
     WHERE project_type_id = $1 AND institute_id = $2
     RETURNING project_type_id AS id, type_code AS code, type_name AS name, is_active AS active`,
    [id, institute, name, active],
  );
  if (!rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "project_type",
    entityId: id,
    action: "update",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: rows[0],
  });
  res.json({ data: rows[0] });
});

admin.get("/admin/roles", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT r.role_id AS id, r.role_code AS code, r.role_name AS name, r.description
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
  res.json({ data: rows });
});

admin.get("/admin/users", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT u.user_id AS id, u.cpf_no AS cpf, u.full_name AS name, u.email, u.designation, u.is_active AS active,
            NULL::bigint AS "departmentId", u.org_unit_name AS "departmentName",
            COALESCE(w.work_centre_name, u.org_unit_name) AS place,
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
                'workCentreId', a.work_centre_id
              ) ORDER BY r.role_code)
              FROM core.user_role_assignment a
              JOIN core.role r ON r.role_id = a.role_id
              WHERE a.user_id = u.user_id AND a.institute_id = $1 AND a.is_active AND a.revoked_at IS NULL
            ), '[]'::jsonb) AS assignments
     FROM core.user_account u
     JOIN core.user_institute_membership m ON m.user_id = u.user_id AND m.institute_id = $1 AND m.status = 'ACTIVE'
     LEFT JOIN master.work_centre w ON w.work_centre_id = u.work_centre_id
     ORDER BY u.full_name, u.cpf_no`,
    [institute],
  );
  res.json({ data: rows });
});

admin.post("/admin/users/:id/assignments", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const userId = idParam(req.params.id);
  const roleCode = cleanCode(req.body?.roleCode);
  const scope = String(req.body?.scope || "");
  const departmentId = optionalId(req.body?.departmentId);
  const workCentreId = optionalId(req.body?.workCentreId);
  const problem = validateAssignment({ scope, departmentId, workCentreId });
  if (problem) throw httpError(400, problem);
  const { rows } = await pool.query(
    `INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id, work_centre_id)
     SELECT $1, u.user_id, picked.role_id, $4, $5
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
         SELECT 1 FROM core.user_role_assignment a
         WHERE a.user_id = u.user_id AND a.role_id = picked.role_id AND a.institute_id = $1
           AND a.is_active AND a.revoked_at IS NULL
           AND a.department_id IS NOT DISTINCT FROM $4 AND a.work_centre_id IS NOT DISTINCT FROM $5
       )
     RETURNING assignment_id AS id`,
    [institute, roleCode, userId, departmentId, workCentreId],
  );
  if (!rows[0]) throw httpError(400, "invalid_reference");
  await recordAudit({
    entity: "user_role_assignment",
    entityId: rows[0].id,
    action: "assign",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { userId, roleCode, scope, departmentId, workCentreId },
  });
  res.status(201).json({ data: rows[0] });
});

admin.delete("/admin/users/:id/assignments/:assignmentId", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const userId = idParam(req.params.id);
  const assignmentId = idParam(req.params.assignmentId);
  const current = await pool.query(
    `UPDATE core.user_role_assignment a
     SET is_active = false, revoked_at = now(), revoke_reason = 'Removed by administrator', updated_at = now()
     FROM core.role r
     WHERE a.assignment_id = $1 AND a.user_id = $2 AND a.institute_id = $3 AND a.role_id = r.role_id AND a.is_active
     RETURNING r.role_code`,
    [assignmentId, userId, institute],
  );
  if (!current.rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "user_role_assignment",
    entityId: assignmentId,
    action: "revoke",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { userId, roleCode: current.rows[0].role_code },
  });
  res.json({ ok: true });
});

admin.get("/admin/matrix", requireKeeper(), async (req, res) => {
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
            CASE WHEN s.tat_hours IS NULL THEN NULL ELSE GREATEST(1, round(s.tat_hours / 24.0))::int END AS "targetDays"
     FROM wf.workflow_stage s
     JOIN wf.workflow_definition w ON w.workflow_id = s.workflow_id AND w.institute_id = s.institute_id
     LEFT JOIN core.role r ON r.role_id = s.approver_role_id
     WHERE s.institute_id = $1 AND w.status = 'ACTIVE'
     ORDER BY w.workflow_code, s.seq_no`,
    [institute],
  );
  res.json({ data: rows });
});

admin.post("/admin/matrix", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const projectCategory = req.body?.projectCategory;
  const appliesTo = req.body?.appliesTo === "report" ? "report" : "proposal";
  const stageCode = cleanCode(req.body?.stageCode);
  const stageName = cleanName(req.body?.stageName);
  const stageOrder = Number(req.body?.stageOrder);
  const assigneeRoleCode = cleanCode(req.body?.assigneeRoleCode);
  const targetDays = Number(req.body?.targetDays || 5);
  const code = workflowCode(projectCategory, appliesTo);
  if (!code) throw httpError(400, "no_workflow");
  if (!Number.isInteger(stageOrder) || stageOrder < 1) throw httpError(400, "invalid_stage_order");
  if (!Number.isInteger(targetDays) || targetDays < 1) throw httpError(400, "invalid_target_days");

  const { rows } = await pool.query(
    `INSERT INTO wf.workflow_stage (institute_id, workflow_id, stage_code, stage_name, seq_no, approver_role_id, tat_hours)
     SELECT $1, w.workflow_id, $3, $4, $5, picked.role_id, $7
     FROM wf.workflow_definition w
     JOIN LATERAL (
       SELECT r.role_id
       FROM core.role r
       WHERE r.role_code = $6 AND r.is_active
         AND (r.institute_id = $1 OR (r.institute_id IS NULL AND NOT EXISTS (
           SELECT 1 FROM core.role own WHERE own.role_code = r.role_code AND own.institute_id = $1 AND own.is_active
         )))
       ORDER BY r.institute_id NULLS LAST
       LIMIT 1
     ) picked ON true
     WHERE w.institute_id = $1 AND w.workflow_code = $2 AND w.status = 'ACTIVE'
     RETURNING stage_id AS id, stage_code AS "stageCode", stage_name AS "stageName", seq_no AS "stageOrder"`,
    [institute, code, stageCode, stageName, stageOrder, assigneeRoleCode, targetDays * 24],
  );
  if (!rows[0]) throw httpError(400, "invalid_reference");
  await recordAudit({
    entity: "workflow_stage",
    entityId: rows[0].id,
    action: "create",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { ...rows[0], projectCategory, appliesTo, assigneeRoleCode, targetDays },
  });
  res.status(201).json({
    data: { ...rows[0], projectCategory, appliesTo, assigneeRoleCode, active: true, targetDays },
  });
});

admin.patch("/admin/matrix/:id", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const id = idParam(req.params.id);
  const stageName = req.body?.stageName == null ? null : cleanName(req.body.stageName);
  const stageOrder = req.body?.stageOrder == null ? null : Number(req.body.stageOrder);
  const assigneeRoleCode = req.body?.assigneeRoleCode == null ? null : cleanCode(req.body.assigneeRoleCode);
  const active = typeof req.body?.active === "boolean" ? req.body.active : null;
  const targetDays = req.body?.targetDays == null ? null : Number(req.body.targetDays);
  if (stageOrder != null && (!Number.isInteger(stageOrder) || stageOrder < 1)) throw httpError(400, "invalid_stage_order");
  if (targetDays != null && (!Number.isInteger(targetDays) || targetDays < 1)) throw httpError(400, "invalid_target_days");
  if (stageName == null && stageOrder == null && assigneeRoleCode == null && active == null && targetDays == null) {
    throw httpError(400, "no_changes");
  }
  const { rows } = await pool.query(
    `UPDATE wf.workflow_stage s
     SET stage_name = COALESCE($3, s.stage_name),
         seq_no = COALESCE($4, s.seq_no),
         approver_role_id = COALESCE(picked.role_id, s.approver_role_id),
         is_active = COALESCE($6, s.is_active),
         tat_hours = COALESCE($7, s.tat_hours)
     FROM wf.workflow_definition w
     LEFT JOIN LATERAL (
       SELECT r.role_id
       FROM core.role r
       WHERE r.role_code = $5 AND r.is_active
         AND (r.institute_id = $2 OR (r.institute_id IS NULL AND NOT EXISTS (
           SELECT 1 FROM core.role own WHERE own.role_code = r.role_code AND own.institute_id = $2 AND own.is_active
         )))
       ORDER BY r.institute_id NULLS LAST
       LIMIT 1
     ) picked ON $5::text IS NOT NULL
     WHERE s.stage_id = $1 AND s.institute_id = $2 AND w.workflow_id = s.workflow_id
     RETURNING s.stage_id AS id, s.stage_code AS "stageCode", s.stage_name AS "stageName",
               s.seq_no AS "stageOrder", s.is_active AS active`,
    [id, institute, stageName, stageOrder, assigneeRoleCode, active, targetDays == null ? null : targetDays * 24],
  );
  if (!rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "workflow_stage",
    entityId: id,
    action: "update",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { ...rows[0], targetDays },
  });
  res.json({ data: { ...rows[0], targetDays } });
});

admin.get("/admin/audit", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const { limit, offset } = page(req);
  const { rows } = await pool.query(
    `SELECT a.audit_id AS id, a.entity_type AS entity, a.entity_id AS "entityId", a.action,
            a.actor_user_id AS "actorId", u.full_name AS "actorName", a.new_values AS payload, a.occurred_at AS "createdAt"
     FROM audit.audit_log a
     LEFT JOIN core.user_account u ON u.user_id = a.actor_user_id
     WHERE a.institute_id = $1 OR a.institute_id IS NULL
     ORDER BY a.occurred_at DESC
     LIMIT $2 OFFSET $3`,
    [institute, limit, offset],
  );
  const total = await pool.query(
    "SELECT count(*)::int AS total FROM audit.audit_log WHERE institute_id = $1 OR institute_id IS NULL",
    [institute],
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

admin.get("/admin/form-fields", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT field_id AS id, name, label, required, field_type AS type
     FROM master.form_field
     WHERE institute_id = $1
     ORDER BY position, name`,
    [institute],
  );
  res.json({ data: rows });
});

admin.get("/admin/delegations", requireKeeper(), async (req, res) => {
  const institute = instituteId(req);
  const { rows } = await pool.query(
    `SELECT a.assignment_id AS id, uf.full_name AS "fromName", ut.full_name AS "toName",
            r.role_name AS role, a.valid_to AS until, a.delegation_reason AS reason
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
  const until = String(req.body?.until || "");
  const reason = cleanName(req.body?.reason);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) throw httpError(400, "invalid_window");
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
           AND x.is_active AND x.revoked_at IS NULL
           AND x.department_id IS NOT DISTINCT FROM a.department_id
           AND x.work_centre_id IS NOT DISTINCT FROM a.work_centre_id
       )
     RETURNING assignment_id AS id`,
    [fromAssignmentId, toUserId, until, reason, req.session.user.id, institute],
  );
  if (!rows[0]) throw httpError(400, "invalid_reference");
  await recordAudit({
    entity: "user_role_assignment",
    entityId: rows[0].id,
    action: "delegate",
    actorId: req.session.user.id,
    instituteId: institute,
    payload: { fromAssignmentId, toUserId, until, reason },
  });
  res.status(201).json({ data: rows[0] });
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

export default admin;

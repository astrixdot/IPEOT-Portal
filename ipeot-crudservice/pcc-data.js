// What the PCC pages share: one reading of every proposal and project, so each page counts them the same way.
import { pool } from "./db.js";
import { httpError } from "./http.js";

export const fail = (status, code, detail) => Object.assign(httpError(status, code), { detail });

/** The one place that says where a proposal stands. `p`, `ws` and `tac` are the joins in REGISTER. */
/** A proposal submitted before its workflow was started (an import, say) waits at the PCC, unless its AWP cycle has closed:
 * then the TAC has decided the year's list and the proposal was not taken into it. */
/** Past the PCC and still on the approval route, wherever the matrix sent it. */
export const WITH_DEPARTMENTS = `(p.status = 'IN_REVIEW' AND ws.stage_code NOT IN ('SUBMITTED','PCC_ROUTE','APPROVED'))`;

export const AT_PCC = `((ws.stage_code = 'PCC_ROUTE' AND p.status IN ('SUBMITTED', 'IN_REVIEW')) OR (p.status = 'SUBMITTED' AND p.workflow_instance_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM pragati.awp_cycle closed WHERE closed.cycle_id = p.cycle_id AND closed.status = 'CLOSED')))`;

export const POSITION = `CASE
  WHEN p.status = 'REJECTED' THEN 'REJECTED'
  WHEN p.status = 'RETURNED' THEN 'RETURNED'
  WHEN p.status = 'APPROVED' THEN 'APPROVED'
  WHEN tac.meeting_id IS NOT NULL THEN 'TAC'
  WHEN ws.stage_code = 'PCC_ROUTE' THEN 'PCC'
  WHEN p.status = 'SUBMITTED' AND p.workflow_instance_id IS NULL AND cy.status = 'CLOSED' THEN 'NOT_TAKEN'
  WHEN p.status = 'SUBMITTED' AND p.workflow_instance_id IS NULL THEN 'PCC'
  WHEN ws.stage_code = 'HOD_ENDORSE' THEN 'HOD'
  WHEN ws.stage_code = 'IC_REVIEW' THEN 'IC'
  WHEN ws.stage_code = 'AUTHORISATION' THEN 'AUTHORISATION'
  ELSE 'REVIEW' END`;

const REGISTER = `
SELECT p.proposal_id::int AS id, p.proposal_no AS no, pv.title, ${POSITION} AS position,
       w.work_centre_name AS centre, d.department_code AS "deptCode", split_part(d.department_name, ':', 1) AS dept, d.department_name AS department,
       pt.type_name AS type, fc.category_code AS "categoryCode", fc.category_name AS category, fy.fy_label AS year, cy.cycle_id::int AS "cycleId",
       p.first_submitted_at AS "submittedAt", p.decided_at AS "decidedAt",
       t.task_id::int AS "taskId", t.arrived_at AS "arrivedAt",
       COALESCE(t.due_at, t.arrived_at + make_interval(hours => ws.tat_hours)) AS "dueAt", t.escalation_level AS escalations, t.reminder_sent_at AS "remindedAt"
FROM pragati.proposal p
LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
LEFT JOIN master.work_centre w ON w.work_centre_id = p.work_centre_id
LEFT JOIN master.department d ON d.department_id = p.department_id
LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
LEFT JOIN master.financial_year fy ON fy.fy_id = cy.fy_id
LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
LEFT JOIN LATERAL (SELECT * FROM wf.workflow_task x WHERE x.instance_id = wi.instance_id AND x.status = 'PENDING' ORDER BY x.arrived_at DESC LIMIT 1) t ON p.status IN ('SUBMITTED', 'IN_REVIEW')
LEFT JOIN LATERAL (
  SELECT m.meeting_id FROM pragati.tac_agenda_item i JOIN pragati.tac_meeting m ON m.meeting_id = i.meeting_id
  WHERE i.proposal_id = p.proposal_id AND m.status <> 'COMPLETED' LIMIT 1) tac ON true
WHERE p.institute_id = $1 AND p.status <> 'DRAFT'
ORDER BY p.first_submitted_at DESC NULLS LAST, p.proposal_id DESC`;

export const register = async (institute) => (await pool.query(REGISTER, [institute])).rows;

export async function notify(institute, userIds, { event, subject, body, entityType = null, entityId = null, from, type = "Update" }) {
  const ids = [...new Set(userIds.filter(Boolean).map(Number))];
  if (!ids.length) return 0;
  await pool.query(
    `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type, from_label)
     SELECT $1, u, $3, 'IN_APP', $4, $5, $6, $7, 'UNREAD', $9, $8 FROM unnest($2::bigint[]) AS u`,
    [institute, ids, event, subject, body, entityType, entityId, from, type],
  );
  return ids.length;
}

/** Active holders of a role, narrowed to the department or work centre when the role is held there. */
export async function holders(institute, roleCode, { departmentId = null, workCentreId = null } = {}) {
  const { rows } = await pool.query(
    `SELECT DISTINCT a.user_id FROM core.user_role_assignment a JOIN core.role r ON r.role_id = a.role_id
     WHERE a.institute_id = $1 AND r.role_code = $2 AND a.is_active AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
       AND (a.department_id IS NULL OR a.department_id = $3) AND (a.work_centre_id IS NULL OR a.work_centre_id = $4)`,
    [institute, roleCode, departmentId, workCentreId],
  );
  return rows.map((row) => row.user_id);
}

/** Hours at each stage: how often it was visited, how long it took, what waits there now. */
export async function turnaround(institute) {
  const { rows } = await pool.query(
    `SELECT s.stage_code AS code, min(s.stage_name) AS stage, min(s.seq_no)::int AS seq, max(s.tat_hours)::float AS target,
            count(*)::int AS visits, count(DISTINCT t.instance_id)::int AS proposals,
            count(*) FILTER (WHERE t.status = 'PENDING')::int AS pending,
            round(avg(EXTRACT(EPOCH FROM (t.completed_at - t.arrived_at)) / 3600) FILTER (WHERE t.completed_at IS NOT NULL)::numeric, 1)::float AS average,
            round(max(EXTRACT(EPOCH FROM (COALESCE(t.completed_at, now()) - t.arrived_at)) / 3600)::numeric, 1)::float AS longest,
            count(*) FILTER (WHERE COALESCE(t.completed_at, now()) > COALESCE(t.due_at, t.arrived_at + make_interval(hours => s.tat_hours)))::int AS late
     FROM wf.workflow_task t JOIN wf.workflow_stage s ON s.stage_id = t.stage_id
     WHERE t.institute_id = $1 AND t.status IN ('PENDING', 'COMPLETED') GROUP BY s.stage_code ORDER BY min(s.seq_no)`,
    [institute],
  );
  return rows.map((row, index) => ({ id: index + 1, ...row }));
}

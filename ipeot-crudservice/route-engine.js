// IPEOT proposal routing, read from the approval matrix (wf.workflow_stage).
//
// The matrix kept on Master data → Approval route decides, for each category:
//   - which stages a proposal passes and in what order (seq_no, is_active),
//   - who acts at each stage (approver_role_id),
//   - the time allowed (tat_hours), which sets the task's due date.
// A change to the matrix applies to the next move a proposal makes. Proposals already
// waiting at a stage stay there until someone acts.
//
// Every route enters at PCC routing: the PCC receives every proposal (BRD 4.6).

export const ENTRY_STAGE = "PCC_ROUTE";

const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

/** Active stages of a workflow in order, with the code of the role that acts. */
export async function routeOf(c, workflowId) {
  const rows = await c.query(
    `SELECT s.stage_id, s.stage_code, s.stage_name, s.seq_no, s.stage_type, s.approver_role_id, r.role_code,
            s.tat_hours, s.is_final_authority
       FROM wf.workflow_stage s
       LEFT JOIN core.role r ON r.role_id = s.approver_role_id
      WHERE s.workflow_id = $1 AND s.is_active
      ORDER BY s.seq_no, s.stage_id`,
    [workflowId],
  );
  return rows.rows;
}

export async function workflowByCode(c, instituteId, workflowCode) {
  const wf = await c.query(`SELECT workflow_id FROM wf.workflow_definition WHERE institute_id = $1 AND workflow_code = $2 LIMIT 1`, [instituteId, workflowCode]);
  if (!wf.rows[0]) throw fail(500, `Workflow ${workflowCode} is not configured`, "no_workflow");
  return wf.rows[0].workflow_id;
}

/** The stage a new or resubmitted proposal waits at: PCC routing. */
export async function entryStage(c, workflowId) {
  const stage = (await routeOf(c, workflowId)).find((row) => row.stage_code === ENTRY_STAGE);
  if (!stage) throw fail(500, "PCC routing is missing or switched off in this approval route", "no_entry_stage");
  return stage;
}

/**
 * The stage after `fromCode` on the route: the next active stage that someone acts at.
 * A stage with nobody to act (the closing "Approved" marker) ends the route, so it is not returned.
 * `canAct(stage)` can pass over a stage whose role nobody holds for this proposal (a department
 * with an HOD but no I/C); the stages passed over are returned so the move can say so.
 */
export async function nextStage(c, workflowId, fromCode, canAct = async () => true) {
  const route = await routeOf(c, workflowId);
  const at = route.findIndex((row) => row.stage_code === fromCode);
  if (at < 0) throw fail(409, "This stage is no longer on the approval route", "stage_off_route");
  const skipped = [];
  for (const row of route.slice(at + 1)) {
    if (!row.approver_role_id) continue;
    if (await canAct(row)) return Object.assign(row, { skipped });
    skipped.push(row.stage_name);
  }
  if (skipped.length) throw fail(400, `Nobody holds the role for ${skipped.join(", ")} in this department, and no later stage is left on the route.`, "route_no_holder");
  throw fail(400, "The approval route has no stage after this one. Add one on Master data → Approval route.", "route_ends");
}

/**
 * Moves an instance to `stage`: closes the open task, opens one for the stage's role with
 * its due date from the matrix, and logs the move.
 */
export async function moveTo(c, { instituteId, instanceId, fromStageId, stage, userId, actionCode, remarks, workflowId = null, versionId = null }) {
  await c.query(
    `UPDATE wf.workflow_task SET status = 'COMPLETED', action_code = $2, remarks = $3, acted_by = $4, completed_at = now(),
            elapsed_hours = round(extract(epoch FROM now() - arrived_at) / 3600.0, 2)
      WHERE instance_id = $1 AND status = 'PENDING'`,
    [instanceId, actionCode, remarks || null, userId],
  );
  await c.query(
    `UPDATE wf.workflow_instance SET current_stage_id = $1, workflow_id = COALESCE($3, workflow_id), status = 'RUNNING' WHERE instance_id = $2`,
    [stage.stage_id, instanceId, workflowId],
  );
  await openTask(c, { instituteId, instanceId, stage, versionId });
  await c.query(
    `INSERT INTO wf.workflow_event_log (institute_id, instance_id, from_stage_id, to_stage_id, action_code, performed_by, remarks)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [instituteId, instanceId, fromStageId ?? null, stage.stage_id, actionCode, userId, remarks || null],
  );
}

/** A pending task for the stage's role, due after the stage's time allowed (if set). */
export async function openTask(c, { instituteId, instanceId, stage, versionId = null }) {
  const visit = await c.query(`SELECT count(*)::int + 1 AS n FROM wf.workflow_task WHERE instance_id = $1 AND stage_id = $2`, [instanceId, stage.stage_id]);
  await c.query(
    `INSERT INTO wf.workflow_task (institute_id, instance_id, stage_id, visit_no, assigned_role_id, status, entity_version_id, due_at)
     VALUES ($1,$2,$3,$4,$5,'PENDING',$6, CASE WHEN $7::int IS NULL THEN NULL ELSE now() + make_interval(hours => $7::int) END)`,
    [instituteId, instanceId, stage.stage_id, visit.rows[0].n, stage.approver_role_id, versionId, stage.tat_hours ?? null],
  );
}

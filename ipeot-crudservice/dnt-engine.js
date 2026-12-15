import { saveProposalSections } from "./proposal-sections.js";
import { SYSTEM_ACTIONS, actionPermission, agreeAction, changeRoute } from "./dnt-rules.js";

function fail(status, code, details) {
  return Object.assign(new Error(code), { status, code, details });
}

const REVIEW_WORKFLOWS = {
  REQUEST_CIS: ["CIS", "PRELIM", "CIS_PRELIM", "DNT_CIS_PRELIM"],
  REQUEST_CISO: ["CISO", "PRELIM", "CISO_PRELIM", "DNT_CISO_PRELIM"],
  REQUEST_CIS_DETAILED: ["CIS", "DETAILED", "CIS_DETAILED", "DNT_CIS_DETAILED"],
  REQUEST_CISO_DETAILED: ["CISO", "DETAILED", "CISO_DETAILED", "DNT_CISO_DETAILED"],
};

const REVIEW_RESULT = {
  COMPLETE: "CLEARED",
  NOT_REQUIRED: "NOT_REQUIRED",
  CLEAR: "CLEARED",
  CLEAR_WITH_CONDITIONS: "CLEARED_WITH_CONDITIONS",
  BLOCK: "BLOCKED",
};

async function receipt(client, instituteId, key) {
  const { rows } = await client.query(
    `SELECT action_code, instance_id, response FROM wf.action_receipt WHERE institute_id = $1 AND idempotency_key = $2`,
    [instituteId, key],
  );
  return rows[0] || null;
}

function replay(stored, ctx) {
  if (!stored) throw fail(409, "idempotency_key_reused");
  if (stored.action_code !== ctx.actionCode || String(stored.instance_id) !== String(ctx.instanceId)) {
    throw fail(409, "idempotency_key_reused");
  }
  return stored.response;
}

async function lockInstance(client, instanceId) {
  const { rows } = await client.query(
    `SELECT wi.instance_id, wi.institute_id, wi.workflow_id, wi.entity_type, wi.entity_id,
            wi.current_stage_id, wi.parent_instance_id, wi.branch_code, wi.status AS instance_status,
            wd.workflow_code, wd.routing_mode,
            st.stage_code, st.stage_type, st.assignee_rule, st.approver_role_id,
            role.role_code, role.role_scope
     FROM wf.workflow_instance wi
     JOIN wf.workflow_definition wd ON wd.workflow_id = wi.workflow_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     LEFT JOIN core.role role ON role.role_id = st.approver_role_id
     WHERE wi.instance_id = $1
     FOR UPDATE OF wi`,
    [instanceId],
  );
  if (!rows[0]) throw fail(404, "instance_not_found");
  return rows[0];
}

async function loadProposal(client, row) {
  if (row.entity_type === "PROPOSAL") {
    const { rows } = await client.query(
      `SELECT proposal_id, proposal_no, acknowledgement_no, status, current_version_id, department_id,
              work_centre_id, submitted_by, workflow_instance_id
       FROM pragati.proposal WHERE proposal_id = $1`,
      [row.entity_id],
    );
    return rows[0] || null;
  }
  if (row.entity_type === "INITIATIVE_REVIEW") {
    const { rows } = await client.query(
      `SELECT p.proposal_id, p.proposal_no, p.acknowledgement_no, p.status, p.current_version_id,
              p.department_id, p.work_centre_id, p.submitted_by, p.workflow_instance_id
       FROM pragati.initiative_review r
       JOIN pragati.proposal p ON p.institute_id = r.institute_id AND p.proposal_id = r.proposal_id
       WHERE r.review_id = $1`,
      [row.entity_id],
    );
    return rows[0] || null;
  }
  const { rows } = await client.query(
    `SELECT p.proposal_id, p.proposal_no, p.acknowledgement_no, p.status, p.current_version_id,
            p.department_id, p.work_centre_id, p.submitted_by, p.workflow_instance_id,
            c.change_request_id, c.route, c.from_plan_id, c.proposed_plan_id
     FROM pragati.schedule_change_request c
     JOIN pragati.proposal p ON p.institute_id = c.institute_id AND p.proposal_id = c.proposal_id
     WHERE c.change_request_id = $1`,
    [row.entity_id],
  );
  return rows[0] || null;
}

async function assertActor(client, row, userId, proposal) {
  if (!row.stage_code) return;
  if (row.assignee_rule === "SYSTEM") throw fail(403, "system_action");
  if (row.assignee_rule !== "ROLE" || !row.role_code) throw fail(403, "actor_not_allowed");
  await client.query(`SELECT set_config('app.user_id', $1, true)`, [String(userId)]);
  const departmentId = row.role_code === "VERTICAL_HEAD" || row.role_code === "VERTICAL_MEMBER" ? proposal?.department_id || null : null;
  const allowed = await client.query(`SELECT core.user_has_role($1, $2) AS ok`, [row.role_code, departmentId]);
  if (!allowed.rows[0]?.ok) throw fail(403, "actor_not_allowed");
  if (row.entity_type === "INITIATIVE_REVIEW") {
    const review = await client.query(
      `SELECT assigned_to_user_id FROM pragati.initiative_review WHERE review_id = $1`,
      [row.entity_id],
    );
    if (!review.rows[0]?.assigned_to_user_id) throw fail(409, "claim_required");
    if (String(review.rows[0].assigned_to_user_id) !== String(userId)) throw fail(403, "assignee_required");
  }
  if (row.role_scope === "WORK_CENTRE") {
    const centre = await client.query(
      `SELECT EXISTS (
         SELECT 1 FROM core.user_role_assignment a
         JOIN core.role r ON r.role_id = a.role_id
         WHERE a.user_id = $1 AND a.institute_id = $2 AND a.work_centre_id = $3
           AND r.role_code = $4 AND a.is_active AND a.revoked_at IS NULL
           AND (r.institute_id = a.institute_id OR r.institute_id IS NULL)
       ) AS ok`,
      [userId, row.institute_id, proposal?.work_centre_id || null, row.role_code],
    );
    if (!centre.rows[0]?.ok) throw fail(403, "actor_not_allowed");
  }
}

async function openReviews(client, proposalId, phase) {
  const { rows } = await client.query(
    `SELECT review_type, status FROM pragati.initiative_review
     WHERE proposal_id = $1 AND phase = $2 AND status IN ('REQUESTED', 'IN_PROGRESS')
     ORDER BY review_type`,
    [proposalId, phase],
  );
  return rows;
}

async function prepare(client, ctx, row, proposal) {
  const action = ctx.actionCode;
  if (action === "SEND_TO_DGC") {
    const plan = await client.query(
      `SELECT p.plan_id
       FROM pragati.initiative_plan p
       WHERE p.proposal_id = $1 AND p.baseline_no = 0 AND p.status = 'INDICATIVE'
         AND EXISTS (SELECT 1 FROM pragati.plan_milestone m WHERE m.plan_id = p.plan_id)`,
      [proposal.proposal_id],
    );
    if (!plan.rows[0]) throw fail(409, "indicative_plan_required");
  }
  if (action === "PASS" || action === "PROCEED" || action === "SEND_TO_DGC") {
    const open = await openReviews(client, proposal.proposal_id, "PRELIM");
    if (open.length && action !== "SEND_TO_DGC") throw fail(409, "gate_blocked", { reviews: open });
    if (open.length && action === "SEND_TO_DGC") throw fail(409, "gate_blocked", { reviews: open });
  }
  if (action === "COMPLETE" && row.stage_code === "DEPLOYMENT") {
    const reviews = await client.query(
      `SELECT review_type, status FROM pragati.initiative_review
       WHERE proposal_id = $1 AND phase = 'DETAILED'
         AND status IS DISTINCT FROM 'CLEARED' AND status IS DISTINCT FROM 'CLEARED_WITH_CONDITIONS'`,
      [proposal.proposal_id],
    );
    const gates = await client.query(
      `SELECT m.milestone_code
       FROM pragati.plan_milestone m
       JOIN pragati.initiative_plan p ON p.plan_id = m.plan_id AND p.institute_id = m.institute_id
       WHERE p.proposal_id = $1 AND p.status = 'AGREED' AND m.is_deployment_gate
         AND m.status IS DISTINCT FROM 'COMPLETED'`,
      [proposal.proposal_id],
    );
    if (reviews.rows.length || gates.rows.length) {
      throw fail(409, "deployment_blocked", { reviews: reviews.rows, milestones: gates.rows });
    }
  }
  if (action === "SUBMIT" && row.workflow_code === "DNT_INITIATIVE" && !proposal.proposal_no) {
    const period = await client.query(`SELECT core.current_period_key($1) AS period_key`, [row.institute_id]);
    const proposalNo = await client.query(`SELECT core.next_document_no($1, 'DI', $2) AS proposal_no`, [row.institute_id, period.rows[0].period_key]);
    const acknowledgementNo = await client.query(`SELECT core.next_document_no($1, 'ACK', $2) AS acknowledgement_no`, [row.institute_id, period.rows[0].period_key]);
    const numbers = { rows: [{ proposal_no: proposalNo.rows[0].proposal_no, acknowledgement_no: acknowledgementNo.rows[0].acknowledgement_no }] };
    await client.query(
      `UPDATE pragati.proposal
       SET proposal_no = $2, acknowledgement_no = $3, first_submitted_at = COALESCE(first_submitted_at, now()),
           last_submitted_at = now(), updated_at = now(), updated_by = $4
       WHERE proposal_id = $1`,
      [proposal.proposal_id, numbers.rows[0].proposal_no, numbers.rows[0].acknowledgement_no, ctx.userId],
    );
    proposal.proposal_no = numbers.rows[0].proposal_no;
    proposal.acknowledgement_no = numbers.rows[0].acknowledgement_no;
  }
  if (action === "ASSIGN") {
    if (!ctx.payload?.departmentId) throw fail(400, "department_required");
    const department = await client.query(
      `UPDATE pragati.proposal p
       SET department_id = d.department_id, updated_at = now(), updated_by = $3
       FROM master.department d
       WHERE p.proposal_id = $1 AND d.department_id = $2 AND d.institute_id = p.institute_id
         AND d.department_kind = 'VERTICAL'
       RETURNING p.department_id`,
      [proposal.proposal_id, ctx.payload.departmentId, ctx.userId],
    );
    if (!department.rows[0]) throw fail(400, "vertical_required");
    proposal.department_id = department.rows[0].department_id;
    const ownerName = String(ctx.payload?.projectOwner?.name || "").trim();
    if (ownerName) {
      await client.query(`DELETE FROM pragati.proposal_officer WHERE proposal_id = $1 AND officer_level = 'PROJECT_OWNER'`, [proposal.proposal_id]);
      await client.query(
        `INSERT INTO pragati.proposal_officer (institute_id, proposal_id, officer_level, is_primary, name)
         VALUES ($1, $2, 'PROJECT_OWNER', false, $3)`,
        [ctx.instituteId, proposal.proposal_id, ownerName],
      );
    }
  }
  if (REVIEW_WORKFLOWS[action]) await requestReview(client, ctx, row, proposal, REVIEW_WORKFLOWS[action]);
  if (REVIEW_RESULT[action] && row.entity_type === "INITIATIVE_REVIEW") {
    await client.query(
      `UPDATE pragati.initiative_review
       SET status = $2, findings = COALESCE($3, findings), conditions = COALESCE($4, conditions),
           completed_by = $5, completed_at = now(), updated_at = now(), updated_by = $5
       WHERE review_id = $1`,
      [row.entity_id, REVIEW_RESULT[action], ctx.payload?.findings || null, ctx.payload?.conditions || null, ctx.userId],
    );
  }
  if (action === "CLEAR" && row.workflow_code === "DNT_INITIATIVE") await copyBaseline(client, ctx, proposal);
  if (action === "AGREE" && row.workflow_code === "DNT_INITIATIVE") {
    const agreed = await client.query(
      `UPDATE pragati.initiative_plan
       SET status = 'AGREED', wc_agreed_by = $2, wc_agreed_at = now(), updated_at = now(), updated_by = $2
       WHERE proposal_id = $1 AND baseline_no = 1 AND status = 'DRAFT'
       RETURNING plan_id`,
      [proposal.proposal_id, ctx.userId],
    );
    if (!agreed.rows[0]) throw fail(409, "baseline_not_draft");
  }
  if (action === "CLARIFY") {
    await client.query(
      `INSERT INTO pragati.proposal_clarification (institute_id, proposal_id, version_id, raised_by, question, status)
       VALUES ($1, $2, $3, $4, $5, 'OPEN')`,
      [row.institute_id, proposal.proposal_id, proposal.current_version_id, ctx.userId, ctx.remarks],
    );
  }
}

async function requestReview(client, ctx, row, proposal, spec) {
  const [reviewType, phase, branchCode, workflowCode] = spec;
  const existing = await client.query(
    `SELECT review_id FROM pragati.initiative_review
     WHERE proposal_id = $1 AND review_type = $2 AND phase = $3 AND status IN ('REQUESTED', 'IN_PROGRESS')`,
    [proposal.proposal_id, reviewType, phase],
  );
  if (existing.rows[0]) throw fail(409, "review_already_open");
  const officialRole = reviewType === "CIS" ? "CIS_OFFICIAL" : "CISO_OFFICIAL";
  if (ctx.payload?.assigneeUserId) {
    const official = await client.query(
      `SELECT 1
       FROM core.user_role_assignment a
       JOIN core.role r ON r.role_id = a.role_id
       WHERE a.user_id = $1 AND a.institute_id = $2 AND a.is_active AND a.revoked_at IS NULL
         AND r.role_code = $3 AND (r.institute_id = a.institute_id OR r.institute_id IS NULL)`,
      [ctx.payload.assigneeUserId, row.institute_id, officialRole],
    );
    if (!official.rows[0]) throw fail(400, "assignee_invalid");
  }
  const review = await client.query(
    `INSERT INTO pragati.initiative_review (
       institute_id, proposal_id, review_type, phase, status, requested_by, requested_at, assigned_to_user_id, created_by
     ) VALUES ($1, $2, $3, $4, 'REQUESTED', $5, now(), $6, $5)
     RETURNING review_id`,
    [row.institute_id, proposal.proposal_id, reviewType, phase, ctx.userId, ctx.payload?.assigneeUserId || null],
  );
  const definition = await client.query(
    `SELECT workflow_id FROM wf.workflow_definition
     WHERE institute_id = $1 AND workflow_code = $2 AND status = 'ACTIVE'`,
    [row.institute_id, workflowCode],
  );
  const child = await client.query(
    `INSERT INTO wf.workflow_instance (
       institute_id, workflow_id, entity_type, entity_id, status, started_by, parent_instance_id, branch_code
     ) VALUES ($1, $2, 'INITIATIVE_REVIEW', $3, 'RUNNING', $4, $5, $6)
     RETURNING instance_id`,
    [row.institute_id, definition.rows[0].workflow_id, review.rows[0].review_id, ctx.userId, proposal.workflow_instance_id, branchCode],
  );
  await client.query(
    `UPDATE pragati.initiative_review SET workflow_instance_id = $2 WHERE review_id = $1`,
    [review.rows[0].review_id, child.rows[0].instance_id],
  );
  await move(client, {
    instituteId: row.institute_id,
    userId: ctx.userId,
    instanceId: child.rows[0].instance_id,
    actionCode: "OPEN",
    system: true,
  });
}

async function copyBaseline(client, ctx, proposal) {
  const source = await client.query(
    `SELECT plan_id, planned_start, planned_end FROM pragati.initiative_plan
     WHERE proposal_id = $1 AND baseline_no = 0 AND status = 'INDICATIVE'
     ORDER BY revision_no DESC LIMIT 1`,
    [proposal.proposal_id],
  );
  if (!source.rows[0]) throw fail(409, "indicative_plan_required");
  const copy = await client.query(
    `INSERT INTO pragati.initiative_plan (
       institute_id, proposal_id, baseline_no, status, planned_start, planned_end, drafted_by, dgc_decision_id, created_by
     )
     SELECT institute_id, proposal_id, 1, 'DRAFT', planned_start, planned_end, $2, $3, $2
     FROM pragati.initiative_plan WHERE plan_id = $1
     RETURNING plan_id`,
    [source.rows[0].plan_id, ctx.userId, ctx.payload?.decisionId || null],
  );
  await client.query(
    `INSERT INTO pragati.plan_milestone (
       institute_id, plan_id, seq_no, milestone_code, milestone_name, owner_entity, owner_user_id,
       planned_start, planned_end, status, is_deployment_gate, remarks
     )
     SELECT institute_id, $2, seq_no, milestone_code, milestone_name, owner_entity, owner_user_id,
            planned_start, planned_end, status, is_deployment_gate, remarks
     FROM pragati.plan_milestone WHERE plan_id = $1`,
    [source.rows[0].plan_id, copy.rows[0].plan_id],
  );
}

async function supersede(client, proposal, userId) {
  await client.query(
    `UPDATE pragati.initiative_plan previous
     SET status = 'SUPERSEDED', superseded_by_plan_id = proposed.plan_id, updated_at = now(), updated_by = $2
     FROM pragati.initiative_plan proposed
     WHERE previous.plan_id = $1 AND proposed.plan_id = $3`,
    [proposal.from_plan_id, userId, proposal.proposed_plan_id],
  );
  await client.query(
    `UPDATE pragati.initiative_plan SET status = 'AGREED', updated_at = now(), updated_by = $2 WHERE plan_id = $1`,
    [proposal.proposed_plan_id, userId],
  );
  await client.query(
    `UPDATE pragati.schedule_change_request
     SET status = 'APPROVED', decided_by = $2, decided_at = now()
     WHERE change_request_id = $1`,
    [proposal.change_request_id, userId],
  );
}

async function newVersion(client, proposal, userId) {
  const created = await client.query(
    `INSERT INTO pragati.proposal_version (
       institute_id, proposal_id, version_no, title, problem_statement, scope_of_work, expected_deliverables,
       background_reasons, envisaged_benefit, urgency_justification, required_by_date, samples_to_send,
       sample_description, installation_text, change_reason, created_by
     )
     SELECT institute_id, proposal_id, version_no + 1, title, problem_statement, scope_of_work, expected_deliverables,
            background_reasons, envisaged_benefit, urgency_justification, required_by_date, samples_to_send,
            sample_description, installation_text, 'Resubmitted', $2
     FROM pragati.proposal_version WHERE version_id = $1
     RETURNING version_id`,
    [proposal.current_version_id, userId],
  );
  await client.query(
    `INSERT INTO pragati.proposal_section (institute_id, proposal_id, version_id, section_id, data, user_id)
     SELECT institute_id, proposal_id, $2, section_id, data, $3
     FROM pragati.proposal_section WHERE version_id = $1`,
    [proposal.current_version_id, created.rows[0].version_id, userId],
  );
  await client.query(
    `UPDATE pragati.proposal SET current_version_id = $2, updated_at = now(), updated_by = $3 WHERE proposal_id = $1`,
    [proposal.proposal_id, created.rows[0].version_id, userId],
  );
  return created.rows[0].version_id;
}

function nextStatus(action, outcome, stageCode) {
  if (outcome === "WITHDRAWN") return "WITHDRAWN";
  if (outcome === "REJECTED") return "REJECTED";
  if (outcome === "DEPLOYED") return "APPROVED";
  if (action === "SUBMIT" || action === "RESUBMIT") return "SUBMITTED";
  if (action === "RETURN") return "RETURNED";
  if (action === "ON_HOLD") return "ON_HOLD";
  if (action === "RESUME") return "IN_REVIEW";
  if (action === "OPEN" && stageCode === "SUBMIT") return "DRAFT";
  return "IN_REVIEW";
}

async function notify(client, ctx, row, proposal, eventCode, destination) {
  if (!eventCode || !proposal) return;
  const template = await client.query(
    `SELECT subject_tpl, body_tpl FROM notif.notification_template
     WHERE institute_id = $1 AND event_code = $2 AND channel = 'IN_APP' AND is_active
     LIMIT 1`,
    [row.institute_id, eventCode],
  );
  if (!template.rows[0]) return;
  const roleId = destination?.approver_role_id || null;
  const users = await client.query(
    `SELECT DISTINCT a.user_id
     FROM core.user_role_assignment a
     JOIN core.role r ON r.role_id = a.role_id
     WHERE a.institute_id = $1 AND a.is_active AND a.revoked_at IS NULL
       AND (r.institute_id = a.institute_id OR r.institute_id IS NULL)
       AND (
         ($2::bigint IS NOT NULL AND a.role_id = $2 AND ($3::bigint IS NULL OR a.department_id = $3) AND ($4::bigint IS NULL OR a.work_centre_id = $4))
         OR ($2::bigint IS NULL AND r.role_code = 'DNT_COORDINATOR')
       )`,
    [
      row.institute_id,
      roleId,
      destination?.role_scope === "DEPARTMENT" ? proposal.department_id : null,
      destination?.role_scope === "WORK_CENTRE" ? proposal.work_centre_id : null,
    ],
  );
  for (const user of users.rows) {
    await client.query(
      `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status)
       VALUES ($1, $2, $3, 'IN_APP', $4, $5, 'proposal', $6, 'UNREAD')`,
      [row.institute_id, user.user_id, eventCode, template.rows[0].subject_tpl, template.rows[0].body_tpl, proposal.proposal_id],
    );
  }
}

async function move(client, ctx) {
  const row = await lockInstance(client, ctx.instanceId);
  if (row.routing_mode !== "TRANSITION") throw fail(409, "code_routed_workflow");
  if (row.instance_status === "COMPLETED") throw fail(409, "stage_changed");
  if (SYSTEM_ACTIONS.has(ctx.actionCode) && !ctx.system) throw fail(403, "system_action");
  const transition = await client.query(
    `SELECT t.to_stage_id, t.terminal_outcome, t.remarks_mandatory, t.creates_new_version, t.notify_event_code,
            dest.stage_code AS to_stage_code, dest.stage_type AS to_stage_type, dest.approver_role_id AS to_role_id,
            dest.assignee_rule AS to_assignee_rule, dest_role.role_scope AS to_role_scope
     FROM wf.workflow_transition t
     LEFT JOIN wf.workflow_stage dest ON dest.stage_id = t.to_stage_id
     LEFT JOIN core.role dest_role ON dest_role.role_id = dest.approver_role_id
     WHERE t.workflow_id = $1 AND t.action_code = $2 AND t.from_stage_id IS NOT DISTINCT FROM $3`,
    [row.workflow_id, ctx.actionCode, row.current_stage_id],
  );
  if (!transition.rows[0]) throw fail(409, "stage_changed");
  const proposal = await loadProposal(client, row);
  if (!ctx.system) await assertActor(client, row, ctx.userId, proposal);
  const step = transition.rows[0];
  if (step.remarks_mandatory && !String(ctx.remarks || "").trim()) throw fail(400, "remarks_required");
  await prepare(client, ctx, row, proposal);
  let versionId = proposal?.current_version_id || null;
  if (step.creates_new_version && proposal) versionId = await newVersion(client, proposal, ctx.userId);
  await client.query(
    `UPDATE wf.workflow_task
     SET status = 'COMPLETED', action_code = $2, remarks = $3, acted_by = $4, completed_at = now()
     WHERE instance_id = $1 AND status = 'PENDING'`,
    [row.instance_id, ctx.actionCode, ctx.remarks || null, ctx.userId],
  );
  await client.query(
    `UPDATE wf.workflow_instance
     SET current_stage_id = $2,
         status = CASE WHEN $3::text IS NULL THEN 'RUNNING' ELSE 'COMPLETED' END,
         outcome = $3,
         completed_at = CASE WHEN $3::text IS NULL THEN NULL ELSE now() END
     WHERE instance_id = $1`,
    [row.instance_id, step.to_stage_id, step.terminal_outcome],
  );
  if (step.to_stage_id) {
    await client.query(
      `INSERT INTO wf.workflow_task (institute_id, instance_id, stage_id, visit_no, assigned_role_id, status, entity_version_id)
       SELECT $1, $2, $3, COALESCE((SELECT max(visit_no) FROM wf.workflow_task WHERE instance_id = $2 AND stage_id = $3), 0) + 1,
              $4, 'PENDING', $5`,
      [row.institute_id, row.instance_id, step.to_stage_id, step.to_role_id, versionId],
    );
  }
  await client.query(
    `INSERT INTO wf.workflow_event_log (institute_id, instance_id, from_stage_id, to_stage_id, action_code, performed_by, remarks, entity_version_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [row.institute_id, row.instance_id, row.current_stage_id, step.to_stage_id, ctx.actionCode, ctx.userId, ctx.remarks || null, versionId],
  );
  if (proposal && row.entity_type === "PROPOSAL") {
    const status = nextStatus(ctx.actionCode, step.terminal_outcome, step.to_stage_code);
    await client.query(
      `UPDATE pragati.proposal
       SET status = $2,
           proposal_no = proposal_no,
           acknowledgement_no = acknowledgement_no,
           final_outcome_remarks = COALESCE($4, final_outcome_remarks),
           decided_at = CASE WHEN $3::text IS NULL THEN decided_at ELSE now() END,
           updated_at = now(), updated_by = $5
       WHERE proposal_id = $1`,
      [proposal.proposal_id, status, step.terminal_outcome, ctx.remarks || null, ctx.userId],
    );
  }
  if (step.terminal_outcome === "APPROVED" && row.workflow_code === "DNT_SCHEDULE_CHANGE") {
    await supersede(client, proposal, ctx.userId);
  }
  if (step.terminal_outcome === "REJECTED" && row.workflow_code === "DNT_SCHEDULE_CHANGE") {
    await client.query(
      `UPDATE pragati.schedule_change_request SET status = 'REJECTED', decided_by = $2, decided_at = now(), decision_remarks = $3
       WHERE change_request_id = $1`,
      [proposal.change_request_id, ctx.userId, ctx.remarks || null],
    );
  }
  if (ctx.actionCode === "RAISE") {
    await client.query(`UPDATE pragati.schedule_change_request SET status = 'PENDING_WC' WHERE change_request_id = $1`, [row.entity_id]);
  }
  if (ctx.actionCode === "AGREE_ESCALATE") {
    await client.query(`UPDATE pragati.schedule_change_request SET status = 'PENDING_CD' WHERE change_request_id = $1`, [row.entity_id]);
  }
  await notify(client, ctx, row, proposal, step.notify_event_code, {
    approver_role_id: step.to_role_id,
    role_scope: step.to_role_scope,
  });
  await client.query(`SELECT core.record_audit($1, $2, $3, 'wf', 'workflow_instance', $4, $5::jsonb)`, [
    row.institute_id,
    ctx.userId,
    ctx.actionCode,
    String(row.instance_id),
    JSON.stringify({ from: row.stage_code, to: step.to_stage_code || step.terminal_outcome }),
  ]);
  const result = {
    instanceId: row.instance_id,
    actionCode: ctx.actionCode,
    stageCode: step.to_stage_code || null,
    outcome: step.terminal_outcome,
    proposalId: proposal?.proposal_id || null,
    proposalNo: proposal?.proposal_no || null,
  };
  if (step.to_stage_type === "JOIN") {
    return move(client, { ...ctx, actionCode: "PROCEED", system: true, remarks: null });
  }
  if (step.to_stage_type === "GATE") {
    return move(client, { ...ctx, actionCode: "PASS", system: true, remarks: null });
  }
  return result;
}

export async function applyAction(client, ctx) {
  if (!ctx.idempotencyKey) throw fail(400, "idempotency_key_required");
  const prior = await receipt(client, ctx.instituteId, ctx.idempotencyKey);
  if (prior) return replay(prior, ctx);
  await lockInstance(client, ctx.instanceId);
  const again = await receipt(client, ctx.instituteId, ctx.idempotencyKey);
  if (again) return replay(again, ctx);
  const result = await move(client, ctx);
  await client.query(
    `INSERT INTO wf.action_receipt (institute_id, idempotency_key, instance_id, action_code, actor_user_id, response)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [ctx.instituteId, ctx.idempotencyKey, ctx.instanceId, ctx.actionCode, ctx.userId, JSON.stringify(result)],
  );
  return result;
}

export async function registerInitiative(client, ctx) {
  if (!ctx.idempotencyKey) throw fail(400, "idempotency_key_required");
  const prior = await receipt(client, ctx.instituteId, ctx.idempotencyKey);
  if (prior) return prior.response;
  const category = await client.query(
    `SELECT category_id FROM master.project_category
     WHERE institute_id = $1 AND category_code = $2 AND selectable_at_submission`,
    [ctx.instituteId, ctx.categoryCode],
  );
  if (!category.rows[0]) throw fail(400, "category_required");
  if (ctx.priority && !["HIGH", "MEDIUM", "LOW"].includes(ctx.priority)) throw fail(400, "priority_invalid");
  const proposal = await client.query(
    `INSERT INTO pragati.proposal (
       institute_id, category_id, original_category_id, work_centre_id, submitted_by, submitted_role_id,
       status, implementation_mode, priority, created_by, updated_by
     ) VALUES (
       $1, $2, $2, $3, $4, core.role_id_for('WC_COORDINATOR', $1), 'DRAFT', $5, $6, $4, $4
     ) RETURNING proposal_id`,
    [ctx.instituteId, category.rows[0].category_id, ctx.workCentreId, ctx.userId, ctx.implementationMode || null, ctx.priority || null],
  );
  const version = await client.query(
    `INSERT INTO pragati.proposal_version (institute_id, proposal_id, version_no, title, created_by)
     VALUES ($1, $2, 1, $3, $4) RETURNING version_id`,
    [ctx.instituteId, proposal.rows[0].proposal_id, ctx.title, ctx.userId],
  );
  const definition = await client.query(
    `SELECT workflow_id FROM wf.workflow_definition
     WHERE institute_id = $1 AND workflow_code = 'DNT_INITIATIVE' AND status = 'ACTIVE'`,
    [ctx.instituteId],
  );
  const instance = await client.query(
    `INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, status, started_by)
     VALUES ($1, $2, 'PROPOSAL', $3, 'RUNNING', $4) RETURNING instance_id`,
    [ctx.instituteId, definition.rows[0].workflow_id, proposal.rows[0].proposal_id, ctx.userId],
  );
  await client.query(
    `UPDATE pragati.proposal SET current_version_id = $2, workflow_instance_id = $3 WHERE proposal_id = $1`,
    [proposal.rows[0].proposal_id, version.rows[0].version_id, instance.rows[0].instance_id],
  );
  const result = await move(client, {
    instituteId: ctx.instituteId,
    userId: ctx.userId,
    instanceId: instance.rows[0].instance_id,
    actionCode: "OPEN",
    system: true,
  });
  const body = { ...result, proposalId: proposal.rows[0].proposal_id, versionId: version.rows[0].version_id, stageCode: "SUBMIT" };
  await client.query(
    `INSERT INTO wf.action_receipt (institute_id, idempotency_key, instance_id, action_code, actor_user_id, response)
     VALUES ($1, $2, $3, 'OPEN', $4, $5::jsonb)`,
    [ctx.instituteId, ctx.idempotencyKey, instance.rows[0].instance_id, ctx.userId, JSON.stringify(body)],
  );
  return body;
}

export async function saveInitiative(client, ctx) {
  const proposal = await client.query(
    `SELECT p.proposal_id, p.current_version_id, p.category_id, c.category_code, st.stage_code
     FROM pragati.proposal p
     JOIN master.project_category c ON c.category_id = p.category_id
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     WHERE p.proposal_id = $1`,
    [ctx.proposalId],
  );
  if (!proposal.rows[0]) throw fail(404, "initiative_not_found");
  if (!["SUBMIT", "WC_REWORK"].includes(proposal.rows[0].stage_code)) throw fail(409, "initiative_not_editable");
  if (ctx.values?.priority && !["HIGH", "MEDIUM", "LOW"].includes(ctx.values.priority)) throw fail(400, "priority_invalid");
  await client.query(
    `UPDATE pragati.proposal
     SET implementation_mode = COALESCE($2, implementation_mode), priority = COALESCE($3, priority), updated_at = now(), updated_by = $4
     WHERE proposal_id = $1`,
    [ctx.proposalId, ctx.values?.implementationMode || null, ctx.values?.priority || null, ctx.userId],
  );
  await saveProposalSections(client, {
    instituteId: ctx.instituteId,
    proposalId: ctx.proposalId,
    versionId: proposal.rows[0].current_version_id,
    userId: ctx.userId,
    categoryCode: proposal.rows[0].category_code,
    values: ctx.values || {},
  });
  await client.query(`DELETE FROM pragati.proposal_officer WHERE proposal_id = $1 AND officer_level IN ('BUSINESS_OWNER', 'PROJECT_OWNER')`, [ctx.proposalId]);
  for (const level of ["BUSINESS_OWNER", "PROJECT_OWNER"]) {
    const officer = ctx.values?.[level === "BUSINESS_OWNER" ? "businessOwner" : "projectOwner"];
    if (!officer?.name) continue;
    await client.query(
      `INSERT INTO pragati.proposal_officer (institute_id, proposal_id, cpf_no, officer_level, is_primary, name, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, (SELECT user_id FROM core.user_account WHERE cpf_no = $3))`,
      [ctx.instituteId, ctx.proposalId, officer.cpfNo || null, level, level === "BUSINESS_OWNER", officer.name],
    );
  }
  return { proposalId: ctx.proposalId, versionId: proposal.rows[0].current_version_id };
}

async function reviseIndicative(client, ctx) {
  const current = await client.query(
    `SELECT plan_id FROM pragati.initiative_plan
     WHERE proposal_id = $1 AND baseline_no = 0 AND status = 'INDICATIVE'
     ORDER BY revision_no DESC LIMIT 1
     FOR UPDATE`,
    [ctx.proposalId],
  );
  if (!current.rows[0]) throw fail(409, "indicative_plan_required");
  const next = await client.query(
    `SELECT COALESCE(max(revision_no), 0) + 1 AS n FROM pragati.initiative_plan WHERE proposal_id = $1 AND baseline_no = 0`,
    [ctx.proposalId],
  );
  const plan = await client.query(
    `INSERT INTO pragati.initiative_plan (
       institute_id, proposal_id, baseline_no, revision_no, status, planned_start, planned_end, drafted_by, created_by
     ) VALUES ($1, $2, 0, $3, 'INDICATIVE', $4::date, $5::date, $6, $6)
     RETURNING plan_id, revision_no`,
    [ctx.instituteId, ctx.proposalId, next.rows[0].n, ctx.plannedStart || null, ctx.plannedEnd, ctx.userId],
  );
  await client.query(
    `UPDATE pragati.initiative_plan
     SET status = 'SUPERSEDED', superseded_by_plan_id = $2, updated_at = now(), updated_by = $3
     WHERE plan_id = $1`,
    [current.rows[0].plan_id, plan.rows[0].plan_id, ctx.userId],
  );
  let seq = 1;
  for (const milestone of ctx.milestones || []) {
    await client.query(
      `INSERT INTO pragati.plan_milestone (
         institute_id, plan_id, seq_no, milestone_code, milestone_name, planned_end, status, is_deployment_gate
       ) VALUES ($1, $2, $3, $4, $5, $6::date, 'NOT_STARTED', $7)`,
      [ctx.instituteId, plan.rows[0].plan_id, seq, milestone.code, milestone.name, milestone.plannedEnd || ctx.plannedEnd, Boolean(milestone.isDeploymentGate)],
    );
    seq += 1;
  }
  return { planId: plan.rows[0].plan_id, revisionNo: plan.rows[0].revision_no };
}

export async function savePlan(client, ctx) {
  const stage = await client.query(
    `SELECT st.stage_code FROM pragati.proposal p
     JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     WHERE p.proposal_id = $1`,
    [ctx.proposalId],
  );
  const stageCode = stage.rows[0]?.stage_code;
  if (!["VERTICAL_ASSESS", "VERTICAL_CLARIFY"].includes(stageCode)) throw fail(409, "plan_not_editable");
  if (stageCode === "VERTICAL_CLARIFY") return reviseIndicative(client, ctx);
  const plan = await client.query(
    `INSERT INTO pragati.initiative_plan (institute_id, proposal_id, baseline_no, revision_no, status, planned_start, planned_end, drafted_by, created_by)
     VALUES ($1, $2, 0, 1, 'INDICATIVE', $3::date, $4::date, $5, $5)
     ON CONFLICT (proposal_id, baseline_no, revision_no) DO UPDATE
       SET planned_start = EXCLUDED.planned_start, planned_end = EXCLUDED.planned_end, status = 'INDICATIVE', updated_at = now(), updated_by = $5
     RETURNING plan_id`,
    [ctx.instituteId, ctx.proposalId, ctx.plannedStart || null, ctx.plannedEnd, ctx.userId],
  );
  await client.query(`DELETE FROM pragati.plan_milestone WHERE plan_id = $1`, [plan.rows[0].plan_id]);
  let seq = 1;
  for (const milestone of ctx.milestones || []) {
    await client.query(
      `INSERT INTO pragati.plan_milestone (
         institute_id, plan_id, seq_no, milestone_code, milestone_name, planned_end, status, is_deployment_gate
       ) VALUES ($1, $2, $3, $4, $5, $6::date, 'NOT_STARTED', $7)`,
      [ctx.instituteId, plan.rows[0].plan_id, seq, milestone.code, milestone.name, milestone.plannedEnd || ctx.plannedEnd, Boolean(milestone.isDeploymentGate)],
    );
    seq += 1;
  }
  return { planId: plan.rows[0].plan_id };
}

export async function raiseChange(client, ctx) {
  const current = await client.query(
    `SELECT plan_id, planned_end FROM pragati.initiative_plan
     WHERE proposal_id = $1 AND status = 'AGREED'
     ORDER BY baseline_no DESC LIMIT 1`,
    [ctx.proposalId],
  );
  const baseline = await client.query(
    `SELECT plan_id, planned_end FROM pragati.initiative_plan WHERE proposal_id = $1 AND baseline_no = 1`,
    [ctx.proposalId],
  );
  if (!current.rows[0] || !baseline.rows[0]) throw fail(409, "agreed_baseline_required");
  const tolerance = await client.query(
    `SELECT config_value FROM core.institute_config WHERE institute_id = $1 AND config_key = 'plan.change_tolerance_days'`,
    [ctx.instituteId],
  );
  const toleranceDays = Number(tolerance.rows[0]?.config_value ?? 30);
  const days = await client.query(`SELECT ($1::date - $2::date) AS delay, ($1::date - $3::date) AS cumulative`, [
    ctx.plannedEnd,
    current.rows[0].planned_end,
    baseline.rows[0].planned_end,
  ]);
  const route = changeRoute(days.rows[0].cumulative, toleranceDays);
  const nextNo = await client.query(`SELECT COALESCE(max(baseline_no), 0) + 1 AS n FROM pragati.initiative_plan WHERE proposal_id = $1`, [ctx.proposalId]);
  const proposed = await client.query(
    `INSERT INTO pragati.initiative_plan (institute_id, proposal_id, baseline_no, status, planned_start, planned_end, drafted_by, created_by)
     SELECT institute_id, proposal_id, $2, 'DRAFT', planned_start, $3::date, $4, $4
     FROM pragati.initiative_plan WHERE plan_id = $1
     RETURNING plan_id`,
    [current.rows[0].plan_id, nextNo.rows[0].n, ctx.plannedEnd, ctx.userId],
  );
  const request = await client.query(
    `INSERT INTO pragati.schedule_change_request (
       institute_id, proposal_id, from_plan_id, proposed_plan_id, delay_days, cumulative_delay_days,
       tolerance_days, route, reason, status, raised_by, raised_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'DRAFT', $10, now())
     RETURNING change_request_id`,
    [ctx.instituteId, ctx.proposalId, current.rows[0].plan_id, proposed.rows[0].plan_id, days.rows[0].delay, days.rows[0].cumulative, toleranceDays, route, ctx.reason, ctx.userId],
  );
  const definition = await client.query(
    `SELECT workflow_id FROM wf.workflow_definition WHERE institute_id = $1 AND workflow_code = 'DNT_SCHEDULE_CHANGE' AND status = 'ACTIVE'`,
    [ctx.instituteId],
  );
  const instance = await client.query(
    `INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, status, started_by)
     VALUES ($1, $2, 'SCHEDULE_CHANGE', $3, 'RUNNING', $4) RETURNING instance_id`,
    [ctx.instituteId, definition.rows[0].workflow_id, request.rows[0].change_request_id, ctx.userId],
  );
  await client.query(`UPDATE pragati.schedule_change_request SET workflow_instance_id = $2 WHERE change_request_id = $1`, [
    request.rows[0].change_request_id,
    instance.rows[0].instance_id,
  ]);
  await move(client, { instituteId: ctx.instituteId, userId: ctx.userId, instanceId: instance.rows[0].instance_id, actionCode: "OPEN", system: true });
  const raised = await applyAction(client, {
    instituteId: ctx.instituteId,
    userId: ctx.userId,
    instanceId: instance.rows[0].instance_id,
    actionCode: "RAISE",
    idempotencyKey: ctx.idempotencyKey,
    remarks: ctx.reason,
  });
  return { ...raised, changeRequestId: request.rows[0].change_request_id, route, cumulativeDelayDays: Number(days.rows[0].cumulative) };
}

export async function agreeChange(client, ctx) {
  const request = await client.query(
    `SELECT workflow_instance_id, route FROM pragati.schedule_change_request WHERE change_request_id = $1`,
    [ctx.changeRequestId],
  );
  if (!request.rows[0]) throw fail(404, "change_not_found");
  return applyAction(client, {
    instituteId: ctx.instituteId,
    userId: ctx.userId,
    instanceId: request.rows[0].workflow_instance_id,
    actionCode: agreeAction(request.rows[0].route),
    idempotencyKey: ctx.idempotencyKey,
    remarks: ctx.remarks,
  });
}

export async function createMeeting(client, ctx) {
  const committee = await client.query(
    `SELECT committee_id FROM master.committee WHERE institute_id = $1 AND committee_code = 'DGC' AND is_active`,
    [ctx.instituteId],
  );
  if (!committee.rows[0]) throw fail(409, "dgc_committee_missing");
  const meeting = await client.query(
    `INSERT INTO pragati.tac_meeting (institute_id, committee_id, meeting_no, meeting_date, venue, status, created_by, updated_by)
     VALUES ($1, $2, $3, $4::date, $5, 'PLANNED', $6, $6) RETURNING meeting_id`,
    [ctx.instituteId, committee.rows[0].committee_id, ctx.meetingNo, ctx.meetingDate, ctx.venue || null, ctx.userId],
  );
  return { meetingId: meeting.rows[0].meeting_id };
}

export async function freezeMeeting(client, ctx) {
  const meeting = await client.query(`SELECT meeting_id, status FROM pragati.tac_meeting WHERE meeting_id = $1 FOR UPDATE`, [ctx.meetingId]);
  if (!meeting.rows[0]) throw fail(404, "meeting_not_found");
  if (meeting.rows[0].status !== "PLANNED") throw fail(409, "meeting_not_planned");
  const pool = await client.query(
    `SELECT p.proposal_id, p.current_version_id, p.workflow_instance_id
     FROM pragati.proposal p
     JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id AND st.stage_code = 'AWAITING_DGC'
     WHERE p.institute_id = $1
     ORDER BY p.proposal_id`,
    [ctx.instituteId],
  );
  const items = [];
  let seq = 1;
  for (const row of pool.rows) {
    const carried = await client.query(
      `SELECT ai.agenda_item_id
       FROM pragati.tac_agenda_item ai
       JOIN pragati.tac_decision td ON td.institute_id = ai.institute_id AND td.agenda_item_id = ai.agenda_item_id
       WHERE ai.proposal_id = $1 AND td.decision = 'POSTPONED'
       ORDER BY ai.agenda_item_id DESC LIMIT 1`,
      [row.proposal_id],
    );
    const item = await client.query(
      `INSERT INTO pragati.tac_agenda_item (institute_id, meeting_id, proposal_id, version_id, seq_no, carried_from_agenda_item_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING agenda_item_id`,
      [ctx.instituteId, ctx.meetingId, row.proposal_id, row.current_version_id, seq, carried.rows[0]?.agenda_item_id || null],
    );
    await applyAction(client, {
      instituteId: ctx.instituteId,
      userId: ctx.userId,
      instanceId: row.workflow_instance_id,
      actionCode: "DECIDE",
      system: true,
      idempotencyKey: `${ctx.idempotencyKey}:${row.proposal_id}`,
    });
    items.push({ agendaItemId: item.rows[0].agenda_item_id, proposalId: row.proposal_id, carriedFromAgendaItemId: carried.rows[0]?.agenda_item_id || null });
    seq += 1;
  }
  await client.query(`UPDATE pragati.tac_meeting SET status = 'FROZEN', updated_at = now(), updated_by = $2 WHERE meeting_id = $1`, [ctx.meetingId, ctx.userId]);
  return { meetingId: ctx.meetingId, items };
}

export async function recordDecision(client, ctx) {
  const item = await client.query(
    `SELECT ai.agenda_item_id, ai.proposal_id, p.workflow_instance_id, c.committee_code, m.status
     FROM pragati.tac_agenda_item ai
     JOIN pragati.tac_meeting m ON m.meeting_id = ai.meeting_id
     JOIN master.committee c ON c.committee_id = m.committee_id
     JOIN pragati.proposal p ON p.proposal_id = ai.proposal_id
     WHERE ai.agenda_item_id = $1 AND ai.meeting_id = $2
     FOR UPDATE OF ai`,
    [ctx.agendaItemId, ctx.meetingId],
  );
  if (!item.rows[0]) throw fail(404, "agenda_item_not_found");
  if (item.rows[0].committee_code === "DGC" && ["APPROVED", "APPROVED_WITH_MODIFICATION", "RETURNED", "DEFERRED"].includes(ctx.decision)) {
    throw fail(400, "tac_decision_on_dgc");
  }
  if (item.rows[0].committee_code !== "DGC" && ["CLEARED", "CLARIFICATION_SOUGHT", "POSTPONED"].includes(ctx.decision)) {
    throw fail(400, "dgc_decision_on_tac");
  }
  if (item.rows[0].status === "CANCELLED") throw fail(409, "meeting_cancelled");
  if (item.rows[0].status !== "FROZEN") throw fail(409, "meeting_not_frozen");
  const taken = await client.query(`SELECT 1 FROM pragati.tac_decision WHERE agenda_item_id = $1`, [ctx.agendaItemId]);
  if (taken.rows[0]) throw fail(409, "already_decided");
  const actionCode = { CLEARED: "CLEAR", CLARIFICATION_SOUGHT: "CLARIFY", POSTPONED: "POSTPONE", REJECTED: "REJECT" }[ctx.decision];
  if (!actionCode) throw fail(400, "decision_invalid");
  if (ctx.decision !== "CLEARED" && !String(ctx.remarks || "").trim()) throw fail(400, "remarks_required");
  const decision = await client.query(
    `INSERT INTO pragati.tac_decision (institute_id, agenda_item_id, decision, remarks, recorded_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING decision_id`,
    [ctx.instituteId, ctx.agendaItemId, ctx.decision, ctx.remarks || null, ctx.userId],
  );
  const moved = await applyAction(client, {
    instituteId: ctx.instituteId,
    userId: ctx.userId,
    instanceId: item.rows[0].workflow_instance_id,
    actionCode,
    idempotencyKey: ctx.idempotencyKey,
    remarks: ctx.remarks,
    payload: { decisionId: decision.rows[0].decision_id },
  });
  return { ...moved, decisionId: decision.rows[0].decision_id };
}

export async function cancelMeeting(client, ctx) {
  const meeting = await client.query(`SELECT status FROM pragati.tac_meeting WHERE meeting_id = $1 FOR UPDATE`, [ctx.meetingId]);
  if (!meeting.rows[0]) throw fail(404, "meeting_not_found");
  if (meeting.rows[0].status === "FROZEN") {
    const open = await client.query(
      `SELECT p.workflow_instance_id, p.proposal_id
       FROM pragati.tac_agenda_item ai
       JOIN pragati.proposal p ON p.proposal_id = ai.proposal_id
       WHERE ai.meeting_id = $1
         AND NOT EXISTS (SELECT 1 FROM pragati.tac_decision td WHERE td.agenda_item_id = ai.agenda_item_id)`,
      [ctx.meetingId],
    );
    for (const row of open.rows) {
      await applyAction(client, {
        instituteId: ctx.instituteId,
        userId: ctx.userId,
        instanceId: row.workflow_instance_id,
        actionCode: "UNFREEZE",
        system: true,
        idempotencyKey: `${ctx.idempotencyKey}:${row.proposal_id}`,
      });
    }
  }
  await client.query(`UPDATE pragati.tac_meeting SET status = 'CANCELLED', updated_at = now(), updated_by = $2 WHERE meeting_id = $1`, [ctx.meetingId, ctx.userId]);
  return { meetingId: ctx.meetingId, status: "CANCELLED" };
}

export async function answerClarification(client, ctx) {
  const row = await client.query(
    `SELECT c.clarification_id, p.workflow_instance_id
     FROM pragati.proposal_clarification c
     JOIN pragati.proposal p ON p.proposal_id = c.proposal_id
     WHERE c.clarification_id = $1 AND c.status = 'OPEN'`,
    [ctx.clarificationId],
  );
  if (!row.rows[0]) throw fail(404, "clarification_not_found");
  await client.query(
    `UPDATE pragati.proposal_clarification
     SET response = $2, responded_at = now(), status = 'ANSWERED'
     WHERE clarification_id = $1`,
    [ctx.clarificationId, ctx.response],
  );
  return applyAction(client, {
    instituteId: ctx.instituteId,
    userId: ctx.userId,
    instanceId: row.rows[0].workflow_instance_id,
    actionCode: "RESPOND",
    idempotencyKey: ctx.idempotencyKey,
    remarks: ctx.response,
  });
}

export async function runToleranceJob(client, instituteId) {
  const lock = await client.query(`SELECT pg_try_advisory_xact_lock(hashtext('pragati-dnt-daily')) AS ok`);
  if (!lock.rows[0].ok) throw fail(409, "job_already_running");
  await client.query(`SELECT wf.purge_action_receipts('90 days')`);
  const tolerance = await client.query(
    `SELECT config_value FROM core.institute_config WHERE institute_id = $1 AND config_key = 'plan.change_tolerance_days'`,
    [instituteId],
  );
  const days = Number(tolerance.rows[0]?.config_value ?? 30);
  const late = await client.query(
    `SELECT p.proposal_id, p.department_id, (forecast.forecast_end - b1.planned_end) AS behind
     FROM pragati.proposal p
     JOIN pragati.initiative_plan b1 ON b1.proposal_id = p.proposal_id AND b1.baseline_no = 1
     JOIN LATERAL (
       SELECT max(m.planned_end) AS forecast_end
       FROM pragati.plan_milestone m
       JOIN pragati.initiative_plan cur ON cur.plan_id = m.plan_id AND cur.status = 'AGREED'
       WHERE cur.proposal_id = p.proposal_id AND m.status IS DISTINCT FROM 'COMPLETED'
     ) forecast ON true
     WHERE p.institute_id = $1
       AND forecast.forecast_end > b1.planned_end + $2::int
       AND NOT EXISTS (
         SELECT 1 FROM pragati.schedule_change_request c
         WHERE c.proposal_id = p.proposal_id AND c.status IN ('DRAFT', 'PENDING_WC', 'PENDING_CD')
       )
       AND NOT EXISTS (
         SELECT 1 FROM notif.notification n
         WHERE n.entity_id::text = p.proposal_id::text
           AND n.event_code = 'DNT_TOLERANCE_EXCEEDED'
           AND n.created_at > COALESCE(
             (SELECT max(c.decided_at) FROM pragati.schedule_change_request c
              WHERE c.proposal_id = p.proposal_id AND c.status = 'APPROVED'),
             '-infinity'::timestamptz
           )
       )`,
    [instituteId, days],
  );
  const template = await client.query(
    `SELECT subject_tpl, body_tpl FROM notif.notification_template
     WHERE institute_id = $1 AND event_code = 'DNT_TOLERANCE_EXCEEDED' AND is_active LIMIT 1`,
    [instituteId],
  );
  let sent = 0;
  for (const row of late.rows) {
    const users = await client.query(
      `SELECT DISTINCT a.user_id
       FROM core.user_role_assignment a
       JOIN core.role r ON r.role_id = a.role_id
       WHERE a.institute_id = $1 AND a.is_active AND a.revoked_at IS NULL
         AND (r.institute_id = a.institute_id OR r.institute_id IS NULL)
         AND (r.role_code IN ('CHIEF_DIGITAL', 'DNT_COORDINATOR') OR (r.role_code = 'VERTICAL_HEAD' AND a.department_id = $2))`,
      [instituteId, row.department_id],
    );
    for (const user of users.rows) {
      await client.query(
        `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status)
         VALUES ($1, $2, 'DNT_TOLERANCE_EXCEEDED', 'IN_APP', $3, $4, 'proposal', $5, 'UNREAD')`,
        [instituteId, user.user_id, template.rows[0]?.subject_tpl || "Timeline tolerance exceeded", template.rows[0]?.body_tpl || "", row.proposal_id],
      );
      sent += 1;
    }
  }
  return { proposals: late.rows.length, notifications: sent };
}

export async function readRestrictedDocument(client, ctx) {
  const document = await client.query(
    `SELECT d.document_id, d.title, d.confidentiality, v.file_name, v.storage_key,
            (SELECT p.department_id FROM doc.entity_document ed
             JOIN pragati.proposal p ON p.institute_id = ed.institute_id AND p.proposal_id = ed.entity_id
             WHERE ed.document_id = d.document_id AND ed.entity_type = 'PROPOSAL'
             LIMIT 1) AS department_id
     FROM doc.document d
     LEFT JOIN doc.document_version v ON v.version_id = d.current_version_id
     WHERE d.document_id = $1 AND d.is_deleted = false`,
    [ctx.documentId],
  );
  if (!document.rows[0]) throw fail(404, "document_not_found");
  if (document.rows[0].confidentiality === "RESTRICTED" && !ctx.allow) throw fail(403, "restricted_document");
  if (document.rows[0].confidentiality === "RESTRICTED") {
    await client.query(`SELECT core.record_audit($1, $2, 'READ', 'doc', 'document', $3, $4::jsonb)`, [
      ctx.instituteId,
      ctx.userId,
      String(ctx.documentId),
      JSON.stringify({ confidentiality: "RESTRICTED" }),
    ]);
  }
  return document.rows[0];
}

export async function listActions(client, ctx) {
  const { rows } = await client.query(
    `SELECT wd.workflow_code, st.stage_code, wi.current_stage_id, wi.workflow_id
     FROM wf.workflow_instance wi
     JOIN wf.workflow_definition wd ON wd.workflow_id = wi.workflow_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     WHERE wi.instance_id = $1`,
    [ctx.instanceId],
  );
  if (!rows[0]) return { actions: [] };
  const transitions = await client.query(
    `SELECT action_code, remarks_mandatory
     FROM wf.workflow_transition
     WHERE workflow_id = $1 AND from_stage_id IS NOT DISTINCT FROM $2
     ORDER BY action_code`,
    [rows[0].workflow_id, rows[0].current_stage_id],
  );
  const permissions = new Set(ctx.permissions || []);
  const actions = transitions.rows.flatMap((step) => {
    if (SYSTEM_ACTIONS.has(step.action_code)) return [];
    const permission = actionPermission(rows[0].workflow_code, rows[0].stage_code, step.action_code);
    if (!permission || (!permissions.has(permission) && !ctx.admin)) return [];
    return [{ actionCode: step.action_code, permission, remarksMandatory: step.remarks_mandatory, stageCode: rows[0].stage_code }];
  });
  return { stageCode: rows[0].stage_code, actions };
}

async function lockReview(client, reviewId) {
  const { rows } = await client.query(
    `SELECT review_id, review_type, assigned_to_user_id, status
     FROM pragati.initiative_review WHERE review_id = $1 FOR UPDATE`,
    [reviewId],
  );
  if (!rows[0]) throw fail(404, "review_not_found");
  return rows[0];
}

export async function claimReview(client, ctx) {
  const review = await lockReview(client, ctx.reviewId);
  const expected = review.review_type === "CIS" ? "CIS_REVIEW" : "CISO_REVIEW";
  if (ctx.permission && ctx.permission !== expected) throw fail(403, "actor_not_allowed");
  if (review.assigned_to_user_id && String(review.assigned_to_user_id) !== String(ctx.userId)) {
    throw fail(409, "already_claimed");
  }
  await client.query(
    `UPDATE pragati.initiative_review
     SET assigned_to_user_id = $2, status = 'IN_PROGRESS', updated_at = now(), updated_by = $2
     WHERE review_id = $1`,
    [ctx.reviewId, ctx.userId],
  );
  return { reviewId: ctx.reviewId, assignedToUserId: ctx.userId };
}

export async function releaseReview(client, ctx) {
  const review = await lockReview(client, ctx.reviewId);
  if (!review.assigned_to_user_id || String(review.assigned_to_user_id) !== String(ctx.userId)) {
    throw fail(403, "assignee_required");
  }
  await client.query(
    `UPDATE pragati.initiative_review
     SET assigned_to_user_id = NULL, status = 'REQUESTED', updated_at = now(), updated_by = $2
     WHERE review_id = $1`,
    [ctx.reviewId, ctx.userId],
  );
  return { reviewId: ctx.reviewId, assignedToUserId: null };
}

export async function saveDocument(client, ctx) {
  const confidentiality = ctx.confidentiality || "NORMAL";
  if (!["NORMAL", "RESTRICTED"].includes(confidentiality)) throw fail(400, "confidentiality_invalid");
  if (confidentiality === "RESTRICTED" && !ctx.allowRestricted) throw fail(403, "restricted_upload");
  const document = await client.query(
    `INSERT INTO doc.document (institute_id, document_kind, title, confidentiality, created_by)
     VALUES ($1, 'INITIATIVE', $2, $3, $4) RETURNING document_id`,
    [ctx.instituteId, ctx.title || ctx.fileName, confidentiality, ctx.userId],
  );
  const version = await client.query(
    `INSERT INTO doc.document_version (
       institute_id, document_id, version_no, file_name, mime_type, size_bytes, sha256,
       storage_provider, storage_key, av_scan_status, uploaded_by
     ) VALUES ($1, $2, 1, $3, $4, $5, $6, 'LOCAL', $7, 'CLEAN', $8) RETURNING version_id`,
    [ctx.instituteId, document.rows[0].document_id, ctx.fileName, ctx.mime || "application/octet-stream", ctx.size || 0, ctx.sha256 || "0".repeat(64), `dnt/${document.rows[0].document_id}`, ctx.userId],
  );
  await client.query(`UPDATE doc.document SET current_version_id = $2 WHERE document_id = $1`, [document.rows[0].document_id, version.rows[0].version_id]);
  await client.query(
    `INSERT INTO doc.entity_document (institute_id, entity_type, entity_id, document_id, purpose, linked_by)
     VALUES ($1, 'PROPOSAL', $2, $3, $4, $5)`,
    [ctx.instituteId, ctx.proposalId, document.rows[0].document_id, confidentiality, ctx.userId],
  );
  return { documentId: document.rows[0].document_id, confidentiality };
}

export async function setDocumentConfidentiality(client, ctx) {
  const document = await client.query(
    `SELECT document_id, confidentiality FROM doc.document WHERE document_id = $1 FOR UPDATE`,
    [ctx.documentId],
  );
  if (!document.rows[0]) throw fail(404, "document_not_found");
  if (!["NORMAL", "RESTRICTED"].includes(ctx.confidentiality)) throw fail(400, "confidentiality_invalid");
  const current = document.rows[0].confidentiality;
  if ((current === "RESTRICTED" || ctx.confidentiality === "RESTRICTED") && !ctx.allowRestricted) {
    throw fail(403, "restricted_change");
  }
  await client.query(
    `UPDATE doc.document SET confidentiality = $2, updated_at = now(), updated_by = $3 WHERE document_id = $1`,
    [ctx.documentId, ctx.confidentiality, ctx.userId],
  );
  return { documentId: ctx.documentId, confidentiality: ctx.confidentiality };
}

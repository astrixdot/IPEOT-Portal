import express from "express";
import { pool } from "../db.js";
import { sendError } from "../http.js";
import { actionPermission, canReadRestricted, portfolioScope } from "../dnt-rules.js";
import {
  agreeChange,
  answerClarification,
  applyAction,
  cancelMeeting,
  claimReview,
  createMeeting,
  freezeMeeting,
  listActions,
  raiseChange,
  readRestrictedDocument,
  recordDecision,
  registerInitiative,
  releaseReview,
  runToleranceJob,
  saveDocument,
  saveInitiative,
  savePlan,
  setDocumentConfidentiality,
} from "../dnt-engine.js";

const router = express.Router();

function instituteId(user) {
  return user?.instituteId || null;
}

function requirePerm(...permissions) {
  return (req, res, next) => {
    const perms = req.session?.user?.permissions || [];
    const roles = req.session?.user?.roles || [];
    if (roles.some((role) => role.code === "SYS_ADMIN") || permissions.some((permission) => perms.includes(permission))) return next();
    return res.status(403).json({ error: "forbidden", permission: permissions.join("|") });
  };
}

async function withTenant(client, user, fn) {
  if (user?.instituteId) await client.query(`SELECT set_config('app.institute_id', $1, true)`, [String(user.instituteId)]);
  if (user?.id) await client.query(`SELECT set_config('app.user_id', $1, true)`, [String(user.id)]);
  return fn(client);
}

function handleTx(fn, status = 200) {
  return async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const out = await withTenant(client, req.session.user, (c) => fn(c, req));
      await client.query("COMMIT");
      if (!res.headersSent) res.status(status).json(out ?? { ok: true });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      if (err.status) return res.status(err.status).json({ error: err.code || err.message, message: err.message, details: err.details });
      return sendError(res, err);
    } finally {
      client.release();
    }
  };
}

function key(req) {
  return req.get("Idempotency-Key") || req.body?.idempotencyKey || null;
}

function scopeFilter(user, params) {
  const scope = portfolioScope(user.roles || []);
  if (scope.kind === "institute") return "TRUE";
  const parts = [];
  for (const departmentId of scope.departmentIds) {
    params.push(departmentId);
    parts.push(`p.department_id = $${params.length}`);
  }
  for (const workCentreId of scope.workCentreIds) {
    params.push(workCentreId);
    parts.push(`p.work_centre_id = $${params.length}`);
  }
  if (scope.reviewTypes.length) {
    params.push(user.id);
    const userParam = `$${params.length}`;
    const types = scope.reviewTypes.map((type) => {
      params.push(type);
      return `$${params.length}`;
    });
    parts.push(`EXISTS (
      SELECT 1 FROM pragati.initiative_review ir
      WHERE ir.proposal_id = p.proposal_id
        AND ir.review_type IN (${types.join(", ")})
        AND (ir.assigned_to_user_id IS NULL OR ir.assigned_to_user_id = ${userParam})
    )`);
  }
  return parts.length ? `(${parts.join(" OR ")})` : "FALSE";
}

router.get("/branding", handleTx(async (c, req) => {
  const user = req.session.user;
  if (!user?.id) {
    const err = new Error("forbidden");
    err.status = 401;
    err.code = "forbidden";
    throw err;
  }
  const { rows } = await c.query(
    `SELECT config_key, config_value FROM core.institute_config
     WHERE institute_id = $1 AND config_key LIKE 'branding.%'`,
    [instituteId(user)],
  );
  const branding = {};
  for (const row of rows) branding[row.config_key.slice("branding.".length)] = row.config_value;
  const scope = await c.query(
    `SELECT r.role_code, d.department_name, wc.work_centre_name
     FROM core.user_role_assignment a
     JOIN core.role r ON r.role_id = a.role_id
     LEFT JOIN master.department d ON d.department_id = a.department_id
     LEFT JOIN master.work_centre wc ON wc.work_centre_id = a.work_centre_id
     WHERE a.user_id = $1 AND a.institute_id = $2 AND a.is_active AND a.revoked_at IS NULL`,
    [user.id, instituteId(user)],
  );
  return { branding, assignments: scope.rows };
}));

router.get("/dnt/notifications", handleTx(async (c, req) => {
  const user = req.session.user;
  const { rows } = await c.query(
    `SELECT notification_id, subject, body, status, created_at
     FROM notif.notification
     WHERE user_id = $1 AND institute_id = $2
     ORDER BY notification_id DESC
     LIMIT 30`,
    [user.id, instituteId(user)],
  );
  return { notifications: rows, unread: rows.filter((row) => row.status === "UNREAD").length };
}));

router.post("/dnt/initiatives", requirePerm("DNT_SUBMIT"), handleTx(async (c, req) => {
  const user = req.session.user;
  const workCentreId = user.roles?.find((role) => role.code === "WC_COORDINATOR")?.workCentreId || user.workCentreId;
  return registerInitiative(c, {
    instituteId: instituteId(user),
    userId: user.id,
    workCentreId,
    categoryCode: req.body?.categoryCode,
    title: req.body?.title,
    implementationMode: req.body?.implementationMode,
    priority: req.body?.priority,
    idempotencyKey: key(req),
  });
}, 201));

router.put("/dnt/initiatives/:id", requirePerm("DNT_SUBMIT", "DNT_REWORK"), handleTx(async (c, req) => {
  const user = req.session.user;
  return saveInitiative(c, { instituteId: instituteId(user), userId: user.id, proposalId: req.params.id, values: req.body || {} });
}));

router.get("/dnt/initiatives", requirePerm("DNT_PORTFOLIO_READ"), handleTx(async (c, req) => {
  const params = [];
  const where = scopeFilter(req.session.user, params);
  const { rows } = await c.query(
    `SELECT p.proposal_id, p.proposal_no, p.status, p.priority, p.department_id, st.stage_code, v.title,
            v.version_no, v.problem_statement,
            dep.department_name AS vertical, cat.category_name, wc.work_centre_name,
            plan.planned_end, ret.remarks AS return_remarks, ret.performed_at AS returned_at,
            open_review.open_reviews, entered.performed_at AS entered_stage_at,
            approved.performed_at AS approved_at, owner.name AS business_owner, prior.decision AS prior_decision
     FROM pragati.proposal p
     JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     JOIN wf.workflow_definition wd ON wd.workflow_id = wi.workflow_id AND wd.workflow_code = 'DNT_INITIATIVE'
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     LEFT JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
     LEFT JOIN master.department dep ON dep.department_id = p.department_id
     LEFT JOIN master.project_category cat ON cat.category_id = p.category_id
     LEFT JOIN master.work_centre wc ON wc.work_centre_id = p.work_centre_id
     LEFT JOIN LATERAL (
       SELECT planned_end FROM pragati.initiative_plan
       WHERE proposal_id = p.proposal_id
       ORDER BY baseline_no DESC, revision_no DESC LIMIT 1
     ) plan ON true
     LEFT JOIN LATERAL (
       SELECT e.remarks, e.performed_at FROM wf.workflow_event_log e
       WHERE e.instance_id = p.workflow_instance_id AND e.action_code = 'RETURN'
       ORDER BY e.event_id DESC LIMIT 1
     ) ret ON true
     LEFT JOIN LATERAL (
       SELECT e.performed_at FROM wf.workflow_event_log e
       WHERE e.instance_id = p.workflow_instance_id AND e.to_stage_id = wi.current_stage_id
       ORDER BY e.event_id DESC LIMIT 1
     ) entered ON true
     LEFT JOIN LATERAL (
       SELECT e.performed_at FROM wf.workflow_event_log e
       JOIN wf.workflow_stage ts ON ts.stage_id = e.to_stage_id AND ts.stage_code = 'DNT_ASSIGN'
       WHERE e.instance_id = p.workflow_instance_id AND e.action_code = 'APPROVE'
       ORDER BY e.event_id DESC LIMIT 1
     ) approved ON true
     LEFT JOIN LATERAL (
       SELECT name FROM pragati.proposal_officer
       WHERE proposal_id = p.proposal_id AND officer_level = 'BUSINESS_OWNER'
       ORDER BY proposal_officer_id LIMIT 1
     ) owner ON true
     LEFT JOIN LATERAL (
       SELECT td.decision FROM pragati.tac_agenda_item ai
       JOIN pragati.tac_decision td ON td.agenda_item_id = ai.agenda_item_id
       WHERE ai.proposal_id = p.proposal_id
       ORDER BY ai.agenda_item_id DESC LIMIT 1
     ) prior ON true
     LEFT JOIN LATERAL (
       SELECT string_agg(label, ', ' ORDER BY label) AS open_reviews
       FROM (
         SELECT review_type || ' ' || status AS label
         FROM pragati.initiative_review
         WHERE proposal_id = p.proposal_id AND status IN ('REQUESTED', 'IN_PROGRESS') AND confidentiality IS DISTINCT FROM 'RESTRICTED'
         UNION ALL
         SELECT review_type || ' ' || status
         FROM pragati.dnt_restricted_markers(p.proposal_id)
         WHERE kind = 'review' AND status IN ('REQUESTED', 'IN_PROGRESS')
       ) names
     ) open_review ON true
     WHERE ${where}
     ORDER BY p.proposal_id DESC
     LIMIT 100`,
    params,
  );
  return { initiatives: rows };
}));

router.get("/dnt/catalogue", requirePerm("DNT_SUBMIT", "DNT_REWORK", "DNT_PORTFOLIO_READ"), handleTx(async (c, req) => {
  const institute = instituteId(req.session.user);
  const { rows: categories } = await c.query(
    `SELECT category_code, category_name FROM master.project_category
     WHERE institute_id = $1 AND selectable_at_submission ORDER BY category_name`,
    [institute],
  );
  const { rows: fields } = await c.query(
    `SELECT pg.page_key, pg.name AS page_name, s.prefix, s.name AS section_name, f.field_key, f.label,
            f.field_type, f.required, f.options, f.position
     FROM master.form_page pg
     JOIN master.form_section s ON s.page_id = pg.page_id AND s.institute_id = pg.institute_id
     JOIN master.form_field f ON f.section_id = s.section_id AND f.institute_id = pg.institute_id
     WHERE pg.institute_id = $1
     ORDER BY pg.position, s.position, f.position`,
    [institute],
  );
  const { rows: verticals } = await c.query(
    `SELECT department_id, department_code, department_name FROM master.department
     WHERE institute_id = $1 AND department_kind = 'VERTICAL' AND is_active ORDER BY department_name`,
    [institute],
  );
  return { categories, fields, verticals };
}));

router.get("/dnt/officials", requirePerm("REVIEW_REQUEST"), handleTx(async (c, req) => {
  const role = req.query.role === "CISO_OFFICIAL" ? "CISO_OFFICIAL" : "CIS_OFFICIAL";
  const { rows } = await c.query(
    `SELECT u.user_id, u.full_name, u.cpf_no
     FROM core.user_role_assignment a
     JOIN core.role r ON r.role_id = a.role_id AND r.role_code = $2
     JOIN core.user_account u ON u.user_id = a.user_id
     WHERE a.institute_id = $1 AND a.is_active AND a.revoked_at IS NULL
     ORDER BY u.full_name`,
    [instituteId(req.session.user), role],
  );
  return { officials: rows };
}));

router.get("/dnt/meetings", requirePerm("DGC_MEETING_MANAGE", "DGC_DECIDE"), handleTx(async (c, req) => {
  const { rows } = await c.query(
    `SELECT m.meeting_id, m.meeting_no, m.meeting_date, m.venue, m.status,
            (SELECT count(*)::int FROM pragati.tac_agenda_item ai WHERE ai.meeting_id = m.meeting_id) AS line_count
     FROM pragati.tac_meeting m
     JOIN master.committee c ON c.committee_id = m.committee_id AND c.committee_code = 'DGC'
     WHERE m.institute_id = $1
     ORDER BY m.meeting_date DESC, m.meeting_id DESC`,
    [instituteId(req.session.user)],
  );
  const members = await c.query(
    `SELECT u.full_name
     FROM core.user_role_assignment a
     JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'DGC_MEMBER'
     JOIN core.user_account u ON u.user_id = a.user_id
     WHERE a.institute_id = $1 AND a.is_active AND a.revoked_at IS NULL
     ORDER BY u.full_name`,
    [instituteId(req.session.user)],
  );
  return { meetings: rows, members: members.rows.map((row) => row.full_name) };
}));

router.get("/dnt/meetings/:id", requirePerm("DGC_MEETING_MANAGE", "DGC_DECIDE"), handleTx(async (c, req) => {
  const meeting = await c.query(
    `SELECT m.meeting_id, m.meeting_no, m.meeting_date, m.status
     FROM pragati.tac_meeting m WHERE m.meeting_id = $1`,
    [req.params.id],
  );
  const { rows } = await c.query(
    `SELECT ai.agenda_item_id, ai.proposal_id, ai.seq_no, ai.carried_from_agenda_item_id,
            p.proposal_no, v.title, st.stage_code, dep.department_name AS vertical,
            td.decision, td.remarks,
            plan.planned_end,
            cis.status AS cis_status, ciso.status AS ciso_status
     FROM pragati.tac_agenda_item ai
     JOIN pragati.proposal p ON p.proposal_id = ai.proposal_id
     LEFT JOIN master.department dep ON dep.department_id = p.department_id
     LEFT JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     LEFT JOIN pragati.tac_decision td ON td.agenda_item_id = ai.agenda_item_id
     LEFT JOIN LATERAL (
       SELECT planned_end FROM pragati.initiative_plan
       WHERE proposal_id = p.proposal_id AND baseline_no = 0 AND status = 'INDICATIVE'
       ORDER BY revision_no DESC LIMIT 1
     ) plan ON true
     LEFT JOIN LATERAL (
       SELECT status FROM pragati.initiative_review
       WHERE proposal_id = p.proposal_id AND review_type = 'CIS' AND phase = 'PRELIM'
       ORDER BY review_id DESC LIMIT 1
     ) cis ON true
     LEFT JOIN LATERAL (
       SELECT status FROM pragati.initiative_review
       WHERE proposal_id = p.proposal_id AND review_type = 'CISO' AND phase = 'PRELIM'
       ORDER BY review_id DESC LIMIT 1
     ) ciso ON true
     WHERE ai.meeting_id = $1
     ORDER BY ai.seq_no`,
    [req.params.id],
  );
  return { meeting: meeting.rows[0] || null, items: rows };
}));

router.get("/dnt/portfolio", requirePerm("DNT_PORTFOLIO_READ", "DGC_DECIDE"), handleTx(async (c) => {
  const { rows } = await c.query(
    `SELECT di_number, title, vertical, category, priority, workflow_stage, planned_end, forecast_end,
            cumulative_delay_days, open_change_requests, last_dgc_decision, cis_status, ciso_status
     FROM rpt.v_dgc_portfolio
     ORDER BY di_number NULLS LAST`,
  );
  return { portfolio: rows };
}));

router.get("/dnt/initiatives/:id", requirePerm("DNT_PORTFOLIO_READ"), handleTx(async (c, req) => {
  const params = [req.params.id];
  const where = scopeFilter(req.session.user, params);
  const { rows } = await c.query(
    `SELECT p.proposal_id, p.proposal_no, p.acknowledgement_no, p.status, p.priority, p.department_id, st.stage_code,
            v.title, v.problem_statement, v.version_no, wc.work_centre_name, cat.category_name, owner.name AS business_owner
     FROM pragati.proposal p
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     LEFT JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
     LEFT JOIN master.work_centre wc ON wc.work_centre_id = p.work_centre_id
     LEFT JOIN master.project_category cat ON cat.category_id = p.category_id
     LEFT JOIN LATERAL (
       SELECT name FROM pragati.proposal_officer
       WHERE proposal_id = p.proposal_id AND officer_level = 'BUSINESS_OWNER'
       ORDER BY proposal_officer_id LIMIT 1
     ) owner ON true
     WHERE p.proposal_id = $1 AND ${where}`,
    params,
  );
  if (!rows[0]) {
    const err = new Error("initiative_not_found");
    err.status = 404;
    err.code = "initiative_not_found";
    throw err;
  }
  const id = req.params.id;
  const user = req.session.user;
  const gaps = await c.query(
    `SELECT f.label
     FROM master.form_field f
     JOIN pragati.proposal p ON p.proposal_id = $1
     JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
     LEFT JOIN pragati.proposal_section ps ON ps.version_id = v.version_id AND ps.section_id = f.section_id
     WHERE f.institute_id = p.institute_id AND f.required
       AND (
         (f.version_column IS NOT NULL AND btrim(COALESCE(to_jsonb(v) ->> f.version_column, '')) = '')
         OR (
           f.version_column IS NULL
           AND (
             jsonb_typeof(COALESCE(ps.data, '[]'::jsonb)) <> 'array'
             OR NOT EXISTS (
               SELECT 1 FROM jsonb_array_elements(ps.data) elem
               WHERE elem->>'name' = f.field_key AND btrim(COALESCE(elem->>'value', '')) <> ''
             )
           )
           AND NOT (f.field_key = 'business_owner' AND EXISTS (
             SELECT 1 FROM pragati.proposal_officer o
             WHERE o.proposal_id = p.proposal_id AND o.officer_level = 'BUSINESS_OWNER' AND btrim(COALESCE(o.name, '')) <> ''
           ))
         )
       )`,
    [id],
  );
  const similar = rows[0].title
    ? await c.query(
      `SELECT p2.proposal_no, v2.title, similarity(lower(v2.title), lower($2)) AS score
       FROM pragati.proposal p2
       JOIN pragati.proposal_version v2 ON v2.version_id = p2.current_version_id
       WHERE p2.institute_id = $1 AND p2.proposal_id <> $3 AND v2.title IS NOT NULL
         AND similarity(lower(v2.title), lower($2)) >= 0.4
       ORDER BY score DESC
       LIMIT 5`,
      [instituteId(user), rows[0].title, id],
    )
    : { rows: [] };
  const versions = await c.query(
    `SELECT version_id, version_no, title, problem_statement, scope_of_work, expected_deliverables, change_reason, created_at
     FROM pragati.proposal_version WHERE proposal_id = $1 ORDER BY version_no`,
    [id],
  );
  const plans = await c.query(
    `SELECT plan_id, baseline_no, revision_no, status, planned_start, planned_end
     FROM pragati.initiative_plan WHERE proposal_id = $1 ORDER BY baseline_no, revision_no`,
    [id],
  );
  const milestones = await c.query(
    `SELECT m.plan_id, m.milestone_code, m.milestone_name, m.planned_end, m.status, m.is_deployment_gate
     FROM pragati.plan_milestone m
     JOIN pragati.initiative_plan p ON p.plan_id = m.plan_id
     WHERE p.proposal_id = $1 ORDER BY m.plan_id, m.seq_no`,
    [id],
  );
  const reviewRows = await c.query(
    `SELECT review_id, review_type, phase, status, confidentiality, findings, conditions, assigned_to_user_id
     FROM pragati.initiative_review WHERE proposal_id = $1 ORDER BY review_id`,
    [id],
  );
  const reviews = reviewRows.rows.map((review) => {
    if (review.confidentiality === "RESTRICTED" && !canReadRestricted(user, rows[0].department_id)) {
      return { review_id: review.review_id, review_type: review.review_type, phase: review.phase, status: review.status, confidentiality: "RESTRICTED", restricted: true };
    }
    return review;
  });
  if (!canReadRestricted(user, rows[0].department_id)) {
    const markers = await c.query(
      `SELECT kind, review_id, review_type, phase, status, document_id FROM pragati.dnt_restricted_markers($1)`,
      [id],
    );
    const seenReviews = new Set(reviews.map((review) => String(review.review_id)));
    for (const marker of markers.rows) {
      if (marker.kind === "review" && !seenReviews.has(String(marker.review_id))) {
        reviews.push({
          review_id: marker.review_id,
          review_type: marker.review_type,
          phase: marker.phase,
          status: marker.status,
          confidentiality: "RESTRICTED",
          restricted: true,
        });
      }
    }
    rows[0].restrictedDocumentIds = markers.rows.filter((marker) => marker.kind === "document").map((marker) => marker.document_id);
  }
  const decisions = await c.query(
    `SELECT m.meeting_no, m.meeting_date, ai.agenda_item_id, ai.carried_from_agenda_item_id, td.decision, td.remarks
     FROM pragati.tac_agenda_item ai
     JOIN pragati.tac_meeting m ON m.meeting_id = ai.meeting_id
     LEFT JOIN pragati.tac_decision td ON td.agenda_item_id = ai.agenda_item_id
     WHERE ai.proposal_id = $1 ORDER BY ai.agenda_item_id`,
    [id],
  );
  const documents = await c.query(
    `SELECT d.document_id, d.title, d.confidentiality, v.file_name
     FROM doc.entity_document ed
     JOIN doc.document d ON d.document_id = ed.document_id
     LEFT JOIN doc.document_version v ON v.version_id = d.current_version_id
     WHERE ed.entity_type = 'PROPOSAL' AND ed.entity_id = $1 AND d.is_deleted = false`,
    [id],
  );
  const events = await c.query(
    `SELECT e.action_code, e.remarks, e.performed_at, fs.stage_code AS from_stage, ts.stage_code AS to_stage
     FROM wf.workflow_event_log e
     JOIN pragati.proposal p ON p.workflow_instance_id = e.instance_id
     LEFT JOIN wf.workflow_stage fs ON fs.stage_id = e.from_stage_id
     LEFT JOIN wf.workflow_stage ts ON ts.stage_id = e.to_stage_id
     WHERE p.proposal_id = $1 ORDER BY e.event_id`,
    [id],
  );
  const workstreams = await c.query(
    `SELECT stream, status FROM pragati.initiative_workstream WHERE proposal_id = $1 ORDER BY stream`,
    [id],
  );
  const clarifications = await c.query(
    `SELECT clarification_id, question, response, status FROM pragati.proposal_clarification WHERE proposal_id = $1 ORDER BY clarification_id`,
    [id],
  );
  const changes = await c.query(
    `SELECT change_request_id, delay_days, cumulative_delay_days, tolerance_days, route, status, reason, workflow_instance_id
     FROM pragati.schedule_change_request WHERE proposal_id = $1 ORDER BY change_request_id`,
    [id],
  );
  return {
    ...rows[0],
    missingFields: gaps.rows.map((row) => row.label),
    similar: similar.rows,
    versions: versions.rows,
    plans: plans.rows,
    milestones: milestones.rows,
    reviews,
    decisions: decisions.rows,
    documents: [
      ...documents.rows.map((doc) => (
        doc.confidentiality === "RESTRICTED" && !canReadRestricted(user, rows[0].department_id)
          ? { document_id: doc.document_id, confidentiality: "RESTRICTED", restricted: true }
          : doc
      )),
      ...(rows[0].restrictedDocumentIds || [])
        .filter((documentId) => !documents.rows.some((doc) => String(doc.document_id) === String(documentId)))
        .map((documentId) => ({ document_id: documentId, confidentiality: "RESTRICTED", restricted: true })),
    ],
    events: events.rows,
    workstreams: workstreams.rows,
    clarifications: clarifications.rows,
    changes: changes.rows,
  };
}));

router.get("/dnt/initiatives/:id/actions", handleTx(async (c, req) => {
  const user = req.session.user;
  const params = [req.params.id];
  const where = scopeFilter(user, params);
  const proposal = await c.query(
    `SELECT p.workflow_instance_id FROM pragati.proposal p WHERE p.proposal_id = $1 AND ${where}`,
    params,
  );
  if (!proposal.rows[0]) {
    const err = new Error("initiative_not_found");
    err.status = 404;
    err.code = "initiative_not_found";
    throw err;
  }
  return listActions(c, {
    instanceId: proposal.rows[0].workflow_instance_id,
    permissions: user.permissions || [],
    admin: (user.roles || []).some((role) => role.code === "SYS_ADMIN"),
  });
}));

router.post("/dnt/initiatives/:id/actions", handleTx(async (c, req) => {
  const user = req.session.user;
  const params = [req.params.id];
  const where = scopeFilter(user, params);
  const proposal = await c.query(
    `SELECT p.workflow_instance_id, wd.workflow_code, st.stage_code
     FROM pragati.proposal p
     JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     JOIN wf.workflow_definition wd ON wd.workflow_id = wi.workflow_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     WHERE p.proposal_id = $1 AND ${where}`,
    params,
  );
  if (!proposal.rows[0]) {
    const err = new Error("initiative_not_found");
    err.status = 404;
    err.code = "initiative_not_found";
    throw err;
  }
  const permission = actionPermission(proposal.rows[0].workflow_code, proposal.rows[0].stage_code, req.body?.action);
  const perms = user.permissions || [];
  if (!permission || (!perms.includes(permission) && !(user.roles || []).some((role) => role.code === "SYS_ADMIN"))) {
    const err = new Error("forbidden");
    err.status = 403;
    err.code = "forbidden";
    throw err;
  }
  return applyAction(c, {
    instituteId: instituteId(user),
    userId: user.id,
    instanceId: proposal.rows[0].workflow_instance_id,
    actionCode: req.body.action,
    remarks: req.body.remarks,
    idempotencyKey: key(req),
    payload: req.body,
  });
}));

router.put("/dnt/initiatives/:id/plan", requirePerm("PLAN_EDIT"), handleTx(async (c, req) => {
  const user = req.session.user;
  return savePlan(c, {
    instituteId: instituteId(user),
    userId: user.id,
    proposalId: req.params.id,
    plannedStart: req.body?.plannedStart,
    plannedEnd: req.body?.plannedEnd,
    milestones: req.body?.milestones || [],
  });
}));

router.post("/dnt/initiatives/:id/changes", requirePerm("CHANGE_REQUEST_RAISE"), handleTx(async (c, req) => {
  const user = req.session.user;
  return raiseChange(c, {
    instituteId: instituteId(user),
    userId: user.id,
    proposalId: req.params.id,
    plannedEnd: req.body?.plannedEnd,
    reason: req.body?.reason,
    idempotencyKey: key(req),
  });
}, 201));

router.post("/dnt/changes/:id/agree", requirePerm("PLAN_AGREE"), handleTx(async (c, req) => {
  const user = req.session.user;
  return agreeChange(c, { instituteId: instituteId(user), userId: user.id, changeRequestId: req.params.id, idempotencyKey: key(req), remarks: req.body?.remarks });
}));

router.post("/dnt/changes/:id/decide", requirePerm("CHANGE_REQUEST_DECIDE"), handleTx(async (c, req) => {
  const user = req.session.user;
  const request = await c.query(`SELECT workflow_instance_id FROM pragati.schedule_change_request WHERE change_request_id = $1`, [req.params.id]);
  return applyAction(c, {
    instituteId: instituteId(user),
    userId: user.id,
    instanceId: request.rows[0]?.workflow_instance_id,
    actionCode: req.body?.action,
    remarks: req.body?.remarks,
    idempotencyKey: key(req),
  });
}));

router.get("/dnt/reviews", requirePerm("CIS_REVIEW", "CISO_REVIEW"), handleTx(async (c, req) => {
  const user = req.session.user;
  const scope = portfolioScope(user.roles || []);
  if (!scope.reviewTypes?.length && scope.kind !== "institute") return { reviews: [] };
  const permissions = user.permissions || [];
  const asked = req.query.type === "CIS" || req.query.type === "CISO" ? req.query.type : null;
  const types = (scope.reviewTypes || ["CIS", "CISO"]).filter((type) => {
    if (asked && type !== asked) return false;
    return type === "CISO" ? permissions.includes("CISO_REVIEW") : permissions.includes("CIS_REVIEW");
  });
  if (!types.length) return { reviews: [] };
  const params = [user.id];
  const placeholders = types.map((type) => {
    params.push(type);
    return `$${params.length}`;
  });
  const { rows } = await c.query(
    `SELECT r.review_id, r.proposal_id, r.review_type, r.phase, r.status, r.assigned_to_user_id, p.proposal_no, v.title
     FROM pragati.initiative_review r
     JOIN pragati.proposal p ON p.proposal_id = r.proposal_id
     LEFT JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
     WHERE r.review_type IN (${placeholders.join(", ")})
       AND r.status IN ('REQUESTED', 'IN_PROGRESS')
       AND (r.assigned_to_user_id IS NULL OR r.assigned_to_user_id = $1)
     ORDER BY r.review_id`,
    params,
  );
  return { reviews: rows };
}));

router.post("/dnt/reviews/:id/claim", requirePerm("CIS_REVIEW", "CISO_REVIEW"), handleTx(async (c, req) => {
  const user = req.session.user;
  const review = await c.query(`SELECT review_type FROM pragati.initiative_review WHERE review_id = $1`, [req.params.id]);
  const permission = review.rows[0]?.review_type === "CISO" ? "CISO_REVIEW" : "CIS_REVIEW";
  if (!(user.permissions || []).includes(permission)) {
    const err = new Error("forbidden");
    err.status = 403;
    err.code = "forbidden";
    throw err;
  }
  return claimReview(c, { reviewId: req.params.id, userId: user.id, permission });
}));

router.post("/dnt/reviews/:id/release", requirePerm("CIS_REVIEW", "CISO_REVIEW"), handleTx(async (c, req) => {
  return releaseReview(c, { reviewId: req.params.id, userId: req.session.user.id });
}));

router.post("/dnt/reviews/:id/actions", requirePerm("CIS_REVIEW", "CISO_REVIEW"), handleTx(async (c, req) => {
  const user = req.session.user;
  const review = await c.query(
    `SELECT r.workflow_instance_id, r.review_type, wd.workflow_code, st.stage_code
     FROM pragati.initiative_review r
     JOIN wf.workflow_instance wi ON wi.instance_id = r.workflow_instance_id
     JOIN wf.workflow_definition wd ON wd.workflow_id = wi.workflow_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     WHERE r.review_id = $1`,
    [req.params.id],
  );
  const permission = actionPermission(review.rows[0]?.workflow_code, review.rows[0]?.stage_code, req.body?.action);
  if (!permission || !(user.permissions || []).includes(permission)) {
    const err = new Error("forbidden");
    err.status = 403;
    err.code = "forbidden";
    throw err;
  }
  return applyAction(c, {
    instituteId: instituteId(user),
    userId: user.id,
    instanceId: review.rows[0].workflow_instance_id,
    actionCode: req.body.action,
    remarks: req.body?.remarks,
    idempotencyKey: key(req),
    payload: req.body,
  });
}));

router.get("/dnt/reviews/:id", requirePerm("CIS_REVIEW", "CISO_REVIEW", "RESTRICTED_DOC_READ"), handleTx(async (c, req) => {
  const { rows } = await c.query(
    `SELECT r.review_id, r.review_type, r.phase, r.status, r.confidentiality, r.findings, r.conditions, p.department_id
     FROM pragati.initiative_review r
     JOIN pragati.proposal p ON p.proposal_id = r.proposal_id
     WHERE r.review_id = $1`,
    [req.params.id],
  );
  if (!rows[0]) {
    const err = new Error("review_not_found");
    err.status = 404;
    err.code = "review_not_found";
    throw err;
  }
  if (rows[0].confidentiality === "RESTRICTED" && !canReadRestricted(req.session.user, rows[0].department_id)) {
    const err = new Error("restricted_review");
    err.status = 403;
    err.code = "restricted_review";
    throw err;
  }
  return rows[0];
}));

router.post("/dnt/meetings", requirePerm("DGC_MEETING_MANAGE"), handleTx(async (c, req) => {
  const user = req.session.user;
  return createMeeting(c, { instituteId: instituteId(user), userId: user.id, meetingNo: req.body?.meetingNo, meetingDate: req.body?.meetingDate, venue: req.body?.venue });
}, 201));

router.post("/dnt/meetings/:id/freeze", requirePerm("DGC_MEETING_MANAGE"), handleTx(async (c, req) => {
  const user = req.session.user;
  return freezeMeeting(c, { instituteId: instituteId(user), userId: user.id, meetingId: req.params.id, idempotencyKey: key(req) });
}));

router.post("/dnt/meetings/:id/items/:itemId/decision", requirePerm("DGC_DECIDE"), handleTx(async (c, req) => {
  const user = req.session.user;
  return recordDecision(c, {
    instituteId: instituteId(user),
    userId: user.id,
    meetingId: req.params.id,
    agendaItemId: req.params.itemId,
    decision: req.body?.decision,
    remarks: req.body?.remarks,
    idempotencyKey: key(req),
  });
}));

router.post("/dnt/meetings/:id/cancel", requirePerm("DGC_MEETING_MANAGE"), handleTx(async (c, req) => {
  const user = req.session.user;
  return cancelMeeting(c, { instituteId: instituteId(user), userId: user.id, meetingId: req.params.id, idempotencyKey: key(req) });
}));

router.post("/dnt/clarifications/:id/answer", requirePerm("DGC_CLARIFY"), handleTx(async (c, req) => {
  const user = req.session.user;
  return answerClarification(c, {
    instituteId: instituteId(user),
    userId: user.id,
    clarificationId: req.params.id,
    response: req.body?.response,
    idempotencyKey: key(req),
  });
}));

function documentWrite(user) {
  const perms = user.permissions || [];
  return ["PLAN_EDIT", "CIS_REVIEW", "CISO_REVIEW", "DNT_PORTFOLIO_READ"].some((permission) => perms.includes(permission));
}

router.post("/dnt/initiatives/:id/documents", handleTx(async (c, req) => {
  const user = req.session.user;
  if (!documentWrite(user)) {
    const err = new Error("forbidden");
    err.status = 403;
    err.code = "forbidden";
    throw err;
  }
  const proposal = await c.query(`SELECT department_id FROM pragati.proposal WHERE proposal_id = $1`, [req.params.id]);
  return saveDocument(c, {
    instituteId: instituteId(user),
    userId: user.id,
    proposalId: req.params.id,
    title: req.body?.title,
    fileName: req.body?.fileName || "document",
    mime: req.body?.mime,
    confidentiality: req.body?.confidentiality || "NORMAL",
    allowRestricted: canReadRestricted(user, proposal.rows[0]?.department_id || null),
  });
}, 201));

router.patch("/dnt/documents/:id", handleTx(async (c, req) => {
  const user = req.session.user;
  if (!documentWrite(user)) {
    const err = new Error("forbidden");
    err.status = 403;
    err.code = "forbidden";
    throw err;
  }
  const linked = await c.query(
    `SELECT p.department_id FROM doc.entity_document ed
     JOIN pragati.proposal p ON p.institute_id = ed.institute_id AND p.proposal_id = ed.entity_id
     WHERE ed.document_id = $1 AND ed.entity_type = 'PROPOSAL' LIMIT 1`,
    [req.params.id],
  );
  return setDocumentConfidentiality(c, {
    instituteId: instituteId(user),
    userId: user.id,
    documentId: req.params.id,
    confidentiality: req.body?.confidentiality,
    allowRestricted: canReadRestricted(user, linked.rows[0]?.department_id || null),
  });
}));

router.get("/dnt/ciso/documents/:id", requirePerm("CISO_REVIEW"), handleTx(async (c, req) => {
  const user = req.session.user;
  return readRestrictedDocument(c, {
    instituteId: instituteId(user),
    userId: user.id,
    documentId: req.params.id,
    allow: canReadRestricted(user, null) || (user.roles || []).some((role) => role.code === "CISO_OFFICIAL"),
  });
}));

router.get("/dnt/documents/:id", handleTx(async (c, req) => {
  const user = req.session.user;
  const linked = await c.query(
    `SELECT p.department_id
     FROM doc.entity_document ed
     JOIN pragati.proposal p ON p.institute_id = ed.institute_id AND p.proposal_id = ed.entity_id
     WHERE ed.document_id = $1 AND ed.entity_type = 'PROPOSAL'
     LIMIT 1`,
    [req.params.id],
  );
  return readRestrictedDocument(c, {
    instituteId: instituteId(user),
    userId: user.id,
    documentId: req.params.id,
    allow: canReadRestricted(user, linked.rows[0]?.department_id || null),
  });
}));

router.post("/dnt/jobs/tolerance", requirePerm("DNT_JOB_RUN"), handleTx(async (c, req) => {
  return runToleranceJob(c, instituteId(req.session.user));
}));

export default router;

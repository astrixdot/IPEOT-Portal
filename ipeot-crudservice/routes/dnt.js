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
    `SELECT p.proposal_id, p.proposal_no, p.status, p.priority, p.department_id, st.stage_code, v.title
     FROM pragati.proposal p
     JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     JOIN wf.workflow_definition wd ON wd.workflow_id = wi.workflow_id AND wd.workflow_code = 'DNT_INITIATIVE'
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     LEFT JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
     WHERE ${where}
     ORDER BY p.proposal_id DESC
     LIMIT 100`,
    params,
  );
  return { initiatives: rows };
}));

router.get("/dnt/initiatives/:id", requirePerm("DNT_PORTFOLIO_READ"), handleTx(async (c, req) => {
  const params = [req.params.id];
  const where = scopeFilter(req.session.user, params);
  const { rows } = await c.query(
    `SELECT p.proposal_id, p.proposal_no, p.acknowledgement_no, p.status, p.priority, p.department_id, st.stage_code, v.title
     FROM pragati.proposal p
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     LEFT JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
     WHERE p.proposal_id = $1 AND ${where}`,
    params,
  );
  if (!rows[0]) {
    const err = new Error("initiative_not_found");
    err.status = 404;
    err.code = "initiative_not_found";
    throw err;
  }
  return rows[0];
}));

router.get("/dnt/initiatives/:id/actions", handleTx(async (c, req) => {
  const user = req.session.user;
  const proposal = await c.query(`SELECT workflow_instance_id FROM pragati.proposal WHERE proposal_id = $1`, [req.params.id]);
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
  const proposal = await c.query(
    `SELECT p.workflow_instance_id, wd.workflow_code, st.stage_code
     FROM pragati.proposal p
     JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     JOIN wf.workflow_definition wd ON wd.workflow_id = wi.workflow_id
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     WHERE p.proposal_id = $1`,
    [req.params.id],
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
  const params = [user.id];
  const types = (scope.reviewTypes || ["CIS", "CISO"]).map((type) => {
    params.push(type);
    return `$${params.length}`;
  });
  const { rows } = await c.query(
    `SELECT r.review_id, r.proposal_id, r.review_type, r.phase, r.status, r.assigned_to_user_id, p.proposal_no, v.title
     FROM pragati.initiative_review r
     JOIN pragati.proposal p ON p.proposal_id = r.proposal_id
     LEFT JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
     WHERE r.review_type IN (${types.join(", ")})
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
  return createMeeting(c, { instituteId: instituteId(user), userId: user.id, meetingNo: req.body?.meetingNo, meetingDate: req.body?.meetingDate });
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

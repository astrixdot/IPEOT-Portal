import express, { Router } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { pool } from "../db.js";
import { sendError } from "../http.js";
import { loadForm, loadProposalSections, recordProposalSubmission, saveProposalSections } from "../proposal-sections.js";
import { buildPptx, parsePptx, PROJECT_FIELDS } from "../pptx.js";
import { makePdf } from "../pdf.js";
import { keepIssuedNumbers, periodFromCycleFinancialYear } from "../document-numbers.js";
import { entryStage, moveTo, openTask, workflowByCode } from "../route-engine.js";

const router = Router();
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets");
const UPLOAD_DIR = process.env.UPLOAD_DIR || "/app/uploads";
const MAX_UPLOAD = 50 * 1024 * 1024;

function requirePerm(...permissions) {
  return (req, res, next) => {
    const perms = req.session?.user?.permissions || [];
    const roles = req.session?.user?.roles || [];
    if (roles.some((r) => r.code === "SYS_ADMIN") || perms.includes("SYS_ADMIN") || permissions.some((p) => perms.includes(p))) {
      return next();
    }
    return res.status(403).json({ error: "forbidden", permission: permissions.join("|") });
  };
}

function wcId(user) {
  const fromRole = user?.roles?.find((r) => r.code === "WC_COORDINATOR" && r.workCentreId)?.workCentreId;
  return fromRole || user?.workCentreId || null;
}

function instituteId(user) {
  return user?.instituteId || null;
}

function fail(status, message, code) {
  return Object.assign(new Error(message), { status, code: code || "bad_request" });
}

async function withTenant(client, user, fn) {
  const iid = instituteId(user);
  if (iid) await client.query(`SELECT set_config('app.institute_id', $1, true)`, [String(iid)]);
  if (user?.id) await client.query(`SELECT set_config('app.user_id', $1, true)`, [String(user.id)]);
  return fn(client);
}

function handle(fn) {
  return async (req, res) => {
    const client = await pool.connect();
    try {
      const out = await withTenant(client, req.session.user, (c) => fn(c, req, res));
      if (out !== undefined && !res.headersSent) res.json(out);
    } catch (err) {
      sendError(res, err);
    } finally {
      client.release();
    }
  };
}

function handleTx(fn, status = 200) {
  return async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const out = await withTenant(client, req.session.user, (c) => fn(c, req, res));
      await client.query("COMMIT");
      if (!res.headersSent) res.status(status).json(out ?? { ok: true });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      sendError(res, err);
    } finally {
      client.release();
    }
  };
}

async function audit(c, user, action, schema, entity, id, data) {
  await c.query(`SELECT core.record_audit($1,$2,$3,$4,$5,$6,$7::jsonb)`, [
    instituteId(user),
    user.id,
    action,
    schema,
    entity,
    String(id),
    JSON.stringify(data || {}),
  ]);
}

// Proposals as the work centre sees them -------------------------------------

const LIST_SQL = `
SELECT p.proposal_id, p.proposal_no, p.status, p.cycle_id, p.submission_id, p.validated_at,
       p.first_submitted_at, p.last_submitted_at, p.created_at, p.submitted_by, p.final_outcome_remarks,
       pv.title, pv.installation_text,
       d.department_id, d.department_code, d.department_name, split_part(d.department_name, ':', 1) AS dept_short, d.section_name,
       pt.project_type_id, pt.type_name,
       u.full_name AS submitter_name, u.designation AS submitter_designation, u.org_unit_name AS submitter_unit,
       (p.submitted_by = p.wc_coordinator_user_id) AS by_coordinator,
       oc.category_code AS original_category_code, fc.category_code AS final_category_code,
       p.short_term_marked_at, ws.stage_code, ws.wc_display_label, ws.wc_progress_step,
       (SELECT e.remarks FROM wf.workflow_event_log e WHERE e.instance_id = p.workflow_instance_id AND e.action_code = 'RETURN' ORDER BY e.performed_at DESC LIMIT 1) AS return_remarks,
       p.installation_id,
       pr.project_id, pr.status AS project_status, pr.stage_label AS project_stage, pr.report_due_on, pr.completed_on,
       (SELECT count(*)::int FROM pragati.proposal_clarification c WHERE c.proposal_id = p.proposal_id AND c.status = 'OPEN') AS open_actions,
       (SELECT count(*)::int FROM proj.project_feedback f WHERE f.project_id = pr.project_id) AS feedback_count,
       COALESCE((SELECT max(e.performed_at) FROM wf.workflow_event_log e WHERE e.instance_id = p.workflow_instance_id),
                p.last_submitted_at, p.created_at) AS stage_since
FROM pragati.proposal p
LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
LEFT JOIN master.department d ON d.department_id = p.department_id
LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
LEFT JOIN core.user_account u ON u.user_id = p.submitted_by
LEFT JOIN master.project_category oc ON oc.category_id = p.original_category_id
LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
LEFT JOIN LATERAL (SELECT * FROM proj.project x WHERE x.proposal_id = p.proposal_id ORDER BY x.project_id DESC LIMIT 1) pr ON true
WHERE p.work_centre_id = $1`;

const CATEGORY_LABEL = { SCHEDULED: "Scheduled (AWP)", UNSCHEDULED: "Unscheduled", SHORT_TERM: "Short-term" };
// Once the PCC sends it on along the approval route, IPEOT has decided its category.
const BEFORE_PCC_DECISION = new Set(["SUBMITTED", "PCC_ROUTE"]);

function decorate(r) {
  let stage;
  let tone;
  if (r.status === "DRAFT") {
    stage = r.validated_at ? "Added to submission" : "Draft";
    tone = "draft";
  } else if (r.status === "RETURNED") {
    stage = "Returned to work centre";
    tone = "act";
  } else if (r.status === "REJECTED") {
    stage = "Not accepted";
    tone = "no";
  } else if (r.project_status === "COMPLETED") {
    stage = r.feedback_count ? "Report published" : "Report published · feedback due";
    tone = "ok";
  } else if (r.project_stage) {
    stage = r.project_stage;
    tone = r.open_actions ? "act" : "ok";
  } else {
    stage = r.wc_display_label || r.status;
    tone = r.open_actions ? "act" : "wait";
  }
  const decided = Boolean(r.short_term_marked_at || r.project_id || (r.stage_code && !BEFORE_PCC_DECISION.has(r.stage_code)));
  return {
    ...r,
    submitted_as: r.original_category_code === "SCHEDULED" ? "AWP" : "Unscheduled",
    final_category: r.status === "REJECTED" ? "—" : CATEGORY_LABEL[r.final_category_code] || (decided ? "—" : "Pending IPEOT review"),
    stage_label: stage,
    stage_tone: tone,
  };
}

function installationScope(user) {
  if ((user?.roles || []).some((role) => role.code === "WC_COORDINATOR")) return null;
  const ids = [...new Set((user?.roles || []).flatMap((role) => role.installationIds || []).map(Number).filter(Boolean))];
  return ids.length ? ids : null;
}

async function listProposals(c, workCentreId, extra = "", params = [], scopeIds = null) {
  const scoped = scopeIds?.length ? ` AND (p.installation_id IS NULL OR p.installation_id = ANY($${params.length + 2}::bigint[]))` : "";
  const { rows } = await c.query(`${LIST_SQL}${scoped} ${extra}`, scopeIds?.length ? [workCentreId, ...params, scopeIds] : [workCentreId, ...params]);
  return rows.map(decorate);
}

// Shell context -----------------------------------------------------------------

/** "2027-28" → "27-28", the year as it appears in a proposal number. */
function periodOf(fyLabel) {
  const m = /^(\d{4})-(\d{2})$/.exec(fyLabel || "");
  return m ? `${m[1].slice(2)}-${m[2]}` : null;
}

function belongsToCycle(p, cycle) {
  if (p.cycle_id != null) return Number(p.cycle_id) === Number(cycle.cycle_id);
  return Boolean(cycle.period && (p.proposal_no || "").split("/")[2] === cycle.period);
}

async function latestCycle(c, workCentreId) {
  const { rows } = await c.query(
    `SELECT c.cycle_id, c.cycle_code, c.title, c.status, c.submission_open_at, c.submission_close_at, c.template_document_id,
            fy.fy_label,
            GREATEST(0, CEIL(EXTRACT(EPOCH FROM (c.submission_close_at - now())) / 86400.0))::int AS days_left,
            (c.status = 'OPEN' AND now() BETWEEN c.submission_open_at AND c.submission_close_at) AS is_open
     FROM pragati.awp_cycle c
     JOIN pragati.awp_cycle_work_centre cwc ON cwc.cycle_id = c.cycle_id AND cwc.work_centre_id = $1
     LEFT JOIN master.financial_year fy ON fy.fy_id = c.fy_id
     ORDER BY (c.status = 'OPEN' AND now() BETWEEN c.submission_open_at AND c.submission_close_at) DESC, (c.status = 'OPEN') DESC,
              fy.fy_label DESC NULLS LAST, c.submission_close_at DESC NULLS LAST
     LIMIT 1`,
    [workCentreId],
  );
  return rows[0] || null;
}

async function workCentreRow(c, workCentreId) {
  const { rows } = await c.query(
    `SELECT work_centre_id, work_centre_code, work_centre_name, work_centre_type FROM master.work_centre WHERE work_centre_id = $1`,
    [workCentreId],
  );
  return rows[0] || null;
}

router.get(
  "/wc/context",
  handle(async (c, req) => {
    const user = req.session.user;
    const workCentreId = wcId(user);
    if (!workCentreId) throw fail(400, "No work centre for this user", "no_work_centre");
    const [wc, cycle, badges, me] = await Promise.all([
      workCentreRow(c, workCentreId),
      latestCycle(c, workCentreId),
      c.query(
        `SELECT
           (SELECT count(*)::int FROM notif.notification WHERE user_id = $1 AND status = 'UNREAD' AND event_code = 'ASSET_SUBMISSION') AS new_unscheduled,
           (SELECT count(*)::int FROM notif.notification WHERE user_id = $1 AND status = 'UNREAD') AS unread,
           (SELECT count(*)::int FROM core.access_request WHERE work_centre_id = $2 AND status = 'PENDING') AS pending_access`,
        [user.id, workCentreId],
      ),
      c.query(`SELECT mobile_no FROM core.user_account WHERE user_id = $1`, [user.id]),
    ]);
    return {
      workCentre: wc,
      user: { id: user.id, name: user.name, designation: user.designation, cpf: user.cpf, mobile: me.rows[0]?.mobile_no ?? null },
      isCoordinator: (user.roles || []).some((r) => r.code === "WC_COORDINATOR"),
      cycle,
      badges: badges.rows[0],
    };
  }),
);

// Dashboard ------------------------------------------------------------------------

router.get(
  "/wc/dashboard",
  requirePerm("DASHBOARD_WC"),
  handle(async (c, req) => {
    const user = req.session.user;
    const workCentreId = wcId(user);
    if (!workCentreId) throw fail(400, "No work centre for this user", "no_work_centre");
    const cycle = await latestCycle(c, workCentreId);
    const all = await listProposals(c, workCentreId, "ORDER BY COALESCE(p.last_submitted_at, p.created_at) DESC", [], installationScope(user));

    const fy = await c.query(
      `SELECT fy_label, core.period_key(fy_label) AS period FROM master.financial_year
       WHERE current_date BETWEEN start_date AND end_date LIMIT 1`,
    );
    // The dashboard looks at one AWP cycle: the open one, else the latest closed one.
    // A proposal belongs to it by cycle, or, for an unscheduled request with no cycle, by the year in its number.
    const cycles = await c.query(
      `SELECT c.cycle_id, c.title, c.status, fy.fy_label,
              (c.status = 'OPEN' AND now() BETWEEN c.submission_open_at AND c.submission_close_at) AS is_open
       FROM pragati.awp_cycle c
       JOIN pragati.awp_cycle_work_centre cwc ON cwc.cycle_id = c.cycle_id AND cwc.work_centre_id = $1
       LEFT JOIN master.financial_year fy ON fy.fy_id = c.fy_id
       ORDER BY 5 DESC, (c.status = 'OPEN') DESC, fy.fy_label DESC NULLS LAST, c.submission_close_at DESC NULLS LAST`,
      [workCentreId],
    );
    const scope = cycles.rows[0] ? { ...cycles.rows[0], period: periodOf(cycles.rows[0].fy_label) } : null;
    const inScope = (p) => (scope ? belongsToCycle(p, scope) : Boolean(fy.rows[0]?.period && (p.proposal_no || "").split("/")[2] === fy.rows[0].period));
    const inFy = all.filter((p) => p.proposal_no && p.status !== "REJECTED" && inScope(p));
    const decidedCat = (p) => p.final_category_code;
    const inCycle = cycle ? all.filter((p) => p.cycle_id === cycle.cycle_id) : [];

    const history = await c.query(
      `SELECT count(*)::int AS n FROM proj.project WHERE work_centre_id = $1 AND status = 'COMPLETED'
         AND completed_on >= (CURRENT_DATE - INTERVAL '3 years')`,
      [workCentreId],
    );
    const actions = await c.query(
      `SELECT count(*)::int AS n FROM pragati.proposal_clarification c
       JOIN pragati.proposal p ON p.proposal_id = c.proposal_id
       WHERE p.work_centre_id = $1 AND c.status = 'OPEN'`,
      [workCentreId],
    );
    const unreadAsset = await c.query(
      `SELECT entity_id FROM notif.notification WHERE user_id = $1 AND status = 'UNREAD' AND event_code = 'ASSET_SUBMISSION'`,
      [user.id],
    );
    const unreadIds = new Set(unreadAsset.rows.map((r) => String(r.entity_id)));
    // Who can act for this work centre, for the coordinator's access summary.
    const access = await c.query(
      `SELECT count(*) FILTER (WHERE r.role_code IN ('L3_PROPOSER', 'WC_L2'))::int AS submitters,
              count(*) FILTER (WHERE r.role_code = 'WC_VIEWER')::int AS viewers,
              count(*) FILTER (WHERE a.valid_to IS NOT NULL AND a.valid_to <= CURRENT_DATE + 30)::int AS expiring,
              (SELECT count(*)::int FROM core.access_request ar
               WHERE ar.work_centre_id = $1 AND ar.institute_id = $2 AND ar.status = 'PENDING') AS pending
       FROM core.user_role_assignment a JOIN core.role r ON r.role_id = a.role_id
       WHERE a.work_centre_id = $1 AND a.institute_id = $2 AND a.is_active AND a.revoked_at IS NULL
         AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
         AND r.role_code IN ('L3_PROPOSER', 'WC_L2', 'WC_VIEWER')`,
      [workCentreId, instituteId(user)],
    );
    const latest = await c.query(
      `SELECT n.notification_id, n.subject, n.body, n.notification_type, n.created_at, n.due_at, n.status, n.entity_id, p.proposal_no
       FROM notif.notification n
       LEFT JOIN pragati.proposal p ON p.proposal_id = n.entity_id AND n.entity_type = 'PROPOSAL'
       WHERE n.user_id = $1 ORDER BY n.created_at DESC LIMIT 6`,
      [user.id],
    );

    return {
      cycle,
      fyLabel: fy.rows[0]?.fy_label || null,
      counts: {
        submitted: inCycle.filter((p) => p.status !== "DRAFT").length,
        draft: inCycle.filter((p) => p.status === "DRAFT").length,
        returned: inCycle.filter((p) => p.status === "RETURNED").length,
        fyTotal: inFy.length,
        scheduled: inFy.filter((p) => decidedCat(p) === "SCHEDULED").length,
        unscheduled: inFy.filter((p) => decidedCat(p) === "UNSCHEDULED").length,
        short_term: inFy.filter((p) => decidedCat(p) === "SHORT_TERM").length,
        actionNeeded: actions.rows[0].n,
        completed3y: history.rows[0].n,
      },
      recentUnscheduled: all
        .filter((p) => p.original_category_code === "UNSCHEDULED" && p.status !== "DRAFT" && !p.by_coordinator && p.submitted_by !== user.id)
        .sort((a, b) => new Date(b.first_submitted_at) - new Date(a.first_submitted_at))
        .slice(0, 4)
        .map((p) => ({ ...p, is_new: unreadIds.has(String(p.proposal_id)) })),
      projects: all.filter((p) => p.status !== "DRAFT"),
      latestFromIpeot: latest.rows,
      access: access.rows[0],
      scope,
      cycles: cycles.rows.map((row) => ({ ...row, period: periodOf(row.fy_label) })),
      returnedAll: all.filter((p) => p.status === "RETURNED").length,
      newUnscheduled: unreadIds.size,
    };
  }),
);

// Masters ---------------------------------------------------------------------------

router.get(
  "/wc/masters",
  requirePerm("PROPOSAL_READ", "PROPOSAL_SUBMIT_UNSCHEDULED"),
  handle(async (c, req) => {
    const user = req.session.user;
    const iid = instituteId(user);
    const workCentreId = wcId(user);
    const [depts, types, installations, officers, wc] = await Promise.all([
      c.query(
        `SELECT department_id, department_code, department_name, section_name, split_part(department_name, ':', 1) AS dept_short
         FROM master.department WHERE institute_id = $1 AND is_active AND department_kind = 'TECHNICAL'
         ORDER BY CASE WHEN department_code = 'TSG' THEN 99 ELSE 0 END, department_code`,
        [iid],
      ),
      c.query(
        `SELECT project_type_id, department_id, type_code, type_name FROM master.project_type
         WHERE institute_id = $1 AND is_active ORDER BY department_id, (type_name LIKE 'Other%'), type_code`,
        [iid],
      ),
      c.query(
        `SELECT installation_id, installation_code, installation_name FROM master.installation
         WHERE work_centre_id = $1 AND is_active ORDER BY installation_code`,
        [workCentreId],
      ),
      c.query(
        `SELECT DISTINCT u.user_id, u.full_name, u.designation, u.org_unit_name, u.cpf_no
         FROM core.user_role_assignment a JOIN core.user_account u ON u.user_id = a.user_id
         WHERE a.work_centre_id = $1 AND a.is_active AND a.revoked_at IS NULL AND u.user_id <> $2
         ORDER BY u.full_name`,
        [workCentreId, user.id],
      ),
      workCentreRow(c, workCentreId),
    ]);
    return {
      departments: depts.rows,
      projectTypes: types.rows,
      installations: installations.rows,
      officers: officers.rows,
      workCentre: wc,
    };
  }),
);

// Draft bodies (AWP projects and unscheduled requests) -----------------------------

const REQUIRED = [
  ["departmentId", "Project category — IPEOT department"],
  ["projectTypeId", "Type of study / job"],
  ["title", "Project title"],
  ["backgroundReasons", "Background / reasons for sponsoring / challenges"],
  ["scopeOfWork", "Scope of work and expected deliverables"],
  ["envisagedBenefit", "Envisaged benefit"],
];

function missingFields(body, extra = []) {
  const missing = [...REQUIRED, ...extra].filter(([k]) => !String(body[k] ?? "").trim()).map(([, label]) => label);
  const co = body.coordinator || {};
  for (const [k, label] of [
    ["name", "Project coordinator name"],
    ["designation", "Project coordinator designation"],
    ["cpfNo", "Project coordinator CPF no."],
    ["mobileNo", "Project coordinator mobile no."],
  ]) {
    if (!String(co[k] ?? "").trim()) missing.push(label);
  }
  return missing;
}

function splitCpfs(text) {
  return String(text || "")
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function writeDraftBody(c, user, { proposalId, versionId, body, categoryCode }) {
  const iid = instituteId(user);
  await c.query(
    `UPDATE pragati.proposal SET department_id = $2, project_type_id = $3, installation_id = $4, updated_at = now(), updated_by = $5
     WHERE proposal_id = $1`,
    [proposalId, body.departmentId || null, body.projectTypeId || null, body.installationId || null, user.id],
  );
  await c.query(
    `UPDATE pragati.proposal_version SET
       title = $2, background_reasons = $3, scope_of_work = $4, expected_deliverables = $5, envisaged_benefit = $6,
       installation_text = $7, urgency_justification = $8, required_by_date = $9::date, samples_to_send = $10,
       sample_description = $11
     WHERE version_id = $1`,
    [
      versionId,
      body.title || "Untitled project",
      body.backgroundReasons || null,
      body.scopeOfWork || null,
      body.expectedDeliverables || null,
      body.envisagedBenefit || null,
      body.installationText || null,
      body.urgencyJustification || null,
      body.requiredByDate || null,
      body.samplesToSend ?? null,
      body.sampleDescription || null,
    ],
  );
  await saveProposalSections(c, {
    instituteId: iid,
    proposalId,
    versionId,
    userId: user.id,
    categoryCode,
    values: body,
    equipment: body.equipmentDetails ? [{ equipment_name: body.equipmentDetails }] : [],
  });

  await c.query(`DELETE FROM pragati.proposal_officer WHERE proposal_id = $1`, [proposalId]);
  const co = body.coordinator || {};
  await c.query(
    `INSERT INTO pragati.proposal_officer (institute_id, proposal_id, cpf_no, officer_level, is_primary, name, designation, mobile_no, user_id)
     VALUES ($1,$2,$3,'PROJECT_COORDINATOR',true,$4,$5,$6,(SELECT user_id FROM core.user_account WHERE cpf_no = $3))`,
    [iid, proposalId, co.cpfNo || null, co.name || null, co.designation || null, co.mobileNo || null],
  );
  for (const cpf of splitCpfs(body.officerCpfs)) {
    await c.query(
      `INSERT INTO pragati.proposal_officer (institute_id, proposal_id, cpf_no, officer_level, is_primary, name, designation, user_id)
       SELECT $1, $2, $3, 'L2_L3', false, u.full_name, u.designation, u.user_id
       FROM (SELECT 1) x LEFT JOIN core.user_account u ON u.cpf_no = $3`,
      [iid, proposalId, cpf],
    );
  }

  if (Array.isArray(body.attachmentIds)) {
    await c.query(
      `DELETE FROM doc.entity_document WHERE entity_type = 'PROPOSAL' AND entity_id = $1 AND purpose = 'ATTACHMENT' AND NOT (document_id = ANY($2::bigint[]))`,
      [proposalId, body.attachmentIds],
    );
  }
  for (const docId of body.attachmentIds || []) {
    await c.query(
      `INSERT INTO doc.entity_document (institute_id, entity_type, entity_id, document_id, purpose, linked_by)
       SELECT $1, 'PROPOSAL', $2, $3, 'ATTACHMENT', $4
       WHERE NOT EXISTS (SELECT 1 FROM doc.entity_document WHERE entity_type = 'PROPOSAL' AND entity_id = $2 AND document_id = $3)`,
      [iid, proposalId, docId, user.id],
    );
  }
}

async function createDraft(c, user, { categoryCode, body, cycleId, submissionId }) {
  const iid = instituteId(user);
  const workCentreId = wcId(user);
  const roleCode =
    user.roles?.find(
      (r) => ["WC_COORDINATOR", "L3_PROPOSER", "WC_L2"].includes(r.code) && (!r.workCentreId || String(r.workCentreId) === String(workCentreId)),
    )?.code ||
    "WC_COORDINATOR";
  const coord = await c.query(
    `SELECT a.user_id FROM core.user_role_assignment a
     JOIN core.role r ON r.role_id = a.role_id AND r.role_id = core.role_id_for('WC_COORDINATOR', $2)
     WHERE a.institute_id = $2 AND a.work_centre_id = $1 AND a.is_active AND a.revoked_at IS NULL
     ORDER BY a.valid_from DESC LIMIT 1`,
    [workCentreId, iid],
  );
  const prop = await c.query(
    `INSERT INTO pragati.proposal (
       institute_id, cycle_id, category_id, original_category_id, department_id, project_type_id,
       work_centre_id, submitted_by, submitted_role_id, wc_coordinator_user_id, status, submission_id, created_by
     ) VALUES (
       $1, $2, (SELECT category_id FROM master.project_category WHERE institute_id = $1 AND category_code = $3),
       (SELECT category_id FROM master.project_category WHERE institute_id = $1 AND category_code = $3),
       $4, $5, $6, $7, core.role_id_for($8, $1), $9, 'DRAFT', $10, $7
     ) RETURNING proposal_id`,
    [
      iid,
      cycleId || null,
      categoryCode,
      body.departmentId || null,
      body.projectTypeId || null,
      workCentreId,
      user.id,
      roleCode,
      coord.rows[0]?.user_id || null,
      submissionId || null,
    ],
  );
  const proposalId = prop.rows[0].proposal_id;
  const ver = await c.query(
    `INSERT INTO pragati.proposal_version (institute_id, proposal_id, version_no, title, created_by, source_document_id, source_slide_no)
     VALUES ($1,$2,1,$3,$4,$5,$6) RETURNING version_id`,
    [iid, proposalId, body.title || "Untitled project", user.id, body.sourceDocumentId || null, body.sourceSlideNo || null],
  );
  const versionId = ver.rows[0].version_id;
  await c.query(`UPDATE pragati.proposal SET current_version_id = $1 WHERE proposal_id = $2`, [versionId, proposalId]);
  await writeDraftBody(c, user, { proposalId, versionId, body, categoryCode });
  await audit(c, user, "CREATE", "pragati", "proposal", proposalId, { title: body.title, categoryCode });
  return { proposalId, versionId };
}

async function loadDraft(c, workCentreId, proposalId) {
  const { rows } = await c.query(
    `SELECT p.proposal_id, p.proposal_no, p.status, p.validated_at, p.department_id, p.project_type_id, p.installation_id,
            p.submitted_by, oc.category_code AS original_category_code,
            pv.version_id, pv.title, pv.background_reasons, pv.scope_of_work, pv.expected_deliverables, pv.envisaged_benefit,
            pv.installation_text, pv.urgency_justification, pv.required_by_date, pv.samples_to_send, pv.sample_description,
            pv.source_slide_no
     FROM pragati.proposal p
     LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
     LEFT JOIN master.project_category oc ON oc.category_id = p.original_category_id
     WHERE p.proposal_id = $1 AND p.work_centre_id = $2`,
    [proposalId, workCentreId],
  );
  const p = rows[0];
  if (!p) throw fail(404, "Proposal not found", "not_found");
  const [officers, equipment, attachments] = await Promise.all([
    c.query(`SELECT cpf_no, officer_level, is_primary, name, designation, mobile_no FROM pragati.proposal_officer WHERE proposal_id = $1`, [
      proposalId,
    ]),
    c.query(`SELECT equipment_name FROM pragati.proposal_equipment WHERE version_id = $1 ORDER BY equipment_row_id`, [p.version_id]),
    attachmentsFor(c, "PROPOSAL", proposalId),
  ]);
  const coord = officers.rows.find((o) => o.is_primary) || {};
  return {
    proposalId: p.proposal_id,
    proposalNo: p.proposal_no,
    status: p.status,
    validatedAt: p.validated_at,
    category: p.original_category_code,
    departmentId: p.department_id,
    projectTypeId: p.project_type_id,
    installationId: p.installation_id,
    title: p.title,
    backgroundReasons: p.background_reasons || "",
    scopeOfWork: p.scope_of_work || "",
    expectedDeliverables: p.expected_deliverables || "",
    envisagedBenefit: p.envisaged_benefit || "",
    installationText: p.installation_text || "",
    urgencyJustification: p.urgency_justification || "",
    requiredByDate: p.required_by_date,
    samplesToSend: p.samples_to_send,
    sampleDescription: p.sample_description || "",
    equipmentDetails: equipment.rows.map((e) => e.equipment_name).join("; "),
    officerCpfs: officers.rows.filter((o) => o.officer_level === "L2_L3").map((o) => o.cpf_no).join(", "),
    coordinator: { name: coord.name || "", designation: coord.designation || "", cpfNo: coord.cpf_no || "", mobileNo: coord.mobile_no || "" },
    attachments,
    sourceSlideNo: p.source_slide_no,
  };
}

router.get(
  "/wc/drafts/:id",
  requirePerm("PROPOSAL_READ", "PROPOSAL_SUBMIT_UNSCHEDULED"),
  handle(async (c, req) => {
    const draft = await loadDraft(c, wcId(req.session.user), req.params.id);
    const scope = installationScope(req.session.user);
    if (scope && draft.installationId && !scope.includes(Number(draft.installationId))) throw fail(404, "Proposal not found", "not_found");
    return draft;
  }),
);

// AWP submission --------------------------------------------------------------------

async function ensureSubmission(c, user, { requireOpen }) {
  const workCentreId = wcId(user);
  const cycle = await latestCycle(c, workCentreId);
  if (!cycle) throw fail(400, "No AWP cycle has been shared with this work centre", "no_cycle");
  if (requireOpen && !cycle.is_open) throw fail(400, "The AWP submission window is closed", "window_closed");
  let sub = await c.query(`SELECT * FROM pragati.awp_submission WHERE cycle_id = $1 AND work_centre_id = $2 ORDER BY submission_id DESC LIMIT 1`, [
    cycle.cycle_id,
    workCentreId,
  ]);
  if (!sub.rows[0]) {
    const wc = await workCentreRow(c, workCentreId);
    sub = await c.query(
      `INSERT INTO pragati.awp_submission (institute_id, cycle_id, work_centre_id, cover_details, total_projects, status)
       VALUES ($1,$2,$3,$4::jsonb,0,'DRAFT') RETURNING *`,
      [
        instituteId(user),
        cycle.cycle_id,
        workCentreId,
        JSON.stringify({ proposedBy: wc.work_centre_name, workCentreType: titleCase(wc.work_centre_type), coordinatorName: user.name }),
      ],
    );
  }
  return { cycle, submission: sub.rows[0] };
}

function titleCase(s) {
  return s ? s.charAt(0) + s.slice(1).toLowerCase() : s;
}

async function refreshTotal(c, submissionId) {
  await c.query(
    `UPDATE pragati.awp_submission SET total_projects = (SELECT count(*) FROM pragati.proposal WHERE submission_id = $1), updated_at = now()
     WHERE submission_id = $1`,
    [submissionId],
  );
}

router.get(
  "/wc/submission",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handle(async (c, req) => {
    const user = req.session.user;
    const workCentreId = wcId(user);
    const cycle = await latestCycle(c, workCentreId);
    const wc = await workCentreRow(c, workCentreId);
    const coordinator = `${user.name} · CPF ${user.cpf}`;
    if (!cycle) return { cycle: null, submission: null, projects: [], workCentre: wc, coordinator };
    const sub = await c.query(`SELECT * FROM pragati.awp_submission WHERE cycle_id = $1 AND work_centre_id = $2 ORDER BY submission_id DESC LIMIT 1`, [
      cycle.cycle_id,
      workCentreId,
    ]);
    const submission = sub.rows[0] || null;
    const projects = submission
      ? await listProposals(c, workCentreId, "AND p.submission_id = $2 ORDER BY p.proposal_id", [submission.submission_id], installationScope(user))
      : [];
    return { cycle, submission, projects, workCentre: wc, coordinator };
  }),
);

router.put(
  "/wc/submission/cover",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handleTx(async (c, req) => {
    const { submission } = await ensureSubmission(c, req.session.user, { requireOpen: true });
    const cover = { ...(submission.cover_details || {}), workCentreType: req.body?.workCentreType || "Asset" };
    await c.query(`UPDATE pragati.awp_submission SET cover_details = $2::jsonb, updated_at = now() WHERE submission_id = $1`, [
      submission.submission_id,
      JSON.stringify(cover),
    ]);
    return { cover };
  }),
);

router.post(
  "/wc/submission/projects",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const body = req.body || {};
    if (body.validate) {
      const missing = missingFields(body);
      if (missing.length) throw Object.assign(fail(400, `Complete the mandatory fields: ${missing.join(", ")}`, "validation"), { missing });
    }
    const { cycle, submission } = await ensureSubmission(c, user, { requireOpen: true });
    const out = await createDraft(c, user, { categoryCode: "SCHEDULED", body, cycleId: cycle.cycle_id, submissionId: submission.submission_id });
    if (body.validate) await c.query(`UPDATE pragati.proposal SET validated_at = now() WHERE proposal_id = $1`, [out.proposalId]);
    await refreshTotal(c, submission.submission_id);
    return out;
  }, 201),
);

router.put(
  "/wc/submission/projects/:id",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const body = req.body || {};
    const draft = await loadDraft(c, wcId(user), req.params.id);
    if (!["DRAFT", "RETURNED"].includes(draft.status)) throw fail(400, "Only drafts can be edited", "not_draft");
    const { submission } = await ensureSubmission(c, user, { requireOpen: draft.status === "DRAFT" });
    if (body.validate) {
      const missing = missingFields(body);
      if (missing.length) throw Object.assign(fail(400, `Complete the mandatory fields: ${missing.join(", ")}`, "validation"), { missing });
    }
    const v = await c.query(`SELECT current_version_id FROM pragati.proposal WHERE proposal_id = $1`, [req.params.id]);
    await writeDraftBody(c, user, { proposalId: Number(req.params.id), versionId: v.rows[0].current_version_id, body, categoryCode: "SCHEDULED" });
    await c.query(`UPDATE pragati.proposal SET validated_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE proposal_id = $1`, [
      req.params.id,
      Boolean(body.validate),
    ]);
    await refreshTotal(c, submission.submission_id);
    return { proposalId: Number(req.params.id) };
  }),
);

router.delete(
  "/wc/submission/projects/:id",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const { submission } = await ensureSubmission(c, user, { requireOpen: true });
    const p = await c.query(`SELECT status FROM pragati.proposal WHERE proposal_id = $1 AND submission_id = $2`, [req.params.id, submission.submission_id]);
    if (p.rows[0]?.status !== "DRAFT") throw fail(400, "Only drafts can be removed", "not_draft");
    await c.query(`UPDATE pragati.submission_import_row SET proposal_id = NULL WHERE proposal_id = $1`, [req.params.id]);
    await c.query(`UPDATE pragati.proposal SET current_version_id = NULL WHERE proposal_id = $1`, [req.params.id]);
    await c.query(`DELETE FROM pragati.proposal_section WHERE proposal_id = $1`, [req.params.id]);
    await c.query(`DELETE FROM pragati.proposal_equipment WHERE version_id IN (SELECT version_id FROM pragati.proposal_version WHERE proposal_id = $1)`, [
      req.params.id,
    ]);
    await c.query(`DELETE FROM pragati.proposal_officer WHERE proposal_id = $1`, [req.params.id]);
    await c.query(`DELETE FROM doc.entity_document WHERE entity_type = 'PROPOSAL' AND entity_id = $1`, [req.params.id]);
    await c.query(`DELETE FROM pragati.proposal_version WHERE proposal_id = $1`, [req.params.id]);
    await c.query(`DELETE FROM pragati.proposal WHERE proposal_id = $1`, [req.params.id]);
    await refreshTotal(c, submission.submission_id);
    await audit(c, user, "DELETE", "pragati", "proposal", req.params.id, {});
    return { ok: true };
  }),
);

export async function startWorkflow(c, user, { proposalId, versionId, workflowCode, remarks }) {
  // Every route enters at PCC routing; the stage, its role and its time allowed come from the approval matrix.
  const iid = instituteId(user);
  const workflowId = await workflowByCode(c, iid, workflowCode);
  const stage = await entryStage(c, workflowId);
  const existing = await c.query(`SELECT workflow_instance_id FROM pragati.proposal WHERE proposal_id = $1`, [proposalId]);
  const existingId = existing.rows[0]?.workflow_instance_id;
  if (existingId) {
    const prev = await c.query(`SELECT current_stage_id FROM wf.workflow_instance WHERE instance_id = $1`, [existingId]);
    await c.query(`UPDATE wf.workflow_task SET status = 'CANCELLED' WHERE instance_id = $1 AND status = 'PENDING'`, [existingId]);
    await moveTo(c, { instituteId: iid, instanceId: existingId, fromStageId: prev.rows[0]?.current_stage_id, stage, userId: user.id, actionCode: "RESUBMIT", remarks, workflowId, versionId });
    return;
  }
  const inst = await c.query(
    `INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, started_by)
     VALUES ($1,$2,'PROPOSAL',$3,$4,'RUNNING',$5) RETURNING instance_id`,
    [iid, workflowId, proposalId, stage.stage_id, user.id],
  );
  await c.query(`UPDATE pragati.proposal SET workflow_instance_id = $1 WHERE proposal_id = $2`, [inst.rows[0].instance_id, proposalId]);
  await openTask(c, { instituteId: iid, instanceId: inst.rows[0].instance_id, stage, versionId });
  await c.query(
    `INSERT INTO wf.workflow_event_log (institute_id, instance_id, to_stage_id, action_code, performed_by, remarks)
     VALUES ($1,$2,$3,'SUBMIT',$4,$5)`,
    [iid, inst.rows[0].instance_id, stage.stage_id, user.id, remarks],
  );
}

router.post(
  "/wc/submission/submit",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const iid = instituteId(user);
    if (!req.body?.endorsed) throw fail(400, "Confirm the L-2 / L-1 endorsement before submitting", "endorsement_required");
    const { cycle, submission } = await ensureSubmission(c, user, { requireOpen: false });
    const ready = await c.query(
      `SELECT proposal_id, current_version_id, proposal_no, acknowledgement_no, status FROM pragati.proposal
       WHERE submission_id = $1 AND validated_at IS NOT NULL
         AND (status = 'RETURNED' OR (status = 'DRAFT' AND $2))
       ORDER BY proposal_id`,
      [submission.submission_id, Boolean(cycle.is_open)],
    );
    if (ready.rows.length === 0) throw fail(400, "No validated projects to submit. Use “Validate & add to submission” first.", "nothing_to_submit");
    const fy = await c.query(
      `SELECT fy.fy_label
       FROM pragati.awp_cycle cy
       JOIN master.financial_year fy ON fy.fy_id = cy.fy_id
       WHERE cy.cycle_id = $1`,
      [cycle.cycle_id],
    );
    const period = periodFromCycleFinancialYear(fy.rows[0]?.fy_label);
    const numbers = [];
    for (const row of ready.rows) {
      let proposalNo = row.proposal_no;
      let ackNo = row.acknowledgement_no;
      if (!keepIssuedNumbers(row.status, proposalNo, ackNo, period)) {
        proposalNo = (await c.query(`SELECT core.next_document_no($1,'AWP',$2) AS n`, [iid, period])).rows[0].n;
        ackNo = (await c.query(`SELECT core.next_document_no($1,'ACK',$2) AS n`, [iid, period])).rows[0].n;
      }
      await c.query(
        `UPDATE pragati.proposal SET status = 'SUBMITTED', proposal_no = $1, acknowledgement_no = $2,
           first_submitted_at = COALESCE(first_submitted_at, now()), last_submitted_at = now(), updated_at = now()
         WHERE proposal_id = $3`,
        [proposalNo, ackNo, row.proposal_id],
      );
      await c.query(`UPDATE pragati.proposal_version SET is_submitted = true, submitted_at = now() WHERE version_id = $1`, [row.current_version_id]);
      await recordProposalSubmission(c, { instituteId: iid, proposalId: row.proposal_id, versionId: row.current_version_id, userId: user.id });
      await startWorkflow(c, user, { proposalId: row.proposal_id, versionId: row.current_version_id, workflowCode: "AWP_SCHEDULED", remarks: "AWP batch submission" });
      numbers.push(proposalNo);
    }
    await c.query(
      `UPDATE pragati.awp_submission SET status = 'SUBMITTED', endorsement_confirmed = true, endorsement_text = $2,
         endorsed_at = now(), submitted_by = $3, submitted_at = now(), updated_at = now(),
         total_projects = (SELECT count(*) FROM pragati.proposal WHERE submission_id = $1)
       WHERE submission_id = $1`,
      [submission.submission_id, "Endorsed by the concerned L-2 / L-1 of the work centre; information confirmed correct.", user.id],
    );
    await audit(c, user, "SUBMIT", "pragati", "awp_submission", submission.submission_id, { proposals: numbers });
    return { submitted: numbers.length, proposalNos: numbers };
  }),
);

router.get(
  "/wc/submission/export.pptx",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handle(async (c, req, res) => {
    const user = req.session.user;
    const workCentreId = wcId(user);
    const cycle = await latestCycle(c, workCentreId);
    if (!cycle) throw fail(404, "No AWP cycle", "no_cycle");
    const sub = await c.query(`SELECT * FROM pragati.awp_submission WHERE cycle_id = $1 AND work_centre_id = $2 ORDER BY submission_id DESC LIMIT 1`, [
      cycle.cycle_id,
      workCentreId,
    ]);
    const s = sub.rows[0];
    const ids = s ? (await c.query(`SELECT proposal_id FROM pragati.proposal WHERE submission_id = $1 ORDER BY proposal_id`, [s.submission_id])).rows : [];
    const projects = [];
    for (const { proposal_id: id } of ids) projects.push(await slideValues(c, workCentreId, id));
    const wc = await workCentreRow(c, workCentreId);
    const buf = buildPptx(await templateBuffer(c, cycle, "awp"), {
      cover: {
        proposedBy: wc.work_centre_name,
        workCentreType: s?.cover_details?.workCentreType || titleCase(wc.work_centre_type),
        coordinator: `${user.name} · CPF ${user.cpf}`,
        totalProjects: projects.length,
      },
      projects,
    });
    sendFile(res, buf, `AWP_${cycle.fy_label || cycle.cycle_code}_${wc.work_centre_code}.pptx`, PPTX_MIME);
  }),
);

const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

router.get(
  "/wc/submission/export.pdf",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handle(async (c, req, res) => {
    const user = req.session.user;
    const workCentreId = wcId(user);
    const cycle = await latestCycle(c, workCentreId);
    if (!cycle) throw fail(404, "No AWP cycle", "no_cycle");
    const sub = await c.query(`SELECT * FROM pragati.awp_submission WHERE cycle_id = $1 AND work_centre_id = $2 ORDER BY submission_id DESC LIMIT 1`, [
      cycle.cycle_id,
      workCentreId,
    ]);
    const s = sub.rows[0];
    const rows = s ? await listProposals(c, workCentreId, "AND p.submission_id = $2 ORDER BY p.proposal_id", [s.submission_id], installationScope(user)) : [];
    const wc = await workCentreRow(c, workCentreId);
    const blocks = [
      { text: "Institute of Petroleum Engineering & Offshore Technology, ONGC Panvel", size: 10 },
      { text: `${cycle.title} — proposal submission`, size: 17, bold: true, gap: 10 },
      { text: `Proposed by: ${wc.work_centre_name}` },
      { text: `Work centre type: ${s?.cover_details?.workCentreType || titleCase(wc.work_centre_type)}` },
      { text: `Coordinator: ${user.name} · CPF ${user.cpf}` },
      { text: `Total no. of projects proposed: ${rows.length}` },
      { text: s?.submitted_at ? `Submitted to IPEOT PCC on ${new Date(s.submitted_at).toDateString()}` : "Not yet submitted to IPEOT PCC", gap: 4 },
    ];
    let n = 0;
    for (const r of rows) {
      n += 1;
      const v = await slideValues(c, workCentreId, r.proposal_id);
      blocks.push(
        { text: `Project No. ${n}${r.proposal_no ? ` · ${r.proposal_no}` : ""}`, size: 13, bold: true, gap: 18 },
        { text: `${r.department_name || "Department not chosen"} · ${r.type_name || "Type not chosen"}`, size: 10 },
        { text: "Project title", bold: true, gap: 6 },
        { text: v.title || "—" },
        { text: "Background / reasons for sponsoring / challenges", bold: true, gap: 6 },
        { text: v.backgroundReasons || "—" },
        { text: "Scope of work and expected deliverables", bold: true, gap: 6 },
        { text: v.scopeOfWork || "—" },
        { text: "Envisaged benefit", bold: true, gap: 6 },
        { text: v.envisagedBenefit || "—" },
        { text: "Project coordinator (work centre)", bold: true, gap: 6 },
        { text: v.coordinator || "—" },
      );
    }
    sendFile(res, makePdf(blocks), `AWP_${cycle.fy_label || cycle.cycle_code}_${wc.work_centre_code}.pdf`, "application/pdf");
  }),
);

async function slideValues(c, workCentreId, proposalId) {
  const d = await loadDraft(c, workCentreId, proposalId);
  const co = d.coordinator;
  return {
    proposalNo: d.proposalNo,
    title: d.title,
    backgroundReasons: d.backgroundReasons,
    scopeOfWork: [d.scopeOfWork, d.expectedDeliverables].filter(Boolean).join("\n"),
    envisagedBenefit: d.envisagedBenefit,
    coordinator: [co.name, co.designation, co.cpfNo && `CPF ${co.cpfNo}`, co.mobileNo].filter(Boolean).join(" · "),
    urgencyJustification: d.urgencyJustification,
  };
}

function sendFile(res, buf, name, mime) {
  res.setHeader("Content-Type", mime);
  res.setHeader("Content-Disposition", `attachment; filename="${name.replace(/[^\w.\- ]+/g, "_")}"`);
  res.setHeader("Content-Length", buf.length);
  res.end(buf);
}

async function templateBuffer(c, cycle, kind) {
  if (kind === "awp" && cycle?.template_document_id) {
    const stored = await readDocument(c, cycle.template_document_id).catch(() => null);
    if (stored) return stored.buf;
  }
  return fs.readFile(path.join(ASSETS, kind === "single" ? "Unscheduled_Single_Project_Template.pptx" : "AWP_Template_2027-28.pptx"));
}

router.get(
  "/wc/template",
  handle(async (c, req, res) => {
    const kind = req.query.kind === "single" ? "single" : "awp";
    const cycle = await latestCycle(c, wcId(req.session.user));
    const buf = await templateBuffer(c, cycle, kind);
    const label = cycle?.fy_label || "2027-28";
    sendFile(res, buf, kind === "single" ? "Single_Project_Template.pptx" : `05.Template_${label}.pptx`, PPTX_MIME);
  }),
);

router.get(
  "/wc/proposals/:id/slide.pptx",
  requirePerm("PROPOSAL_READ", "PROPOSAL_SUBMIT_UNSCHEDULED"),
  handle(async (c, req, res) => {
    const workCentreId = wcId(req.session.user);
    const values = await slideValues(c, workCentreId, req.params.id);
    const cycle = await latestCycle(c, workCentreId);
    const draft = await loadDraft(c, workCentreId, req.params.id);
    const single = draft.category !== "SCHEDULED";
    const buf = buildPptx(await templateBuffer(c, cycle, single ? "single" : "awp"), { cover: {}, projects: [values], single: true });
    sendFile(res, buf, `${(values.proposalNo || "Project").replace(/\//g, "_")}.pptx`, PPTX_MIME);
  }),
);

// Template upload and slide import ----------------------------------------------

router.post(
  "/wc/submission/import",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  express.raw({ type: () => true, limit: MAX_UPLOAD }),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const iid = instituteId(user);
    const name = decodeURIComponent(String(req.headers["x-file-name"] || "AWP_template.pptx"));
    if (!/\.pptx$/i.test(name)) throw fail(400, "Upload the filled template as a .pptx file", "bad_type");
    const { submission } = await ensureSubmission(c, user, { requireOpen: true });
    const slides = parsePptx(req.body);
    const docId = await storeDocument(c, user, { buf: req.body, name, mime: PPTX_MIME, kind: "AWP_TEMPLATE_UPLOAD" });
    await c.query(`UPDATE pragati.awp_submission SET source_document_id = $2, updated_at = now() WHERE submission_id = $1`, [
      submission.submission_id,
      docId,
    ]);
    await c.query(`DELETE FROM pragati.submission_import_row WHERE submission_id = $1 AND proposal_id IS NULL`, [submission.submission_id]);
    let found = 0;
    for (const s of slides) {
      if (!("title" in s.fields)) continue;
      const count = PROJECT_FIELDS.filter((k) => String(s.fields[k] || "").trim()).length;
      const missing = PROJECT_FIELDS.filter((k) => !String(s.fields[k] || "").trim());
      found += 1;
      await c.query(
        `INSERT INTO pragati.submission_import_row (institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)`,
        [
          iid,
          submission.submission_id,
          s.slideNo,
          s.fields.title || `(untitled slide ${s.slideNo})`,
          JSON.stringify({ ...s.fields, missing, sourceDocumentId: docId, slidePart: s.part, slideParts: s.parts }),
          count,
          missing.length ? "INCOMPLETE" : "PARSED",
        ],
      );
    }
    await audit(c, user, "IMPORT", "pragati", "awp_submission", submission.submission_id, { file: name, slides: found });
    return { fileName: name, slidesFound: found, documentId: docId };
  }, 201),
);

router.get(
  "/wc/submission/import",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handle(async (c, req) => {
    const user = req.session.user;
    const cycle = await latestCycle(c, wcId(user));
    if (!cycle) return { rows: [], file: null };
    const sub = await c.query(`SELECT submission_id, source_document_id FROM pragati.awp_submission WHERE cycle_id = $1 AND work_centre_id = $2 LIMIT 1`, [
      cycle.cycle_id,
      wcId(user),
    ]);
    if (!sub.rows[0]) return { rows: [], file: null };
    const rows = await c.query(
      `SELECT r.*, d.department_name, pt.type_name FROM pragati.submission_import_row r
       LEFT JOIN master.department d ON d.department_id = r.department_id
       LEFT JOIN master.project_type pt ON pt.project_type_id = r.project_type_id
       WHERE r.submission_id = $1 ORDER BY r.slide_no, r.import_row_id`,
      [sub.rows[0].submission_id],
    );
    const file = sub.rows[0].source_document_id
      ? (
          await c.query(
            `SELECT d.document_id, v.file_name, v.av_scan_status, v.uploaded_at FROM doc.document d
             JOIN doc.document_version v ON v.version_id = d.current_version_id WHERE d.document_id = $1`,
            [sub.rows[0].source_document_id],
          )
        ).rows[0]
      : null;
    return { rows: rows.rows, file };
  }),
);

router.put(
  "/wc/submission/import/:rowId",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handleTx(async (c, req) => {
    await c.query(
      `UPDATE pragati.submission_import_row r SET department_id = $2, project_type_id = $3
       FROM pragati.awp_submission s WHERE s.submission_id = r.submission_id AND s.work_centre_id = $4 AND r.import_row_id = $1`,
      [req.params.rowId, req.body?.departmentId || null, req.body?.projectTypeId || null, wcId(req.session.user)],
    );
    return { ok: true };
  }),
);

function bodyFromRow(row) {
  const f = row.parsed_fields || {};
  const parts = String(f.coordinator || "")
    .split(/\s*[·|,]\s*/)
    .map((s) => s.trim());
  const cpf = parts.find((s) => /^(cpf\s*)?\d{5,}$/i.test(s));
  const mobile = parts.find((s) => /^\+?\d{10,}$/.test(s.replace(/\s/g, "")) && s !== cpf);
  const rest = parts.filter((s) => s && s !== cpf && s !== mobile);
  return {
    departmentId: row.department_id,
    projectTypeId: row.project_type_id,
    title: f.title || row.parsed_title,
    backgroundReasons: f.backgroundReasons || "",
    scopeOfWork: f.scopeOfWork || "",
    envisagedBenefit: f.envisagedBenefit || "",
    urgencyJustification: f.urgencyJustification || "",
    coordinator: { name: rest[0] || "", designation: rest[1] || "", cpfNo: cpf ? cpf.replace(/\D/g, "") : "", mobileNo: mobile || "" },
    sourceDocumentId: f.sourceDocumentId,
    sourceSlideNo: row.slide_no,
  };
}

router.post(
  "/wc/submission/import/accept",
  requirePerm("PROPOSAL_SUBMIT_SCHEDULED"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const { cycle, submission } = await ensureSubmission(c, user, { requireOpen: true });
    const only = req.body?.rowId ? [Number(req.body.rowId)] : null;
    const rows = await c.query(
      `SELECT * FROM pragati.submission_import_row WHERE submission_id = $1 AND proposal_id IS NULL ${only ? "AND import_row_id = ANY($2)" : ""}
       ORDER BY slide_no, import_row_id`,
      only ? [submission.submission_id, only] : [submission.submission_id],
    );
    const created = [];
    for (const row of rows.rows) {
      const body = bodyFromRow(row);
      if (!only && (!body.departmentId || !body.projectTypeId)) continue;
      const out = await createDraft(c, user, { categoryCode: "SCHEDULED", body, cycleId: cycle.cycle_id, submissionId: submission.submission_id });
      if (missingFields(body).length === 0) await c.query(`UPDATE pragati.proposal SET validated_at = now() WHERE proposal_id = $1`, [out.proposalId]);
      await c.query(`UPDATE pragati.submission_import_row SET proposal_id = $2 WHERE import_row_id = $1`, [row.import_row_id, out.proposalId]);
      created.push(out.proposalId);
    }
    await refreshTotal(c, submission.submission_id);
    return { created };
  }),
);

// Similar past projects ------------------------------------------------------------

const STOP = new Set(["of", "the", "and", "in", "for", "a", "an", "to", "on", "at", "with", "line", "lines", "study"]);
function tokens(s) {
  return new Set(
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 2 && !STOP.has(t)),
  );
}

router.get(
  "/wc/similar",
  handle(async (c, req) => {
    const q = tokens(req.query.q);
    if (q.size === 0) return { items: [] };
    const { rows } = await c.query(
      `SELECT p.project_id, p.accession_no, p.title, p.completed_on, p.project_type_id, p.proposal_id
       FROM proj.project p WHERE p.work_centre_id = $1 AND p.status = 'COMPLETED'`,
      [wcId(req.session.user)],
    );
    const typeId = Number(req.query.typeId) || null;
    const items = rows
      .map((r) => {
        const t = tokens(r.title);
        const common = [...q].filter((x) => t.has(x)).length;
        let score = common / Math.max(1, Math.min(q.size, t.size));
        if (typeId && Number(r.project_type_id) === typeId) score = Math.min(1, score + 0.25);
        return { ...r, match: Math.round(score * 100) };
      })
      .filter((r) => r.match >= 30)
      .sort((a, b) => b.match - a.match)
      .slice(0, 3);
    return { items };
  }),
);

// Files ---------------------------------------------------------------------------

async function storeDocument(c, user, { buf, name, mime, kind }) {
  const iid = instituteId(user);
  const ext = (name.split(".").pop() || "").toLowerCase();
  const allowed = await c.query(`SELECT max_size_mb FROM doc.allowed_file_type WHERE institute_id = $1 AND file_ext = $2 AND is_active`, [iid, ext]);
  if (!allowed.rows[0]) throw fail(400, `Files of type .${ext} are not allowed`, "bad_type");
  if (buf.length > (allowed.rows[0].max_size_mb || 50) * 1024 * 1024) throw fail(400, "File is larger than 50 MB", "too_large");
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  const key = `${iid}/${new Date().toISOString().slice(0, 7)}/${sha.slice(0, 16)}-${name.replace(/[^\w.\-]+/g, "_")}`;
  await fs.mkdir(path.dirname(path.join(UPLOAD_DIR, key)), { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, key), buf);
  const d = await c.query(`INSERT INTO doc.document (institute_id, document_kind, title, created_by) VALUES ($1,$2,$3,$4) RETURNING document_id`, [
    iid,
    kind,
    name,
    user.id,
  ]);
  const v = await c.query(
    `INSERT INTO doc.document_version (institute_id, document_id, version_no, file_name, mime_type, size_bytes, sha256,
       storage_provider, storage_key, av_scan_status, uploaded_by)
     VALUES ($1,$2,1,$3,$4,$5,$6,'LOCAL',$7,'CLEAN',$8) RETURNING version_id`,
    [iid, d.rows[0].document_id, name, mime || "application/octet-stream", buf.length, sha, key, user.id],
  );
  await c.query(`UPDATE doc.document SET current_version_id = $1 WHERE document_id = $2`, [v.rows[0].version_id, d.rows[0].document_id]);
  return d.rows[0].document_id;
}

async function attachmentsFor(c, entityType, entityId) {
  const { rows } = await c.query(
    `SELECT d.document_id, v.file_name, v.size_bytes, v.mime_type, v.av_scan_status, v.uploaded_at
     FROM doc.entity_document e JOIN doc.document d ON d.document_id = e.document_id
     JOIN doc.document_version v ON v.version_id = d.current_version_id
     WHERE e.entity_type = $1 AND e.entity_id = $2 AND NOT d.is_deleted ORDER BY e.linked_at`,
    [entityType, entityId],
  );
  return rows;
}

async function readDocument(c, documentId) {
  const { rows } = await c.query(
    `SELECT d.document_id, d.institute_id, d.title, v.file_name, v.mime_type, v.storage_provider, v.storage_key
     FROM doc.document d JOIN doc.document_version v ON v.version_id = d.current_version_id WHERE d.document_id = $1`,
    [documentId],
  );
  const doc = rows[0];
  if (!doc) throw fail(404, "File not found", "not_found");
  if (doc.storage_provider === "GENERATED" && doc.storage_key.startsWith("report:")) {
    return { ...doc, buf: await reportPdf(c, doc.storage_key.slice(7)) };
  }
  return { ...doc, buf: await fs.readFile(path.join(UPLOAD_DIR, doc.storage_key)) };
}

async function reportPdf(c, projectId) {
  const { rows } = await c.query(
    `SELECT p.*, r.accession_no AS report_accession, r.published_at, r.approval_path, r.key_recommendations, d.department_name, pt.type_name,
            w.work_centre_name, pv.background_reasons, pv.scope_of_work
     FROM proj.project p
     LEFT JOIN proj.report_publication r ON r.project_id = p.project_id
     LEFT JOIN master.department d ON d.department_id = p.department_id
     LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
     LEFT JOIN master.work_centre w ON w.work_centre_id = p.work_centre_id
     LEFT JOIN pragati.proposal pr ON pr.proposal_id = p.proposal_id
     LEFT JOIN pragati.proposal_version pv ON pv.version_id = pr.current_version_id
     WHERE p.project_id = $1`,
    [projectId],
  );
  const p = rows[0];
  if (!p) throw fail(404, "Report not found", "not_found");
  return makePdf([
    { text: "Institute of Petroleum Engineering & Offshore Technology, ONGC Panvel", size: 10 },
    { text: "Final technical report", size: 18, bold: true, gap: 12 },
    { text: p.title, size: 14, bold: true, gap: 6 },
    { text: `Accession no. ${p.report_accession || p.accession_no}`, gap: 10 },
    { text: `Work centre: ${p.work_centre_name || ""}` },
    { text: `Department: ${p.department_name || ""}` },
    { text: `Type of study: ${p.type_name || ""}` },
    { text: `Installation: ${p.installation_text || ""}` },
    { text: `Chief Investigator: ${p.chief_investigator_name || ""} (${p.ci_section || ""})` },
    { text: `WBS element: ${p.wbs_element || ""}` },
    { text: `Published: ${p.published_at ? new Date(p.published_at).toDateString() : ""} · ${p.approval_path || ""}` },
    { text: "Background", bold: true, gap: 14 },
    { text: p.background_reasons || "As recorded in the sponsoring proposal." },
    { text: "Scope", bold: true, gap: 10 },
    { text: p.scope_of_work || "As recorded in the sponsoring proposal." },
    { text: "Key recommendations", bold: true, gap: 10 },
    { text: p.key_recommendations || "See the full report in the IPEOT knowledge repository." },
    { text: "Signed, locked PDF from the IPEOT knowledge repository.", size: 9, gap: 20 },
  ]);
}

router.post(
  "/wc/files",
  express.raw({ type: () => true, limit: MAX_UPLOAD }),
  handleTx(async (c, req) => {
    const user = req.session.user;
    if (!req.body?.length) throw fail(400, "Empty file", "empty");
    const name = decodeURIComponent(String(req.headers["x-file-name"] || "attachment"));
    const docId = await storeDocument(c, user, { buf: req.body, name, mime: req.headers["content-type"], kind: "ATTACHMENT" });
    const entityType = req.query.entityType ? String(req.query.entityType).toUpperCase() : null;
    if (entityType && req.query.entityId) {
      await c.query(
        `INSERT INTO doc.entity_document (institute_id, entity_type, entity_id, document_id, purpose, linked_by) VALUES ($1,$2,$3,$4,$5,$6)`,
        [instituteId(user), entityType, req.query.entityId, docId, String(req.query.purpose || "ATTACHMENT"), user.id],
      );
    }
    return { documentId: docId, fileName: name, size: req.body.length, scan: "CLEAN" };
  }, 201),
);

router.get(
  "/wc/files/:id",
  handle(async (c, req, res) => {
    const doc = await readDocument(c, req.params.id);
    if (String(doc.institute_id) !== String(instituteId(req.session.user))) throw fail(404, "File not found", "not_found");
    const inline = req.query.inline === "1";
    res.setHeader("Content-Type", doc.mime_type || "application/octet-stream");
    res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename="${doc.file_name.replace(/[^\w.\- ]+/g, "_")}"`);
    res.end(doc.buf);
  }),
);

router.post(
  "/wc/parse-slide",
  express.raw({ type: () => true, limit: MAX_UPLOAD }),
  handle(async (c, req) => {
    const slide = parsePptx(req.body).find((s) => "title" in s.fields);
    if (!slide) throw fail(400, "No project slide found in this file", "no_slide");
    return bodyFromRow({ parsed_fields: { ...slide.fields }, parsed_title: slide.fields.title || "", slide_no: slide.slideNo });
  }),
);

// Unscheduled requests -----------------------------------------------------------------

router.get(
  "/wc/unscheduled",
  requirePerm("PROPOSAL_SUBMIT_UNSCHEDULED"),
  handle(async (c, req) => {
    const user = req.session.user;
    const fy = await c.query(`SELECT fy_label, core.period_key(fy_label) AS period FROM master.financial_year WHERE current_date BETWEEN start_date AND end_date`);
    const period = fy.rows[0]?.period;
    const items = await listProposals(
      c,
      wcId(user),
      `AND oc.category_code = 'UNSCHEDULED'
       AND (p.status <> 'DRAFT' OR p.submitted_by = $2)
       AND ($3::text IS NULL OR p.proposal_no IS NULL OR split_part(p.proposal_no, '/', 3) = $3)
       ORDER BY COALESCE(p.first_submitted_at, p.created_at) DESC`,
      [user.id, period || null],
      installationScope(user),
    );
    return { items, fyLabel: fy.rows[0]?.fy_label || null };
  }),
);

async function submitUnscheduled(c, user, proposalId) {
  const iid = instituteId(user);
  const workCentreId = wcId(user);
  const current = await c.query(
    `SELECT status, proposal_no, acknowledgement_no FROM pragati.proposal WHERE proposal_id = $1`,
    [proposalId],
  );
  const row = current.rows[0];
  let proposalNo = row.proposal_no;
  let acknowledgementNo = row.acknowledgement_no;
  const period = (await c.query(`SELECT core.current_period_key($1) AS p`, [iid])).rows[0].p;
  if (!keepIssuedNumbers(row.status, proposalNo, acknowledgementNo, period)) {
    const seq = await c.query(
      `SELECT core.next_document_no($1, 'UNS', $2) AS proposal_no,
              core.next_document_no($1, 'ACK', $2) AS acknowledgement_no`,
      [iid, period],
    );
    proposalNo = seq.rows[0].proposal_no;
    acknowledgementNo = seq.rows[0].acknowledgement_no;
  }
  const v = await c.query(
    `UPDATE pragati.proposal SET status = 'SUBMITTED', proposal_no = $1, acknowledgement_no = $2,
       first_submitted_at = COALESCE(first_submitted_at, now()), last_submitted_at = now(), updated_at = now()
     WHERE proposal_id = $3 RETURNING current_version_id, proposal_no`,
    [proposalNo, acknowledgementNo, proposalId],
  );
  const versionId = v.rows[0].current_version_id;
  await c.query(`UPDATE pragati.proposal_version SET is_submitted = true, submitted_at = now() WHERE version_id = $1`, [versionId]);
  await recordProposalSubmission(c, { instituteId: iid, proposalId, versionId, userId: user.id });
  await startWorkflow(c, user, { proposalId, versionId, workflowCode: "AWP_UNSCHEDULED", remarks: "Unscheduled request" });

  const coord = await c.query(
    `SELECT a.user_id FROM core.user_role_assignment a
     JOIN core.role r ON r.role_id = a.role_id AND r.role_id = core.role_id_for('WC_COORDINATOR', $2)
     WHERE a.institute_id = $2 AND a.work_centre_id = $1 AND a.is_active AND a.revoked_at IS NULL
     ORDER BY a.valid_from DESC LIMIT 1`,
    [workCentreId, iid],
  );
  if (coord.rows[0] && String(coord.rows[0].user_id) !== String(user.id)) {
    const t = await c.query(
      `SELECT pv.title, split_part(d.department_name, ':', 1) AS dept, pt.type_name FROM pragati.proposal p
       JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
       LEFT JOIN master.department d ON d.department_id = p.department_id
       LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id WHERE p.proposal_id = $1`,
      [proposalId],
    );
    const r = t.rows[0];
    await c.query(
      `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id,
         status, notification_type, from_label)
       VALUES ($1,$2,'ASSET_SUBMISSION','IN_APP',$3,$4,'PROPOSAL',$5,'UNREAD','Asset submission','PRAGATI (system)')`,
      [
        iid,
        coord.rows[0].user_id,
        `New unscheduled proposal: ${r.title}`,
        `${user.name}${user.designation ? `, ${user.designation}` : ""} submitted “${r.title}” (${r.dept} · ${r.type_name}) directly to IPEOT using the unscheduled-submission access you granted. It is now listed on your dashboard. IPEOT will decide its final category after review.`,
        proposalId,
      ],
    );
  }
  await audit(c, user, "SUBMIT", "pragati", "proposal", proposalId, { proposalNo: v.rows[0].proposal_no });
  return v.rows[0].proposal_no;
}

const UNSCHEDULED_EXTRA = [["urgencyJustification", "Why it cannot wait for the next AWP"]];

router.post(
  "/wc/unscheduled",
  requirePerm("PROPOSAL_SUBMIT_UNSCHEDULED"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const body = req.body || {};
    if (body.submit) {
      const missing = missingFields(body, UNSCHEDULED_EXTRA);
      if (missing.length) throw Object.assign(fail(400, `Complete the mandatory fields: ${missing.join(", ")}`, "validation"), { missing });
    }
    const out = await createDraft(c, user, { categoryCode: "UNSCHEDULED", body });
    const proposalNo = body.submit ? await submitUnscheduled(c, user, out.proposalId) : null;
    return { proposalId: out.proposalId, proposalNo, status: body.submit ? "SUBMITTED" : "DRAFT" };
  }, 201),
);

router.put(
  "/wc/unscheduled/:id",
  requirePerm("PROPOSAL_SUBMIT_UNSCHEDULED"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const body = req.body || {};
    const draft = await loadDraft(c, wcId(user), req.params.id);
    if (!["DRAFT", "RETURNED"].includes(draft.status)) throw fail(400, "Only drafts or returned requests can be edited", "not_draft");
    if (body.submit) {
      const missing = missingFields(body, UNSCHEDULED_EXTRA);
      if (missing.length) throw Object.assign(fail(400, `Complete the mandatory fields: ${missing.join(", ")}`, "validation"), { missing });
    }
    const v = await c.query(`SELECT current_version_id FROM pragati.proposal WHERE proposal_id = $1`, [req.params.id]);
    await writeDraftBody(c, user, { proposalId: Number(req.params.id), versionId: v.rows[0].current_version_id, body, categoryCode: "UNSCHEDULED" });
    const proposalNo = body.submit ? await submitUnscheduled(c, user, Number(req.params.id)) : null;
    return { proposalId: Number(req.params.id), proposalNo, status: body.submit ? "SUBMITTED" : "DRAFT" };
  }),
);

// Notifications ---------------------------------------------------------------------

router.get(
  "/wc/notifications",
  requirePerm("NOTIF_READ"),
  handle(async (c, req) => {
    const user = req.session.user;
    const notes = await c.query(
      `SELECT n.notification_id, n.subject, n.body, n.notification_type, n.event_code, n.status, n.created_at, n.due_at,
              n.entity_type, n.entity_id, n.from_label, n.actioned_at,
              p.proposal_no, pv.title AS proposal_title, p.status AS proposal_status, ws.wc_progress_step, ws.wc_display_label,
              pr.status AS project_status, pr.stage_label AS project_stage,
              (SELECT c.clarification_id FROM pragati.proposal_clarification c WHERE c.proposal_id = p.proposal_id AND c.status = 'OPEN'
               ORDER BY c.raised_at DESC LIMIT 1) AS open_clarification_id,
              COALESCE((SELECT jsonb_agg(jsonb_build_object('action', a.action_code, 'text', a.response_text, 'at', a.performed_at,
                                                            'assignee', u.full_name, 'till', a.extension_till, 'documentId', a.document_id)
                                         ORDER BY a.performed_at)
                        FROM notif.notification_action a LEFT JOIN core.user_account u ON u.user_id = a.assigned_to_user_id
                        WHERE a.notification_id = n.notification_id), '[]'::jsonb) AS actions
       FROM notif.notification n
       LEFT JOIN pragati.proposal p ON p.proposal_id = n.entity_id AND n.entity_type = 'PROPOSAL'
       LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
       LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
       LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
       LEFT JOIN LATERAL (SELECT * FROM proj.project x WHERE x.proposal_id = p.proposal_id ORDER BY x.project_id DESC LIMIT 1) pr ON true
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 200`,
      [user.id],
    );
    return { notifications: notes.rows };
  }),
);

router.post(
  "/wc/notifications/:id/read",
  requirePerm("NOTIF_READ"),
  handleTx(async (c, req) => {
    await c.query(`UPDATE notif.notification SET status = 'READ', read_at = COALESCE(read_at, now()) WHERE notification_id = $1 AND user_id = $2`, [
      req.params.id,
      req.session.user.id,
    ]);
  }),
);

router.post(
  "/wc/notifications/read-all",
  requirePerm("NOTIF_READ"),
  handleTx(async (c, req) => {
    await c.query(`UPDATE notif.notification SET status = 'READ', read_at = now() WHERE user_id = $1 AND status = 'UNREAD'`, [req.session.user.id]);
  }),
);

router.post(
  "/wc/notifications/:id/respond",
  requirePerm("NOTIF_READ"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const iid = instituteId(user);
    const { action, response, documentId, assignToUserId, extensionTill } = req.body || {};
    const code = String(action || "REPLY").toUpperCase();
    if (!["REPLY", "EXTENSION", "ACTIONED", "ASSIGN"].includes(code)) throw fail(400, "Unknown action", "bad_action");
    if (code === "REPLY" && !String(response || "").trim() && !documentId) throw fail(400, "Type a reply or attach a file", "empty_reply");
    if (code === "ASSIGN" && !assignToUserId) throw fail(400, "Choose an asset officer", "no_assignee");
    const grantRoles = (user.roles || []).filter((role) => ["L3_PROPOSER", "WC_L2", "WC_VIEWER"].includes(role.code));
    const coordinator = (user.roles || []).some((role) => role.code === "WC_COORDINATOR");
    if (!coordinator && grantRoles.length && grantRoles.every((role) => (role.permissionCodes || []).length && !(role.permissionCodes || []).includes("REPLY_REVIEWS"))) {
      throw fail(403, "This access does not include replying to IPEOT reviews", "forbidden");
    }
    const n = await c.query(`SELECT * FROM notif.notification WHERE notification_id = $1 AND user_id = $2`, [req.params.id, user.id]);
    const note = n.rows[0];
    if (!note) throw fail(404, "Notification not found", "not_found");
    const till = code === "EXTENSION" ? extensionTill || new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) : null;

    await c.query(
      `INSERT INTO notif.notification_action (institute_id, notification_id, action_code, response_text, document_id, assigned_to_user_id, extension_till, performed_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8)`,
      [iid, note.notification_id, code, response || null, documentId || null, assignToUserId || null, till, user.id],
    );
    await c.query(
      `UPDATE notif.notification SET status = 'READ', read_at = COALESCE(read_at, now()),
         actioned_at = CASE WHEN $2 THEN now() ELSE actioned_at END WHERE notification_id = $1`,
      [note.notification_id, code === "ACTIONED"],
    );

    if (note.entity_type === "PROPOSAL" && note.entity_id) {
      const cl = await c.query(
        `SELECT clarification_id FROM pragati.proposal_clarification WHERE proposal_id = $1 AND status = 'OPEN' ORDER BY raised_at DESC LIMIT 1`,
        [note.entity_id],
      );
      const id = cl.rows[0]?.clarification_id;
      if (id) {
        await c.query(
          `UPDATE pragati.proposal_clarification SET
             response = CASE WHEN $2::text IS NOT NULL THEN $2 ELSE response END,
             responded_at = CASE WHEN $2::text IS NOT NULL THEN now() ELSE responded_at END,
             assigned_to_user_id = COALESCE($3, assigned_to_user_id),
             extension_requested_till = COALESCE($4::date, extension_requested_till),
             extension_status = CASE WHEN $4::date IS NOT NULL THEN 'REQUESTED' ELSE extension_status END,
             status = CASE WHEN $5 THEN 'ACTIONED' ELSE status END,
             actioned_at = CASE WHEN $5 THEN now() ELSE actioned_at END
           WHERE clarification_id = $1`,
          [id, response || null, assignToUserId || null, till, code === "ACTIONED"],
        );
        if (documentId) {
          await c.query(
            `INSERT INTO doc.entity_document (institute_id, entity_type, entity_id, document_id, purpose, linked_by)
             VALUES ($1,'PROPOSAL',$2,$3,'CLARIFICATION_REPLY',$4)`,
            [iid, note.entity_id, documentId, user.id],
          );
        }
      }
    }
    if (code === "ASSIGN") {
      await c.query(
        `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status,
           notification_type, due_at, from_label)
         VALUES ($1,$2,'WC_ACTION_ASSIGNED','IN_APP',$3,$4,$5,$6,'UNREAD',$7,$8,$9)`,
        [
          iid,
          assignToUserId,
          `Assigned to you: ${note.subject}`,
          `${user.name} (work centre coordinator) asked you to act on this IPEOT ${String(note.notification_type || "request").toLowerCase()}.\n\n${note.body || ""}${response ? `\n\nNote: ${response}` : ""}`,
          note.entity_type,
          note.entity_id,
          note.notification_type,
          note.due_at,
          `${user.name} · Coordinator`,
        ],
      );
    }
    await audit(c, user, code, "notif", "notification", note.notification_id, { response, assignToUserId, extensionTill: till });
    return { ok: true };
  }),
);

// Project history -------------------------------------------------------------------

router.get(
  "/wc/history",
  requirePerm("HISTORY_READ"),
  handle(async (c, req) => {
    const user = req.session.user;
    const { rows } = await c.query(
      `SELECT p.project_id, p.accession_no, p.title, p.completed_on, p.status, p.installation_text, p.proposal_id,
              split_part(d.department_name, ':', 1) AS dept_short, d.department_name, d.section_name, pt.type_name,
              c.category_code, fy.fy_label,
              r.document_id AS report_document_id,
              (SELECT round(avg(rating), 1) FROM proj.project_feedback f WHERE f.project_id = p.project_id) AS avg_rating,
              (SELECT count(*)::int FROM proj.project_feedback f WHERE f.project_id = p.project_id) AS feedback_count
       FROM proj.project p
       LEFT JOIN master.department d ON d.department_id = p.department_id
       LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
       LEFT JOIN master.project_category c ON c.category_id = p.category_id
       LEFT JOIN master.financial_year fy ON p.completed_on BETWEEN fy.start_date AND fy.end_date
       LEFT JOIN LATERAL (SELECT document_id FROM proj.report_publication x WHERE x.project_id = p.project_id ORDER BY x.published_at DESC LIMIT 1) r ON true
       WHERE p.work_centre_id = $1 AND p.status = 'COMPLETED' AND p.completed_on >= (CURRENT_DATE - INTERVAL '3 years')
         AND ($2::bigint[] IS NULL OR EXISTS (
           SELECT 1 FROM pragati.proposal pr
           WHERE pr.proposal_id = p.proposal_id AND (pr.installation_id IS NULL OR pr.installation_id = ANY ($2::bigint[]))
         ) OR p.proposal_id IS NULL)
       ORDER BY p.completed_on DESC NULLS LAST`,
      [wcId(user), installationScope(user)],
    );
    const items = rows.map((r) => {
      const d = r.completed_on ? new Date(r.completed_on) : null;
      const startYear = d ? (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1) : null;
      return { ...r, fy_label: r.fy_label || (startYear ? `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}` : null) };
    });
    const rated = items.filter((r) => r.avg_rating != null);
    return {
      items,
      averageFeedback: rated.length ? Math.round((rated.reduce((s, r) => s + Number(r.avg_rating), 0) / rated.length) * 10) / 10 : null,
      awaitingFeedback: items.filter((r) => !r.feedback_count).length,
    };
  }),
);

router.post(
  "/wc/projects/:id/feedback",
  requirePerm("FEEDBACK_SUBMIT", "HISTORY_READ"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const b = req.body || {};
    const scores = ["usefulness", "timeliness", "clarity", "responsiveness"].map((k) => Number(b[k]));
    if (scores.some((s) => !(s >= 1 && s <= 5))) throw fail(400, "Rate all four criteria from 1 to 5", "validation");
    const p = await c.query(
      `SELECT p.project_id FROM proj.project p WHERE p.project_id = $1 AND p.work_centre_id = $2 AND p.status = 'COMPLETED'`,
      [req.params.id, wcId(user)],
    );
    if (!p.rows[0]) throw fail(400, "Feedback opens once the final report is published", "not_completed");
    const rating = scores.reduce((s, x) => s + x, 0) / 4;
    await c.query(`DELETE FROM proj.project_feedback WHERE project_id = $1 AND given_by = $2`, [req.params.id, user.id]);
    await c.query(
      `INSERT INTO proj.project_feedback (project_id, rating, comments, given_by, usefulness, timeliness, clarity, responsiveness, implementation_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [req.params.id, rating, b.comments || null, user.id, ...scores, b.implementationStatus || null],
    );
    await c.query(
      `UPDATE notif.notification SET status = 'READ', read_at = COALESCE(read_at, now()), actioned_at = now()
       WHERE user_id = $1 AND event_code = 'REPORT_PUBLISHED'
         AND entity_id = (SELECT proposal_id FROM proj.project WHERE project_id = $2)`,
      [user.id, req.params.id],
    );
    await audit(c, user, "FEEDBACK", "proj", "project", req.params.id, { rating });
    return { rating };
  }),
);

// User access -----------------------------------------------------------------------

/**
 * A coordinator authorises only officers on the rolls of the coordinator's own work centre:
 * the officer's home work centre in core.user_account must be that work centre. An account
 * with no home work centre is refused too; the administrator records it first.
 */
async function refuseOtherWorkCentre(c, officer, workCentreId) {
  if (!workCentreId) throw fail(403, "Your coordinator role has no work centre, so you cannot authorise officers", "no_work_centre");
  if (officer.work_centre_id != null && Number(officer.work_centre_id) === Number(workCentreId)) return;
  const own = await c.query(`SELECT work_centre_name FROM master.work_centre WHERE work_centre_id = $1`, [workCentreId]);
  const here = own.rows[0]?.work_centre_name || "your work centre";
  if (officer.work_centre_id == null) {
    throw fail(403, `${officer.full_name} has no work centre on record, so they cannot be given access at ${here}. Ask the portal administrator to record their work centre.`, "other_work_centre");
  }
  const theirs = await c.query(`SELECT work_centre_name FROM master.work_centre WHERE work_centre_id = $1`, [officer.work_centre_id]);
  throw fail(
    403,
    `${officer.full_name} belongs to ${theirs.rows[0]?.work_centre_name || "another work centre"}, not ${here}. Only that work centre's coordinator can grant them access.`,
    "other_work_centre",
  );
}

router.get(
  "/wc/directory/:cpf",
  requirePerm("WC_USER_AUTHORIZE", "HANDOVER_INITIATE"),
  handle(async (c, req) => {
    const { rows } = await c.query(
      `SELECT u.user_id, u.cpf_no, u.full_name, u.designation, u.org_unit_name, u.email, u.work_centre_id, w.work_centre_name
       FROM core.user_account u LEFT JOIN master.work_centre w ON w.work_centre_id = u.work_centre_id
       WHERE u.cpf_no = $1 AND u.is_active`,
      [String(req.params.cpf).trim()],
    );
    if (!rows[0]) throw fail(404, "No active account exists for that CPF. Ask an administrator to add the officer.", "not_found");
    // The access page looks up officers to authorise; handover may name an incoming coordinator from elsewhere.
    if (req.query.for === "access") await refuseOtherWorkCentre(c, rows[0], wcId(req.session.user));
    return rows[0];
  }),
);

router.get(
  "/wc/access",
  requirePerm("WC_USER_AUTHORIZE"),
  handle(async (c, req) => {
    const user = req.session.user;
    const workCentreId = wcId(user);
    const iid = instituteId(user);
    const [users, requests, roles, installations] = await Promise.all([
      c.query(
        `SELECT u.user_id, u.cpf_no, u.full_name, u.email, u.designation, u.org_unit_name, u.last_login_at,
                a.assignment_id, r.role_code, r.role_name, a.valid_from, a.valid_to, a.scope_installation_ids, a.scope_label,
                a.permission_codes, a.is_active AS assignment_active, a.revoked_at,
                CASE WHEN a.revoked_at IS NOT NULL OR NOT a.is_active THEN 'REVOKED'
                     WHEN a.valid_from IS NOT NULL AND a.valid_from > CURRENT_DATE THEN 'SCHEDULED'
                     WHEN a.valid_to IS NOT NULL AND a.valid_to < CURRENT_DATE THEN 'EXPIRED'
                     WHEN a.valid_to IS NOT NULL THEN 'EXPIRES' ELSE 'ACTIVE' END AS access_status
         FROM core.user_role_assignment a
         JOIN core.user_account u ON u.user_id = a.user_id
         JOIN core.role r ON r.role_id = a.role_id
         WHERE a.institute_id = $1 AND a.work_centre_id = $2 AND r.role_code <> 'WC_COORDINATOR'
           AND (a.revoked_at IS NULL OR a.revoked_at > now() - interval '1 year')
         ORDER BY (a.revoked_at IS NOT NULL), u.full_name`,
        [iid, workCentreId],
      ),
      c.query(
        `SELECT ar.*, u.full_name, u.cpf_no, u.designation, u.org_unit_name, r.role_code, r.role_name
         FROM core.access_request ar
         JOIN core.user_account u ON u.user_id = ar.user_id
         JOIN core.role r ON r.role_id = ar.requested_role_id
         WHERE ar.institute_id = $1 AND ar.work_centre_id = $2 AND ar.status = 'PENDING'
         ORDER BY ar.requested_at`,
        [iid, workCentreId],
      ),
      c.query(
        `SELECT t.role_id, t.role_code, t.role_name
         FROM core.role_grant_rule g
         JOIN core.role grantor ON grantor.role_id = g.grantor_role_id
           AND grantor.role_id = core.role_id_for('WC_COORDINATOR', $1)
         JOIN core.role t ON t.role_id = g.grantable_role_id
         WHERE g.institute_id = $1 AND g.is_active ORDER BY t.role_code`,
        [iid],
      ),
      c.query(`SELECT installation_id, installation_code, installation_name FROM master.installation WHERE work_centre_id = $1 AND is_active`, [
        workCentreId,
      ]),
    ]);
    return { users: users.rows, requests: requests.rows, grantableRoles: roles.rows, installations: installations.rows };
  }),
);

const PERMISSIONS = ["SUBMIT_UNSCHEDULED", "REPLY_REVIEWS", "VIEW_REPORTS", "GIVE_FEEDBACK"];

router.post(
  "/wc/access/grant",
  requirePerm("WC_USER_AUTHORIZE"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const iid = instituteId(user);
    const workCentreId = wcId(user);
    const { cpfNo, roleCode, validFrom, validTo, installationIds, scopeLabel, permissions } = req.body || {};
    if (!cpfNo) throw fail(400, "Enter the CPF number", "validation");
    const target = await c.query(`SELECT user_id, full_name, is_active, work_centre_id FROM core.user_account WHERE cpf_no = $1`, [cpfNo]);
    if (!target.rows[0]) throw fail(404, "No account exists for that CPF. Ask an administrator to add the officer, then look the CPF up again.", "not_found");
    if (!target.rows[0].is_active) throw fail(400, "That account is deactivated", "inactive_account");
    await refuseOtherWorkCentre(c, target.rows[0], workCentreId);
    const role = await c.query(
      `SELECT t.role_id FROM core.role t JOIN core.role_grant_rule g ON g.grantable_role_id = t.role_id AND g.is_active
       JOIN core.role grantor ON grantor.role_id = g.grantor_role_id
         AND grantor.role_id = core.role_id_for('WC_COORDINATOR', $2)
       WHERE t.role_code = $1 AND g.institute_id = $2`,
      [roleCode, iid],
    );
    if (!role.rows[0]) throw fail(400, "The coordinator cannot grant this access type", "bad_role");
    const duplicate = await c.query(
      `SELECT 1 FROM core.user_role_assignment a
       WHERE a.user_id = $1 AND a.role_id = $2 AND a.institute_id = $3 AND a.work_centre_id = $4
         AND a.is_active AND a.revoked_at IS NULL AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)`,
      [target.rows[0].user_id, role.rows[0].role_id, iid, workCentreId],
    );
    if (duplicate.rows[0]) throw fail(409, "That officer already holds this access at this work centre", "already_granted");
    await c.query(
      `INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
       VALUES ($1, $2, false, 'ACTIVE')
       ON CONFLICT (user_id, institute_id) DO UPDATE SET status = 'ACTIVE'`,
      [target.rows[0].user_id, iid],
    );
    const perms = (permissions || []).filter((p) => PERMISSIONS.includes(p));
    if (roleCode === "WC_VIEWER") {
      const i = perms.indexOf("SUBMIT_UNSCHEDULED");
      if (i >= 0) perms.splice(i, 1);
    }
    const asg = await c.query(
      `INSERT INTO core.user_role_assignment (
         institute_id, user_id, role_id, work_centre_id, valid_from, valid_to, granted_by_user_id, is_active,
         scope_installation_ids, scope_label, permission_codes
       ) VALUES ($1,$2,$3,$4,COALESCE($5::date, CURRENT_DATE),$6::date,$7,true,$8,$9,$10)
       RETURNING assignment_id`,
      [iid, target.rows[0].user_id, role.rows[0].role_id, workCentreId, validFrom || null, validTo || null, user.id, installationIds || [], scopeLabel || "Whole work centre", perms],
    );
    await c.query(
      `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, status, notification_type, from_label)
       VALUES ($1,$2,'ACCESS_GRANTED','IN_APP','Portal access granted',$3,'UNREAD','Update',$4)`,
      [iid, target.rows[0].user_id, `You have been granted ${roleCode === "WC_VIEWER" ? "Viewer" : "Unscheduled submitter"} access for your work centre (${scopeLabel || "Whole work centre"}).`, `${user.name} · Coordinator`],
    );
    await audit(c, user, "GRANT", "core", "user_role_assignment", asg.rows[0].assignment_id, { cpfNo, roleCode, scopeLabel, perms });
    return { assignmentId: asg.rows[0].assignment_id, userId: target.rows[0].user_id };
  }, 201),
);

router.put(
  "/wc/access/:assignmentId",
  requirePerm("WC_USER_AUTHORIZE"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const iid = instituteId(user);
    const { scopeLabel, permissions, validTo, roleCode } = req.body || {};
    if (roleCode && !["L3_PROPOSER", "WC_VIEWER", "WC_L2"].includes(roleCode)) throw fail(400, "The coordinator cannot grant this access type", "bad_role");
    let grantedRoleId = null;
    if (roleCode) {
      const role = await c.query(
        `SELECT t.role_id FROM core.role t
         JOIN core.role_grant_rule g ON g.grantable_role_id = t.role_id AND g.is_active
         JOIN core.role grantor ON grantor.role_id = g.grantor_role_id
           AND grantor.role_id = core.role_id_for('WC_COORDINATOR', $2)
         WHERE t.role_code = $1 AND g.institute_id = $2`,
        [roleCode, iid],
      );
      if (!role.rows[0]) throw fail(400, "The coordinator cannot grant this access type", "bad_role");
      grantedRoleId = role.rows[0].role_id;
    }
    const perms = (permissions || []).filter((p) => PERMISSIONS.includes(p) && !(roleCode === "WC_VIEWER" && p === "SUBMIT_UNSCHEDULED"));
    const r = await c.query(
      `UPDATE core.user_role_assignment a SET scope_label = COALESCE($2, scope_label), permission_codes = $3, valid_to = $4::date,
         role_id = COALESCE($6, role_id), updated_at = now(), updated_by = $7
       WHERE assignment_id = $1 AND work_centre_id = $5 AND revoked_at IS NULL RETURNING assignment_id`,
      [req.params.assignmentId, scopeLabel || null, perms, validTo || null, wcId(user), grantedRoleId, user.id],
    );
    if (!r.rows[0]) throw fail(404, "Access not found", "not_found");
    await audit(c, user, "UPDATE", "core", "user_role_assignment", req.params.assignmentId, { scopeLabel, perms, validTo, roleCode });
  }),
);

router.post(
  "/wc/access/requests/:id/decide",
  requirePerm("WC_USER_AUTHORIZE"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const decide = String(req.body?.decision || "").toUpperCase();
    if (!["APPROVED", "REJECTED"].includes(decide)) throw fail(400, "Invalid decision", "invalid_decision");
    if (decide === "REJECTED" && !String(req.body?.remarks || "").trim()) throw fail(400, "Give a reason for rejecting the request", "remarks_required");
    const ar = await c.query(`SELECT a.*, r.role_code FROM core.access_request a JOIN core.role r ON r.role_id = a.requested_role_id
                              WHERE a.access_request_id = $1 AND a.work_centre_id = $2 AND a.status = 'PENDING'`, [req.params.id, wcId(user)]);
    const row = ar.rows[0];
    if (!row) throw fail(404, "Request not found", "not_found");
    await c.query(`UPDATE core.access_request SET status = $2, decided_by = $3, decided_at = now(), decision_remarks = $4 WHERE access_request_id = $1`, [
      req.params.id,
      decide,
      user.id,
      req.body?.remarks || null,
    ]);
    if (decide === "APPROVED") {
      // The request carries the work centre from the requester's session; check the account as it is now.
      const officer = await c.query(`SELECT full_name, work_centre_id FROM core.user_account WHERE user_id = $1`, [row.user_id]);
      await refuseOtherWorkCentre(c, officer.rows[0], wcId(user));
      await c.query(
        `INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
         VALUES ($1,$2,false,'ACTIVE')
         ON CONFLICT (user_id, institute_id) DO UPDATE SET status = 'ACTIVE'`,
        [row.user_id, row.institute_id],
      );
      await c.query(
        `INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, work_centre_id, valid_from, granted_by_user_id, granted_via_request_id,
           is_active, scope_label, permission_codes)
         VALUES ($1,$2,$3,$4,CURRENT_DATE,$5,$6,true,'Whole work centre',$7)`,
        [
          row.institute_id,
          row.user_id,
          row.requested_role_id,
          row.work_centre_id,
          user.id,
          row.access_request_id,
          row.role_code === "WC_VIEWER" ? ["VIEW_REPORTS"] : ["SUBMIT_UNSCHEDULED", "REPLY_REVIEWS", "VIEW_REPORTS"],
        ],
      );
    }
    await c.query(
      `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, status, notification_type, from_label)
       VALUES ($1,$2,'ACCESS_DECIDED','IN_APP',$3,$4,'UNREAD','Update',$5)`,
      [
        row.institute_id,
        row.user_id,
        decide === "APPROVED" ? "Access request approved" : "Access request not approved",
        decide === "APPROVED" ? "Your portal access request has been approved by the work centre coordinator." : "Your portal access request was not approved.",
        `${user.name} · Coordinator`,
      ],
    );
    await audit(c, user, decide, "core", "access_request", req.params.id, {});
    return { status: decide };
  }),
);

router.post(
  "/wc/access/:assignmentId/revoke",
  requirePerm("WC_USER_AUTHORIZE"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const reason = String(req.body?.reason || "").trim();
    if (!reason) throw fail(400, "Give a reason for revoking access", "reason_required");
    const r = await c.query(
      `UPDATE core.user_role_assignment SET is_active = false, revoked_at = now(), revoked_by = $2, revoke_reason = $3, updated_at = now()
       WHERE assignment_id = $1 AND work_centre_id = $4 AND revoked_at IS NULL RETURNING assignment_id`,
      [req.params.assignmentId, user.id, reason, wcId(user)],
    );
    if (!r.rows[0]) throw fail(404, "Access not found", "not_found");
    const holder = await c.query(`SELECT user_id FROM core.user_role_assignment WHERE assignment_id = $1`, [req.params.assignmentId]);
    if (holder.rows[0]) {
      await c.query(
        `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, status, notification_type, from_label)
         VALUES ($1,$2,'ACCESS_REVOKED','IN_APP','Portal access revoked',$3,'UNREAD','Update',$4)`,
        [instituteId(user), holder.rows[0].user_id, reason, `${user.name} · Coordinator`],
      );
    }
    await audit(c, user, "REVOKE", "core", "user_role_assignment", req.params.assignmentId, { reason });
  }),
);

router.post(
  "/wc/access/requests",
  handleTx(async (c, req) => {
    const user = req.session.user;
    const iid = instituteId(user);
    const workCentreId = user.workCentreId;
    const roleCode = String(req.body?.roleCode || "");
    if (!iid || !workCentreId) throw fail(400, "Your account has no work centre, so an access request cannot be raised", "no_work_centre");
    if (!["L3_PROPOSER", "WC_L2", "WC_VIEWER"].includes(roleCode)) throw fail(400, "Choose unscheduled submitter, L-2, or viewer", "bad_role");
    const role = await c.query(
      `SELECT t.role_id FROM core.role t
       JOIN core.role_grant_rule g ON g.grantable_role_id = t.role_id AND g.is_active
       JOIN core.role grantor ON grantor.role_id = g.grantor_role_id AND grantor.role_id = core.role_id_for('WC_COORDINATOR', $2)
       WHERE t.role_code = $1 AND g.institute_id = $2`,
      [roleCode, iid],
    );
    if (!role.rows[0]) throw fail(400, "That access type cannot be requested at this work centre", "bad_role");
    const held = await c.query(
      `SELECT 1 FROM core.user_role_assignment a
       WHERE a.user_id = $1 AND a.institute_id = $2 AND a.work_centre_id = $3 AND a.role_id = $4
         AND a.is_active AND a.revoked_at IS NULL AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)`,
      [user.id, iid, workCentreId, role.rows[0].role_id],
    );
    if (held.rows[0]) throw fail(409, "You already hold this access", "already_granted");
    const pending = await c.query(
      `SELECT 1 FROM core.access_request WHERE user_id = $1 AND institute_id = $2 AND work_centre_id = $3 AND status = 'PENDING'`,
      [user.id, iid, workCentreId],
    );
    if (pending.rows[0]) throw fail(409, "You already have a pending access request for this work centre", "request_pending");
    const created = await c.query(
      `INSERT INTO core.access_request (institute_id, user_id, work_centre_id, requested_role_id, requested_by, justification, status)
       VALUES ($1,$2,$3,$4,$2,$5,'PENDING') RETURNING access_request_id`,
      [iid, user.id, workCentreId, role.rows[0].role_id, String(req.body?.justification || "").trim() || null],
    );
    const coordinators = await c.query(
      `SELECT a.user_id FROM core.user_role_assignment a
       WHERE a.institute_id = $1 AND a.work_centre_id = $2 AND a.is_active AND a.revoked_at IS NULL
         AND a.role_id = core.role_id_for('WC_COORDINATOR', $1)`,
      [iid, workCentreId],
    );
    for (const row of coordinators.rows) {
      await c.query(
        `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type, from_label)
         VALUES ($1,$2,'ACCESS_REQUESTED','IN_APP','Access request',$3,'ACCESS_REQUEST',$4,'UNREAD','Review',$5)`,
        [iid, row.user_id, `${user.name} requested ${roleCode === "WC_VIEWER" ? "viewer" : "unscheduled submitter"} access.`, created.rows[0].access_request_id, user.name],
      );
    }
    await audit(c, user, "REQUEST", "core", "access_request", created.rows[0].access_request_id, { roleCode });
    return { accessRequestId: created.rows[0].access_request_id, status: "PENDING" };
  }, 201),
);

// Handover of charge -------------------------------------------------------------------

async function handoverInventory(c, workCentreId, instituteId) {
  const { rows } = await c.query(
    `SELECT
       (SELECT count(*)::int FROM pragati.proposal p JOIN pragati.awp_submission s ON s.submission_id = p.submission_id
          JOIN pragati.awp_cycle c ON c.cycle_id = s.cycle_id WHERE s.work_centre_id = $1 AND p.status <> 'DRAFT'
          AND c.cycle_id = (SELECT cycle_id FROM pragati.awp_cycle_work_centre WHERE work_centre_id = $1 ORDER BY cycle_id DESC LIMIT 1)) AS submitted,
       (SELECT count(*)::int FROM pragati.proposal p JOIN pragati.awp_submission s ON s.submission_id = p.submission_id
          WHERE s.work_centre_id = $1 AND p.status = 'DRAFT') AS drafts,
       (SELECT count(*)::int FROM pragati.proposal p WHERE p.work_centre_id = $1 AND p.status IN ('SUBMITTED','IN_REVIEW','RETURNED','APPROVED')
          AND NOT EXISTS (SELECT 1 FROM proj.project x WHERE x.proposal_id = p.proposal_id AND x.status = 'COMPLETED')) AS open_projects,
       (SELECT count(*)::int FROM pragati.proposal_clarification c JOIN pragati.proposal p ON p.proposal_id = c.proposal_id
          WHERE p.work_centre_id = $1 AND c.status = 'OPEN') AS open_actions,
       (SELECT count(DISTINCT a.user_id)::int FROM core.user_role_assignment a
          JOIN core.role r ON r.role_id = a.role_id
          WHERE a.institute_id = $2 AND a.work_centre_id = $1 AND a.is_active AND a.revoked_at IS NULL
            AND r.role_id IS DISTINCT FROM core.role_id_for('WC_COORDINATOR', $2)) AS users_administered,
       (SELECT count(*)::int FROM proj.project p WHERE p.work_centre_id = $1 AND p.status = 'COMPLETED'
          AND p.completed_on >= CURRENT_DATE - INTERVAL '3 years'
          AND NOT EXISTS (SELECT 1 FROM proj.project_feedback f WHERE f.project_id = p.project_id)) AS awaiting_feedback`,
    [workCentreId, instituteId],
  );
  return rows[0];
}

router.get(
  "/wc/handover",
  handle(async (c, req) => {
    const user = req.session.user;
    const perms = user.permissions || [];
    const canOpen = perms.includes("HANDOVER_INITIATE") || perms.includes("HANDOVER_APPROVE") || perms.includes("SYS_ADMIN") || (user.roles || []).some((role) => role.code === "SYS_ADMIN");
    const workCentreId = wcId(user);
    const pending = await c.query(
      `SELECT h.handover_id, h.status, h.reason, h.effective_from, h.handover_type, h.handover_note,
              wo.full_name AS outgoing_name, wi.full_name AS incoming_name, w.work_centre_name,
              CASE WHEN h.incoming_user_id = $1 AND h.status = 'INCOMING_ACCEPT' THEN 'ACCEPT'
                   WHEN h.status = 'L1_APPROVE' THEN 'L1'
                   ELSE NULL END AS action
       FROM core.coordinator_handover h
       JOIN master.work_centre w ON w.work_centre_id = h.work_centre_id
       JOIN core.user_account wo ON wo.user_id = h.outgoing_user_id
       LEFT JOIN core.user_account wi ON wi.user_id = h.incoming_user_id
       WHERE h.institute_id = $2
         AND (
           (h.incoming_user_id = $1 AND h.status = 'INCOMING_ACCEPT')
           OR (h.status = 'L1_APPROVE' AND EXISTS (
             SELECT 1 FROM core.user_role_assignment a
             WHERE a.user_id = $1 AND a.institute_id = h.institute_id AND a.work_centre_id = h.work_centre_id
               AND a.role_id = core.role_id_for('WC_L1', h.institute_id)
               AND a.is_active AND a.revoked_at IS NULL
           ))
         )
       ORDER BY h.created_at DESC`,
      [user.id, instituteId(user)],
    );
    if (!canOpen) return { current: null, history: [], inventory: null, handovers: [], pending: pending.rows };
    if (!workCentreId) throw fail(400, "No work centre for this user", "no_work_centre");
    const [current, history, inventory, handovers] = await Promise.all([
      c.query(
        `SELECT a.valid_from, u.full_name, u.cpf_no, u.designation
         FROM core.user_role_assignment a
         JOIN core.role r ON r.role_id = a.role_id AND r.role_id = core.role_id_for('WC_COORDINATOR', $2)
         JOIN core.user_account u ON u.user_id = a.user_id
         WHERE a.institute_id = $2 AND a.work_centre_id = $1 AND a.is_active AND a.revoked_at IS NULL
         ORDER BY a.valid_from DESC LIMIT 1`,
        [workCentreId, instituteId(user)],
      ),
      c.query(
        `SELECT u.full_name, u.cpf_no, a.valid_from, a.valid_to, (a.is_active AND a.revoked_at IS NULL) AS is_current
         FROM core.user_role_assignment a
         JOIN core.role r ON r.role_id = a.role_id AND r.role_id = core.role_id_for('WC_COORDINATOR', $2)
         JOIN core.user_account u ON u.user_id = a.user_id
         WHERE a.institute_id = $2 AND a.work_centre_id = $1
         ORDER BY a.valid_from DESC`,
        [workCentreId, instituteId(user)],
      ),
      handoverInventory(c, workCentreId, instituteId(user)),
      c.query(
        `SELECT h.*, u.full_name AS incoming_name, u.cpf_no AS incoming_cpf, u.designation AS incoming_designation, u.org_unit_name AS incoming_unit,
                ws.stage_code, ws.wc_progress_step
         FROM core.coordinator_handover h
         JOIN core.user_account u ON u.user_id = h.incoming_user_id
         LEFT JOIN wf.workflow_instance wi ON wi.instance_id = h.workflow_instance_id
         LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
         WHERE h.work_centre_id = $1 AND h.outgoing_user_id = $2 ORDER BY h.created_at DESC LIMIT 5`,
        [workCentreId, user.id],
      ),
    ]);
    return { current: current.rows[0] || null, history: history.rows, inventory, handovers: handovers.rows, pending: pending.rows };
  }),
);

router.post(
  "/wc/handover",
  requirePerm("HANDOVER_INITIATE"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const body = req.body || {};
    const iid = instituteId(user);
    const workCentreId = wcId(user);
    if (!body.incomingCpf) throw fail(400, "Enter the incoming coordinator's CPF", "validation");
    const incoming = await c.query(`SELECT user_id FROM core.user_account WHERE cpf_no = $1 AND is_active`, [body.incomingCpf]);
    if (!incoming.rows[0]) throw fail(404, "No active account exists for that CPF. Ask an administrator to add the officer.", "not_found");
    if (String(incoming.rows[0].user_id) === String(user.id)) throw fail(400, "Choose a different officer as incoming coordinator", "validation");
    if (!body.saveAsDraft && (!body.relievingDate || !body.effectiveFrom || !body.reason)) {
      throw fail(400, "Reason, relieving date and effective date are mandatory", "validation");
    }
    if (body.handoverType === "TEMPORARY" && !body.saveAsDraft && !body.temporaryEndDate) {
      throw fail(400, "Give the end date of the additional charge", "validation");
    }
    const existing = await c.query(
      `SELECT handover_id FROM core.coordinator_handover WHERE work_centre_id = $1 AND outgoing_user_id = $2 AND status = 'DRAFT' ORDER BY created_at DESC LIMIT 1`,
      [workCentreId, user.id],
    );
    const values = [
      incoming.rows[0].user_id,
      body.reason || null,
      body.relievingDate || null,
      body.effectiveFrom || null,
      body.handoverType || "PERMANENT",
      body.handoverType === "TEMPORARY" ? body.temporaryEndDate || null : null,
      body.handoverNote || null,
      body.removeRights !== false,
      body.removeRights !== false ? 30 : null,
      body.saveAsDraft ? "DRAFT" : "INCOMING_ACCEPT",
      user.id,
    ];
    let handoverId;
    if (existing.rows[0]) {
      handoverId = existing.rows[0].handover_id;
      await c.query(
        `UPDATE core.coordinator_handover SET incoming_user_id = $2, reason = $3, relieving_date = $4::date, effective_from = $5::date,
           handover_type = $6, temporary_end_date = $7::date, handover_note = $8, remove_rights_on_effective = $9, retain_viewer_days = $10,
           status = $11, updated_at = now(), updated_by = $12
         WHERE handover_id = $1`,
        [handoverId, ...values],
      );
    } else {
      const h = await c.query(
        `INSERT INTO core.coordinator_handover (institute_id, work_centre_id, outgoing_user_id, incoming_user_id, reason, relieving_date,
           effective_from, handover_type, temporary_end_date, handover_note, remove_rights_on_effective, retain_viewer_days, status, created_by)
         VALUES ($1,$2,$13,$3,$4,$5::date,$6::date,$7,$8::date,$9,$10,$11,$12,$13) RETURNING handover_id`,
        [iid, workCentreId, ...values.slice(0, 10), user.id],
      );
      handoverId = h.rows[0].handover_id;
    }

    if (!body.saveAsDraft) {
      const wf = await c.query(
        `SELECT w.workflow_id, s.stage_id FROM wf.workflow_definition w
         JOIN wf.workflow_stage s ON s.workflow_id = w.workflow_id AND s.stage_code = 'INCOMING_ACCEPT'
         WHERE w.institute_id = $1 AND w.workflow_code = 'WC_HANDOVER' LIMIT 1`,
        [iid],
      );
      if (wf.rows[0]) {
        const inst = await c.query(
          `INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, started_by)
           VALUES ($1,$2,'HANDOVER',$3,$4,'RUNNING',$5) RETURNING instance_id`,
          [iid, wf.rows[0].workflow_id, handoverId, wf.rows[0].stage_id, user.id],
        );
        await c.query(`UPDATE core.coordinator_handover SET workflow_instance_id = $1 WHERE handover_id = $2`, [inst.rows[0].instance_id, handoverId]);
        await c.query(
          `INSERT INTO wf.workflow_event_log (institute_id, instance_id, to_stage_id, action_code, performed_by, remarks)
           VALUES ($1,$2,$3,'INITIATE',$4,$5)`,
          [iid, inst.rows[0].instance_id, wf.rows[0].stage_id, user.id, body.reason],
        );
      }
      await c.query(
        `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type, from_label)
         VALUES ($1,$2,'HANDOVER_REQUESTED','IN_APP','Coordinator handover request',$3,'HANDOVER',$4,'UNREAD','Review',$5)`,
        [
          iid,
          incoming.rows[0].user_id,
          `${user.name} has initiated handover of the work centre coordinator charge to you, effective ${body.effectiveFrom}. Please accept in the portal.`,
          handoverId,
          `${user.name} · Coordinator`,
        ],
      );
    }
    await audit(c, user, body.saveAsDraft ? "DRAFT" : "INITIATE", "core", "coordinator_handover", handoverId, {
      incomingCpf: body.incomingCpf,
      type: body.handoverType,
    });
    return { handoverId, status: body.saveAsDraft ? "DRAFT" : "INCOMING_ACCEPT" };
  }, 201),
);

async function moveHandover(c, handover, stageCode, actorId, action, remarks) {
  if (!handover.workflow_instance_id) return;
  const stage = await c.query(
    `SELECT s.stage_id FROM wf.workflow_instance wi
     JOIN wf.workflow_stage s ON s.workflow_id = wi.workflow_id AND s.stage_code = $2
     WHERE wi.instance_id = $1`,
    [handover.workflow_instance_id, stageCode],
  );
  if (!stage.rows[0]) return;
  const prev = await c.query(`SELECT current_stage_id FROM wf.workflow_instance WHERE instance_id = $1`, [handover.workflow_instance_id]);
  await c.query(`UPDATE wf.workflow_instance SET current_stage_id = $2 WHERE instance_id = $1`, [handover.workflow_instance_id, stage.rows[0].stage_id]);
  await c.query(
    `INSERT INTO wf.workflow_event_log (institute_id, instance_id, from_stage_id, to_stage_id, action_code, performed_by, remarks)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [handover.institute_id, handover.workflow_instance_id, prev.rows[0]?.current_stage_id || null, stage.rows[0].stage_id, action, actorId, remarks || null],
  );
}

router.post(
  "/wc/handover/:id/accept",
  handleTx(async (c, req) => {
    const user = req.session.user;
    const found = await c.query(`SELECT * FROM core.coordinator_handover WHERE handover_id = $1 AND institute_id = $2 FOR UPDATE`, [req.params.id, instituteId(user)]);
    const handover = found.rows[0];
    if (!handover || String(handover.incoming_user_id) !== String(user.id) || handover.status !== "INCOMING_ACCEPT") {
      throw fail(404, "Handover not found", "not_found");
    }
    const decision = String(req.body?.decision || "ACCEPT").toUpperCase();
    if (decision === "REJECT") {
      if (!String(req.body?.remarks || "").trim()) throw fail(400, "Give a reason for declining the handover", "remarks_required");
      await c.query(`UPDATE core.coordinator_handover SET status = 'REJECTED', updated_at = now(), updated_by = $2 WHERE handover_id = $1`, [handover.handover_id, user.id]);
      await moveHandover(c, handover, "INCOMING_ACCEPT", user.id, "REJECT", req.body.remarks);
      await c.query(
        `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type, from_label)
         VALUES ($1,$2,'HANDOVER_DECLINED','IN_APP','Handover declined',$3,'HANDOVER',$4,'UNREAD','Review',$5)`,
        [handover.institute_id, handover.outgoing_user_id, req.body.remarks, handover.handover_id, user.name],
      );
      await audit(c, user, "REJECT", "core", "coordinator_handover", handover.handover_id, { remarks: req.body.remarks });
      return { status: "REJECTED" };
    }
    await c.query(`UPDATE core.coordinator_handover SET status = 'L1_APPROVE', updated_at = now(), updated_by = $2 WHERE handover_id = $1`, [handover.handover_id, user.id]);
    await moveHandover(c, handover, "L1_APPROVE", user.id, "ACCEPT", req.body?.remarks);
    const approvers = await c.query(
      `SELECT a.user_id FROM core.user_role_assignment a
       WHERE a.institute_id = $1 AND a.work_centre_id = $2 AND a.role_id = core.role_id_for('WC_L1', $1)
         AND a.is_active AND a.revoked_at IS NULL`,
      [handover.institute_id, handover.work_centre_id],
    );
    for (const row of approvers.rows) {
      await c.query(
        `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type, from_label)
         VALUES ($1,$2,'HANDOVER_L1','IN_APP','Handover waiting for L-1 approval',$3,'HANDOVER',$4,'UNREAD','Review',$5)`,
        [handover.institute_id, row.user_id, "The incoming coordinator has accepted. Approve or reject the handover.", handover.handover_id, user.name],
      );
    }
    await audit(c, user, "ACCEPT", "core", "coordinator_handover", handover.handover_id, {});
    return { status: "L1_APPROVE" };
  }),
);

router.post(
  "/wc/handover/:id/l1",
  requirePerm("HANDOVER_APPROVE"),
  handleTx(async (c, req) => {
    const user = req.session.user;
    const found = await c.query(`SELECT * FROM core.coordinator_handover WHERE handover_id = $1 AND institute_id = $2 FOR UPDATE`, [req.params.id, instituteId(user)]);
    const handover = found.rows[0];
    const l1 = await c.query(
      `SELECT 1 FROM core.user_role_assignment a
       WHERE a.user_id = $1 AND a.institute_id = $2 AND a.work_centre_id = $3
         AND a.role_id = core.role_id_for('WC_L1', $2) AND a.is_active AND a.revoked_at IS NULL`,
      [user.id, handover?.institute_id, handover?.work_centre_id],
    );
    if (!handover || handover.status !== "L1_APPROVE" || !l1.rows[0]) throw fail(404, "Handover not found", "not_found");
    const decision = String(req.body?.decision || "").toUpperCase();
    if (!["APPROVE", "REJECT"].includes(decision)) throw fail(400, "Approve or reject the handover", "invalid_decision");
    if (decision === "REJECT" && !String(req.body?.remarks || "").trim()) throw fail(400, "Give a reason for rejecting the handover", "remarks_required");
    if (decision === "REJECT") {
      await c.query(`UPDATE core.coordinator_handover SET status = 'REJECTED', updated_at = now(), updated_by = $2 WHERE handover_id = $1`, [handover.handover_id, user.id]);
      await moveHandover(c, handover, "L1_APPROVE", user.id, "REJECT", req.body.remarks);
      await audit(c, user, "L1_REJECT", "core", "coordinator_handover", handover.handover_id, { remarks: req.body.remarks });
      return { status: "REJECTED" };
    }
    await c.query(`UPDATE core.coordinator_handover SET status = 'PCC_UPDATE', updated_at = now(), updated_by = $2 WHERE handover_id = $1`, [handover.handover_id, user.id]);
    await moveHandover(c, handover, "PCC_UPDATE", user.id, "APPROVE", req.body?.remarks);
    const pcc = await c.query(
      `SELECT a.user_id FROM core.user_role_assignment a
       WHERE a.institute_id = $1 AND a.role_id = core.role_id_for('PCC_AWP_CELL', $1) AND a.is_active AND a.revoked_at IS NULL`,
      [handover.institute_id],
    );
    for (const row of pcc.rows) {
      await c.query(
        `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type, from_label)
         VALUES ($1,$2,'HANDOVER_PCC','IN_APP','Handover ready for master update',$3,'HANDOVER',$4,'UNREAD','Review',$5)`,
        [handover.institute_id, row.user_id, "L-1 has approved the coordinator handover.", handover.handover_id, user.name],
      );
    }
    await audit(c, user, "L1_APPROVE", "core", "coordinator_handover", handover.handover_id, {});
    return { status: "PCC_UPDATE" };
  }),
);

router.get(
  "/wc/handover/summary.pdf",
  requirePerm("HANDOVER_INITIATE"),
  handle(async (c, req, res) => {
    const user = req.session.user;
    const workCentreId = wcId(user);
    const wc = await workCentreRow(c, workCentreId);
    const inv = await handoverInventory(c, workCentreId, instituteId(user));
    const h = (
      await c.query(
        `SELECT h.*, u.full_name, u.cpf_no FROM core.coordinator_handover h JOIN core.user_account u ON u.user_id = h.incoming_user_id
         WHERE h.work_centre_id = $1 AND h.outgoing_user_id = $2 ORDER BY h.created_at DESC LIMIT 1`,
        [workCentreId, user.id],
      )
    ).rows[0];
    const open = await listProposals(c, workCentreId, "AND p.status NOT IN ('REJECTED') ORDER BY p.proposal_no NULLS LAST", [], installationScope(user));
    const buf = makePdf([
      { text: "PRAGATI · IPEOT ONGC", size: 10 },
      { text: `Handover of coordinator charge · ${wc.work_centre_name}`, size: 16, bold: true, gap: 10 },
      { text: `Outgoing coordinator: ${user.name} · ${user.designation || ""} · CPF ${user.cpf}` },
      { text: h ? `Incoming coordinator: ${h.full_name} · CPF ${h.cpf_no}` : "Incoming coordinator: not yet selected" },
      h ? { text: `Reason: ${h.reason || ""} · Relieving ${h.relieving_date ? new Date(h.relieving_date).toDateString() : ""} · Effective ${h.effective_from ? new Date(h.effective_from).toDateString() : ""} · ${h.handover_type}` } : { text: "" },
      { text: "What will be handed over", bold: true, gap: 12 },
      { text: `AWP submission: ${inv.submitted} submitted, ${inv.drafts} drafts` },
      { text: `Open proposals & ongoing projects: ${inv.open_projects}` },
      { text: `Pending IPEOT reviews / follow-ups: ${inv.open_actions}` },
      { text: `Asset users administered: ${inv.users_administered}` },
      { text: `Reports awaiting feedback: ${inv.awaiting_feedback}` },
      { text: "Notification subscriptions: moved automatically" },
      { text: "Proposals and projects", bold: true, gap: 12 },
      ...open.map((p) => ({ text: `${p.proposal_no || "Draft"} · ${p.title} · ${p.stage_label}`, size: 10 })),
      { text: "Handover note", bold: true, gap: 12 },
      { text: h?.handover_note || "—" },
    ]);
    sendFile(res, buf, `Handover_${wc.work_centre_code}.pdf`, "application/pdf");
  }),
);

// Proposal / project details ------------------------------------------------------------

router.get(
  "/wc/form",
  requirePerm("PROPOSAL_READ", "PROPOSAL_SUBMIT_UNSCHEDULED"),
  handle(async (c, req) => loadForm(c, instituteId(req.session.user), String(req.query.category || "").toUpperCase() || null)),
);

router.get(
  "/wc/proposals/:id",
  requirePerm("PROPOSAL_READ", "PROPOSAL_SUBMIT_UNSCHEDULED"),
  handle(async (c, req) => {
    const user = req.session.user;
    const workCentreId = wcId(user);
    const [row] = await listProposals(c, workCentreId, "AND p.proposal_id = $2", [req.params.id], installationScope(user));
    if (!row) throw fail(404, "Proposal not found", "not_found");
    const draft = await loadDraft(c, workCentreId, req.params.id);
    const extra = await c.query(
      `SELECT p.acknowledgement_no, p.short_term_marked_at, p.decided_at, pv.version_no, pv.submitted_at, pv.created_at AS version_created,
              smu.full_name AS short_term_marked_by, c.title AS cycle_title, fy.fy_label
       FROM pragati.proposal p
       LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
       LEFT JOIN core.user_account smu ON smu.user_id = p.short_term_marked_by
       LEFT JOIN pragati.awp_cycle c ON c.cycle_id = p.cycle_id
       LEFT JOIN master.financial_year fy ON fy.fy_id = c.fy_id
       WHERE p.proposal_id = $1`,
      [req.params.id],
    );
    const events = await c.query(
      `SELECT e.action_code, e.performed_at, e.remarks, u.full_name AS performed_by_name, fs.stage_name AS from_stage, ts.stage_name AS to_stage
       FROM wf.workflow_event_log e
       JOIN pragati.proposal p ON p.workflow_instance_id = e.instance_id
       LEFT JOIN core.user_account u ON u.user_id = e.performed_by
       LEFT JOIN wf.workflow_stage fs ON fs.stage_id = e.from_stage_id
       LEFT JOIN wf.workflow_stage ts ON ts.stage_id = e.to_stage_id
       WHERE p.proposal_id = $1 ORDER BY e.performed_at`,
      [req.params.id],
    );
    const ci = await c.query(
      `SELECT u.full_name FROM pragati.proposal_team_member t JOIN core.user_account u ON u.user_id = t.user_id
       WHERE t.proposal_id = $1 AND t.is_active AND t.team_role IN ('CI','CHIEF_INVESTIGATOR') LIMIT 1`,
      [req.params.id],
    );
    const schedule = await c.query(
      `SELECT planned_start, planned_end, revision_no, revision_reason FROM pragati.proposal_schedule WHERE proposal_id = $1 AND is_current LIMIT 1`,
      [req.params.id],
    );
    let project = null;
    if (row.project_id) {
      const p = await c.query(`SELECT * FROM proj.project WHERE project_id = $1`, [row.project_id]);
      const [milestones, report, feedback] = await Promise.all([
        c.query(`SELECT * FROM proj.project_milestone WHERE project_id = $1 ORDER BY seq`, [row.project_id]),
        c.query(
          `SELECT r.*, v.size_bytes, v.file_name FROM proj.report_publication r
           LEFT JOIN doc.document d ON d.document_id = r.document_id
           LEFT JOIN doc.document_version v ON v.version_id = d.current_version_id
           WHERE r.project_id = $1 ORDER BY r.published_at DESC LIMIT 1`,
          [row.project_id],
        ),
        c.query(`SELECT * FROM proj.project_feedback WHERE project_id = $1 AND given_by = $2 ORDER BY given_at DESC LIMIT 1`, [row.project_id, user.id]),
      ]);
      project = { ...p.rows[0], milestones: milestones.rows, report: report.rows[0] || null, feedback: feedback.rows[0] || null };
    }
    const switcher = await c.query(
      `SELECT p.proposal_id, p.proposal_no, pv.title FROM pragati.proposal p
       LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
       WHERE p.work_centre_id = $1 AND p.status <> 'DRAFT' ORDER BY p.proposal_no`,
      [workCentreId],
    );
    const sections = await loadProposalSections(c, (await c.query(`SELECT current_version_id FROM pragati.proposal WHERE proposal_id = $1`, [req.params.id])).rows[0]
      ?.current_version_id);
    return {
      proposal: { ...row, ...extra.rows[0], ci_name: project?.chief_investigator_name || ci.rows[0]?.full_name || null },
      draft,
      schedule: schedule.rows[0] || null,
      project,
      events: events.rows,
      sections,
      switcher: switcher.rows,
    };
  }),
);

export default router;

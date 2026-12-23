// PCC coordinator, BRD Phase 1: AWP tracking, TAC agenda and decisions, turnaround, reminders and escalation, export.
import { Router } from "express";
import { pool, recordAudit } from "../db.js";
import { hasPermission, instituteId, isKeeper } from "../authz.js";
import { idParam } from "../http.js";
import { atomically } from "../master-changes.js";
import { isoDate } from "../master-registers.js";
import { fail, holders, notify, register, turnaround } from "../pcc-data.js";
import { tablePdf, tableXlsx } from "../export-file.js";

const pcc = Router();

const reader = (permission) => (req, res, next) =>
  isKeeper(req.session.user) || hasPermission(req.session.user, permission) ? next() : res.status(403).json({ error: "forbidden", permission });
/** Anyone with the permission may read a page. Only the PCC coordinator records on it. */
const keeper = (req, res, next) => (isKeeper(req.session.user) ? next() : res.status(403).json({ error: "forbidden" }));

const route = (work) => async (req, res) => {
  try {
    const out = await atomically(() => work(req, res));
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (err) {
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message, ...(err.detail ? { message: err.detail } : {}) });
    throw err;
  }
};
const one = async (sql, params) => (await pool.query(sql, params)).rows[0];
const many = async (sql, params) => (await pool.query(sql, params)).rows;
const words = (value, max = 2000) => String(value ?? "").trim().slice(0, max) || null;
const fromLabel = (user) => `${user.name} · PCC`;
const audit = (req, entity, entityId, action, payload) => recordAudit({ entity, entityId, action, actorId: req.session.user.id, instituteId: instituteId(req), payload });
function day(value, label, { past = false } = {}) {
  const date = value ? isoDate(value) : null;
  if (!date) throw fail(400, "validation", `Enter ${label}.`);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (past && date > today) throw fail(400, "validation", `${label.charAt(0).toUpperCase()}${label.slice(1)} cannot be in the future.`);
  return date;
}
const idList = (value) => [...new Set((Array.isArray(value) ? value : []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];

// Tracking ----------------------------------------------------------------------

pcc.get("/pcc/tracking", reader("PCC_MIS_READ"), route(async (req) => ({ rows: await register(instituteId(req)), turnaround: await turnaround(instituteId(req)) })));

/** Reminds whoever holds a pending item. Escalating also tells the Head of Institute. */
pcc.post("/pcc/pending/:id/remind", keeper, route(async (req) => {
  const institute = instituteId(req);
  const task = await one(
    `SELECT t.task_id, t.assigned_user_id, t.arrived_at, COALESCE(t.due_at, t.arrived_at + make_interval(hours => s.tat_hours)) AS due_at, r.role_code, s.stage_name, p.proposal_id, p.proposal_no, p.department_id, p.work_centre_id, pv.title
     FROM pragati.proposal p JOIN wf.workflow_task t ON t.instance_id = p.workflow_instance_id AND t.status = 'PENDING'
     JOIN wf.workflow_stage s ON s.stage_id = t.stage_id LEFT JOIN core.role r ON r.role_id = t.assigned_role_id
     LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id WHERE p.proposal_id = $1 AND p.institute_id = $2 LIMIT 1`,
    [idParam(req.params.id), institute],
  );
  if (!task) throw fail(404, "not_found", "Nothing is pending on this proposal.");
  const escalate = Boolean(req.body?.escalate);
  if (escalate && !(task.due_at && new Date(task.due_at) < new Date())) throw fail(409, "not_due", "Only an item past its turnaround target is escalated.");
  const days = Math.floor((Date.now() - new Date(task.arrived_at).getTime()) / 86_400_000);
  const to = task.assigned_user_id ? [task.assigned_user_id] : task.role_code ? await holders(institute, task.role_code, { departmentId: task.department_id, workCentreId: task.work_centre_id }) : [];
  const note = { entityType: "PROPOSAL", entityId: task.proposal_id, from: fromLabel(req.session.user), type: "Reminder" };
  const reminded = await notify(institute, to, { ...note, event: "REMINDER", subject: `Pending: ${task.proposal_no}`, body: `${task.title} has been with you at ${task.stage_name} for ${days} day${days === 1 ? "" : "s"}.` });
  const told = escalate ? await notify(institute, await holders(institute, "HOI"), { ...note, event: "ESCALATION", subject: `Escalated: ${task.proposal_no}`, body: `${task.title} has been pending at ${task.stage_name} for ${days} days.` }) : 0;
  if (!reminded && !told) throw fail(409, "no_holder", "No officer holds this stage for the department. Set one under Users and roles.");
  await pool.query(`UPDATE wf.workflow_task SET reminder_sent_at = now(), escalation_level = escalation_level + $2, escalated_at = CASE WHEN $2 > 0 THEN now() ELSE escalated_at END WHERE task_id = $1`, [task.task_id, told ? 1 : 0]);
  await audit(req, "proposal", task.proposal_id, told ? "escalate" : "remind", { summary: `${task.proposal_no} at ${task.stage_name}` });
  return { reminded, told };
}));

// AWP ---------------------------------------------------------------------------

async function cycleRow(req, id) {
  const row = await one(
    `SELECT c.cycle_id::int AS id, c.cycle_code AS code, c.title, c.status, c.submission_open_at AS "openAt", c.submission_close_at AS "closeAt", c.instructions, fy.fy_label AS year
     FROM pragati.awp_cycle c LEFT JOIN master.financial_year fy ON fy.fy_id = c.fy_id WHERE c.cycle_id = $1 AND c.institute_id = $2`,
    [idParam(id), instituteId(req)],
  );
  if (!row) throw fail(404, "not_found", "Cycle not found.");
  return row;
}

pcc.get("/pcc/cycles/:id", reader("PCC_CYCLE_MANAGE"), route(async (req) => {
  const cycle = await cycleRow(req, req.params.id);
  return { cycle, proposals: (await register(instituteId(req))).filter((row) => row.cycleId === cycle.id) };
}));

async function tellCentres(req, kind) {
  const institute = instituteId(req);
  const cycle = await cycleRow(req, req.params.id);
  if (cycle.status !== "OPEN") throw fail(409, "cycle_closed", "Open the submission window first.");
  const ids = idList(req.body?.workCentreIds);
  if (!ids.length) throw fail(400, "validation", "Choose at least one work centre.");
  const centres = await many(
    `SELECT w.work_centre_id AS id, w.work_centre_name AS name, COALESCE(cwc.coordinator_user_id, a.user_id) AS user_id
     FROM master.work_centre w LEFT JOIN pragati.awp_cycle_work_centre cwc ON cwc.work_centre_id = w.work_centre_id AND cwc.cycle_id = $1
     LEFT JOIN LATERAL (SELECT user_id FROM core.user_role_assignment WHERE work_centre_id = w.work_centre_id AND institute_id = $2 AND is_active
                        AND role_id = core.role_id_for('WC_COORDINATOR', $2) ORDER BY valid_from DESC LIMIT 1) a ON true
     WHERE w.work_centre_id = ANY ($3::bigint[])`,
    [cycle.id, institute, ids],
  );
  const reachable = centres.filter((row) => row.user_id);
  if (!reachable.length) throw fail(409, "no_coordinator", "These work centres have no coordinator. Add one under Work centres.");
  const until = cycle.closeAt ? ` by ${new Date(cycle.closeAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}` : "";
  if (kind === "share") {
    await pool.query(
      `INSERT INTO pragati.awp_cycle_work_centre (institute_id, cycle_id, work_centre_id, coordinator_user_id, link_shared_at)
       SELECT $1, $2, x.wc, x.usr, now() FROM unnest($3::bigint[], $4::bigint[]) AS x(wc, usr)
       ON CONFLICT (cycle_id, work_centre_id) DO UPDATE SET link_shared_at = now(), coordinator_user_id = EXCLUDED.coordinator_user_id`,
      [institute, cycle.id, reachable.map((row) => row.id), reachable.map((row) => row.user_id)],
    );
  }
  await notify(institute, reachable.map((row) => row.user_id), {
    event: kind === "share" ? "AWP_LINK" : "AWP_REMINDER", entityType: "AWP_CYCLE", entityId: cycle.id, from: fromLabel(req.session.user), type: kind === "share" ? "Update" : "Reminder",
    subject: kind === "share" ? `${cycle.title} is open for proposals` : `${cycle.title}: proposals are due`,
    body: `${kind === "share" ? "Submit your work centre's proposals from AWP Submission" : "Your work centre has proposals still to submit. Send them from AWP Submission"}${until}. Forward the link to your L-2 and L-3 officers.`,
  });
  await audit(req, "awp_cycle", cycle.id, kind === "share" ? "share" : "remind", { summary: `${cycle.title}: ${reachable.map((row) => row.name).join(", ")}` });
  return { sent: reachable.length, missed: centres.filter((row) => !row.user_id).map((row) => row.name) };
}
pcc.post("/pcc/cycles/:id/share", keeper, route((req) => tellCentres(req, "share")));
pcc.post("/pcc/cycles/:id/remind", keeper, route((req) => tellCentres(req, "remind")));

// TAC ---------------------------------------------------------------------------

const APPROVING = ["APPROVED", "APPROVED_WITH_MODIFICATION", "CLEARED"];
const SENT_BACK = ["RETURNED", "CLARIFICATION_SOUGHT"];
const DECISIONS = [...APPROVING, ...SENT_BACK, "REJECTED", "DEFERRED", "POSTPONED"];

async function meetingRow(req, { lock = false, stage = null } = {}) {
  const row = await one(
    `SELECT m.meeting_id::int AS id, m.meeting_no AS no, m.meeting_date::text AS date, m.venue, m.status, m.cycle_id::int AS "cycleId", c.title AS cycle, fy.fy_label AS year,
            m.director_approved_on::text AS "directorOn"
     FROM pragati.tac_meeting m LEFT JOIN pragati.awp_cycle c ON c.cycle_id = m.cycle_id LEFT JOIN master.financial_year fy ON fy.fy_id = c.fy_id
     WHERE m.meeting_id = $1 AND m.institute_id = $2 ${lock ? "FOR UPDATE OF m" : ""}`,
    [idParam(req.params.id), instituteId(req)],
  );
  if (!row) throw fail(404, "not_found", "Meeting not found.");
  if (stage && !stage.includes(row.status)) throw fail(409, "meeting_stage", row.status === "COMPLETED" ? "This meeting is closed." : row.status === "HELD" ? "Decisions are with the Director. Reopen them to make a change." : "Record the decisions first.");
  return row;
}

const agenda = (meetingId) => many(
  `SELECT i.agenda_item_id::int AS id, i.seq_no AS seq, i.proposal_id::int AS "proposalId", i.notes, p.proposal_no AS no, p.status, pv.title, w.work_centre_name AS centre, split_part(d.department_name, ':', 1) AS dept,
          c.category_name AS category, pt.type_name AS type, x.decision, x.remarks, u.full_name AS "recordedBy", i.carried_from_agenda_item_id IS NOT NULL AS carried
   FROM pragati.tac_agenda_item i JOIN pragati.proposal p ON p.proposal_id = i.proposal_id LEFT JOIN pragati.proposal_version pv ON pv.version_id = COALESCE(i.version_id, p.current_version_id)
   LEFT JOIN master.work_centre w ON w.work_centre_id = p.work_centre_id LEFT JOIN master.department d ON d.department_id = p.department_id
   LEFT JOIN master.project_category c ON c.category_id = p.category_id LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
   LEFT JOIN pragati.tac_decision x ON x.agenda_item_id = i.agenda_item_id LEFT JOIN core.user_account u ON u.user_id = x.recorded_by
   WHERE i.meeting_id = $1 ORDER BY i.seq_no, i.agenda_item_id`,
  [meetingId],
);
pcc.get("/pcc/tac", reader("PCC_TAC_MANAGE"), route(async (req) => {
  const institute = instituteId(req);
  const [meetings, candidates, cycles] = await Promise.all([
    many(
      `SELECT m.meeting_id::int AS id, m.meeting_no AS no, m.meeting_date::text AS date, m.venue, m.status, c.title AS cycle, m.director_approved_on::text AS "directorOn",
              count(i.agenda_item_id)::int AS items, count(x.decision_id)::int AS decided, count(*) FILTER (WHERE x.decision = ANY ($2))::int AS approved
       FROM pragati.tac_meeting m LEFT JOIN pragati.awp_cycle c ON c.cycle_id = m.cycle_id LEFT JOIN pragati.tac_agenda_item i ON i.meeting_id = m.meeting_id LEFT JOIN pragati.tac_decision x ON x.agenda_item_id = i.agenda_item_id
       WHERE m.institute_id = $1 GROUP BY m.meeting_id, c.title ORDER BY m.status = 'COMPLETED', m.meeting_date DESC NULLS FIRST`,
      [institute, APPROVING],
    ),
    many(
      `SELECT p.proposal_id::int AS id, p.proposal_no AS no, pv.title, w.work_centre_name AS centre, split_part(d.department_name, ':', 1) AS dept, c.category_name AS category, cy.title AS cycle,
              COALESCE(s.stage_name, 'Under review') AS stage, COALESCE(s.is_final_authority OR s.stage_code = 'AUTHORISATION', false) AS ready, last.decision IS NOT NULL AS deferred
       FROM pragati.proposal p LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id LEFT JOIN master.work_centre w ON w.work_centre_id = p.work_centre_id
       LEFT JOIN master.department d ON d.department_id = p.department_id LEFT JOIN master.project_category c ON c.category_id = p.category_id LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
       LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id LEFT JOIN wf.workflow_stage s ON s.stage_id = wi.current_stage_id
       LEFT JOIN LATERAL (SELECT x.decision FROM pragati.tac_agenda_item i JOIN pragati.tac_decision x ON x.agenda_item_id = i.agenda_item_id WHERE i.proposal_id = p.proposal_id ORDER BY x.recorded_at DESC LIMIT 1) last ON true
       WHERE p.institute_id = $1 AND p.status IN ('SUBMITTED', 'IN_REVIEW') AND COALESCE(c.category_code, '') <> 'SHORT_TERM'
         AND NOT EXISTS (SELECT 1 FROM pragati.tac_agenda_item i JOIN pragati.tac_meeting m ON m.meeting_id = i.meeting_id WHERE i.proposal_id = p.proposal_id AND m.status <> 'COMPLETED')
       ORDER BY COALESCE(s.is_final_authority OR s.stage_code = 'AUTHORISATION', false) DESC, d.department_code, p.proposal_no`,
      [institute],
    ),
    many(`SELECT cycle_id::int AS id, title, fy_label AS year FROM pragati.awp_cycle c LEFT JOIN master.financial_year fy ON fy.fy_id = c.fy_id WHERE c.institute_id = $1 ORDER BY fy_label DESC NULLS LAST`, [institute]),
  ]);
  return { meetings, candidates, cycles };
}));

pcc.get("/pcc/tac/:id", reader("PCC_TAC_MANAGE"), route(async (req) => {
  const meeting = await meetingRow(req);
  return { meeting, items: await agenda(meeting.id) };
}));

async function meetingFields(req, id = null) {
  const no = words(req.body?.no, 60);
  if (!no) throw fail(400, "validation", "Enter the meeting number.");
  const date = day(req.body?.date, "the meeting date");
  if (await one(`SELECT 1 FROM pragati.tac_meeting WHERE institute_id = $1 AND lower(meeting_no) = lower($2) AND meeting_id <> COALESCE($3, 0)`, [instituteId(req), no, id])) throw fail(409, "duplicate", `${no} is already used by another meeting.`);
  const cycleId = req.body?.cycleId ? (await cycleRow(req, req.body.cycleId)).id : null;
  return [no, date, words(req.body?.venue, 200), cycleId];
}

pcc.post("/pcc/tac", keeper, route(async (req) => {
  const fields = await meetingFields(req);
  const institute = instituteId(req);
  const row = await one(
    `INSERT INTO pragati.tac_meeting (institute_id, meeting_no, meeting_date, venue, cycle_id, committee_id, status, created_by)
     VALUES ($1, $2, $3, $4, $5, (SELECT committee_id FROM master.committee WHERE institute_id = $1 AND committee_code = 'TAC' LIMIT 1), 'PLANNED', $6) RETURNING meeting_id`,
    [institute, ...fields, req.session.user.id],
  );
  await audit(req, "tac_meeting", row.meeting_id, "create", { summary: fields[0] });
  return { id: Number(row.meeting_id) };
}));

pcc.put("/pcc/tac/:id", keeper, route(async (req) => {
  const meeting = await meetingRow(req, { lock: true, stage: ["PLANNED", "HELD"] });
  await pool.query(`UPDATE pragati.tac_meeting SET meeting_no = $2, meeting_date = $3, venue = $4, cycle_id = $5, updated_at = now(), updated_by = $6 WHERE meeting_id = $1`, [meeting.id, ...(await meetingFields(req, meeting.id)), req.session.user.id]);
}));

pcc.delete("/pcc/tac/:id", keeper, route(async (req) => {
  const meeting = await meetingRow(req, { lock: true, stage: ["PLANNED"] });
  if ((await agenda(meeting.id)).some((item) => item.decision)) throw fail(409, "has_decisions", "Decisions are recorded for this meeting, so it stays on the register.");
  await pool.query(`DELETE FROM pragati.tac_meeting WHERE meeting_id = $1`, [meeting.id]);
  await audit(req, "tac_meeting", meeting.id, "delete", { summary: meeting.no });
}));

pcc.post("/pcc/tac/:id/items", keeper, route(async (req) => {
  const meeting = await meetingRow(req, { lock: true, stage: ["PLANNED"] });
  const ids = idList(req.body?.proposalIds);
  const added = await pool.query(
    `INSERT INTO pragati.tac_agenda_item (institute_id, meeting_id, proposal_id, version_id, seq_no, carried_from_agenda_item_id)
     SELECT $1, $2, p.proposal_id, p.current_version_id, (SELECT COALESCE(max(seq_no), 0) FROM pragati.tac_agenda_item WHERE meeting_id = $2) + row_number() OVER (ORDER BY d.department_code, p.proposal_no),
            (SELECT i.agenda_item_id FROM pragati.tac_agenda_item i WHERE i.proposal_id = p.proposal_id ORDER BY i.agenda_item_id DESC LIMIT 1)
     FROM pragati.proposal p LEFT JOIN master.department d ON d.department_id = p.department_id
     WHERE p.institute_id = $1 AND p.proposal_id = ANY ($3::bigint[]) AND p.status IN ('SUBMITTED', 'IN_REVIEW')
       AND NOT EXISTS (SELECT 1 FROM pragati.tac_agenda_item i JOIN pragati.tac_meeting m ON m.meeting_id = i.meeting_id WHERE i.proposal_id = p.proposal_id AND m.status <> 'COMPLETED')`,
    [instituteId(req), meeting.id, ids],
  );
  if (!added.rowCount) throw fail(400, "validation", "Choose proposals that are not on an agenda yet.");
  await audit(req, "tac_meeting", meeting.id, "agenda", { summary: `${meeting.no}: ${added.rowCount} proposals added` });
  return { added: added.rowCount };
}));

pcc.delete("/pcc/tac/:id/items/:item", keeper, route(async (req) => {
  const meeting = await meetingRow(req, { lock: true, stage: ["PLANNED"] });
  await pool.query(`DELETE FROM pragati.tac_agenda_item WHERE meeting_id = $1 AND agenda_item_id = $2`, [meeting.id, idParam(req.params.item)]);
  await pool.query(`UPDATE pragati.tac_agenda_item i SET seq_no = x.n FROM (SELECT agenda_item_id, row_number() OVER (ORDER BY seq_no, agenda_item_id) AS n FROM pragati.tac_agenda_item WHERE meeting_id = $1) x WHERE x.agenda_item_id = i.agenda_item_id`, [meeting.id]);
}));

pcc.post("/pcc/tac/:id/items/:item/move", keeper, route(async (req) => {
  const meeting = await meetingRow(req, { lock: true, stage: ["PLANNED"] });
  const items = await agenda(meeting.id);
  const from = items.findIndex((item) => item.id === idParam(req.params.item));
  const to = from + (req.body?.up ? -1 : 1);
  if (from < 0 || to < 0 || to >= items.length) throw fail(400, "validation", "This item cannot move further.");
  [items[from], items[to]] = [items[to], items[from]];
  await pool.query(`UPDATE pragati.tac_agenda_item i SET seq_no = x.n FROM unnest($1::bigint[]) WITH ORDINALITY AS x(id, n) WHERE i.agenda_item_id = x.id`, [items.map((item) => item.id)]);
}));

pcc.put("/pcc/tac/:id/decisions", keeper, route(async (req) => {
  const meeting = await meetingRow(req, { lock: true, stage: ["PLANNED"] });
  const ids = idList(req.body?.itemIds);
  const { decision } = req.body || {};
  const remarks = words(req.body?.remarks);
  if (!DECISIONS.includes(decision)) throw fail(400, "validation", "Choose the decision.");
  if (decision !== "APPROVED" && decision !== "CLEARED" && !remarks) throw fail(400, "validation", "Enter the remarks of the committee.");
  const saved = await pool.query(
    `INSERT INTO pragati.tac_decision (institute_id, agenda_item_id, decision, remarks, recorded_by)
     SELECT $1, i.agenda_item_id, $4, $5, $6 FROM pragati.tac_agenda_item i WHERE i.meeting_id = $2 AND i.agenda_item_id = ANY ($3::bigint[])
     ON CONFLICT (agenda_item_id) DO UPDATE SET decision = EXCLUDED.decision, remarks = EXCLUDED.remarks, recorded_by = EXCLUDED.recorded_by, recorded_at = now()`,
    [instituteId(req), meeting.id, ids, decision, remarks, req.session.user.id],
  );
  if (!saved.rowCount) throw fail(400, "validation", "Choose at least one agenda item.");
  await audit(req, "tac_meeting", meeting.id, "decision", { summary: `${meeting.no}: ${saved.rowCount} marked ${decision.replace(/_/g, " ").toLowerCase()}`, remarks });
  return { saved: saved.rowCount };
}));

/** Moves one proposal to the outcome of the meeting, with its workflow and work centre notice. */
async function settle(req, meeting, item, approvedOn) {
  const institute = instituteId(req);
  const user = req.session.user;
  const p = await one(`SELECT p.*, wi.current_stage_id, wi.workflow_id FROM pragati.proposal p LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id WHERE p.proposal_id = $1 FOR UPDATE OF p`, [item.proposalId]);
  const approved = APPROVING.includes(item.decision);
  const status = approved ? "APPROVED" : item.decision === "REJECTED" ? "REJECTED" : SENT_BACK.includes(item.decision) ? "RETURNED" : null;
  if (!status) return;
  await pool.query(`UPDATE pragati.proposal SET status = $2, decided_at = CASE WHEN $2 = 'RETURNED' THEN decided_at ELSE $3::date END, final_outcome_remarks = $4, updated_at = now(), updated_by = $5 WHERE proposal_id = $1`, [p.proposal_id, status, approvedOn || meeting.date, item.remarks, user.id]);
  if (p.workflow_instance_id) {
    const stage = approved ? await one(`SELECT stage_id FROM wf.workflow_stage WHERE workflow_id = $1 AND stage_code = 'APPROVED'`, [p.workflow_id]) : null;
    await pool.query(`UPDATE wf.workflow_task SET status = 'COMPLETED', action_code = $2, remarks = $3, acted_by = $4, completed_at = now() WHERE instance_id = $1 AND status = 'PENDING'`, [p.workflow_instance_id, `TAC_${status}`, item.remarks, user.id]);
    await pool.query(
      `UPDATE wf.workflow_instance SET current_stage_id = COALESCE($2, current_stage_id), status = CASE WHEN $3 = 'RETURNED' THEN status ELSE 'COMPLETED' END,
         outcome = CASE WHEN $3 = 'RETURNED' THEN outcome ELSE $3 END, completed_at = CASE WHEN $3 = 'RETURNED' THEN completed_at ELSE now() END WHERE instance_id = $1`,
      [p.workflow_instance_id, stage?.stage_id ?? null, status],
    );
    await pool.query(`INSERT INTO wf.workflow_event_log (institute_id, instance_id, from_stage_id, to_stage_id, action_code, performed_by, remarks) VALUES ($1, $2, $3, $4, $5, $6, $7)`, [institute, p.workflow_instance_id, p.current_stage_id, stage?.stage_id ?? null, `TAC_${status}`, user.id, item.remarks || `${meeting.no}`]);
  }
  const coordinators = p.work_centre_id ? await holders(institute, "WC_COORDINATOR", { workCentreId: p.work_centre_id }) : [];
  await notify(institute, [...coordinators, p.wc_coordinator_user_id, p.submitted_by], {
    event: status === "RETURNED" ? "RETURNED" : `TAC_${status}`, entityType: "PROPOSAL", entityId: p.proposal_id, from: fromLabel(user), type: status === "RETURNED" ? "Review" : "Update",
    subject: `${p.proposal_no}: ${status === "APPROVED" ? "approved" : status === "REJECTED" ? "not approved" : "returned"}`,
    body: `${item.title}${item.remarks ? `. ${item.remarks}` : ""}`,
  });
}

pcc.post("/pcc/tac/:id/stage", keeper, route(async (req) => {
  const to = req.body?.to;
  const from = { HELD: ["PLANNED"], PLANNED: ["HELD"], COMPLETED: ["HELD"] }[to];
  if (!from) throw fail(400, "validation");
  const meeting = await meetingRow(req, { lock: true, stage: from });
  const items = await agenda(meeting.id);
  let approvedOn = null;
  if (to === "HELD") {
    const open = items.filter((item) => !item.decision).length;
    if (!items.length) throw fail(409, "no_agenda", "Add proposals to the agenda first.");
    if (open) throw fail(409, "undecided", `${open} agenda item${open === 1 ? " has" : "s have"} no decision yet.`);
    day(meeting.date, "the meeting date", { past: true });
  }
  if (to === "COMPLETED") {
    if (items.some((item) => APPROVING.includes(item.decision))) {
      approvedOn = day(req.body?.directorOn, "the date of the Director's approval", { past: true });
      if (meeting.date && approvedOn < meeting.date) throw fail(400, "validation", "The Director's approval cannot be before the meeting.");
    }
    for (const item of items) await settle(req, meeting, item, approvedOn);
  }
  await pool.query(`UPDATE pragati.tac_meeting SET status = $2, director_approved_on = $3, updated_at = now(), updated_by = $4 WHERE meeting_id = $1`, [meeting.id, to, approvedOn, req.session.user.id]);
  await audit(req, "tac_meeting", meeting.id, { HELD: "submit", PLANNED: "reopen", COMPLETED: "close" }[to], { summary: meeting.no });
}));

function sendFile(res, buf, name, mime) {
  res.setHeader("Content-Type", mime);
  res.setHeader("Content-Disposition", `attachment; filename="${name.replace(/[^\w.\- ]+/g, "_")}"`);
  res.end(buf);
}
pcc.get("/pcc/proposals/:id/more", reader("PCC_MIS_READ"), route(async (req) => {
  const institute = instituteId(req);
  const id = idParam(req.params.id);
  const p = await one(`SELECT p.workflow_instance_id FROM pragati.proposal p WHERE p.proposal_id = $1 AND p.institute_id = $2`, [id, institute]);
  if (!p) throw fail(404, "not_found", "Proposal not found.");
  const [levels, decisions] = await Promise.all([
    p.workflow_instance_id ? many(
      `SELECT min(s.seq_no)::int AS id, s.stage_name AS stage, count(*)::int AS visits, round(sum(EXTRACT(EPOCH FROM (COALESCE(t.completed_at, now()) - t.arrived_at)) / 3600)::numeric, 1)::float AS hours, max(s.tat_hours)::float AS target, bool_or(t.status = 'PENDING') AS here
       FROM wf.workflow_task t JOIN wf.workflow_stage s ON s.stage_id = t.stage_id WHERE t.instance_id = $1 AND t.status IN ('PENDING', 'COMPLETED') GROUP BY s.stage_name ORDER BY min(s.seq_no)`,
      [p.workflow_instance_id],
    ) : [],
    many(`SELECT m.meeting_id::int AS "meetingId", m.meeting_no AS no, m.meeting_date::text AS date, x.decision, x.remarks FROM pragati.tac_agenda_item i JOIN pragati.tac_meeting m ON m.meeting_id = i.meeting_id LEFT JOIN pragati.tac_decision x ON x.agenda_item_id = i.agenda_item_id WHERE i.proposal_id = $1 ORDER BY m.meeting_date`, [id]),
  ]);
  return { row: (await register(institute)).find((row) => row.id === id) || null, levels, decisions };
}));

// Records -----------------------------------------------------------------------

/** The table on screen, as a workbook or a PDF. The rows come from the page, so the file holds exactly what is shown. */
pcc.post("/pcc/export", reader("NOTIF_READ"), route(async (req, res) => {
  const { format, headers, rows } = req.body || {};
  const title = words(req.body?.title, 120) || "Export";
  if (!["xlsx", "pdf"].includes(format) || !Array.isArray(headers) || !Array.isArray(rows) || rows.length > 10_000) throw fail(400, "validation", "This table cannot be exported.");
  await pool.query(`INSERT INTO rpt.export_log (institute_id, user_id, report_code, export_format, filters) VALUES ($1, $2, $3, $4, $5::jsonb)`, [instituteId(req), req.session.user.id, title, format, JSON.stringify({ rows: rows.length })]);
  const table = { title, headers: headers.map(String), rows: rows.map((row) => (Array.isArray(row) ? row : [])) };
  const note = `${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })} · ${rows.length} rows`;
  if (format === "pdf") sendFile(res, tablePdf({ ...table, note }), `${title}.pdf`, "application/pdf");
  else sendFile(res, tableXlsx(table), `${title}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}));

export default pcc;

// Phase 3 path tests as pragati_app. The database is the throwaway named by P3_DB.
import fs from "node:fs";
import { createRequire } from "node:module";
import {
  agreeChange,
  answerClarification,
  applyAction,
  cancelMeeting,
  claimReview,
  createMeeting,
  freezeMeeting,
  raiseChange,
  recordDecision,
  registerInitiative,
  runToleranceJob,
  saveDocument,
  savePlan,
  setDocumentConfidentiality,
} from "../ipeot-crudservice/dnt-engine.js";

const require = createRequire(new URL("../ipeot-crudservice/package.json", import.meta.url));
const pg = require("pg");
const root = new URL("..", import.meta.url);
const env = {};
for (const line of fs.readFileSync(new URL("./env/ipeot.env", root), "utf8").split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
  const index = trimmed.indexOf("=");
  env[trimmed.slice(0, index)] = trimmed.slice(index + 1);
}
const database = process.env.P3_DB || "ipeot_p3_test";
const dbHost = env.DEV_DB_HOST === "host.docker.internal" ? "127.0.0.1" : env.DEV_DB_HOST;

function client(user, password) {
  return new pg.Client({ host: dbHost, port: Number(env.DEV_DB_PORT || 5432), user, password, database });
}
function fail(message) {
  throw new Error(message);
}

const owner = client(env.DEV_DB_USER, env.DEV_DB_PASSWORD);
const app = client(env.PRAGATI_APP_USER || "pragati_app", env.PRAGATI_APP_PASSWORD);
let dnt;
let ids;

async function stage(instanceId) {
  const { rows } = await app.query(
    `SELECT st.stage_code, p.proposal_no, p.acknowledgement_no, p.status
     FROM wf.workflow_instance wi
     LEFT JOIN wf.workflow_stage st ON st.stage_id = wi.current_stage_id
     LEFT JOIN pragati.proposal p ON p.workflow_instance_id = wi.instance_id
     WHERE wi.instance_id = $1`,
    [instanceId],
  );
  return rows[0];
}

async function run(userId, fn) {
  await app.query("BEGIN");
  await app.query(`SELECT set_config('app.institute_id', $1, true)`, [String(dnt)]);
  await app.query(`SELECT set_config('app.user_id', $1, true)`, [String(userId)]);
  try {
    const result = await fn(app);
    await app.query("COMMIT");
    return result;
  } catch (error) {
    await app.query("ROLLBACK");
    throw error;
  }
}

async function act(userId, instanceId, actionCode, extra = {}) {
  return run(userId, (c) => applyAction(c, {
    instituteId: dnt,
    userId,
    instanceId,
    actionCode,
    idempotencyKey: extra.key || `${actionCode}-${instanceId}-${extra.tag || "1"}`,
    remarks: extra.remarks,
    payload: extra.payload,
    system: extra.system,
  }));
}

async function expectCode(fn, code) {
  try {
    await fn();
  } catch (error) {
    if (error.code !== code) fail(`${code} expected, got ${error.code || error.message}`);
    return error;
  }
  fail(`${code} was not raised`);
}

async function reachAgreed(tag) {
  const registered = await run(ids.wc, (c) => registerInitiative(c, {
    instituteId: dnt,
    userId: ids.wc,
    workCentreId: ids.workCentreId,
    categoryCode: "NEW_APPLICATION",
    title: `Initiative ${tag}`,
    idempotencyKey: `register-${tag}`,
  }));
  const draft = await stage(registered.instanceId);
  if (draft.proposal_no || draft.acknowledgement_no) fail(`${tag} draft received a number`);
  const instanceId = registered.instanceId;
  const proposalId = registered.proposalId;
  await act(ids.wc, instanceId, "SUBMIT", { tag });
  const numbered = await stage(instanceId);
  if (!numbered.proposal_no || !numbered.acknowledgement_no) fail(`${tag} was submitted without numbers`);
  await act(ids.coordinator, instanceId, "FORWARD", { tag });
  await act(ids.chief, instanceId, "APPROVE", { tag });
  await act(ids.coordinator, instanceId, "ASSIGN", { tag, payload: { departmentId: ids.departmentId } });
  await run(ids.head, (c) => savePlan(c, {
    instituteId: dnt,
    userId: ids.head,
    proposalId,
    plannedStart: "2027-04-01",
    plannedEnd: "2027-06-30",
    milestones: [{ code: "BUILD", name: "Build", plannedEnd: "2027-06-30" }],
  }));
  const sent = await act(ids.head, instanceId, "SEND_TO_DGC", { tag });
  if (sent.stageCode !== "AWAITING_DGC") fail(`${tag} send landed on ${sent.stageCode}`);
  const meeting = await run(ids.coordinator, (c) => createMeeting(c, {
    instituteId: dnt, userId: ids.coordinator, meetingNo: `M-${tag}`, meetingDate: "2027-05-01",
  }));
  const frozen = await run(ids.coordinator, (c) => freezeMeeting(c, {
    instituteId: dnt, userId: ids.coordinator, meetingId: meeting.meetingId, idempotencyKey: `freeze-${tag}`,
  }));
  const item = frozen.items.find((row) => String(row.proposalId) === String(proposalId));
  if (!item) fail(`${tag} was not on the frozen agenda`);
  await run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: meeting.meetingId, agendaItemId: item.agendaItemId,
    decision: "CLEARED", idempotencyKey: `clear-${tag}`,
  }));
  await act(ids.wc, instanceId, "AGREE", { tag });
  const now = await stage(instanceId);
  if (now.stage_code !== "EXECUTION") fail(`${tag} agreement landed on ${now.stage_code}`);
  return { proposalId, instanceId };
}

async function main() {
  await owner.connect();
  await app.connect();
  const found = await owner.query(`SELECT institute_id FROM core.institute WHERE institute_code = 'DNT'`);
  dnt = found.rows[0]?.institute_id;
  if (!dnt) fail("DNT institute is missing");
  const work = await owner.query(`SELECT work_centre_id FROM master.work_centre ORDER BY work_centre_id LIMIT 1`);
  const department = await owner.query(
    `SELECT department_id FROM master.department d JOIN core.institute i ON i.institute_id = d.institute_id
     WHERE i.institute_code = 'DNT' AND department_code = 'AM'`,
  );
  const source = await owner.query(`SELECT password_hash FROM core.user_account WHERE cpf_no = '100010'`);
  const people = [
    ["930001", "WC", "WC_COORDINATOR", null],
    ["930002", "Coordinator", "DNT_COORDINATOR", null],
    ["930012", "Coordinator two", "DNT_COORDINATOR", null],
    ["930003", "Chief", "CHIEF_DIGITAL", null],
    ["930004", "Head", "VERTICAL_HEAD", department.rows[0].department_id],
    ["930005", "Member", "VERTICAL_MEMBER", department.rows[0].department_id],
    ["930006", "CIS", "CIS_OFFICIAL", null],
    ["930013", "CIS two", "CIS_OFFICIAL", null],
    ["930007", "CISO", "CISO_OFFICIAL", null],
    ["930008", "DGC", "DGC_MEMBER", null],
    ["930014", "DGC two", "DGC_MEMBER", null],
  ];
  ids = { workCentreId: work.rows[0].work_centre_id, departmentId: department.rows[0].department_id };
  for (const [cpf, name, role, departmentId] of people) {
    const user = await owner.query(
      `INSERT INTO core.user_account (cpf_no, full_name, home_institute_id, work_centre_id, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, true)
       ON CONFLICT (cpf_no) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING user_id`,
      [cpf, name, dnt, role === "WC_COORDINATOR" ? ids.workCentreId : null, source.rows[0].password_hash],
    );
    const roleRow = await owner.query(
      `SELECT role_id FROM core.role WHERE institute_id = $1 AND role_code = $2`,
      [dnt, role],
    );
    await owner.query(
      `INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id, work_centre_id, is_active)
       SELECT $1, $2, $3, $4, $5, true
       WHERE NOT EXISTS (
         SELECT 1 FROM core.user_role_assignment a WHERE a.user_id = $2 AND a.role_id = $3 AND a.revoked_at IS NULL
       )`,
      [dnt, user.rows[0].user_id, roleRow.rows[0].role_id, departmentId, role === "WC_COORDINATOR" ? ids.workCentreId : null],
    );
    const keyName = cpf === "930012" ? "coordinator2" : cpf === "930013" ? "cis2" : cpf === "930014" ? "dgc2" : {
      WC_COORDINATOR: "wc", DNT_COORDINATOR: "coordinator", CHIEF_DIGITAL: "chief", VERTICAL_HEAD: "head",
      VERTICAL_MEMBER: "member", CIS_OFFICIAL: "cis", CISO_OFFICIAL: "ciso", DGC_MEMBER: "dgc",
    }[role];
    ids[keyName] = user.rows[0].user_id;
  }

  await app.query("BEGIN");
  await app.query(`SELECT set_config('app.institute_id', $1, true)`, [String(dnt)]);
  await app.query("SAVEPOINT shared_role");
  const shared = await app.query(`SELECT role_id FROM core.role WHERE role_code = 'WC_COORDINATOR' AND institute_id IS NULL`);
  try {
    await app.query(
      `INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, is_active) VALUES ($1, $2, $3, true)`,
      [dnt, ids.wc, shared.rows[0].role_id],
    );
    fail("a shared WC_COORDINATOR was accepted for D&T");
  } catch (error) {
    if (error.code !== "23514") throw error;
    await app.query("ROLLBACK TO SAVEPOINT shared_role");
  }
  await app.query("COMMIT");

  await app.query("BEGIN");
  const ipeot = await owner.query(`SELECT institute_id FROM core.institute WHERE institute_code = 'IPEOT'`);
  const ipeotUser = await owner.query(`SELECT user_id FROM core.user_account WHERE cpf_no = '100010'`);
  await app.query(`SELECT set_config('app.institute_id', $1, true)`, [String(ipeot.rows[0].institute_id)]);
  await app.query(`SELECT set_config('app.user_id', $1, true)`, [String(ipeotUser.rows[0].user_id)]);
  const sharedCounts = await app.query(`SELECT core.user_has_role('WC_COORDINATOR') AS ok`);
  if (!sharedCounts.rows[0].ok) fail("an IPEOT assignment of the shared coordinator role did not count");
  await app.query("ROLLBACK");

  const broken = await owner.query(`
    SELECT count(*)::int AS n
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE r.institute_id IS NULL
      AND EXISTS (SELECT 1 FROM core.role own WHERE own.institute_id = a.institute_id AND own.role_code = r.role_code)
  `);
  if (broken.rows[0].n !== 0) fail(`${broken.rows[0].n} assignments already break the shared-role rule`);
  await app.query(`SELECT set_config('app.institute_id', $1, false)`, [String(dnt)]);

  const none = await reachAgreed("none");
  const numbered = await stage(none.instanceId);
  console.log(`issued ${numbered.proposal_no} and ${numbered.acknowledgement_no}`);
  await act(ids.head, none.instanceId, "ON_HOLD", { remarks: "Waiting for a vendor" });
  if ((await stage(none.instanceId)).stage_code !== "EXECUTION_HOLD") fail("hold did not pause execution");
  await act(ids.head, none.instanceId, "RESUME", { remarks: "Vendor is back" });
  await act(ids.head, none.instanceId, "TO_UAT");
  await act(ids.head, none.instanceId, "TO_DEPLOYMENT");
  const deployed = await act(ids.head, none.instanceId, "COMPLETE");
  if (deployed.outcome !== "DEPLOYED") fail("deployment did not complete");

  const cisOnly = await run(ids.wc, (c) => registerInitiative(c, {
    instituteId: dnt, userId: ids.wc, workCentreId: ids.workCentreId, categoryCode: "NEW_APPLICATION",
    title: "CIS only", idempotencyKey: "register-cis",
  }));
  await act(ids.wc, cisOnly.instanceId, "SUBMIT", { tag: "cis" });
  await act(ids.coordinator, cisOnly.instanceId, "FORWARD", { tag: "cis" });
  await act(ids.chief, cisOnly.instanceId, "APPROVE", { tag: "cis" });
  await act(ids.coordinator, cisOnly.instanceId, "ASSIGN", { tag: "cis", payload: { departmentId: ids.departmentId } });
  await run(ids.head, (c) => savePlan(c, {
    instituteId: dnt, userId: ids.head, proposalId: cisOnly.proposalId, plannedEnd: "2027-06-30",
    milestones: [{ code: "BUILD", name: "Build", plannedEnd: "2027-06-30" }],
  }));
  await act(ids.head, cisOnly.instanceId, "REQUEST_CIS", { tag: "cis", payload: { assigneeUserId: ids.cis } });
  const blocked = await expectCode(() => act(ids.head, cisOnly.instanceId, "SEND_TO_DGC", { tag: "cis-block" }), "gate_blocked");
  if (!blocked.details.reviews.some((review) => review.review_type === "CIS")) fail("the open review was not named");
  if ((await stage(cisOnly.instanceId)).stage_code !== "VERTICAL_ASSESS") fail("a blocked gate left the vertical stage");
  const review = await owner.query(`SELECT review_id, workflow_instance_id FROM pragati.initiative_review WHERE proposal_id = $1 AND review_type = 'CIS'`, [cisOnly.proposalId]);
  await act(ids.cis, review.rows[0].workflow_instance_id, "COMPLETE", { tag: "cis", payload: { findings: "No extra infrastructure" } });
  const afterCis = await act(ids.head, cisOnly.instanceId, "SEND_TO_DGC", { tag: "cis-send" });
  if (afterCis.stageCode !== "AWAITING_DGC") fail("CIS-only send did not reach the pool");

  const both = await reachPool("both");
  await act(ids.head, both.instanceId, "REQUEST_CIS", { tag: "both-cis", payload: { assigneeUserId: ids.cis } });
  await act(ids.head, both.instanceId, "REQUEST_CISO", { tag: "both-ciso", payload: { assigneeUserId: ids.ciso } });
  await expectCode(() => act(ids.head, both.instanceId, "SEND_TO_DGC", { tag: "both-block" }), "gate_blocked");
  const bothReviews = await owner.query(`SELECT review_type, workflow_instance_id FROM pragati.initiative_review WHERE proposal_id = $1`, [both.proposalId]);
  for (const reviewRow of bothReviews.rows) {
    const actor = reviewRow.review_type === "CIS" ? ids.cis : ids.ciso;
    await act(actor, reviewRow.workflow_instance_id, reviewRow.review_type === "CIS" ? "COMPLETE" : "NOT_REQUIRED", { tag: `both-${reviewRow.review_type}` });
  }
  if ((await act(ids.head, both.instanceId, "SEND_TO_DGC", { tag: "both-send" })).stageCode !== "AWAITING_DGC") fail("both reviews did not pass the gate");

  const postponed = await reachPool("postpone");
  await act(ids.head, postponed.instanceId, "SEND_TO_DGC", { tag: "postpone" });
  const meeting = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-P", meetingDate: "2027-05-02" }));
  const frozen = await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: meeting.meetingId, idempotencyKey: "freeze-postpone" }));
  const item = frozen.items.find((row) => String(row.proposalId) === String(postponed.proposalId));
  await run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: meeting.meetingId, agendaItemId: item.agendaItemId,
    decision: "POSTPONED", remarks: "Bring the cost", idempotencyKey: "postpone-decision",
  }));
  if ((await stage(postponed.instanceId)).stage_code !== "AWAITING_DGC") fail("postpone did not return the case to the pool");
  const next = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-P2", meetingDate: "2027-06-02" }));
  const again = await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: next.meetingId, idempotencyKey: "freeze-postpone-2" }));
  const carried = again.items.find((row) => String(row.proposalId) === String(postponed.proposalId));
  if (!carried?.carriedFromAgendaItemId) fail("the returning case did not carry the previous agenda line");

  const clarified = await reachPool("clarify");
  await act(ids.head, clarified.instanceId, "SEND_TO_DGC", { tag: "clarify" });
  const clarifyMeeting = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-C", meetingDate: "2027-05-03" }));
  const clarifyFrozen = await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: clarifyMeeting.meetingId, idempotencyKey: "freeze-clarify" }));
  const clarifyItem = clarifyFrozen.items.find((row) => String(row.proposalId) === String(clarified.proposalId));
  await run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: clarifyMeeting.meetingId, agendaItemId: clarifyItem.agendaItemId,
    decision: "CLARIFICATION_SOUGHT", remarks: "Who owns the data?", idempotencyKey: "clarify-decision",
  }));
  const clarification = await owner.query(`SELECT clarification_id FROM pragati.proposal_clarification WHERE proposal_id = $1 AND status = 'OPEN'`, [clarified.proposalId]);
  await run(ids.head, (c) => answerClarification(c, {
    instituteId: dnt, userId: ids.head, clarificationId: clarification.rows[0].clarification_id,
    response: "The vertical owns it", idempotencyKey: "clarify-answer",
  }));
  if ((await stage(clarified.instanceId)).stage_code !== "AWAITING_DGC") fail("the answer did not return the case to the pool");
  const remeeting = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-C2", meetingDate: "2027-06-03" }));
  const refrozen = await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: remeeting.meetingId, idempotencyKey: "freeze-clarify-2" }));
  const reitem = refrozen.items.find((row) => String(row.proposalId) === String(clarified.proposalId));
  await run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: remeeting.meetingId, agendaItemId: reitem.agendaItemId,
    decision: "CLEARED", idempotencyKey: "clarify-clear",
  }));
  if ((await stage(clarified.instanceId)).stage_code !== "BASELINE") fail("the second decision did not clear the case");

  const cancelled = await reachPool("cancel");
  await act(ids.head, cancelled.instanceId, "SEND_TO_DGC", { tag: "cancel" });
  const cancelMeetingRow = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-X", meetingDate: "2027-05-04" }));
  await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: cancelMeetingRow.meetingId, idempotencyKey: "freeze-cancel" }));
  if ((await stage(cancelled.instanceId)).stage_code !== "DGC_DECIDE") fail("freeze did not move the case");
  await run(ids.coordinator, (c) => cancelMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: cancelMeetingRow.meetingId, idempotencyKey: "cancel-meeting" }));
  if ((await stage(cancelled.instanceId)).stage_code !== "AWAITING_DGC") fail("cancel did not unfreeze the case");

  await expectCode(() => run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: clarifyMeeting.meetingId, agendaItemId: clarifyItem.agendaItemId,
    decision: "APPROVED", remarks: "no", idempotencyKey: "tac-on-dgc",
  })), "tac_decision_on_dgc");

  const within = await reachAgreed("tol30");
  const withinChange = await run(ids.head, (c) => raiseChange(c, {
    instituteId: dnt, userId: ids.head, proposalId: within.proposalId, plannedEnd: "2027-07-30", reason: "Thirty days", idempotencyKey: "raise-30",
  }));
  if (withinChange.route !== "WITHIN_TOLERANCE" || Number(withinChange.cumulativeDelayDays) !== 30) fail(`30 days routed ${withinChange.route}`);
  if ((await act(ids.wc, withinChange.instanceId, "AGREE_WITHIN_TOLERANCE", { tag: "tol30" })).outcome !== "APPROVED") fail("30 days was not approved by the work centre");

  const over = await reachAgreed("tol31");
  const overChange = await run(ids.head, (c) => raiseChange(c, {
    instituteId: dnt, userId: ids.head, proposalId: over.proposalId, plannedEnd: "2027-07-31", reason: "Thirty one days", idempotencyKey: "raise-31",
  }));
  if (overChange.route !== "CHIEF_DIGITAL") fail("31 days stayed with the work centre");
  const escalated = await run(ids.wc, (c) => agreeChange(c, { instituteId: dnt, userId: ids.wc, changeRequestId: overChange.changeRequestId, idempotencyKey: "agree-31" }));
  if (escalated.stageCode !== "CD_APPROVE") fail("31 days did not reach Chief Digital");
  await act(ids.chief, overChange.instanceId, "APPROVE", { tag: "tol31" });

  const stacked = await reachAgreed("tol15");
  let end = "2027-07-15";
  for (const [index, route] of [[1, "WITHIN_TOLERANCE"], [2, "WITHIN_TOLERANCE"], [3, "CHIEF_DIGITAL"]]) {
    const raised = await run(ids.head, (c) => raiseChange(c, {
      instituteId: dnt, userId: ids.head, proposalId: stacked.proposalId, plannedEnd: end, reason: `Slip ${index}`, idempotencyKey: `raise-15-${index}`,
    }));
    if (raised.route !== route) fail(`slip ${index} routed ${raised.route}`);
    if (index < 3) {
      await act(ids.wc, raised.instanceId, "AGREE_WITHIN_TOLERANCE", { tag: `slip-${index}` });
      end = index === 1 ? "2027-07-30" : "2027-08-14";
    }
  }

  const detailed = await reachAgreed("detail");
  await act(ids.head, detailed.instanceId, "REQUEST_CIS_DETAILED", { tag: "detail", payload: { assigneeUserId: ids.cis } });
  await act(ids.head, detailed.instanceId, "TO_UAT", { tag: "detail" });
  await act(ids.head, detailed.instanceId, "TO_DEPLOYMENT", { tag: "detail" });
  await expectCode(() => act(ids.head, detailed.instanceId, "COMPLETE", { tag: "detail" }), "deployment_blocked");

  const race = await run(ids.wc, (c) => registerInitiative(c, {
    instituteId: dnt, userId: ids.wc, workCentreId: ids.workCentreId, categoryCode: "NEW_APPLICATION",
    title: "Race", idempotencyKey: "register-race",
  }));
  await act(ids.wc, race.instanceId, "SUBMIT", { tag: "race" });
  const left = client(env.PRAGATI_APP_USER || "pragati_app", env.PRAGATI_APP_PASSWORD);
  const right = client(env.PRAGATI_APP_USER || "pragati_app", env.PRAGATI_APP_PASSWORD);
  await left.connect();
  await right.connect();
  await left.query("BEGIN");
  await right.query("BEGIN");
  await left.query(`SELECT set_config('app.institute_id', $1, true)`, [String(dnt)]);
  await right.query(`SELECT set_config('app.institute_id', $1, true)`, [String(dnt)]);
  const settle = (promise, side) => promise.then(
    (value) => ({ side, status: "fulfilled", value }),
    (error) => ({ side, status: "rejected", error }),
  );
  const leftResult = settle(applyAction(left, { instituteId: dnt, userId: ids.coordinator, instanceId: race.instanceId, actionCode: "FORWARD", idempotencyKey: "race-a" }), "left");
  const rightResult = settle(applyAction(right, { instituteId: dnt, userId: ids.coordinator2, instanceId: race.instanceId, actionCode: "FORWARD", idempotencyKey: "race-b" }), "right");
  const winner = await Promise.race([leftResult, rightResult]);
  if (winner.status !== "fulfilled") {
    await left.query("ROLLBACK");
    await right.query("ROLLBACK");
    await left.end();
    await right.end();
    fail(`concurrent forward failed before the lock resolved (${winner.error.code})`);
  }
  await (winner.side === "left" ? left : right).query("COMMIT");
  const loser = await (winner.side === "left" ? rightResult : leftResult);
  await (winner.side === "left" ? right : left).query(loser.status === "fulfilled" ? "COMMIT" : "ROLLBACK");
  await left.end();
  await right.end();
  if (loser.status !== "rejected" || loser.error.code !== "stage_changed" || loser.error.status !== 409) {
    fail(`concurrent forward did not fail cleanly (${loser.status} ${loser.error?.code})`);
  }
  const forwards = await app.query(`SELECT count(*)::int AS n FROM wf.workflow_event_log WHERE instance_id = $1 AND action_code = 'FORWARD'`, [race.instanceId]);
  if (forwards.rows[0].n !== 1) fail("concurrent forward did not leave exactly one event");

  const once = await run(ids.wc, (c) => registerInitiative(c, {
    instituteId: dnt, userId: ids.wc, workCentreId: ids.workCentreId, categoryCode: "NEW_APPLICATION",
    title: "Idempotent", idempotencyKey: "register-once",
  }));
  await act(ids.wc, once.instanceId, "SUBMIT", { key: "submit-once" });
  await act(ids.coordinator, once.instanceId, "FORWARD", { key: "forward-once" });
  await act(ids.coordinator, once.instanceId, "FORWARD", { key: "forward-once" });
  const events = await app.query(`SELECT count(*)::int AS n FROM wf.workflow_event_log WHERE instance_id = $1 AND action_code = 'FORWARD'`, [once.instanceId]);
  if (events.rows[0].n !== 1) fail("the retried action wrote a second event");

  const late = await reachAgreed("late");
  await app.query("BEGIN");
  await app.query(`SELECT set_config('app.institute_id', $1, true)`, [String(dnt)]);
  await app.query(
    `UPDATE pragati.plan_milestone m SET planned_end = DATE '2027-08-15', status = 'NOT_STARTED'
     FROM pragati.initiative_plan p
     WHERE m.plan_id = p.plan_id AND p.proposal_id = $1 AND p.status = 'AGREED'`,
    [late.proposalId],
  );
  await app.query("COMMIT");
  const job = await run(ids.coordinator, (c) => runToleranceJob(c, dnt));
  if (job.proposals < 1) fail("the tolerance job did not see the late forecast");

  const ipeotInstance = await owner.query(
    `SELECT wi.instance_id FROM wf.workflow_instance wi
     JOIN wf.workflow_definition d ON d.workflow_id = wi.workflow_id
     JOIN core.institute i ON i.institute_id = d.institute_id AND i.institute_code = 'IPEOT'
     LIMIT 1`,
  );
  if (ipeotInstance.rows[0]) {
    await app.query("BEGIN");
    await app.query(`SELECT set_config('app.institute_id', $1, true)`, [String(ipeot.rows[0].institute_id)]);
    await app.query(`SELECT set_config('app.user_id', $1, true)`, [String(ipeotUser.rows[0].user_id)]);
    try {
      await applyAction(app, {
        instituteId: ipeot.rows[0].institute_id,
        userId: ipeotUser.rows[0].user_id,
        instanceId: ipeotInstance.rows[0].instance_id,
        actionCode: "FORWARD",
        idempotencyKey: "ipeot-engine",
      });
      fail("the transition engine accepted an IPEOT workflow");
    } catch (error) {
      if (error.code !== "code_routed_workflow") fail(`IPEOT engine refusal was ${error.code || error.message}`);
    }
    await app.query("ROLLBACK");
  }

  const notes = await owner.query(
    `SELECT event_code, subject, count(*)::int AS n
     FROM notif.notification WHERE entity_id::text = $1
     GROUP BY event_code, subject ORDER BY event_code`,
    [String(none.proposalId)],
  );
  console.log(`outbox ${JSON.stringify(notes.rows)}`);

  const dropped = await run(ids.wc, (c) => registerInitiative(c, {
    instituteId: dnt, userId: ids.wc, workCentreId: ids.workCentreId, categoryCode: "NEW_APPLICATION",
    title: "Withdrawn", idempotencyKey: "register-withdraw",
  }));
  await act(ids.wc, dropped.instanceId, "SUBMIT", { tag: "withdraw" });
  const issued = await stage(dropped.instanceId);
  await act(ids.coordinator, dropped.instanceId, "RETURN", { tag: "withdraw", remarks: "Rework the scope" });
  await act(ids.wc, dropped.instanceId, "WITHDRAW", { tag: "withdraw" });
  const withdrawn = await stage(dropped.instanceId);
  if (withdrawn.status !== "WITHDRAWN" || withdrawn.proposal_no !== issued.proposal_no || withdrawn.acknowledgement_no !== issued.acknowledgement_no) {
    fail("withdrawal did not keep the issued numbers");
  }

  await expectCode(() => run(ids.member, (c) => saveDocument(c, {
    instituteId: dnt, userId: ids.member, proposalId: none.proposalId, fileName: "secret.pdf", title: "Secret",
    confidentiality: "RESTRICTED", allowRestricted: false,
  })), "restricted_upload");
  const hidden = await owner.query(
    `INSERT INTO doc.document (institute_id, document_kind, title, confidentiality, created_by)
     VALUES ($1, 'INITIATIVE', 'Hidden finding', 'RESTRICTED', $2) RETURNING document_id`,
    [dnt, ids.ciso],
  );
  await owner.query(
    `INSERT INTO doc.entity_document (institute_id, entity_type, entity_id, document_id, purpose, linked_by)
     VALUES ($1, 'PROPOSAL', $2, $3, 'RESTRICTED', $4)`,
    [dnt, none.proposalId, hidden.rows[0].document_id, ids.ciso],
  );
  await expectCode(() => run(ids.member, (c) => setDocumentConfidentiality(c, {
    instituteId: dnt, userId: ids.member, documentId: hidden.rows[0].document_id, confidentiality: "NORMAL", allowRestricted: false,
  })), "document_not_found");
  const still = await owner.query(`SELECT confidentiality FROM doc.document WHERE document_id = $1`, [hidden.rows[0].document_id]);
  if (still.rows[0].confidentiality !== "RESTRICTED") fail("a vertical member changed a restricted document");

  const quiet = await reachPool("remarks");
  await act(ids.head, quiet.instanceId, "SEND_TO_DGC", { tag: "remarks" });
  const remarksMeeting = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-R", meetingDate: "2027-05-05" }));
  const remarksFrozen = await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: remarksMeeting.meetingId, idempotencyKey: "freeze-remarks" }));
  const remarksItem = remarksFrozen.items.find((row) => String(row.proposalId) === String(quiet.proposalId));
  await expectCode(() => run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: remarksMeeting.meetingId, agendaItemId: remarksItem.agendaItemId,
    decision: "POSTPONED", idempotencyKey: "remarks-missing",
  })), "remarks_required");
  await run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: remarksMeeting.meetingId, agendaItemId: remarksItem.agendaItemId,
    decision: "CLEARED", idempotencyKey: "remarks-clear",
  }));
  await expectCode(() => run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: remarksMeeting.meetingId, agendaItemId: remarksItem.agendaItemId,
    decision: "CLEARED", idempotencyKey: "remarks-again",
  })), "already_decided");

  const dead = await reachPool("cancelled-decision");
  await act(ids.head, dead.instanceId, "SEND_TO_DGC", { tag: "cancelled-decision" });
  const deadMeeting = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-D", meetingDate: "2027-05-06" }));
  const deadFrozen = await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: deadMeeting.meetingId, idempotencyKey: "freeze-dead" }));
  await run(ids.coordinator, (c) => cancelMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: deadMeeting.meetingId, idempotencyKey: "cancel-dead" }));
  const deadItem = deadFrozen.items.find((row) => String(row.proposalId) === String(dead.proposalId));
  await expectCode(() => run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: deadMeeting.meetingId, agendaItemId: deadItem.agendaItemId,
    decision: "CLEARED", idempotencyKey: "decide-dead",
  })), "meeting_cancelled");

  const tac = await owner.query(
    `INSERT INTO master.committee (institute_id, committee_code, committee_name, is_active)
     VALUES ($1, 'TAC', 'Technical committee', true)
     ON CONFLICT (institute_id, committee_code) DO UPDATE SET committee_name = EXCLUDED.committee_name
     RETURNING committee_id`,
    [dnt],
  );
  const tacMeeting = await owner.query(
    `INSERT INTO pragati.tac_meeting (institute_id, committee_id, meeting_no, meeting_date, status, created_by)
     VALUES ($1, $2, 'TAC-1', DATE '2027-05-07', 'FROZEN', $3) RETURNING meeting_id`,
    [dnt, tac.rows[0].committee_id, ids.coordinator],
  );
  const tacItem = await owner.query(
    `INSERT INTO pragati.tac_agenda_item (institute_id, meeting_id, proposal_id, seq_no)
     VALUES ($1, $2, $3, 1) RETURNING agenda_item_id`,
    [dnt, tacMeeting.rows[0].meeting_id, none.proposalId],
  );
  await expectCode(() => run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: tacMeeting.rows[0].meeting_id, agendaItemId: tacItem.rows[0].agenda_item_id,
    decision: "CLEARED", idempotencyKey: "dgc-on-tac",
  })), "dgc_decision_on_tac");

  const raceMeeting = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-RACE", meetingDate: "2027-05-08" }));
  const racePool = await reachPool("decision-race");
  await act(ids.head, racePool.instanceId, "SEND_TO_DGC", { tag: "decision-race" });
  const raceFrozen = await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: raceMeeting.meetingId, idempotencyKey: "freeze-decision-race" }));
  const raceItem = raceFrozen.items.find((row) => String(row.proposalId) === String(racePool.proposalId));
  await overlap(
    (c) => recordDecision(c, {
      instituteId: dnt, userId: ids.dgc, meetingId: raceMeeting.meetingId, agendaItemId: raceItem.agendaItemId,
      decision: "CLEARED", idempotencyKey: "decision-race-a",
    }),
    (c) => recordDecision(c, {
      instituteId: dnt, userId: ids.dgc2, meetingId: raceMeeting.meetingId, agendaItemId: raceItem.agendaItemId,
      decision: "REJECTED", remarks: "No", idempotencyKey: "decision-race-b",
    }),
    "already_decided",
  );

  const claimCase = await reachPool("claim");
  await act(ids.head, claimCase.instanceId, "REQUEST_CIS", { tag: "claim" });
  const claimReviewRow = await owner.query(
    `SELECT review_id FROM pragati.initiative_review WHERE proposal_id = $1 AND review_type = 'CIS' AND assigned_to_user_id IS NULL`,
    [claimCase.proposalId],
  );
  await overlap(
    (c) => claimReview(c, { reviewId: claimReviewRow.rows[0].review_id, userId: ids.cis, permission: "CIS_REVIEW" }),
    (c) => claimReview(c, { reviewId: claimReviewRow.rows[0].review_id, userId: ids.cis2, permission: "CIS_REVIEW" }),
    "already_claimed",
  );

  const secondJob = await run(ids.coordinator, (c) => runToleranceJob(c, dnt));
  if (secondJob.proposals !== 0) fail("the tolerance job sent the same breach again");

  const clarifiedPlan = await reachPool("revise");
  await act(ids.head, clarifiedPlan.instanceId, "SEND_TO_DGC", { tag: "revise" });
  const reviseMeeting = await run(ids.coordinator, (c) => createMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingNo: "M-V", meetingDate: "2027-05-09" }));
  const reviseFrozen = await run(ids.coordinator, (c) => freezeMeeting(c, { instituteId: dnt, userId: ids.coordinator, meetingId: reviseMeeting.meetingId, idempotencyKey: "freeze-revise" }));
  const reviseItem = reviseFrozen.items.find((row) => String(row.proposalId) === String(clarifiedPlan.proposalId));
  await run(ids.dgc, (c) => recordDecision(c, {
    instituteId: dnt, userId: ids.dgc, meetingId: reviseMeeting.meetingId, agendaItemId: reviseItem.agendaItemId,
    decision: "CLARIFICATION_SOUGHT", remarks: "Revise the dates", idempotencyKey: "revise-clarify",
  }));
  const revised = await run(ids.head, (c) => savePlan(c, {
    instituteId: dnt, userId: ids.head, proposalId: clarifiedPlan.proposalId, plannedEnd: "2027-08-31",
    milestones: [{ code: "BUILD", name: "Build", plannedEnd: "2027-08-31" }],
  }));
  if (Number(revised.revisionNo) < 2) fail("clarification did not create a new indicative revision");
  const plans = await owner.query(
    `SELECT revision_no, status, planned_end::text FROM pragati.initiative_plan
     WHERE proposal_id = $1 AND baseline_no = 0 ORDER BY revision_no`,
    [clarifiedPlan.proposalId],
  );
  if (plans.rows[0].status !== "SUPERSEDED" || plans.rows[0].planned_end !== "2027-06-30") fail("the frozen indicative plan was edited in place");
  if (plans.rows[1].status !== "INDICATIVE" || plans.rows[1].planned_end !== "2027-08-31") fail("the new indicative plan was not stored");

  console.log("phase 3 checks passed");
  await app.end();
  await owner.end();
}

async function overlap(firstFn, secondFn, code) {
  const left = client(env.PRAGATI_APP_USER || "pragati_app", env.PRAGATI_APP_PASSWORD);
  const right = client(env.PRAGATI_APP_USER || "pragati_app", env.PRAGATI_APP_PASSWORD);
  await left.connect();
  await right.connect();
  const settle = (promise, side) => promise.then(
    (value) => ({ side, status: "fulfilled", value }),
    (error) => ({ side, status: "rejected", error }),
  );
  const runSide = async (db, fn, pause) => {
    await db.query("BEGIN");
    await db.query(`SELECT set_config('app.institute_id', $1, true)`, [String(dnt)]);
    const result = await fn(db);
    if (pause) await db.query("SELECT pg_sleep(0.4)");
    return result;
  };
  const leftResult = settle(runSide(left, firstFn, true), "left");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const rightResult = settle(runSide(right, secondFn, false), "right");
  const winner = await Promise.race([leftResult, rightResult]);
  if (winner.status !== "fulfilled") {
    await left.query("ROLLBACK");
    await right.query("ROLLBACK");
    await left.end();
    await right.end();
    fail(`the first simultaneous action failed (${winner.error.code})`);
  }
  await (winner.side === "left" ? left : right).query("COMMIT");
  const loser = await (winner.side === "left" ? rightResult : leftResult);
  await (winner.side === "left" ? right : left).query("ROLLBACK");
  await left.end();
  await right.end();
  if (loser.status !== "rejected" || loser.error.status !== 409 || loser.error.code !== code) {
    fail(`the second simultaneous action was ${loser.status} ${loser.error?.code}`);
  }
}

async function reachPool(tag) {
  const registered = await run(ids.wc, (c) => registerInitiative(c, {
    instituteId: dnt, userId: ids.wc, workCentreId: ids.workCentreId, categoryCode: "NEW_APPLICATION",
    title: `Pool ${tag}`, idempotencyKey: `register-${tag}`,
  }));
  await act(ids.wc, registered.instanceId, "SUBMIT", { tag });
  await act(ids.coordinator, registered.instanceId, "FORWARD", { tag });
  await act(ids.chief, registered.instanceId, "APPROVE", { tag });
  await act(ids.coordinator, registered.instanceId, "ASSIGN", { tag, payload: { departmentId: ids.departmentId } });
  await run(ids.head, (c) => savePlan(c, {
    instituteId: dnt, userId: ids.head, proposalId: registered.proposalId, plannedEnd: "2027-06-30",
    milestones: [{ code: "BUILD", name: "Build", plannedEnd: "2027-06-30" }],
  }));
  return registered;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

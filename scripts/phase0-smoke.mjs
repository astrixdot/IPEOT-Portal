// IPEOT smoke test against the running portal.
// Creates a throwaway work centre so the Mehsana submission is left alone.
// The smoke test must not change proposals 100194–100197.
//
//   node scripts/phase0-smoke.mjs
//   SMOKE_BASE=http://127.0.0.1:8280 node scripts/phase0-smoke.mjs

import fs from "node:fs";
import { createRequire } from "node:module";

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

const base = process.env.SMOKE_BASE || "http://127.0.0.1:8280";
const dbHost = env.DEV_DB_HOST === "host.docker.internal" ? "127.0.0.1" : env.DEV_DB_HOST;
const owner = new pg.Client({
  host: dbHost,
  port: Number(env.DEV_DB_PORT || 5432),
  user: env.DEV_DB_USER,
  password: env.DEV_DB_PASSWORD,
  database: env.DEV_DB_NAME,
});
const app = new pg.Client({
  host: dbHost,
  port: Number(env.DEV_DB_PORT || 5432),
  user: env.PRAGATI_APP_USER || "pragati_app",
  password: env.PRAGATI_APP_PASSWORD,
  database: env.DEV_DB_NAME,
});

function fail(message) {
  throw new Error(message);
}

async function committed(sql, params, expected = 1) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const result = await owner.query(sql, params);
    if (result.rows.length >= expected) return result;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return owner.query(sql, params);
}

class Jar {
  constructor() {
    this.cookies = "";
  }
  async send(path, { method = "GET", body } = {}) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        cookie: this.cookies,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = response.headers.getSetCookie?.() || [];
    if (set.length) {
      this.cookies = set.map((item) => item.split(";")[0]).join("; ");
    }
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    return { status: response.status, json };
  }
}

const stamp = String(Date.now()).slice(-6);
const cpf = `9${stamp}`;
const form = {
  departmentId: 100133,
  projectTypeId: 100180,
  title: `Phase 0 smoke ${stamp}`,
  backgroundReasons: "Confirm the pragati_app connection and document numbering.",
  scopeOfWork: "Submit one scheduled proposal and one unscheduled proposal.",
  envisagedBenefit: "The smoke test can see a document number and an audit row.",
  coordinator: {
    name: "Phase 0 Smoke",
    designation: "Coordinator",
    cpfNo: cpf,
    mobileNo: "9000000000",
  },
};

await owner.connect();
await app.connect();
try {
  const before = await owner.query(
    `SELECT proposal_id, proposal_no FROM pragati.proposal WHERE proposal_id BETWEEN 100194 AND 100197 ORDER BY proposal_id`,
  );
  const fixture = await owner.query(
    `WITH role AS (
       SELECT r.role_id
       FROM core.user_role_assignment a
       JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'WC_COORDINATOR'
       JOIN core.user_account u ON u.user_id = a.user_id AND u.cpf_no = '100010'
       WHERE a.is_active AND a.revoked_at IS NULL
       LIMIT 1
     ),
     hash AS (
       SELECT password_hash FROM core.user_account WHERE cpf_no = '100010'
     ),
     centre AS (
       INSERT INTO master.work_centre (work_centre_code, work_centre_name, work_centre_type)
       VALUES ($1, $2, 'ASSET')
       RETURNING work_centre_id
     ),
     person AS (
       INSERT INTO core.user_account (cpf_no, full_name, designation, home_institute_id, work_centre_id, password_hash, is_active)
       SELECT $3, 'Phase 0 Smoke', 'Coordinator', 100068, centre.work_centre_id, hash.password_hash, true
       FROM centre, hash
       RETURNING user_id
     ),
     member AS (
       INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
       SELECT person.user_id, 100068, true, 'ACTIVE' FROM person
     ),
     assigned AS (
       INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, work_centre_id, is_active, permission_codes)
       SELECT 100068, person.user_id, role.role_id, centre.work_centre_id, true, '{}'::text[]
       FROM person, role, centre
     ),
     linked AS (
       INSERT INTO pragati.awp_cycle_work_centre (institute_id, cycle_id, work_centre_id, coordinator_user_id, link_shared_at)
       SELECT 100068, 100190, centre.work_centre_id, person.user_id, now()
       FROM centre, person
     )
     SELECT person.user_id, centre.work_centre_id FROM person, centre`,
    [`SMK${stamp}`, `Phase 0 smoke ${stamp}`, cpf],
  );
  const userId = fixture.rows[0].user_id;

  const wc = new Jar();
  const login = await wc.send("/api/auth/login", { method: "POST", body: { cpf, password: "Ipeot@123" } });
  if (login.status !== 200 || !login.json?.user?.instituteId) fail(`sign-in failed: ${login.status} ${JSON.stringify(login.json)}`);

  const draft = await wc.send("/api/crud/v1/wc/unscheduled", {
    method: "POST",
    body: { ...form, title: `Phase 0 draft ${stamp}`, urgencyJustification: "Saved only, not submitted." },
  });
  if (draft.status !== 201) fail(`draft create failed: ${draft.status} ${JSON.stringify(draft.json)}`);
  const draftRow = await committed(`SELECT proposal_no, acknowledgement_no, status FROM pragati.proposal WHERE proposal_id = $1`, [
    draft.json?.proposalId,
  ]);
  if (!draftRow.rows[0]) fail(`draft row missing: ${JSON.stringify(draft.json)}`);
  if (draftRow.rows[0].proposal_no || draftRow.rows[0].acknowledgement_no) fail("a draft received a document number");

  const scheduled = await wc.send("/api/crud/v1/wc/submission/projects", {
    method: "POST",
    body: { ...form, title: `Phase 0 scheduled ${stamp}`, validate: true },
  });
  if (scheduled.status !== 201) fail(`scheduled draft failed: ${scheduled.status} ${JSON.stringify(scheduled.json)}`);
  const scheduledDraft = await committed(`SELECT proposal_no FROM pragati.proposal WHERE proposal_id = $1`, [scheduled.json.proposalId]);
  if (scheduledDraft.rows[0].proposal_no) fail("a scheduled draft received a proposal number before submit");

  const submitted = await wc.send("/api/crud/v1/wc/submission/submit", { method: "POST", body: { endorsed: true } });
  if (submitted.status !== 200) fail(`scheduled submit failed: ${submitted.status} ${JSON.stringify(submitted.json)}`);

  const unscheduled = await wc.send("/api/crud/v1/wc/unscheduled", {
    method: "POST",
    body: { ...form, title: `Phase 0 unscheduled ${stamp}`, urgencyJustification: "It cannot wait for the next cycle.", submit: true },
  });
  if (unscheduled.status !== 201 || !unscheduled.json?.proposalNo) {
    fail(`unscheduled submit failed: ${unscheduled.status} ${JSON.stringify(unscheduled.json)}`);
  }

  const numbers = await committed(
    `SELECT proposal_id, proposal_no, acknowledgement_no, status
     FROM pragati.proposal WHERE proposal_id IN ($1::bigint, $2::bigint) ORDER BY proposal_id`,
    [scheduled.json.proposalId, unscheduled.json.proposalId],
    2,
  );
  const scheduledNo = numbers.rows.find((row) => String(row.proposal_id) === String(scheduled.json.proposalId));
  const unscheduledNo = numbers.rows.find((row) => String(row.proposal_id) === String(unscheduled.json.proposalId));
  const period = await owner.query(`SELECT core.current_period_key(100068) AS period`);
  if (!scheduledNo.proposal_no?.includes("/AWP/27-28/")) fail(`scheduled number ${scheduledNo.proposal_no} is not period 27-28`);
  if (!scheduledNo.acknowledgement_no?.includes("/ACK/27-28/")) fail(`acknowledgement ${scheduledNo.acknowledgement_no} is not period 27-28`);
  if (!unscheduledNo?.proposal_no?.includes(`/UNS/${period.rows[0].period}/`)) {
    fail(`unscheduled number missing: response ${JSON.stringify(unscheduled.json)} rows ${JSON.stringify(numbers.rows)} period ${period.rows[0].period}`);
  }

  const pcc = new Jar();
  const pccLogin = await pcc.send("/api/auth/login", { method: "POST", body: { cpf: "100002", password: "Ipeot@123" } });
  if (pccLogin.status !== 200) fail(`PCC sign-in failed: ${pccLogin.status}`);
  const returned = await pcc.send(`/api/crud/v1/pcc/inbox/${scheduled.json.proposalId}/return`, {
    method: "POST",
    body: { remarks: "Phase 0 smoke return" },
  });
  if (returned.status !== 200) fail(`return failed: ${returned.status} ${JSON.stringify(returned.json)}`);
  const forwarded = await pcc.send(`/api/crud/v1/pcc/inbox/${unscheduled.json.proposalId}/forward`, {
    method: "POST",
    body: { remarks: "Phase 0 smoke forward" },
  });
  if (forwarded.status !== 200) fail(`forward failed: ${forwarded.status} ${JSON.stringify(forwarded.json)}`);

  const handover = await wc.send("/api/crud/v1/wc/handover", {
    method: "POST",
    body: {
      incomingCpf: "100012",
      reason: "Phase 0 smoke handover",
      relievingDate: "2026-12-20",
      effectiveFrom: "2026-12-21",
      handoverType: "PERMANENT",
    },
  });
  if (handover.status !== 201 || handover.json?.status !== "INITIATED") {
    fail(`handover failed: ${handover.status} ${JSON.stringify(handover.json)}`);
  }

  const audit = await owner.query(
    `SELECT audit_id, action, entity_type, entity_id
     FROM audit.audit_log
     WHERE actor_user_id = $1 AND action IN ('SUBMIT', 'INITIATE')
     ORDER BY audit_id DESC`,
    [userId],
  );
  if (!audit.rows.some((row) => row.action === "SUBMIT")) fail("no submit audit row");
  if (!audit.rows.some((row) => row.action === "INITIATE")) fail("no handover audit row");

  let updateError = null;
  try {
    await app.query(`UPDATE audit.audit_log SET action = action WHERE audit_id = $1`, [audit.rows[0].audit_id]);
  } catch (err) {
    updateError = err.code;
  }
  if (updateError !== "42501") fail(`expected permission denied on audit update, got ${updateError || "success"}`);

  const after = await owner.query(
    `SELECT proposal_id, proposal_no FROM pragati.proposal WHERE proposal_id BETWEEN 100194 AND 100197 ORDER BY proposal_id`,
  );
  if (JSON.stringify(before.rows) !== JSON.stringify(after.rows)) fail("proposals 100194–100197 changed");

  const stages = await owner.query(
    `SELECT p.proposal_id, p.status, s.stage_code
     FROM pragati.proposal p
     LEFT JOIN wf.workflow_instance i ON i.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage s ON s.stage_id = i.current_stage_id
     WHERE p.proposal_id IN ($1::bigint, $2::bigint)
     ORDER BY p.proposal_id`,
    [scheduled.json.proposalId, unscheduled.json.proposalId],
  );

  console.log(
    JSON.stringify(
      {
        base,
        signIn: login.json.user.cpf,
        instituteId: login.json.user.instituteId,
        draftWithoutNumber: draft.json.proposalId,
        scheduled: scheduledNo,
        unscheduled: unscheduledNo,
        returned: stages.rows.find((row) => String(row.proposal_id) === String(scheduled.json.proposalId)),
        forwarded: stages.rows.find((row) => String(row.proposal_id) === String(unscheduled.json.proposalId)),
        handover: handover.json,
        audit: audit.rows,
        auditUpdate: updateError,
        preserved: after.rows,
      },
      null,
      2,
    ),
  );
} finally {
  await owner.end();
  await app.end();
}

// Phase 1 checks on a throwaway copy. Every assertion runs as pragati_app.
// The shell script creates the database, applies 029, and drops it afterwards.
//
//   node scripts/phase1-test.mjs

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

const database = process.env.P1_DB || "ipeot_p1_test";
const dbHost = env.DEV_DB_HOST === "host.docker.internal" ? "127.0.0.1" : env.DEV_DB_HOST;

function client(user, password) {
  return new pg.Client({
    host: dbHost,
    port: Number(env.DEV_DB_PORT || 5432),
    user,
    password,
    database,
  });
}

const owner = client(env.DEV_DB_USER, env.DEV_DB_PASSWORD);
const app = client(env.PRAGATI_APP_USER || "pragati_app", env.PRAGATI_APP_PASSWORD);

function fail(message) {
  throw new Error(message);
}

async function expectCheck(sql, params) {
  await app.query("SAVEPOINT sp");
  try {
    await app.query(sql, params);
  } catch (error) {
    if (error.code !== "23514") throw error;
    await app.query("ROLLBACK TO SAVEPOINT sp");
    return;
  }
  await app.query("ROLLBACK TO SAVEPOINT sp");
  fail(`check accepted a bad value: ${sql}`);
}

async function expectRls(sql, params) {
  await app.query("SAVEPOINT sp");
  try {
    await app.query(sql, params);
  } catch (error) {
    if (error.code !== "42501") throw error;
    await app.query("ROLLBACK TO SAVEPOINT sp");
    return;
  }
  await app.query("ROLLBACK TO SAVEPOINT sp");
  fail(`row-level security accepted a row: ${sql}`);
}

async function use(instituteId, userId) {
  await app.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
  await app.query("SELECT set_config('app.user_id', $1, true)", [userId == null ? "" : String(userId)]);
}

async function one(sql, params) {
  const result = await app.query(sql, params);
  return result.rows[0];
}

async function main() {
  await owner.connect();
  await app.connect();

  await owner.query(`
    INSERT INTO core.institute (institute_code, institute_name, short_name, status)
    VALUES ('P1QA', 'Phase 1 isolation', 'P1QA', 'ACTIVE');

    INSERT INTO core.role (role_code, role_name, role_scope, is_system, is_active)
    SELECT v.code, v.name, v.scope, true, true
    FROM (VALUES
      ('CISO_OFFICIAL', 'CISO official', 'INSTITUTE'),
      ('CHIEF_DIGITAL', 'Chief Digital', 'INSTITUTE'),
      ('DGC_MEMBER', 'DGC member', 'INSTITUTE'),
      ('VERTICAL_MEMBER', 'Vertical member', 'DEPARTMENT'),
      ('VERTICAL_HEAD', 'Vertical head', 'DEPARTMENT')
    ) AS v(code, name, scope)
    WHERE NOT EXISTS (
      SELECT 1 FROM core.role r WHERE r.role_code = v.code AND r.institute_id IS NULL
    );

    INSERT INTO core.user_account (cpf_no, full_name, designation, home_institute_id, password_hash, is_active)
    SELECT u.cpf_no, u.full_name, u.designation, i.institute_id, src.password_hash, true
    FROM (VALUES
      ('910101', 'Phase1 member', 'Member', 'IPEOT'),
      ('910102', 'Phase1 ciso', 'CISO', 'IPEOT'),
      ('910103', 'Phase1 head', 'Head', 'IPEOT'),
      ('910104', 'Phase1 other head', 'Head', 'IPEOT'),
      ('910105', 'Phase1 other institute', 'Coordinator', 'P1QA')
    ) AS u(cpf_no, full_name, designation, institute_code)
    JOIN core.institute i ON i.institute_code = u.institute_code
    JOIN core.user_account src ON src.cpf_no = '100010';
  `);

  const ids = await owner.query(`
    SELECT
      (SELECT institute_id FROM core.institute WHERE institute_code = 'IPEOT') AS ipeot,
      (SELECT institute_id FROM core.institute WHERE institute_code = 'P1QA') AS other,
      (SELECT user_id FROM core.user_account WHERE cpf_no = '910101') AS member,
      (SELECT user_id FROM core.user_account WHERE cpf_no = '910102') AS ciso,
      (SELECT user_id FROM core.user_account WHERE cpf_no = '910103') AS head,
      (SELECT user_id FROM core.user_account WHERE cpf_no = '910104') AS other_head,
      (SELECT user_id FROM core.user_account WHERE cpf_no = '910105') AS outsider,
      (SELECT user_id FROM core.user_account WHERE cpf_no = '100001') AS sysadmin,
      (SELECT department_id FROM pragati.proposal WHERE proposal_id = 100194) AS department,
      (SELECT department_id FROM master.department
        WHERE institute_id = (SELECT institute_id FROM core.institute WHERE institute_code = 'IPEOT')
          AND department_id IS DISTINCT FROM (SELECT department_id FROM pragati.proposal WHERE proposal_id = 100194)
        ORDER BY department_id LIMIT 1) AS other_department
  `);
  const id = ids.rows[0];
  for (const key of ["ipeot", "other", "member", "ciso", "head", "other_head", "outsider", "sysadmin", "department", "other_department"]) {
    if (id[key] == null) fail(`fixture ${key} is missing`);
  }

  await owner.query(
    `INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id, is_active, permission_codes)
     SELECT $1, u.user_id, r.role_id, u.department_id, true, '{}'::text[]
     FROM (VALUES
       ($2::bigint, 'VERTICAL_MEMBER', $3::bigint),
       ($4::bigint, 'CISO_OFFICIAL', NULL::bigint),
       ($5::bigint, 'VERTICAL_HEAD', $3::bigint),
       ($6::bigint, 'VERTICAL_HEAD', $7::bigint)
     ) AS u(user_id, role_code, department_id)
     JOIN core.role r ON r.role_code = u.role_code AND r.institute_id IS NULL`,
    [id.ipeot, id.member, id.department, id.ciso, id.head, id.other_head, id.other_department],
  );

  const otherProposal = await owner.query(
    `INSERT INTO pragati.proposal (institute_id, status, created_by)
     VALUES ($1, 'DRAFT', $2) RETURNING proposal_id`,
    [id.other, id.outsider],
  );
  id.other_proposal = otherProposal.rows[0].proposal_id;

  const acl = await owner.query(
    `SELECT p.proname, p.proacl::text AS acl
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE (n.nspname, p.proname) IN (('core', 'user_has_role'), ('core', 'sign_in_audit'))
     ORDER BY p.proname`,
  );
  for (const row of acl.rows) {
    if (!row.acl.includes("pragati_app=X")) fail(`${row.proname} is not executable by pragati_app`);
    if (/(?:^|\{|,)=X\//.test(row.acl)) fail(`${row.proname} is executable by public: ${row.acl}`);
  }

  await app.query("BEGIN");
  try {
    await use(id.ipeot, id.member);

    const signInDenied = await app.query("SAVEPOINT signin");
    void signInDenied;
    try {
      await app.query("SELECT * FROM core.sign_in_audit()");
      fail("sign_in_audit ran for a user who is not SYS_ADMIN");
    } catch (error) {
      if (error.code !== "42501") throw error;
      await app.query("ROLLBACK TO SAVEPOINT signin");
    }
    await use(id.ipeot, id.sysadmin);
    await app.query("SELECT * FROM core.sign_in_audit()");
    await use(id.ipeot, id.member);

    const stage = await one(
      `SELECT stage_id, stage_type FROM wf.workflow_stage WHERE institute_id = $1 ORDER BY stage_id LIMIT 1`,
      [id.ipeot],
    );
    for (const value of ["HUMAN", "JOIN", "GATE", "COMMITTEE"]) {
      await app.query("UPDATE wf.workflow_stage SET stage_type = $2 WHERE stage_id = $1", [stage.stage_id, value]);
    }
    await app.query("UPDATE wf.workflow_stage SET stage_type = $2 WHERE stage_id = $1", [stage.stage_id, stage.stage_type]);
    await expectCheck("UPDATE wf.workflow_stage SET stage_type = 'NOT_A_STAGE' WHERE stage_id = $1", [stage.stage_id]);

    const officer = await one(
      `SELECT proposal_officer_id, officer_level FROM pragati.proposal_officer WHERE institute_id = $1 ORDER BY proposal_officer_id LIMIT 1`,
      [id.ipeot],
    );
    for (const value of ["PROJECT_COORDINATOR", "L2_L3", "BUSINESS_OWNER", "PROJECT_OWNER"]) {
      await app.query("UPDATE pragati.proposal_officer SET officer_level = $2 WHERE proposal_officer_id = $1", [
        officer.proposal_officer_id,
        value,
      ]);
    }
    await app.query("UPDATE pragati.proposal_officer SET officer_level = $2 WHERE proposal_officer_id = $1", [
      officer.proposal_officer_id,
      officer.officer_level,
    ]);
    await expectCheck(
      "UPDATE pragati.proposal_officer SET officer_level = 'NOT_AN_OFFICER' WHERE proposal_officer_id = $1",
      [officer.proposal_officer_id],
    );

    for (const value of ["DNT_INHOUSE", "GROUP_LED", "EXTERNAL_AGENCY"]) {
      await app.query("UPDATE pragati.proposal SET implementation_mode = $1 WHERE proposal_id = 100194", [value]);
    }
    await app.query("UPDATE pragati.proposal SET implementation_mode = NULL WHERE proposal_id = 100194");
    await expectCheck("UPDATE pragati.proposal SET implementation_mode = 'NOPE' WHERE proposal_id = 100194");

    const meeting = await one(
      `INSERT INTO pragati.tac_meeting (institute_id, meeting_no, status)
       VALUES ($1, 'P1-TEST', 'PLANNED') RETURNING meeting_id`,
      [id.ipeot],
    );
    const decisions = [
      "APPROVED",
      "APPROVED_WITH_MODIFICATION",
      "RETURNED",
      "REJECTED",
      "DEFERRED",
      "CLEARED",
      "CLARIFICATION_SOUGHT",
      "POSTPONED",
    ];
    let firstAgenda = null;
    let secondAgenda = null;
    for (const [index, decision] of decisions.entries()) {
      const agenda = await one(
        `INSERT INTO pragati.tac_agenda_item (institute_id, meeting_id, proposal_id, seq_no)
         VALUES ($1, $2, 100194, $3) RETURNING agenda_item_id`,
        [id.ipeot, meeting.meeting_id, index + 1],
      );
      if (index === 0) firstAgenda = agenda.agenda_item_id;
      if (index === 1) secondAgenda = agenda.agenda_item_id;
      await app.query(
        `INSERT INTO pragati.tac_decision (institute_id, agenda_item_id, decision) VALUES ($1, $2, $3)`,
        [id.ipeot, agenda.agenda_item_id, decision],
      );
    }
    await app.query(
      `UPDATE pragati.tac_agenda_item SET carried_from_agenda_item_id = $2 WHERE agenda_item_id = $1`,
      [secondAgenda, firstAgenda],
    );
    const badAgenda = await one(
      `INSERT INTO pragati.tac_agenda_item (institute_id, meeting_id, proposal_id, seq_no)
       VALUES ($1, $2, 100194, 99) RETURNING agenda_item_id`,
      [id.ipeot, meeting.meeting_id],
    );
    await expectCheck(
      `INSERT INTO pragati.tac_decision (institute_id, agenda_item_id, decision) VALUES ($1, $2, 'NOT_A_DECISION')`,
      [id.ipeot, badAgenda.agenda_item_id],
    );

    const instances = await app.query(
      `SELECT instance_id FROM wf.workflow_instance WHERE institute_id = $1 ORDER BY instance_id LIMIT 2`,
      [id.ipeot],
    );
    if (instances.rows.length === 2) {
      await app.query("UPDATE wf.workflow_instance SET parent_instance_id = $2 WHERE instance_id = $1", [
        instances.rows[1].instance_id,
        instances.rows[0].instance_id,
      ]);
      await app.query("UPDATE wf.workflow_instance SET parent_instance_id = NULL WHERE instance_id = $1", [
        instances.rows[1].instance_id,
      ]);
    }

    async function seed(instituteId, proposalId, userId, mark) {
      await use(instituteId, userId);
      await app.query(
        `INSERT INTO pragati.initiative_review (institute_id, proposal_id, review_type, phase, status, confidentiality)
         VALUES ($1, $2, 'CIS', 'PRELIM', 'REQUESTED', 'NORMAL')`,
        [instituteId, proposalId],
      );
      const plan = await one(
        `INSERT INTO pragati.initiative_plan (institute_id, proposal_id, baseline_no, status)
         VALUES ($1, $2, 0, 'INDICATIVE') RETURNING plan_id`,
        [instituteId, proposalId],
      );
      const next = await one(
        `INSERT INTO pragati.initiative_plan (institute_id, proposal_id, baseline_no, status)
         VALUES ($1, $2, 1, 'AGREED') RETURNING plan_id`,
        [instituteId, proposalId],
      );
      await app.query("UPDATE pragati.initiative_plan SET superseded_by_plan_id = $2 WHERE plan_id = $1", [
        plan.plan_id,
        next.plan_id,
      ]);
      await app.query(
        `INSERT INTO pragati.plan_milestone
           (institute_id, plan_id, seq_no, milestone_code, owner_entity, status, remarks)
         VALUES ($1, $2, 1, $3, 'DNT', 'NOT_STARTED', $3)`,
        [instituteId, plan.plan_id, mark],
      );
      await app.query(
        `INSERT INTO pragati.schedule_change_request
           (institute_id, proposal_id, from_plan_id, status, route, reason)
         VALUES ($1, $2, $3, 'DRAFT', 'WITHIN_TOLERANCE', $4)`,
        [instituteId, proposalId, plan.plan_id, mark],
      );
      await app.query(
        `INSERT INTO pragati.initiative_workstream (institute_id, proposal_id, stream, status)
         VALUES ($1, $2, 'REQUIREMENT', 'Draft')`,
        [instituteId, proposalId],
      );
    }

    await seed(id.ipeot, 100194, id.member, "ipeot");
    await seed(id.other, id.other_proposal, id.outsider, "other");

    async function expectIsolated(table, instituteId, userId) {
      await use(instituteId, userId);
      const row = await one(`SELECT count(*)::int AS n FROM ${table}`);
      if (row.n !== 1 && table !== "pragati.initiative_plan") {
        fail(`${table} visible count for institute ${instituteId} is ${row.n}, expected 1`);
      }
      if (table === "pragati.initiative_plan" && row.n !== 2) {
        fail(`${table} visible count for institute ${instituteId} is ${row.n}, expected 2`);
      }
    }
    for (const table of [
      "pragati.initiative_review",
      "pragati.initiative_plan",
      "pragati.plan_milestone",
      "pragati.schedule_change_request",
      "pragati.initiative_workstream",
    ]) {
      await expectIsolated(table, id.ipeot, id.member);
      await expectIsolated(table, id.other, id.outsider);
    }

    await use(id.ipeot, id.ciso);
    const cisoReview = await one(
      `INSERT INTO pragati.initiative_review (institute_id, proposal_id, review_type, phase, status)
       VALUES ($1, 100194, 'CISO', 'PRELIM', 'REQUESTED')
       RETURNING confidentiality`,
      [id.ipeot],
    );
    if (cisoReview.confidentiality !== "RESTRICTED") fail("a CISO review did not default to RESTRICTED");
    await use(id.ipeot, id.member);
    const cisReview = await one(
      `INSERT INTO pragati.initiative_review (institute_id, proposal_id, review_type, phase, status)
       VALUES ($1, 100194, 'CIS', 'DETAILED', 'CLEARED')
       RETURNING confidentiality`,
      [id.ipeot],
    );
    if (cisReview.confidentiality !== "NORMAL") fail("a CIS review did not default to NORMAL");
    await expectRls(
      `INSERT INTO pragati.initiative_review (institute_id, proposal_id, review_type, phase, status, confidentiality)
       VALUES ($1, 100194, 'CISO', 'PRELIM', 'REQUESTED', 'RESTRICTED')`,
      [id.ipeot],
    );

    const plan = await one(
      `SELECT plan_id FROM pragati.initiative_plan WHERE proposal_id = 100194 AND baseline_no = 0`,
    );
    for (const status of ["REQUESTED", "NOT_REQUIRED", "IN_PROGRESS", "CLEARED", "CLEARED_WITH_CONDITIONS", "BLOCKED"]) {
      await app.query(
        `UPDATE pragati.initiative_review SET status = $1 WHERE proposal_id = 100194 AND review_type = 'CIS' AND phase = 'PRELIM'`,
        [status],
      );
    }
    await expectCheck(
      `UPDATE pragati.initiative_review SET review_type = 'SECURITY' WHERE proposal_id = 100194 AND review_type = 'CIS' AND phase = 'PRELIM'`,
    );
    await expectCheck(
      `UPDATE pragati.initiative_review SET phase = 'FINAL' WHERE proposal_id = 100194 AND review_type = 'CIS' AND phase = 'PRELIM'`,
    );
    await expectCheck(
      `UPDATE pragati.initiative_review SET status = 'MAYBE' WHERE proposal_id = 100194 AND review_type = 'CIS' AND phase = 'PRELIM'`,
    );
    for (const status of ["INDICATIVE", "AGREED", "SUPERSEDED"]) {
      await app.query("UPDATE pragati.initiative_plan SET status = $2 WHERE plan_id = $1", [plan.plan_id, status]);
    }
    await expectCheck("UPDATE pragati.initiative_plan SET status = 'FINAL' WHERE plan_id = $1", [plan.plan_id]);

    const milestone = await one(`SELECT milestone_id FROM pragati.plan_milestone WHERE remarks = 'ipeot'`);
    for (const status of ["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "DELAYED", "ON_HOLD"]) {
      await app.query("UPDATE pragati.plan_milestone SET status = $2 WHERE milestone_id = $1", [milestone.milestone_id, status]);
    }
    for (const ownerEntity of ["DNT", "CIS", "CISO", "WC"]) {
      await app.query("UPDATE pragati.plan_milestone SET owner_entity = $2 WHERE milestone_id = $1", [
        milestone.milestone_id,
        ownerEntity,
      ]);
    }
    await expectCheck("UPDATE pragati.plan_milestone SET status = 'LOST' WHERE milestone_id = $1", [milestone.milestone_id]);
    await expectCheck("UPDATE pragati.plan_milestone SET owner_entity = 'VENDOR' WHERE milestone_id = $1", [milestone.milestone_id]);

    const change = await one(`SELECT change_request_id FROM pragati.schedule_change_request WHERE reason = 'ipeot'`);
    for (const status of ["DRAFT", "PENDING_WC", "PENDING_CD", "APPROVED", "REJECTED"]) {
      await app.query("UPDATE pragati.schedule_change_request SET status = $2 WHERE change_request_id = $1", [
        change.change_request_id,
        status,
      ]);
    }
    for (const route of ["WITHIN_TOLERANCE", "CHIEF_DIGITAL"]) {
      await app.query("UPDATE pragati.schedule_change_request SET route = $2 WHERE change_request_id = $1", [
        change.change_request_id,
        route,
      ]);
    }
    await expectCheck("UPDATE pragati.schedule_change_request SET status = 'LOST' WHERE change_request_id = $1", [
      change.change_request_id,
    ]);
    await expectCheck("UPDATE pragati.schedule_change_request SET route = 'BOARD' WHERE change_request_id = $1", [
      change.change_request_id,
    ]);

    for (const stream of ["REQUIREMENT", "APPROVAL", "EXECUTION", "INFRASTRUCTURE", "SECURITY", "DEPLOYMENT", "CLOSURE"]) {
      await app.query(
        `INSERT INTO pragati.initiative_workstream (institute_id, proposal_id, stream, status)
         VALUES ($1, 100194, $2, 'Open')
         ON CONFLICT (proposal_id, stream) DO UPDATE SET status = 'Open'`,
        [id.ipeot, stream],
      );
    }
    await expectCheck(
      `INSERT INTO pragati.initiative_workstream (institute_id, proposal_id, stream, status)
       VALUES ($1, 100194, 'FINANCE', 'Open')`,
      [id.ipeot],
    );
    await expectCheck(
      `UPDATE pragati.initiative_workstream SET status = 'Delayed', status_reason = NULL
       WHERE proposal_id = 100194 AND stream = 'REQUIREMENT'`,
    );
    await app.query(
      `UPDATE pragati.initiative_workstream SET status = 'Delayed', status_reason = 'Waiting on a dependency'
       WHERE proposal_id = 100194 AND stream = 'REQUIREMENT'`,
    );

    await use(id.ipeot, id.member);
    const normalDoc = await one(
      `INSERT INTO doc.document (institute_id, document_kind, title, confidentiality, created_by)
       VALUES ($1, 'ATTACHMENT', 'Phase 1 normal', 'NORMAL', $2)
       RETURNING document_id`,
      [id.ipeot, id.member],
    );
    await expectCheck(
      `INSERT INTO doc.document (institute_id, document_kind, title, confidentiality, created_by)
       VALUES ($1, 'ATTACHMENT', 'Phase 1 bad', 'SECRET', $2)`,
      [id.ipeot, id.member],
    );
    await expectRls(
      `INSERT INTO doc.document (institute_id, document_kind, title, confidentiality, created_by)
       VALUES ($1, 'ATTACHMENT', 'Phase 1 restricted by member', 'RESTRICTED', $2)`,
      [id.ipeot, id.member],
    );
    await use(id.ipeot, id.ciso);
    const restrictedDoc = await one(
      `INSERT INTO doc.document (institute_id, document_kind, title, confidentiality, created_by)
       VALUES ($1, 'ATTACHMENT', 'Phase 1 restricted', 'RESTRICTED', $2)
       RETURNING document_id`,
      [id.ipeot, id.ciso],
    );
    await app.query(
      `INSERT INTO doc.entity_document (institute_id, entity_type, entity_id, document_id, purpose, linked_by)
       VALUES ($1, 'PROPOSAL', 100194, $2, 'ATTACHMENT', $3)`,
      [id.ipeot, restrictedDoc.document_id, id.ciso],
    );

    async function visible(userId) {
      await use(id.ipeot, userId);
      const row = await one(
        `SELECT count(*)::int AS n FROM doc.document WHERE document_id IN ($1, $2)`,
        [normalDoc.document_id, restrictedDoc.document_id],
      );
      return row.n;
    }
    if ((await visible(id.member)) !== 1) fail("VERTICAL_MEMBER can see a RESTRICTED document");
    if ((await visible(id.ciso)) !== 2) fail("CISO_OFFICIAL cannot see a RESTRICTED document");
    if ((await visible(id.head)) !== 2) fail("VERTICAL_HEAD of the initiative department cannot see a RESTRICTED document");
    if ((await visible(id.other_head)) !== 1) fail("VERTICAL_HEAD of another department can see a RESTRICTED document");

    await use(id.ipeot, id.member);
    const hiddenReview = await one(
      `SELECT count(*)::int AS n FROM pragati.initiative_review
       WHERE proposal_id = 100194 AND review_type = 'CISO'`,
    );
    if (hiddenReview.n !== 0) fail("VERTICAL_MEMBER can see a RESTRICTED CISO review");
    await use(id.ipeot, id.ciso);
    const shownReview = await one(
      `SELECT count(*)::int AS n FROM pragati.initiative_review
       WHERE proposal_id = 100194 AND review_type = 'CISO'`,
    );
    if (shownReview.n !== 1) fail("CISO_OFFICIAL cannot see a RESTRICTED CISO review");

    await use(id.ipeot, id.member);
    const portfolio = await app.query("SELECT * FROM rpt.v_dgc_portfolio");
    if (portfolio.rows.length !== 0) fail("the portfolio view returned rows before a D&T workflow exists");
    const modes = await app.query("SELECT routing_mode, count(*)::int AS n FROM wf.workflow_definition GROUP BY 1");
    if (modes.rows.length !== 1 || modes.rows[0].routing_mode !== "CODE") {
      fail(`IPEOT routing_mode changed: ${JSON.stringify(modes.rows)}`);
    }

    const grants = await app.query(`
      SELECT table_schema || '.' || table_name AS table_name,
             string_agg(privilege_type, ',' ORDER BY privilege_type) AS grants
      FROM information_schema.table_privileges
      WHERE grantee = current_user
        AND (table_schema, table_name) IN (
          ('pragati', 'initiative_review'),
          ('pragati', 'initiative_plan'),
          ('pragati', 'plan_milestone'),
          ('pragati', 'schedule_change_request'),
          ('pragati', 'initiative_workstream'),
          ('rpt', 'v_dgc_portfolio')
        )
      GROUP BY 1
      ORDER BY 1
    `);
    if (grants.rows.length !== 6) fail(`grant matrix is missing a new relation: ${JSON.stringify(grants.rows)}`);
    for (const row of grants.rows) {
      for (const privilege of ["DELETE", "INSERT", "SELECT", "UPDATE"]) {
        if (!row.grants.split(",").includes(privilege)) fail(`${row.table_name} lacks ${privilege}`);
      }
    }

    const rls = await app.query(`
      SELECT n.nspname || '.' || c.relname AS table_name, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE (n.nspname, c.relname) IN (
        ('pragati', 'initiative_review'),
        ('pragati', 'initiative_plan'),
        ('pragati', 'plan_milestone'),
        ('pragati', 'schedule_change_request'),
        ('pragati', 'initiative_workstream')
      )
      ORDER BY 1
    `);
    for (const row of rls.rows) {
      if (!row.relrowsecurity) fail(`${row.table_name} has no row-level security`);
      if (row.relforcerowsecurity) fail(`${row.table_name} forces row-level security`);
    }

    await app.query("COMMIT");
  } catch (error) {
    await app.query("ROLLBACK");
    throw error;
  }

  const invoker = await owner.query(
    `SELECT c.reloptions FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'rpt' AND c.relname = 'v_dgc_portfolio'`,
  );
  const options = invoker.rows[0]?.reloptions || [];
  if (!options.includes("security_invoker=true")) fail(`portfolio view is not security_invoker: ${options}`);

  console.log("phase 1 checks passed as pragati_app");
  await app.end();
  await owner.end();
}

main().catch(async (error) => {
  console.error(error);
  try { await app.end(); } catch { /* already closed */ }
  try { await owner.end(); } catch { /* already closed */ }
  process.exit(1);
});

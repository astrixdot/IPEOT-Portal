// Phase 2 checks as pragati_app on the throwaway database named by P1_DB.
//   node scripts/phase2-test.mjs snapshot /tmp/ipeot-before.json
//   node scripts/phase2-test.mjs check /tmp/ipeot-before.json /tmp/dnt-snapshot.json
//   node scripts/phase2-test.mjs rerun /tmp/dnt-snapshot.json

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

const database = process.env.P1_DB || "ipeot_p2_test";
const dbHost = env.DEV_DB_HOST === "host.docker.internal" ? "127.0.0.1" : env.DEV_DB_HOST;
const mode = process.argv[2];
const fileA = process.argv[3];
const fileB = process.argv[4];

function client(user, password) {
  return new pg.Client({
    host: dbHost,
    port: Number(env.DEV_DB_PORT || 5432),
    user,
    password,
    database,
  });
}

function fail(message) {
  throw new Error(message);
}

const ipeotSql = `
  SELECT 'roles' AS item, md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) AS digest FROM (
    SELECT role_code || '|' || coalesce(institute_id::text, '') || '|' || role_name || '|' || role_scope || '|' || coalesce(persona_id::text, '') AS row_text
    FROM core.role WHERE institute_id IS NULL OR institute_id = $1
  ) s
  UNION ALL
  SELECT 'role_permission', md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) FROM (
    SELECT r.role_code || '|' || coalesce(r.institute_id::text, '') || '|' || p.permission_code AS row_text
    FROM core.role_permission rp
    JOIN core.role r ON r.role_id = rp.role_id
    JOIN core.permission p ON p.permission_id = rp.permission_id
    WHERE r.institute_id IS NULL OR r.institute_id = $1
  ) s
  UNION ALL
  SELECT 'workflows', md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) FROM (
    SELECT workflow_code || '|' || workflow_name || '|' || entity_type || '|' || version_no::text || '|' || status || '|' || routing_mode AS row_text
    FROM wf.workflow_definition WHERE institute_id = $1
  ) s
  UNION ALL
  SELECT 'stages', md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) FROM (
    SELECT d.workflow_code || '|' || s.stage_code || '|' || s.stage_name || '|' || s.seq_no::text || '|' || s.stage_type || '|' || coalesce(s.assignee_rule, '') || '|' || coalesce(s.approver_role_id::text, '') AS row_text
    FROM wf.workflow_stage s JOIN wf.workflow_definition d ON d.workflow_id = s.workflow_id
    WHERE d.institute_id = $1
  ) s
  UNION ALL
  SELECT 'transitions', md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) FROM (
    SELECT d.workflow_code || '|' || coalesce(src.stage_code, '') || '|' || t.action_code || '|' || coalesce(dest.stage_code, '') || '|' || coalesce(t.terminal_outcome, '') || '|' || t.remarks_mandatory::text || '|' || t.creates_new_version::text AS row_text
    FROM wf.workflow_transition t
    JOIN wf.workflow_definition d ON d.workflow_id = t.workflow_id
    LEFT JOIN wf.workflow_stage src ON src.stage_id = t.from_stage_id
    LEFT JOIN wf.workflow_stage dest ON dest.stage_id = t.to_stage_id
    WHERE d.institute_id = $1
  ) s
  UNION ALL
  SELECT 'matrix', md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) FROM (
    SELECT coalesce(c.category_code, '') || '|' || d.workflow_code || '|' || m.match_priority::text || '|' || m.is_active::text AS row_text
    FROM wf.approval_matrix m
    JOIN wf.workflow_definition d ON d.workflow_id = m.workflow_id
    LEFT JOIN master.project_category c ON c.category_id = m.category_id
    WHERE m.institute_id = $1
  ) s
  UNION ALL
  SELECT 'categories', md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) FROM (
    SELECT category_code || '|' || category_name || '|' || requires_awp_cycle::text || '|' || selectable_at_submission::text AS row_text
    FROM master.project_category WHERE institute_id = $1
  ) s
  UNION ALL
  SELECT 'sequencer', md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) FROM (
    SELECT series_code || '|' || series_name || '|' || number_format || '|' || pad_width::text || '|' || is_active::text AS row_text
    FROM core.sequencer WHERE institute_id = $1
  ) s
  UNION ALL
  SELECT 'templates', md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) FROM (
    SELECT coalesce(institute_id::text, '') || '|' || event_code || '|' || channel || '|' || language_code || '|' || coalesce(subject_tpl, '') || '|' || coalesce(body_tpl, '') AS row_text
    FROM notif.notification_template WHERE institute_id IS NULL OR institute_id = $1
  ) s
`;

const dntSql = `
  SELECT 'seed' AS item, md5(coalesce(string_agg(row_text, E'\\n' ORDER BY row_text), '')) AS digest FROM (
    SELECT 'dept|' || department_code || '|' || department_name || '|' || department_kind AS row_text
    FROM master.department WHERE institute_id = $1
    UNION ALL
    SELECT 'role|' || role_code || '|' || role_name || '|' || role_scope || '|' || coalesce(persona_id::text, '')
    FROM core.role WHERE institute_id = $1
    UNION ALL
    SELECT 'perm|' || r.role_code || '|' || p.permission_code
    FROM core.role_permission rp
    JOIN core.role r ON r.role_id = rp.role_id AND r.institute_id = $1
    JOIN core.permission p ON p.permission_id = rp.permission_id
    UNION ALL
    SELECT 'cat|' || category_code || '|' || category_name || '|' || requires_awp_cycle::text
    FROM master.project_category WHERE institute_id = $1
    UNION ALL
    SELECT 'wf|' || workflow_code || '|' || routing_mode || '|' || entity_type
    FROM wf.workflow_definition WHERE institute_id = $1
    UNION ALL
    SELECT 'st|' || d.workflow_code || '|' || s.stage_code || '|' || s.stage_type || '|' || s.assignee_rule || '|' || coalesce(s.approver_role_id::text, '') || '|' || s.seq_no::text
    FROM wf.workflow_stage s JOIN wf.workflow_definition d ON d.workflow_id = s.workflow_id
    WHERE d.institute_id = $1
    UNION ALL
    SELECT 'tr|' || d.workflow_code || '|' || coalesce(src.stage_code, '') || '|' || t.action_code || '|' || coalesce(dest.stage_code, '') || '|' || coalesce(t.terminal_outcome, '') || '|' || t.remarks_mandatory::text || '|' || t.creates_new_version::text || '|' || coalesce(t.notify_event_code, '')
    FROM wf.workflow_transition t
    JOIN wf.workflow_definition d ON d.workflow_id = t.workflow_id
    LEFT JOIN wf.workflow_stage src ON src.stage_id = t.from_stage_id
    LEFT JOIN wf.workflow_stage dest ON dest.stage_id = t.to_stage_id
    WHERE d.institute_id = $1
    UNION ALL
    SELECT 'tpl|' || event_code || '|' || subject_tpl
    FROM notif.notification_template WHERE institute_id = $1
    UNION ALL
    SELECT 'seq|' || series_code || '|' || number_format || '|' || pad_width::text
    FROM core.sequencer WHERE institute_id = $1
    UNION ALL
    SELECT 'field|' || field_key || '|' || coalesce(version_column, '') || '|' || field_type
    FROM master.form_field WHERE institute_id = $1
  ) s
`;

async function use(app, instituteId) {
  await app.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
  await app.query("SELECT set_config('app.user_id', '100001', true)");
}

async function digest(app, sql, instituteId) {
  const { rows } = await app.query(sql, [instituteId]);
  return Object.fromEntries(rows.map((row) => [row.item, row.digest]));
}

async function main() {
  const owner = client(env.DEV_DB_USER, env.DEV_DB_PASSWORD);
  const app = client(env.PRAGATI_APP_USER || "pragati_app", env.PRAGATI_APP_PASSWORD);
  await owner.connect();
  await app.connect();
  const ids = await owner.query(`
    SELECT
      (SELECT institute_id FROM core.institute WHERE institute_code = 'IPEOT') AS ipeot,
      (SELECT institute_id FROM core.institute WHERE institute_code = 'DNT') AS dnt
  `);
  const ipeot = ids.rows[0].ipeot;
  const dnt = ids.rows[0].dnt;
  await app.query("BEGIN");
  await use(app, ipeot);

  if (mode === "snapshot") {
    const body = await digest(app, ipeotSql, ipeot);
    fs.writeFileSync(fileA, JSON.stringify(body, null, 2));
    console.log("ipeot snapshot written");
  } else if (mode === "check") {
    const before = JSON.parse(fs.readFileSync(fileA, "utf8"));
    const after = await digest(app, ipeotSql, ipeot);
    for (const key of Object.keys(before)) {
      if (before[key] !== after[key]) fail(`IPEOT ${key} changed`);
    }
    if (!dnt) fail("DNT institute is missing");
    await use(app, dnt);
    const dntDigest = await digest(app, dntSql, dnt);
    fs.writeFileSync(fileB, JSON.stringify(dntDigest, null, 2));

    const counts = await app.query(`
      SELECT 'department' AS item, count(*)::int AS n FROM master.department WHERE institute_id = $1
      UNION ALL SELECT 'role', count(*)::int FROM core.role WHERE institute_id = $1
      UNION ALL SELECT 'role_permission', count(*)::int FROM core.role_permission rp JOIN core.role r ON r.role_id = rp.role_id WHERE r.institute_id = $1
      UNION ALL SELECT 'grant_rule', count(*)::int FROM core.role_grant_rule WHERE institute_id = $1
      UNION ALL SELECT 'category', count(*)::int FROM master.project_category WHERE institute_id = $1
      UNION ALL SELECT 'submitter', count(*)::int FROM master.category_submitter_role WHERE institute_id = $1
      UNION ALL SELECT 'sequencer', count(*)::int FROM core.sequencer WHERE institute_id = $1
      UNION ALL SELECT 'page', count(*)::int FROM master.form_page WHERE institute_id = $1
      UNION ALL SELECT 'section', count(*)::int FROM master.form_section WHERE institute_id = $1
      UNION ALL SELECT 'field', count(*)::int FROM master.form_field WHERE institute_id = $1
      UNION ALL SELECT 'workflow', count(*)::int FROM wf.workflow_definition WHERE institute_id = $1
      UNION ALL SELECT 'stage', count(*)::int FROM wf.workflow_stage WHERE institute_id = $1
      UNION ALL SELECT 'transition', count(*)::int FROM wf.workflow_transition WHERE institute_id = $1
      UNION ALL SELECT 'matrix', count(*)::int FROM wf.approval_matrix WHERE institute_id = $1
      UNION ALL SELECT 'template', count(*)::int FROM notif.notification_template WHERE institute_id = $1
      UNION ALL SELECT 'module', count(*)::int FROM core.institute_module WHERE institute_id = $1
      UNION ALL SELECT 'file_type', count(*)::int FROM doc.allowed_file_type WHERE institute_id = $1
    `, [dnt]);
    console.log(JSON.stringify(Object.fromEntries(counts.rows.map((row) => [row.item, row.n]))));

    const crossed = await app.query(`
      SELECT d.workflow_code, t.action_code
      FROM wf.workflow_transition t
      JOIN wf.workflow_definition d ON d.workflow_id = t.workflow_id
      LEFT JOIN wf.workflow_stage src ON src.stage_id = t.from_stage_id
      LEFT JOIN wf.workflow_stage dest ON dest.stage_id = t.to_stage_id
      WHERE d.institute_id = $1
        AND (
          (src.stage_id IS NOT NULL AND src.workflow_id <> t.workflow_id)
          OR (dest.stage_id IS NOT NULL AND dest.workflow_id <> t.workflow_id)
        )
    `, [dnt]);
    if (crossed.rows.length) fail(`cross-workflow transition: ${JSON.stringify(crossed.rows)}`);

    const badRole = await app.query(`
      SELECT d.workflow_code, s.stage_code
      FROM wf.workflow_stage s
      JOIN wf.workflow_definition d ON d.workflow_id = s.workflow_id
      LEFT JOIN core.role r ON r.role_id = s.approver_role_id
      WHERE d.institute_id = $1 AND s.assignee_rule = 'ROLE'
        AND (r.role_id IS NULL OR r.institute_id IS DISTINCT FROM $1)
    `, [dnt]);
    if (badRole.rows.length) fail(`ROLE stage without a DNT approver: ${JSON.stringify(badRole.rows)}`);

    const shape = await app.query(`
      SELECT d.workflow_code, t.action_code
      FROM wf.workflow_transition t
      JOIN wf.workflow_definition d ON d.workflow_id = t.workflow_id
      WHERE d.institute_id = $1
        AND ((t.to_stage_id IS NULL) = (t.terminal_outcome IS NULL))
    `, [dnt]);
    if (shape.rows.length) fail(`transition must end in a stage or exactly one outcome: ${JSON.stringify(shape.rows)}`);

    const stuck = await app.query(`
      WITH RECURSIVE stages AS (
        SELECT s.stage_id, s.stage_code, s.workflow_id
        FROM wf.workflow_stage s
        JOIN wf.workflow_definition d ON d.workflow_id = s.workflow_id
        WHERE d.institute_id = $1
      ),
      entry AS (
        SELECT t.to_stage_id AS stage_id
        FROM wf.workflow_transition t
        JOIN wf.workflow_definition d ON d.workflow_id = t.workflow_id
        WHERE d.institute_id = $1 AND t.from_stage_id IS NULL
      ),
      walk AS (
        SELECT stage_id, workflow_id FROM stages WHERE stage_id IN (SELECT stage_id FROM entry)
        UNION
        SELECT t.to_stage_id, w.workflow_id
        FROM walk w
        JOIN wf.workflow_transition t ON t.from_stage_id = w.stage_id AND t.workflow_id = w.workflow_id
        WHERE t.to_stage_id IS NOT NULL
      )
      SELECT s.stage_code
      FROM stages s
      LEFT JOIN walk w ON w.stage_id = s.stage_id
      WHERE w.stage_id IS NULL
         OR NOT EXISTS (
           SELECT 1 FROM wf.workflow_transition t WHERE t.from_stage_id = s.stage_id
         )
    `, [dnt]);
    if (stuck.rows.length) fail(`stage cannot be reached or cannot be left: ${JSON.stringify(stuck.rows)}`);

    const noExit = await app.query(`
      WITH RECURSIVE forward AS (
        SELECT s.stage_id, s.stage_id AS origin, s.workflow_id, 0 AS depth
        FROM wf.workflow_stage s
        JOIN wf.workflow_definition d ON d.workflow_id = s.workflow_id
        WHERE d.institute_id = $1
        UNION
        SELECT t.to_stage_id, f.origin, f.workflow_id, f.depth + 1
        FROM forward f
        JOIN wf.workflow_transition t ON t.from_stage_id = f.stage_id AND t.workflow_id = f.workflow_id
        WHERE t.to_stage_id IS NOT NULL AND f.depth < 30
      )
      SELECT s.stage_code
      FROM wf.workflow_stage s
      JOIN wf.workflow_definition d ON d.workflow_id = s.workflow_id
      WHERE d.institute_id = $1
        AND NOT EXISTS (
          SELECT 1
          FROM forward f
          JOIN wf.workflow_transition t ON t.from_stage_id = f.stage_id AND t.workflow_id = f.workflow_id
          WHERE f.origin = s.stage_id AND t.terminal_outcome IS NOT NULL
        )
    `, [dnt]);
    if (noExit.rows.length) fail(`stage has no path to one outcome: ${JSON.stringify(noExit.rows)}`);

    const matrix = await app.query(`
      SELECT count(*)::int AS n
      FROM master.project_category c
      JOIN wf.approval_matrix m ON m.category_id = c.category_id AND m.institute_id = c.institute_id AND m.is_active
      JOIN wf.workflow_definition w ON w.workflow_id = m.workflow_id AND w.workflow_code = 'DNT_INITIATIVE'
      WHERE c.institute_id = $1
    `, [dnt]);
    if (matrix.rows[0].n !== 10) fail(`approval matrix covers ${matrix.rows[0].n} categories`);

    const preferred = await app.query(`
      SELECT core.role_id_for('WC_COORDINATOR', $1) AS dnt_role,
             core.role_id_for('WC_COORDINATOR', $2) AS shared_role
    `, [dnt, ipeot]);
    if (!preferred.rows[0].dnt_role || preferred.rows[0].dnt_role === preferred.rows[0].shared_role) {
      fail("role lookup did not prefer the DNT WC_COORDINATOR");
    }

    const visible = await app.query("SELECT count(*)::int AS n FROM wf.workflow_definition");
    if (visible.rows[0].n !== 4) fail(`DNT session sees ${visible.rows[0].n} workflows`);
    const ipeotRows = await app.query("SELECT count(*)::int AS n FROM master.project_category WHERE institute_id = $1", [ipeot]);
    if (ipeotRows.rows[0].n !== 0) fail("DNT session can see IPEOT categories");
    await use(app, ipeot);
    const dntRows = await app.query("SELECT count(*)::int AS n FROM wf.workflow_definition WHERE institute_id = $1", [dnt]);
    if (dntRows.rows[0].n !== 0) fail("IPEOT session can see DNT workflows");
    const ipeotFlows = await app.query("SELECT count(*)::int AS n FROM wf.workflow_definition");
    if (ipeotFlows.rows[0].n !== 3) fail(`IPEOT session sees ${ipeotFlows.rows[0].n} workflows`);
    console.log("phase 2 checks passed");
  } else if (mode === "rerun") {
    if (!dnt) fail("DNT institute is missing");
    await use(app, dnt);
    const again = await digest(app, dntSql, dnt);
    const previous = JSON.parse(fs.readFileSync(fileA, "utf8"));
    if (previous.seed !== again.seed) fail("re-running 030 changed the D&T seed");
    console.log("re-run changed nothing");
  } else {
    fail(`unknown mode ${mode}`);
  }

  await app.query("COMMIT");
  await app.end();
  await owner.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

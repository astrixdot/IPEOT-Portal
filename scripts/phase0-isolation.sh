#!/bin/bash
# Tenant isolation against a copy of the development database, not against ipeot.
# The copy is dropped at the end. Requires docker and the local env file.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
# shellcheck disable=SC1091
. ./env/ipeot.env
set +a

cleanup() {
  docker rm -f ipeot-auth-rls ipeot-crud-rls >/dev/null 2>&1 || true
  docker exec digi_postgres_db psql -U digi_user -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ipeot_rls_test' AND pid <> pg_backend_pid();" >/dev/null 2>&1 || true
  docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE IF EXISTS ipeot_rls_test;" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ipeot_rls_test' AND pid <> pg_backend_pid();" >/dev/null
docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS ipeot_rls_test;"
docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE ipeot_rls_test OWNER digi_user;"
docker exec digi_postgres_db pg_dump -U digi_user -d ipeot --no-owner | docker exec -i digi_postgres_db psql -U digi_user -d ipeot_rls_test -v ON_ERROR_STOP=1 -q

docker exec -i digi_postgres_db psql -U digi_user -d ipeot_rls_test -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO core.institute (institute_code, institute_name, short_name, status)
VALUES ('RLSQA', 'RLS isolation test', 'RLSQA', 'ACTIVE');

INSERT INTO core.user_account (cpf_no, full_name, designation, home_institute_id, work_centre_id, password_hash, is_active)
SELECT '910001', 'RLS isolation user', 'Coordinator', i.institute_id, a.work_centre_id, src.password_hash, true
FROM core.institute i
JOIN core.user_account src ON src.cpf_no = '100010'
JOIN core.user_role_assignment a ON a.user_id = src.user_id AND a.is_active AND a.revoked_at IS NULL
JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'WC_COORDINATOR'
WHERE i.institute_code = 'RLSQA'
LIMIT 1;

INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'RLSQA'
WHERE u.cpf_no = '910001';

INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, work_centre_id, is_active, permission_codes)
SELECT i.institute_id, u.user_id, r.role_id, a.work_centre_id, true, '{}'::text[]
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'RLSQA'
JOIN core.user_account src ON src.cpf_no = '100010'
JOIN core.user_role_assignment a ON a.user_id = src.user_id AND a.is_active AND a.revoked_at IS NULL
JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'WC_COORDINATOR'
WHERE u.cpf_no = '910001'
LIMIT 1;

INSERT INTO pragati.proposal (institute_id, work_centre_id, status, created_by)
SELECT i.institute_id, u.work_centre_id, 'SUBMITTED', u.user_id
FROM core.institute i
JOIN core.user_account u ON u.cpf_no = '910001'
WHERE i.institute_code = 'RLSQA';
SQL

docker rm -f ipeot-auth-rls ipeot-crud-rls >/dev/null 2>&1 || true
docker run -d --name ipeot-auth-rls --env-file env/ipeot.env -e DEV_DB_NAME=ipeot_rls_test -e PORT=9992 -p 9992:9992 ipeot-ipeot-authservice >/dev/null
docker run -d --name ipeot-crud-rls --env-file env/ipeot.env -e DEV_DB_NAME=ipeot_rls_test -e PORT=3036 -e DEV_PORT=3036 -p 3036:3036 ipeot-ipeot-crudservice >/dev/null

for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf -m 2 http://127.0.0.1:9992/ping >/dev/null && curl -sf -m 2 http://127.0.0.1:3036/ping >/dev/null; then
    break
  fi
  sleep 1
done

node --input-type=module <<'EOF'
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(new URL("./ipeot-crudservice/package.json", import.meta.url));
const pg = require("pg");
const env = {};
for (const line of fs.readFileSync("env/ipeot.env", "utf8").split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
  const index = trimmed.indexOf("=");
  env[trimmed.slice(0, index)] = trimmed.slice(index + 1);
}
const owner = new pg.Client({
  host: "127.0.0.1",
  port: Number(env.DEV_DB_PORT || 5490),
  user: env.DEV_DB_USER,
  password: env.DEV_DB_PASSWORD,
  database: "ipeot_rls_test",
});
const db = new pg.Client({
  host: "127.0.0.1",
  port: Number(env.DEV_DB_PORT || 5490),
  user: env.PRAGATI_APP_USER || "pragati_app",
  password: env.PRAGATI_APP_PASSWORD,
  database: "ipeot_rls_test",
});
await owner.connect();
await db.connect();
const ids = await owner.query(`SELECT
  (SELECT institute_id FROM core.institute WHERE institute_code = 'IPEOT') AS ipeot,
  (SELECT institute_id FROM core.institute WHERE institute_code = 'RLSQA') AS test_institute,
  (SELECT user_id FROM core.user_account WHERE cpf_no = '910001') AS test_user,
  (SELECT user_id FROM core.user_account WHERE cpf_no = '100010') AS ipeot_user,
  (SELECT proposal_id FROM pragati.proposal p JOIN core.institute i ON i.institute_id = p.institute_id WHERE i.institute_code = 'RLSQA' ORDER BY proposal_id DESC LIMIT 1) AS marker`);
const { ipeot, test_institute, test_user, ipeot_user, marker } = ids.rows[0];

async function counts(instituteId, userId) {
  await db.query("BEGIN");
  await db.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
  await db.query("SELECT set_config('app.user_id', $1, true)", [String(userId)]);
  const proposals = await db.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE proposal_id = $1)::int AS marker FROM pragati.proposal`, [marker]);
  const projects = await db.query(`SELECT count(*)::int AS n FROM proj.project`);
  await db.query("ROLLBACK");
  return { proposals: proposals.rows[0].n, marker: proposals.rows[0].marker, projects: projects.rows[0].n };
}

const sqlTest = await counts(test_institute, test_user);
const sqlIpeot = await counts(ipeot, ipeot_user);
if (sqlTest.proposals !== 1 || sqlTest.marker !== 1) throw new Error(`test SQL saw ${JSON.stringify(sqlTest)}`);
if (sqlIpeot.marker !== 0 || sqlIpeot.proposals < 1) throw new Error(`IPEOT SQL saw ${JSON.stringify(sqlIpeot)}`);

async function dashboard(cpf) {
  const login = await fetch("http://127.0.0.1:9992/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cpf, password: "Ipeot@123" }),
  });
  const cookie = (login.headers.getSetCookie?.() || []).map((item) => item.split(";")[0]).join("; ");
  const body = await login.json();
  const dash = await fetch("http://127.0.0.1:3036/api/crud/v1/wc/dashboard", { headers: { cookie } });
  const json = await dash.json();
  const ids = (json.projects || []).map((row) => String(row.proposal_id));
  return { status: dash.status, instituteId: body.user?.instituteId, ids, error: json.error };
}

const apiTest = await dashboard("910001");
const apiIpeot = await dashboard("100010");
const markerId = String(marker);
if (apiTest.status !== 200 || apiTest.ids.length !== 1 || apiTest.ids[0] !== markerId) {
  throw new Error(`test API saw ${JSON.stringify(apiTest)}`);
}
if (apiIpeot.status !== 200 || apiIpeot.ids.includes(markerId) || apiIpeot.ids.length < 1) {
  throw new Error(`IPEOT API saw marker or was empty: count ${apiIpeot.ids.length} status ${apiIpeot.status} error ${apiIpeot.error}`);
}
console.log(JSON.stringify({
  database: "ipeot_rls_test",
  sql: { testUser: sqlTest, ipeotUser: { proposals: sqlIpeot.proposals, marker: sqlIpeot.marker, projects: sqlIpeot.projects } },
  api: {
    testUser: { instituteId: apiTest.instituteId, proposalIds: apiTest.ids },
    ipeotUser: { instituteId: apiIpeot.instituteId, proposalCount: apiIpeot.ids.length, sawMarker: apiIpeot.ids.includes(markerId) },
  },
}, null, 2));
await db.end();
await owner.end();
EOF

// Walks the master data approvals against a running stack.
// Use a throwaway copy of the database: the approved rows stay behind.
//   psql ... -f scripts/master-data-demo-users.sql
//   AUTH_URL=http://127.0.0.1:9991 CRUD_URL=http://127.0.0.1:3034 node scripts/master-data-test.mjs
import assert from "node:assert/strict";

const AUTH = process.env.AUTH_URL || "http://127.0.0.1:9991";
const CRUD = process.env.CRUD_URL || "http://127.0.0.1:3034";
const PASSWORD = process.env.DEMO_PASSWORD || "Ipeot@123";
const tag = Date.now().toString(36).toUpperCase();
let passed = 0;

async function signIn(cpf) {
  const res = await fetch(`${AUTH}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpf, password: PASSWORD }) });
  assert.equal(res.status, 200, `sign in ${cpf}`);
  const cookie = res.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
  const call = async (method, path, body) => {
    const out = await fetch(`${CRUD}/api/crud/v1${path}`, { method, headers: { cookie, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const json = await out.json().catch(() => ({}));
    await new Promise((resolve) => setTimeout(resolve, 25)); // the request commits just after it answers
    return { status: out.status, body: json };
  };
  return { get: (p) => call("GET", p), post: (p, b) => call("POST", p, b ?? {}), patch: (p, b) => call("PATCH", p, b), del: (p) => call("DELETE", p), cookie };
}

async function check(name, work) {
  await work();
  passed += 1;
  console.log(`ok  ${name}`);
}

const pcc = await signIn("100002");
const incharge = await signIn("100022");
const l2 = await signIn("100023");
const outsider = await signIn("100010");
const departments = async () => (await pcc.get("/admin/departments")).body.data;
const decide = (who, id, decision, remarks) => who.post(`/admin/changes/${id}/decision`, { decision, remarks });

await check("a new department waits, and appears only after the in-charge approves", async () => {
  const code = `T${tag}`;
  const asked = await pcc.post("/admin/registers/departments", { code, name: "Test department", headCpf: "96031" });
  assert.equal(asked.status, 202);
  assert.equal(asked.body.change.approver, "I/C PCC");
  assert.ok(!(await departments()).some((row) => row.code === code));
  assert.equal((await decide(pcc, asked.body.change.id, "approve")).status, 403);
  assert.equal((await decide(outsider, asked.body.change.id, "approve")).status, 403);
  assert.equal((await decide(incharge, asked.body.change.id, "approve")).status, 200);
  const row = (await departments()).find((item) => item.code === code);
  assert.equal(row.head, "Sharad Matey");
  assert.equal((await decide(incharge, asked.body.change.id, "approve")).status, 409);
});

await check("an edit changes nothing until approved, and a second edit of the same row is refused", async () => {
  const row = (await departments()).find((item) => item.code === `T${tag}`);
  const asked = await pcc.patch(`/admin/registers/departments/${row.id}`, { name: "Renamed", headCpf: "96172" });
  assert.equal(asked.status, 202);
  assert.equal((await departments()).find((item) => item.id === row.id).name, "Test department");
  assert.equal((await pcc.patch(`/admin/departments/${row.id}`, { active: false })).status, 409);
  await decide(incharge, asked.body.change.id, "approve");
  const now = (await departments()).find((item) => item.id === row.id);
  assert.equal(now.name, "Renamed");
  assert.equal(now.head, "Mayank Chahal");
});

await check("a refusal needs remarks and leaves the row as it was", async () => {
  const row = (await departments()).find((item) => item.code === `T${tag}`);
  const asked = await pcc.patch(`/admin/departments/${row.id}`, { active: false });
  assert.equal((await decide(incharge, asked.body.change.id, "reject")).status, 400);
  assert.equal((await decide(incharge, asked.body.change.id, "reject", "Still in use")).status, 200);
  assert.equal((await departments()).find((item) => item.id === row.id).active, true);
});

await check("the approval route goes to L-II, not to the in-charge", async () => {
  const stages = (await pcc.get("/admin/matrix")).body.data.filter((row) => row.workflow === "AWP_SCHEDULED");
  const stage = stages.find((row) => row.stageCode === "IC_REVIEW");
  const hours = (stage.hours || 96) + 24;
  const asked = await pcc.patch(`/admin/registers/stages/${stage.id}`, { hours, remindHours: 24, escalateRole: "DEPT_HOD" });
  assert.equal(asked.status, 202);
  assert.equal(asked.body.change.approver, "Head TSG (L-II)");
  assert.equal((await decide(incharge, asked.body.change.id, "approve")).status, 403);
  assert.equal((await decide(l2, asked.body.change.id, "approve")).status, 200);
  const now = (await pcc.get("/admin/matrix")).body.data.find((row) => row.id === stage.id);
  assert.deepEqual([now.hours, now.remindHours, now.escalateRole], [hours, 24, "DEPT_HOD"]);
});

await check("a reorder is one request", async () => {
  const list = async () => (await pcc.get("/admin/matrix")).body.data.filter((row) => row.workflow === "AWP_UNSCHEDULED").map((row) => row.id);
  const before = await list();
  const next = [...before];
  [next[2], next[3]] = [next[3], next[2]];
  const asked = await pcc.post("/admin/routes/AWP_UNSCHEDULED/order", { ids: next });
  assert.equal(asked.status, 202);
  assert.deepEqual(await list(), before);
  await decide(l2, asked.body.change.id, "approve");
  assert.deepEqual(await list(), next);
  const back = await pcc.post("/admin/routes/AWP_UNSCHEDULED/order", { ids: before });
  await decide(l2, back.body.change.id, "approve");
  assert.deepEqual(await list(), before);
});

await check("a bulk file is checked row by row, then approved as one request", async () => {
  const rows = [
    { departmentCode: "D1", code: `B${tag}-1`, name: "Bulk one" },
    { departmentCode: "D1", code: `B${tag}-2`, name: "Bulk two" },
    { departmentCode: "NOPE", code: `B${tag}-3`, name: "Wrong department" },
    { departmentCode: "D1", code: `B${tag}-1`, name: "Repeated" },
    { departmentCode: "D1", code: "", name: "No code" },
  ];
  const looked = await pcc.post("/admin/registers/types/bulk", { rows });
  assert.deepEqual(looked.body.totals, { create: 2, update: 0, same: 0, error: 3 });
  assert.equal((await pcc.post("/admin/registers/types/bulk", { rows, commit: true })).status, 400);
  const sent = await pcc.post("/admin/registers/types/bulk", { rows: rows.slice(0, 2), commit: true, fileName: "types.csv" });
  assert.equal(sent.status, 202);
  const types = async () => (await pcc.get("/admin/project-types")).body.data.filter((row) => row.code.startsWith(`B${tag}`)).length;
  assert.equal(await types(), 0);
  await decide(incharge, sent.body.change.id, "approve");
  assert.equal(await types(), 2);
});

await check("a template file gets its version when it is approved", async () => {
  const row = async () => (await pcc.get("/admin/catalogues")).body.files.find((item) => item.code === "PAS");
  const before = await row();
  const sent = await fetch(`${CRUD}/api/crud/v1/wc/files`, { method: "POST", headers: { cookie: pcc.cookie, "Content-Type": "application/pdf", "X-File-Name": "PAS.pdf" }, body: `file ${tag}` });
  const { documentId } = await sent.json();
  await new Promise((resolve) => setTimeout(resolve, 25));
  const asked = await pcc.patch(`/admin/registers/files/${before.id}`, { documentId });
  assert.equal(asked.status, 202);
  assert.equal((await row()).version, before.version);
  await decide(incharge, asked.body.change.id, "approve");
  const now = await row();
  assert.deepEqual([now.version, now.documentId, now.versions[0].version], [before.version + 1, documentId, before.version + 1]);
});

await check("registers with no rule save at once, and a bad row writes nothing", async () => {
  const saved = await pcc.post("/admin/registers/centres", { code: `W${tag}`, name: "Test centre", type: "ASSET" });
  assert.equal(saved.status, 201);
  assert.equal((await pcc.post("/admin/registers/centres", { code: `W${tag}`, name: "Again", type: "ASSET" })).status, 409);
  const sent = await pcc.post("/admin/registers/installations/bulk", { commit: true, rows: [{ centreCode: `W${tag}`, code: "GGS1", name: "GGS-I", kind: "Plant" }] });
  assert.equal(sent.status, 201);
  const centre = (await pcc.get("/admin/work-centres")).body.data.find((row) => row.code === `W${tag}`);
  assert.equal(centre.installations.length, 1);
});

await check("the coordinator cannot hand out, lend or remove the approver roles", async () => {
  const users = (await pcc.get("/admin/users")).body.data;
  const me = users.find((row) => row.cpf === "100002");
  const holder = users.find((row) => row.cpf === "100022");
  const depts = (await pcc.get("/admin/departments")).body.data;
  const idOf = (code) => depts.find((row) => row.code === code).id;
  assert.equal((await pcc.post(`/admin/users/${me.id}/assignments`, { roleCode: "SYS_ADMIN", scope: "global" })).status, 403);
  assert.equal((await pcc.post(`/admin/users/${me.id}/assignments`, { roleCode: "DEPT_IC", scope: "department", departmentId: idOf("PCC") })).status, 403);
  assert.equal((await pcc.post(`/admin/users/${me.id}/assignments`, { roleCode: "DEPT_HOD", scope: "department", departmentId: idOf("TSG") })).status, 403);
  const held = holder.assignments.find((item) => item.roleCode === "DEPT_IC");
  assert.equal((await pcc.del(`/admin/users/${holder.id}/assignments/${held.id}`)).status, 403);
  assert.equal((await pcc.post("/admin/delegations", { fromAssignmentId: held.id, toUserId: me.id, until: "2099-01-01", reason: "x" })).status, 403);
});

await check("a delegation needs a future date and keeps a long reason", async () => {
  const users = (await pcc.get("/admin/users")).body.data;
  const from = users.find((row) => row.cpf === "83845").assignments.find((item) => item.roleCode === "DEPT_HOD");
  const to = users.find((row) => row.cpf === "78248");
  const body = { fromAssignmentId: from.id, toUserId: to.id, reason: "Earned leave.\nReturns after the AWP meeting. ".repeat(8) };
  assert.equal((await pcc.post("/admin/delegations", body)).body.error, "until_required");
  assert.equal((await pcc.post("/admin/delegations", { ...body, until: "2020-01-01" })).body.error, "date_passed");
  const made = await pcc.post("/admin/delegations", { ...body, until: "2099-01-02" });
  assert.equal(made.status, 201);
  const row = (await pcc.get("/admin/delegations")).body.data.find((item) => item.id === made.body.data.id);
  assert.equal(row.until, "2099-01-02");
  assert.ok(row.reason.includes("\n"));
  assert.equal((await pcc.del(`/admin/delegations/${row.id}`)).status, 200);
});

await check("an unknown CPF is refused, and other roles cannot open the page", async () => {
  assert.equal((await pcc.get("/admin/officers/94428")).body.data.name, "C.H. Sardar");
  assert.equal((await pcc.get("/admin/officers/99999999")).status, 404);
  assert.equal((await pcc.post("/admin/registers/labs", { code: `L${tag}`, name: "Lab", departmentCode: "D1", inchargeCpf: "99999999" })).status, 400);
  assert.equal((await outsider.get("/admin/changes")).status, 403);
  assert.equal((await incharge.post("/admin/registers/centres", { code: "X1", name: "X", type: "ASSET" })).status, 403);
});

await check("both sides are told, and the change log names the change", async () => {
  assert.ok((await incharge.get("/pcc/notifications")).body.notifications.some((row) => row.event_code === "MASTER_CHANGE_REQUEST"));
  assert.ok((await pcc.get("/pcc/notifications")).body.notifications.some((row) => row.event_code === "MASTER_CHANGE_DECISION"));
  const log = (await pcc.get("/admin/audit?limit=200")).body.data;
  assert.ok(log.some((row) => row.action === "approve" && row.payload.summary.includes(`T${tag}`)));
});

console.log(`${passed} checks passed`);

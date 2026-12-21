// Walks a TAC meeting and the AWP tracking against a running stack.
// It writes records, so use a throwaway database with the demo sign-ins:
//   BASE=http://localhost:8280 node scripts/pcc-lifecycle-test.mjs
const BASE = process.env.BASE || "http://localhost:8280";
const PASSWORD = process.env.PASSWORD || "Ipeot@123";
let passed = 0, failed = 0;
const check = (name, ok, seen) => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${JSON.stringify(seen)?.slice(0, 300)}`}`); };

async function signIn(cpf) {
  const res = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpf, password: PASSWORD }) });
  const cookie = res.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
  return async (method, path, body, headers) => {
    const out = await fetch(`${BASE}/api/crud/v1${path}`, { method, headers: { cookie, ...(body && !headers ? { "Content-Type": "application/json" } : {}), ...headers }, body: body ? (headers ? body : JSON.stringify(body)) : undefined });
    const type = out.headers.get("content-type") || "";
    return { status: out.status, body: type.includes("json") ? await out.json() : Buffer.from(await out.arrayBuffer()) };
  };
}
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const pcc = await signIn("100002");
const centre = await signIn("100010");
const stamp = Date.now().toString(36).toUpperCase();
let r;

r = await centre("GET", "/pcc/mis");
check("a work centre cannot read the PCC register", r.status === 403, r);
r = await centre("POST", "/pcc/tac", { no: "X", date: day(0) });
check("a work centre cannot add a meeting", r.status === 403, r);

// Proposals that came in without a workflow (imported) wait in the Project Center while their AWP cycle is open.
// Once the cycle has closed, the TAC has decided the list, so they are not routed.
const inbox = (await pcc("GET", "/pcc/inbox?tab=inbox")).body;
const dash = (await pcc("GET", "/pcc/dashboard")).body;
check("the Project Center count matches its list", inbox.items.length === dash.counts.inbox, [inbox.items.length, dash.counts.inbox]);
const cyclesNow = (await pcc("GET", "/pcc/cycles")).body.cycles;
const closedIds = new Set(cyclesNow.filter((row) => row.status === "CLOSED").map((row) => row.cycle_id));
const closed2627 = cyclesNow.find((row) => row.cycle_code === "AWP-2026-27" && row.status === "CLOSED");
const closedLegacy = closed2627 ? (await pcc("GET", `/pcc/cycles/${closed2627.cycle_id}`)).body.proposals.find((row) => row.position === "NOT_TAKEN") : null;
if (closedLegacy) {
  check("a closed cycle's leftover submission is shown as not in the final AWP", closedIds.has(closedLegacy.cycleId), closedLegacy);
  r = await pcc("POST", `/pcc/inbox/${closedLegacy.id}/forward`, { departmentId: inbox.departments[0].department_id, remarks: "x" });
  check("it cannot be routed after the TAC", r.status === 409, r);
}
r = await pcc("PUT", `/pcc/cycles/${(await pcc("GET", "/pcc/cycles")).body.cycles.find((x) => x.status !== "OPEN")?.cycle_id || 0}`, { title: "x", openAt: "2025-01-02T10:00", closeAt: "2025-01-01T10:00" });
check("a window must close after it opens", r.status === 400 || r.status === 404, r);

// TAC
const home = (await pcc("GET", "/pcc/tac")).body;
// AWP proposals first: unscheduled ones (no cycle) can also wait for the TAC.
const [a, b, c, d] = [...home.candidates.filter((row) => row.cycle), ...home.candidates.filter((row) => !row.cycle)];
r = await pcc("POST", "/pcc/tac", { no: "", date: day(0) });
check("a meeting needs a number", r.status === 400, r);
r = await pcc("POST", "/pcc/tac", { no: `TAC-${stamp}`, date: day(-1), venue: "Panvel", cycleId: home.cycles[0].id });
const meeting = r.body.id;
check("add a meeting", r.status === 200 && meeting, r);
r = await pcc("POST", "/pcc/tac", { no: `tac-${stamp}`, date: day(-1) });
check("a meeting number is used once", r.status === 409, r);
r = await pcc("POST", `/pcc/tac/${meeting}/items`, { proposalIds: [a.id, b.id, c.id, d.id] });
check("compile the agenda", r.body.added === 4, r);
r = await pcc("POST", `/pcc/tac/${meeting}/items`, { proposalIds: [a.id] });
check("a proposal is on one open agenda at a time", r.status === 400, r);
let items = (await pcc("GET", `/pcc/tac/${meeting}`)).body.items;
const item = (proposal) => items.find((row) => row.proposalId === proposal.id).id;
r = await pcc("POST", `/pcc/tac/${meeting}/items/${items[1].id}/move`, { up: true });
check("reorder the agenda", (await pcc("GET", `/pcc/tac/${meeting}`)).body.items[0].id === items[1].id, r);
r = await pcc("POST", `/pcc/tac/${meeting}/stage`, { to: "HELD" });
check("undecided items stop the meeting", r.status === 409, r);
r = await pcc("PUT", `/pcc/tac/${meeting}/decisions`, { itemIds: [item(b)], decision: "REJECTED" });
check("a refusal needs remarks", r.status === 400, r);
await pcc("PUT", `/pcc/tac/${meeting}/decisions`, { itemIds: [item(a)], decision: "APPROVED" });
await pcc("PUT", `/pcc/tac/${meeting}/decisions`, { itemIds: [item(b)], decision: "REJECTED", remarks: "Covered by an earlier study." });
await pcc("PUT", `/pcc/tac/${meeting}/decisions`, { itemIds: [item(c)], decision: "RETURNED", remarks: "Add well data." });
await pcc("PUT", `/pcc/tac/${meeting}/decisions`, { itemIds: [item(d)], decision: "DEFERRED", remarks: "Take up next time." });
r = await pcc("POST", `/pcc/tac/${meeting}/stage`, { to: "HELD" });
check("send decisions to the Director", r.status === 200, r);
r = await pcc("PUT", `/pcc/tac/${meeting}/decisions`, { itemIds: [item(a)], decision: "CLEARED" });
check("decisions are locked after that", r.status === 409, r);
r = await pcc("POST", `/pcc/tac/${meeting}/stage`, { to: "COMPLETED" });
check("closing needs the Director's date", r.status === 400, r);
r = await pcc("POST", `/pcc/tac/${meeting}/stage`, { to: "COMPLETED", directorOn: day(-5) });
check("the Director's date follows the meeting", r.status === 400, r);
r = await pcc("POST", `/pcc/tac/${meeting}/stage`, { to: "COMPLETED", directorOn: day(0) });
check("close the meeting", r.status === 200, r);
const at = async (proposal) => (await pcc("GET", "/pcc/tracking")).body.rows.find((row) => row.id === proposal.id);
check("approved proposal is approved", (await at(a)).position === "APPROVED", await at(a));
check("refused proposal is not approved", (await at(b)).position === "REJECTED", await at(b));
check("returned proposal is with the centre", (await at(c)).position === "RETURNED", await at(c));
check("deferred proposal is offered again", (await pcc("GET", "/pcc/tac")).body.candidates.find((row) => row.id === d.id)?.deferred === true, d);

const listed = (await pcc("GET", "/pcc/cycles")).body;
const open = listed.cycles.find((row) => row.status === "OPEN");
const home2627 = listed.cycles.find((row) => row.cycle_code === "AWP-2026-27") || open;
if (home2627) {
  const detail = (await pcc("GET", `/pcc/cycles/${home2627.cycle_id}`)).body;
  check("consolidate the submissions", detail.proposals.some((row) => row.id === a.id), detail.proposals.length);
  const reach = { id: Number(listed.workCentres.find((row) => row.coordinator_name).work_centre_id) };
  r = await pcc("POST", `/pcc/cycles/${open.cycle_id}/share`, { workCentreIds: [reach.id] });
  check("share the AWP link", r.body.sent === 1, r);
  r = await pcc("POST", `/pcc/cycles/${open.cycle_id}/remind`, { workCentreIds: [reach.id] });
  check("remind a coordinator", r.body.sent === 1, r);
  r = await pcc("POST", "/pcc/cycles", { title: "Second", cycleCode: "SECOND", fyLabel: "2040-41", openAt: new Date().toISOString(), closeAt: new Date(Date.now() + 1e9).toISOString() });
  check("one cycle is open at a time", r.status === 409, r);
}

for (const format of ["xlsx", "pdf"]) {
  r = await pcc("POST", "/pcc/export", { format, title: "Test", headers: ["A", "B"], rows: [["x & <y>", 1], [null, "z"]] });
  check(`export ${format}`, r.status === 200 && r.body.length > 400, r.status);
}
r = await pcc("GET", "/pcc/audit");
check("the trail holds the meeting", r.body.audit.some((row) => row.action === "close" && row.new_values?.summary === `TAC-${stamp}`), r.body.audit?.[0]);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

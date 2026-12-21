// Shows that the approval matrix routes proposals: a route changed on Master data → Approval route
// (and approved by L-II) is the route the next proposal follows, with the time allowed as its due date.
// It writes records, so use a throwaway database with the demo sign-ins (scripts/master-data-demo-users.sql):
//   BASE=http://localhost:8280 node scripts/approval-route-test.mjs
const BASE = process.env.BASE || "http://localhost:8280";
const PASSWORD = process.env.PASSWORD || "Ipeot@123";
let passed = 0, failed = 0;
const check = (name, ok, seen) => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${JSON.stringify(seen)?.slice(0, 400)}`}`); };

async function signIn(cpf) {
  const res = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpf, password: PASSWORD }) });
  const cookie = res.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
  return async (method, path, body) => {
    const out = await fetch(`${BASE}/api/crud/v1${path}`, { method, headers: { cookie, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const json = await out.json().catch(() => ({}));
    await new Promise((resolve) => setTimeout(resolve, 25)); // the request commits just after it answers
    return { status: out.status, body: json };
  };
}

const pcc = await signIn("100002");
const l2 = await signIn("100023");
const centre = await signIn("100010");
const stamp = Date.now().toString(36).toUpperCase();
const approve = (change) => l2("POST", `/admin/changes/${change.id}/decision`, { decision: "approve" });
const route = async (workflow) => (await pcc("GET", "/admin/matrix")).body.data.filter((row) => row.workflow === workflow && row.active).sort((a, b) => a.stageOrder - b.stageOrder);

// A work centre submits an unscheduled request; it waits at the PCC.
const masters = (await centre("GET", "/wc/masters")).body;
const dept = masters.departments.find((row) => masters.projectTypes.some((t) => t.department_id === row.department_id));
const type = masters.projectTypes.find((t) => t.department_id === dept.department_id);
const submit = async (n) => {
  const r = await centre("POST", "/wc/unscheduled", {
    submit: true, departmentId: dept.department_id, projectTypeId: type.project_type_id, title: `Route test ${stamp} ${n}`,
    backgroundReasons: "Route test.", scopeOfWork: "Route test.", envisagedBenefit: "Route test.", urgencyJustification: "Route test.",
    coordinator: { name: "Route Test", designation: "Coordinator", cpfNo: "100010", mobileNo: "9000000000" },
  });
  return r.body.proposalId;
};
const where = async (id) => (await pcc("GET", `/pcc/proposals/${id}/more`)).body.row;

// 1. Put I/C review before HOD endorsement on the unscheduled route (BRD order), and give HOD endorsement 3 days.
const before = await route("AWP_UNSCHEDULED");
const ids = before.map((row) => row.id);
const hod = before.findIndex((row) => row.stageCode === "HOD_ENDORSE");
const ic = before.findIndex((row) => row.stageCode === "IC_REVIEW");
const swapped = [...ids];
[swapped[hod], swapped[ic]] = [swapped[ic], swapped[hod]];
let r = await pcc("POST", "/admin/routes/AWP_UNSCHEDULED/order", { ids: swapped });
check("a route change waits for L-II", r.status === 202, r);
await approve(r.body.change);
const hodRow = (await route("AWP_UNSCHEDULED")).find((row) => row.stageCode === "HOD_ENDORSE");
r = await pcc("PATCH", `/admin/matrix/${hodRow.id}`, { targetDays: 3 });
if (r.status === 202) await approve(r.body.change);
const after = await route("AWP_UNSCHEDULED");
check("I/C review now comes straight after PCC routing", after[after.findIndex((row) => row.stageCode === "PCC_ROUTE") + 1]?.stageCode === "IC_REVIEW", after.map((row) => row.stageCode));

// 2. The next proposal follows the changed route.
const first = await submit(1);
check("a new request waits at the PCC", (await where(first))?.position === "PCC", await where(first));
r = await pcc("POST", `/pcc/inbox/${first}/forward`, { departmentId: dept.department_id, remarks: "Route test" });
// The departments have an HOD but no I/C, so I/C review is passed over and the HOD receives it.
check("forwarding follows the matrix, passing over I/C review where the department has no I/C", r.status === 200 && r.body.stage === "HOD endorsement" && r.body.skipped?.includes("I/C review"), r);
let row = await where(first);
check("the register shows it with the HOD", row?.position === "HOD", row);
const hours = row?.dueAt ? (new Date(row.dueAt) - new Date(row.arrivedAt)) / 3_600_000 : null;
check("its due date is the 3 days allowed", hours != null && Math.abs(hours - 72) < 0.1, row);

// 3. Marked short-term, it follows the short-term route instead.
const second = await submit(2);
const shortRoute = await route("AWP_SHORT_TERM");
const shortNext = shortRoute.slice(shortRoute.findIndex((row) => row.stageCode === "PCC_ROUTE") + 1).find((row) => row.roleName && row.stageCode !== "IC_REVIEW");
r = await pcc("POST", `/pcc/inbox/${second}/forward`, { departmentId: dept.department_id, remarks: "Route test", shortTerm: true });
check("a short-term request follows the short-term route", r.status === 200 && r.body.stage === shortNext.stageName, [r, shortNext]);
row = await where(second);
check("and is now short-term", row?.categoryCode === "SHORT_TERM", row);

// 4. PCC routing cannot be switched off: every proposal enters there.
const pccStage = after.find((row) => row.stageCode === "PCC_ROUTE");
r = await pcc("PATCH", `/admin/matrix/${pccStage.id}`, { active: false });
check("PCC routing cannot be switched off", r.status === 400 || r.status === 422, r);

// Put the route back.
r = await pcc("POST", "/admin/routes/AWP_UNSCHEDULED/order", { ids });
if (r.status === 202) await approve(r.body.change);
check("the route is back as it was", JSON.stringify((await route("AWP_UNSCHEDULED")).map((row) => row.id)) === JSON.stringify(ids));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

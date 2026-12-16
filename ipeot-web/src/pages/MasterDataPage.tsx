import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../api";
import { isPccCoordinator } from "../access";
import { useSession } from "../auth";
import type { Department, PortalUser, ProjectType, WorkCentre } from "../types";
import { Banner, btn, btnGhost, formatWhen } from "../ui";

type Screen = "home" | "users" | "delegation" | "departments" | "types" | "centres" | "labs" | "templates" | "routes" | "log";
type Role = { code: string; name: string };
type Delegation = { id: number; fromName: string | null; toName: string; role: string; until: string | null; reason: string | null };
type Field = { id: number; name: string; label: string; required: boolean; type: string };
type Stage = { id: number; projectCategory: string; stageName: string; stageOrder: number; assigneeRoleCode: string; active: boolean; targetDays: number | null };
type AuditRow = { id: number; entity: string; action: string; actorName: string | null; createdAt: string };

const CARDS: Array<{ group: string; id: Screen; title: string; use: string }> = [
  { group: "People", id: "users", title: "Users and roles", use: "Who can sign in, and the role they hold" },
  { group: "People", id: "delegation", title: "Delegation", use: "Leave or additional charge" },
  { group: "Catalogues", id: "departments", title: "Departments", use: "Departments, TSG and PCC" },
  { group: "Catalogues", id: "types", title: "Study types", use: "Each study sits under one department" },
  { group: "Catalogues", id: "centres", title: "Work centres", use: "Assets, basins, plants and services" },
  { group: "Catalogues", id: "labs", title: "Laboratories", use: "Labs and the tests they run" },
  { group: "Catalogues", id: "templates", title: "Templates", use: "Proposal form fields kept for this workflow" },
  { group: "Workflow", id: "routes", title: "Approval route", use: "Scheduled, unscheduled and handover" },
  { group: "Workflow", id: "log", title: "Change log", use: "Every edit, in order" },
];

function useReady() {
  const session = useSession();
  const user = session.data?.user;
  const admin = Boolean(user && !user.impersonator && user.roles.some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN"));
  const pcc = isPccCoordinator(user);
  const ready = Boolean((admin && user?.managingInstitute) || pcc);
  const scope = admin ? user?.managingInstitute?.id : user?.instituteId;
  return { user, admin, pcc, ready, scope };
}

export function MasterDataPage() {
  const { user, admin, pcc, ready, scope } = useReady();
  const [screen, setScreen] = useState<Screen>("home");
  const [q, setQ] = useState("");
  const [message, setMessage] = useState("");
  const queryClient = useQueryClient();
  const enabled = ready;
  const users = useQuery({ queryKey: ["md-users", scope], enabled, queryFn: () => api<{ data: PortalUser[] }>("/api/crud/v1/admin/users") });
  const roles = useQuery({ queryKey: ["md-roles", scope], enabled, queryFn: () => api<{ data: Role[] }>("/api/crud/v1/admin/roles") });
  const departments = useQuery({ queryKey: ["md-departments", scope], enabled, queryFn: () => api<{ data: Department[] }>("/api/crud/v1/admin/departments") });
  const types = useQuery({ queryKey: ["md-types", scope], enabled, queryFn: () => api<{ data: ProjectType[] }>("/api/crud/v1/admin/project-types") });
  const centres = useQuery({ queryKey: ["md-centres", scope], enabled, queryFn: () => api<{ data: WorkCentre[] }>("/api/crud/v1/admin/work-centres") });
  const delegations = useQuery({ queryKey: ["md-delegations", scope], enabled, queryFn: () => api<{ data: Delegation[] }>("/api/crud/v1/admin/delegations") });
  const fields = useQuery({ queryKey: ["md-fields", scope], enabled, queryFn: () => api<{ data: Field[] }>("/api/crud/v1/admin/form-fields") });
  const stages = useQuery({ queryKey: ["md-stages", scope], enabled, queryFn: () => api<{ data: Stage[] }>("/api/crud/v1/admin/matrix") });
  const log = useQuery({ queryKey: ["md-log", scope], enabled, queryFn: () => api<{ data: AuditRow[] }>("/api/crud/v1/admin/audit?limit=40") });

  function invalidate() {
    setMessage("");
    return queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("md-") });
  }

  if (!admin && !pcc) return <Banner>Master data is kept by the PCC coordinator.</Banner>;
  if (admin && !user?.managingInstitute) {
    return (
      <div>
        <h1 className="text-[28px] font-bold text-wc-ink">Master data</h1>
        <p className="mt-2 text-sm text-wc-ink2">Choose a workflow first. The catalogues below belong to that workflow.</p>
        <Link to="/admin" className={`${btn} mt-4`}>Choose a workflow</Link>
      </div>
    );
  }

  const term = q.trim().toLowerCase();
  const hit = (value: string) => !term || value.toLowerCase().includes(term);
  const title = CARDS.find((card) => card.id === screen)?.title || "Master data";

  return (
    <div>
      <p className="text-[12px] text-wc-ink3">
        <button type="button" className="font-semibold text-wc-gold" onClick={() => { setScreen("home"); setQ(""); }}>Master data</button>
        {screen === "home" ? null : ` / ${title}`}
      </p>
      {screen === "home" ? (
        <Home
          users={users.data?.data.length || 0}
          departments={departments.data?.data.length || 0}
          types={types.data?.data.length || 0}
          centres={centres.data?.data.length || 0}
          onOpen={(id) => { setScreen(id); setQ(""); setMessage(""); }}
        />
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-[28px] font-bold text-wc-ink">{title}</h1>
              <p className="text-sm text-wc-ink2">{blurb(screen)}</p>
            </div>
            {screen !== "labs" && screen !== "templates" && screen !== "log" && screen !== "routes" ? (
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search this list" className="h-10 w-64 rounded-full border border-[var(--wc-field-line)] bg-white px-4 text-sm" />
            ) : null}
          </div>
          {message ? <Banner>{message}</Banner> : null}
          {screen === "users" ? <Users rows={(users.data?.data || []).filter((row) => hit([row.name, row.cpf, row.place, row.designation, ...row.assignments.map((item) => item.roleName)].join(" ")))} roles={roles.data?.data || []} onDone={invalidate} onError={setMessage} /> : null}
          {screen === "delegation" ? <Delegations rows={(delegations.data?.data || []).filter((row) => hit([row.fromName, row.toName, row.role, row.reason].join(" ")))} people={users.data?.data || []} onDone={invalidate} onError={setMessage} /> : null}
          {screen === "departments" ? <Departments rows={(departments.data?.data || []).filter((row) => hit([row.code, row.name, row.head].join(" ")))} studyTotal={types.data?.data.length || 0} onDone={invalidate} onError={setMessage} /> : null}
          {screen === "types" ? <Types rows={(types.data?.data || []).filter((row) => hit([row.code, row.name, row.departmentCode].join(" ")))} departments={departments.data?.data || []} onDone={invalidate} onError={setMessage} /> : null}
          {screen === "centres" ? <Centres rows={(centres.data?.data || []).filter((row) => hit([row.code, row.name, row.type, row.coordinator, ...(row.installations || []).map((site) => site.name)].join(" ")))} onDone={invalidate} onError={setMessage} /> : null}
          {screen === "labs" ? <Labs /> : null}
          {screen === "templates" ? <Templates rows={fields.data?.data || []} /> : null}
          {screen === "routes" ? <Routes rows={stages.data?.data || []} /> : null}
          {screen === "log" ? <Log rows={log.data?.data || []} /> : null}
        </>
      )}
    </div>
  );
}

function blurb(screen: Screen) {
  if (screen === "users") return "The CPF is the account and cannot be changed. The role decides which screens the person sees.";
  if (screen === "delegation") return "Someone else acts in the role until the end date. The original role stays on the account.";
  if (screen === "departments") return "Each department owns its study types. Withdraw keeps the row and marks it inactive.";
  if (screen === "types") return "Each study stays with its department.";
  if (screen === "centres") return "Installations sit on the work centre they belong to. Work centres are shared by every workflow.";
  if (screen === "routes") return "A proposal already moving keeps the route it started on. The AWP engine still decides the transition.";
  if (screen === "log") return "Every edit is listed here. A line cannot be changed.";
  return "";
}

function Home({ users, departments, types, centres, onOpen }: { users: number; departments: number; types: number; centres: number; onOpen: (id: Screen) => void }) {
  const groups = ["People", "Catalogues", "Workflow"];
  return (
    <>
      <h1 className="mt-2 text-[28px] font-bold text-wc-ink">Master data</h1>
      <p className="text-sm text-wc-ink2">The PCC AWP cell keeps these catalogues. Edit changes an item. Withdraw marks it inactive and writes a line in the change log.</p>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[[users, "Users"], [departments, "Departments"], [types, "Study types"], [centres, "Work centres"]].map(([n, label]) => (
          <div key={String(label)} className="rounded-[14px] border border-[var(--wc-card-line)] bg-white px-4 py-3">
            <b className="text-[22px] text-wc-ink">{n}</b>
            <span className="mt-1 block text-[12px] text-wc-ink2">{label}</span>
          </div>
        ))}
      </div>
      {groups.map((group) => (
        <section key={group} className="mt-6">
          <h2 className="text-[12px] font-bold tracking-[0.14em] text-wc-gold uppercase">{group}</h2>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {CARDS.filter((card) => card.group === group).map((card) => (
              <button key={card.id} type="button" onClick={() => onOpen(card.id)} className="rounded-[14px] border border-[var(--wc-card-line)] bg-white p-4 text-left hover:border-[#e0b000]">
                <strong className="block text-wc-ink">{card.title}</strong>
                <span className="mt-1 block text-sm text-wc-ink2">{card.use}</span>
                <em className="mt-3 block text-sm font-semibold text-[#8a6500] not-italic">Open</em>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Users({ rows, roles, onDone, onError }: { rows: PortalUser[]; roles: Role[]; onDone: () => Promise<unknown>; onError: (value: string) => void }) {
  const [id, setId] = useState<number | null>(rows[0]?.id ?? null);
  const [roleCode, setRoleCode] = useState("");
  const chosen = roleCode || roles[0]?.code || "";
  const selected = rows.find((row) => row.id === id) ?? rows[0];
  const assign = useMutation({
    mutationFn: () => api(`/api/crud/v1/admin/users/${selected.id}/assignments`, {
      method: "POST",
      body: JSON.stringify({ roleCode: chosen, scope: "global", departmentId: null, workCentreId: null }),
    }),
    onSuccess: () => void onDone(),
    onError: (err) => onError(errorText(err)),
  });
  const heads = rows.filter((row) => row.assignments.some((item) => item.roleCode === "DEPT_HOD")).length;
  const coordinators = rows.filter((row) => row.assignments.some((item) => item.roleCode === "WC_COORDINATOR")).length;
  const open = rows.filter((row) => row.assignments.length === 0).length;
  return (
    <>
      <Stats items={[[rows.length, "Accounts"], [heads, "Heads"], [coordinators, "Coordinators"], [open, "No role yet"]]} />
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Register headers={["Officer", "CPF", "Place", "Role"]} empty="No one matches that search.">
          {rows.slice(0, 30).map((row) => (
            <tr key={row.id}>
              <td className="px-3 py-2"><button type="button" className="font-semibold" onClick={() => setId(row.id)}>{row.name}</button>{row.designation ? <span className="block text-[12px] text-wc-ink3">{row.designation}</span> : null}</td>
              <td className="px-3 py-2">{row.cpf}</td>
              <td className="px-3 py-2">{row.place || "—"}</td>
              <td className="px-3 py-2">{row.assignments[0]?.roleName || "No role yet"}</td>
            </tr>
          ))}
        </Register>
        {selected ? (
          <form className="rounded-[14px] border border-[var(--wc-card-line)] bg-white p-4" onSubmit={(e) => { e.preventDefault(); assign.mutate(); }}>
            <h2 className="font-bold">{selected.name}</h2>
            <p className="text-sm text-wc-ink2">{selected.assignments.map((item) => item.roleName).join(", ") || "No role yet"}</p>
            <label className="mt-3 block text-sm">Role
              <select value={chosen} onChange={(e) => setRoleCode(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-2">
                {roles.map((role) => <option key={role.code} value={role.code}>{role.name}</option>)}
              </select>
            </label>
            <button className={`${btn} mt-3`} type="submit" disabled={assign.isPending || !chosen}>Assign role</button>
            <p className="mt-2 text-[12px] text-wc-ink3">A work-centre coordinator is appointed from the admin People page, where the centre is chosen.</p>
          </form>
        ) : null}
      </div>
    </>
  );
}

function Delegations({ rows, people, onDone, onError }: { rows: Delegation[]; people: PortalUser[]; onDone: () => Promise<unknown>; onError: (value: string) => void }) {
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const source = people.find((person) => person.assignments.some((item) => String(item.id) === fromId));
  const grant = useMutation({
    mutationFn: () => api("/api/crud/v1/admin/delegations", { method: "POST", body: JSON.stringify({ fromAssignmentId: Number(fromId), toUserId: Number(toId), until, reason }) }),
    onSuccess: () => { setReason(""); void onDone(); },
    onError: (err) => onError(errorText(err)),
  });
  const holders = people.filter((person) => person.assignments.length > 0);
  return (
    <>
      <form className="mt-4 grid gap-2 rounded-[14px] border border-[var(--wc-card-line)] bg-white p-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); grant.mutate(); }}>
        <label className="text-sm">From
          <select required value={fromId} onChange={(e) => setFromId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-2">
            <option value="">Officer and role</option>
            {holders.flatMap((person) => person.assignments.map((item) => <option key={item.id} value={item.id}>{person.name} · {item.roleName}</option>))}
          </select>
        </label>
        <label className="text-sm">Covered by
          <select required value={toId} onChange={(e) => setToId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-2">
            <option value="">Officer</option>
            {people.filter((person) => person.id !== source?.id).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label className="text-sm">Until
          <input required type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-2" />
        </label>
        <label className="text-sm">Reason
          <input required value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-2" />
        </label>
        <button className={btn} type="submit" disabled={grant.isPending}>Grant</button>
      </form>
      <Register headers={["From", "Covered by", "Role", "Until"]} empty="No delegation matches that search.">
        {rows.map((row) => (
          <tr key={row.id}>
            <td className="px-3 py-2">{row.fromName || "—"}<span className="block text-[12px] text-wc-ink3">{row.reason}</span></td>
            <td className="px-3 py-2">{row.toName}</td>
            <td className="px-3 py-2">{row.role}</td>
            <td className="px-3 py-2">{row.until || "—"}</td>
          </tr>
        ))}
      </Register>
    </>
  );
}

function Departments({ rows, studyTotal, onDone, onError }: { rows: Department[]; studyTotal: number; onDone: () => Promise<unknown>; onError: (value: string) => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const save = useMutation({
    mutationFn: () => api("/api/crud/v1/admin/departments", { method: "POST", body: JSON.stringify({ code, name }) }),
    onSuccess: () => { setCode(""); setName(""); void onDone(); },
    onError: (err) => onError(errorText(err)),
  });
  const withdraw = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/admin/departments/${id}`, { method: "PATCH", body: JSON.stringify({ active: false }) }),
    onSuccess: () => void onDone(),
    onError: (err) => onError(errorText(err)),
  });
  const withStudies = rows.filter((row) => (row.studyCount || 0) > 0).length;
  return (
    <>
      <Stats items={[[rows.length, "Departments"], [withStudies, "With studies"], [rows.length - withStudies, "No studies"], [studyTotal, "Study types"]]} />
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <input required aria-label="Code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code" className="h-10 w-28 rounded-lg border px-3" />
        <input required aria-label="Department name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Department" className="h-10 w-64 rounded-lg border px-3" />
        <button className={btn} type="submit" disabled={save.isPending}>Add department</button>
      </form>
      <Register headers={["Department", "Head", "Studies", ""]} empty="No department matches that search.">
        {rows.map((row) => (
          <tr key={row.id}>
            <td className="px-3 py-2 font-semibold">{row.name}<span className="block text-[12px] font-normal text-wc-ink3">{row.code}{row.active ? "" : " · withdrawn"}</span></td>
            <td className="px-3 py-2">{row.head || "—"}</td>
            <td className="px-3 py-2">{row.studyCount || 0}</td>
            <td className="px-3 py-2 text-right">{row.active ? <button type="button" className={btnGhost} onClick={() => withdraw.mutate(row.id)}>Withdraw</button> : null}</td>
          </tr>
        ))}
      </Register>
    </>
  );
}

function Types({ rows, departments, onDone, onError }: { rows: ProjectType[]; departments: Department[]; onDone: () => Promise<unknown>; onError: (value: string) => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [dept, setDept] = useState("all");
  const shown = dept === "all" ? rows : rows.filter((row) => row.departmentCode === dept);
  const save = useMutation({
    mutationFn: () => api("/api/crud/v1/admin/project-types", { method: "POST", body: JSON.stringify({ code, name, departmentId: Number(departmentId) }) }),
    onSuccess: () => { setCode(""); setName(""); void onDone(); },
    onError: (err) => onError(errorText(err)),
  });
  return (
    <>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <input required aria-label="Code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code" className="h-10 w-28 rounded-lg border px-3" />
        <input required aria-label="Study name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Study" className="h-10 w-56 rounded-lg border px-3" />
        <select required aria-label="Department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="h-10 rounded-lg border px-2">
          <option value="">Department</option>
          {departments.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.code}</option>)}
        </select>
        <button className={btn} type="submit" disabled={save.isPending}>Add study type</button>
      </form>
      <label className="mt-3 block text-sm">Department
        <select value={dept} onChange={(e) => setDept(e.target.value)} className="ml-2 h-10 rounded-lg border px-2">
          <option value="all">All departments</option>
          {departments.map((item) => <option key={item.id} value={item.code}>{item.code} · {item.name}</option>)}
        </select>
      </label>
      <Register headers={["Study", "Department"]} empty="No study matches that search.">
        {shown.slice(0, 40).map((row) => (
          <tr key={row.id}>
            <td className="px-3 py-2 font-semibold">{row.name}<span className="block text-[12px] font-normal text-wc-ink3">{row.code}</span></td>
            <td className="px-3 py-2">{row.departmentCode || "—"}</td>
          </tr>
        ))}
      </Register>
    </>
  );
}

function Centres({ rows, onDone, onError }: { rows: WorkCentre[]; onDone: () => Promise<unknown>; onError: (value: string) => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [siteCode, setSiteCode] = useState("");
  const [siteName, setSiteName] = useState("");
  const [centreId, setCentreId] = useState("");
  const save = useMutation({
    mutationFn: () => api("/api/crud/v1/admin/work-centres", { method: "POST", body: JSON.stringify({ code, name }) }),
    onSuccess: () => { setCode(""); setName(""); void onDone(); },
    onError: (err) => onError(errorText(err)),
  });
  const site = useMutation({
    mutationFn: () => api("/api/crud/v1/admin/installations", { method: "POST", body: JSON.stringify({ workCentreId: Number(centreId), code: siteCode, name: siteName }) }),
    onSuccess: () => { setSiteCode(""); setSiteName(""); void onDone(); },
    onError: (err) => onError(errorText(err)),
  });
  return (
    <>
      <p className="mt-3 text-sm text-wc-ink2">A centre without a coordinator is marked. Adding a centre changes the shared list used by every workflow.</p>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <input required aria-label="Code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code" className="h-10 w-28 rounded-lg border px-3" />
        <input required aria-label="Work centre name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Work centre" className="h-10 w-64 rounded-lg border px-3" />
        <button className={btn} type="submit" disabled={save.isPending}>Add work centre</button>
      </form>
      <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); site.mutate(); }}>
        <select required aria-label="Work centre for the installation" value={centreId} onChange={(e) => setCentreId(e.target.value)} className="h-10 rounded-lg border px-2">
          <option value="">Work centre</option>
          {rows.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.code}</option>)}
        </select>
        <input required aria-label="Installation code" value={siteCode} onChange={(e) => setSiteCode(e.target.value)} placeholder="Installation code" className="h-10 w-40 rounded-lg border px-3" />
        <input required aria-label="Installation name" value={siteName} onChange={(e) => setSiteName(e.target.value)} placeholder="Installation" className="h-10 w-56 rounded-lg border px-3" />
        <button className={btnGhost} type="submit" disabled={site.isPending}>Add installation</button>
      </form>
      <Register headers={["Work centre", "Coordinator", "Type"]} empty="No work centre matches that search.">
        {rows.slice(0, 40).map((row) => (
          <tr key={row.id}>
            <td className="px-3 py-2 font-semibold">{row.name}<span className="block text-[12px] font-normal text-wc-ink3">{(row.installations || []).map((siteRow) => siteRow.name).join(", ") || "No installations"}</span></td>
            <td className="px-3 py-2">{row.coordinator || "No coordinator"}</td>
            <td className="px-3 py-2">{row.type || "—"}{row.coordinator ? "" : ""}</td>
          </tr>
        ))}
      </Register>
    </>
  );
}

function Labs() {
  return (
    <div className="mt-4 rounded-[14px] border border-[#f0d995] bg-[#fff8e4] p-4 text-sm text-wc-ink">
      <b>Not in the database design yet. </b>
      The BRD asks PCC to keep laboratories and test methods. This is the screen they will use once that catalogue exists.
    </div>
  );
}

function Templates({ rows }: { rows: Field[] }) {
  return (
    <>
      <p className="mt-3 text-sm text-wc-ink2">These are the proposal form fields stored for this workflow.</p>
      <Register headers={["Name", "Shown as", "Kind"]} empty="No form fields are stored for this workflow.">
        {rows.map((row) => (
          <tr key={row.id}>
            <td className="px-3 py-2 font-semibold">{row.label || row.name}</td>
            <td className="px-3 py-2">{row.required ? "Required" : "Optional"}</td>
            <td className="px-3 py-2">Form field</td>
          </tr>
        ))}
      </Register>
    </>
  );
}

function Routes({ rows }: { rows: Stage[] }) {
  const [route, setRoute] = useState("scheduled");
  const choices = useMemo(() => Array.from(new Set(rows.map((row) => row.projectCategory))), [rows]);
  const shown = rows.filter((row) => row.projectCategory === route && row.active);
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {(choices.length ? choices : ["scheduled"]).map((id) => (
          <button key={id} type="button" className={route === id ? btn : btnGhost} onClick={() => setRoute(id)}>{id}</button>
        ))}
      </div>
      <Register headers={["Stage", "Who acts", "Days"]} empty="No stage is stored for this route.">
        {shown.map((row) => (
          <tr key={row.id}>
            <td className="px-3 py-2 font-semibold">{row.stageName}<span className="block text-[12px] font-normal text-wc-ink3">Step {row.stageOrder}</span></td>
            <td className="px-3 py-2">{row.assigneeRoleCode || "—"}</td>
            <td className="px-3 py-2">{row.targetDays ?? "—"}</td>
          </tr>
        ))}
      </Register>
    </>
  );
}

function Log({ rows }: { rows: AuditRow[] }) {
  return (
    <Register headers={["Change", "When"]} empty="No change is recorded yet.">
      {rows.map((row) => (
        <tr key={row.id}>
          <td className="px-3 py-2 font-semibold">{row.action} {row.entity}<span className="block text-[12px] font-normal text-wc-ink3">{row.actorName || "System"}</span></td>
          <td className="px-3 py-2">{formatWhen(row.createdAt)}</td>
        </tr>
      ))}
    </Register>
  );
}

function Stats({ items }: { items: Array<[number, string]> }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map(([n, label]) => (
        <div key={label} className="rounded-[14px] border border-[var(--wc-card-line)] bg-white px-4 py-3">
          <span className="text-[12px] text-wc-ink2">{label}</span>
          <b className="mt-1 block text-[20px] text-wc-ink">{n}</b>
        </div>
      ))}
    </div>
  );
}

function Register({ headers, empty, children }: { headers: string[]; empty: string; children: ReactNode }) {
  const list = Array.isArray(children) ? children : [children];
  const filled = list.some(Boolean);
  return (
    <div className="mt-4 overflow-hidden rounded-[14px] border border-[var(--wc-line)] bg-white">
      {filled ? (
        <table className="w-full text-left text-sm">
          <thead className="bg-[#fff6df] text-[12px] tracking-wide text-wc-ink2 uppercase">
            <tr>{headers.map((header) => <th key={header || "action"} className="px-3 py-2 font-semibold">{header}</th>)}</tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      ) : <p className="px-3 py-8 text-center text-sm text-wc-ink3">{empty}</p>}
    </div>
  );
}

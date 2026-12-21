import { useState, type ReactNode } from "react";
import { Link, useLocation, useOutletContext, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowDown, ArrowLeftRight, ArrowUp, BadgeCheck, Building2, CalendarDays, CalendarRange, ChevronRight, Clock, Factory, FileText, FlaskConical,
  Flag, Files, History, Zap, Layers, LayoutGrid, ListChecks, MapPin, Plus, ShieldCheck, Upload, UserRound, Users as UsersIcon, UsersRound,
} from "lucide-react";
import { api, errorText } from "../api";
import { isMasterApprover, isPccCoordinator } from "../access";
import { useSession } from "../auth";
import { useToast } from "../lib/toast";
import type { Department, PortalUser, ProjectType, WorkCentre } from "../types";
import { Banner, formatWhen } from "../ui";
import { Approvals, ChangeDrawer } from "./masters/Approvals";
import { BulkUpload } from "./masters/BulkUpload";
import { EntryForm, GrantDelegation, GrantRole, UserDrawer, durationText, type Entry, type Value } from "./masters/forms";
import { Meter, SearchBox, Sheet, StatTiles, Tabs, Tag, ViewToggle, Who, YesNo, daysLeft, fmtDate, today, useView } from "./masters/parts";
import { SECTIONS, TITLES, screenOf, sectionOf } from "./masters/sections";
import type {
  AuditRow, Catalogues, Category, Change, Committee, Delegation, FormField, Holiday, Lab, LabTest, Lookup, Member,
  RegisterKey, Registers, Role, SaveResult, Screen, Stage, TemplateFile, Year,
} from "./masters/types";

const SUBTITLES: Partial<Record<Screen, string>> = {
  home: "The registers behind every proposal.",
  approvals: "An edit to a department, study type, laboratory, category or template waits here for the I/C PCC. A change to the approval route waits for Head TSG (L-II). Nothing changes until it is approved.",
  users: "Officer details come from SAP by CPF. Set the role, its unit and how long it lasts.",
  delegation: "Another officer acts in the role until the end date.",
  departments: "Each department owns its study types and laboratories.",
  centres: "Each installation belongs to one work centre.",
  labs: "Each laboratory belongs to a department and runs its own tests.",
  categories: "A category decides whether a proposal needs an AWP cycle and who may submit it.",
  types: "Every study belongs to one department.",
  templates: "Standard files with their versions, and the fields of the proposal form.",
  routes: "The stages a proposal passes, who acts and the time allowed.",
  committees: "Members serve between a start and an end date.",
  holidays: "Working-day targets skip these dates.",
  years: "The current year is used in document numbers.",
  lookups: "Values offered in drop-downs.",
  log: "Every change, approval and grant. Entries cannot be edited or deleted.",
};

const SEARCH: Partial<Record<Screen, string>> = {
  users: "Search name, CPF or role", delegation: "Search officer or role", departments: "Search department or head", centres: "Search centre or coordinator",
  labs: "Search laboratory or test", categories: "Search category", types: "Search study or code", templates: "Search templates", holidays: "Search holidays", lookups: "Search codes",
  committees: "Search committee or member", log: "Search the change log",
};
const SIGN_IN = new Set(["login", "logout", "login_failed"]);

const CENTRE_TYPES: Array<[string, string]> = [["ASSET", "Asset"], ["BASIN", "Basin"], ["PLANT", "Plant"], ["SERVICES", "Services"], ["INSTITUTE", "Institute"]];
const MEMBER_ROLES: Array<[string, string]> = [["CHAIR", "Chair"], ["MEMBER", "Member"], ["SECRETARY", "Secretary"]];
const nameIn = (list: Array<[string, string]>, code: string | null | undefined) => list.find(([id]) => id === code)?.[1] || code || "—";
/** Routes for the three project categories come first, in the order the BRD lists them. */
const ROUTE_ORDER = ["AWP_SCHEDULED", "AWP_UNSCHEDULED", "AWP_SHORT_TERM"];
const ROUTE_INFO: Record<string, { label: string; sub: string; icon: ReactNode }> = {
  AWP_SCHEDULED: { label: "Scheduled", sub: "Yearly AWP cycle", icon: <CalendarDays size={15} /> },
  AWP_UNSCHEDULED: { label: "Unscheduled", sub: "Any time of year", icon: <Clock size={15} /> },
  AWP_SHORT_TERM: { label: "Short-term", sub: "Ends at HOD", icon: <Zap size={15} /> },
};
const routeName = (workflow: string) => {
  if (ROUTE_INFO[workflow]) return ROUTE_INFO[workflow].label;
  const text = workflow.replace(/^AWP_/, "").replace(/^WC_/, "Coordinator ").replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

type Panel =
  | { kind: "entry"; entry: Entry }
  | { kind: "bulk"; register: RegisterKey; title: string }
  | { kind: "grant"; officer?: PortalUser; roleCode?: string; centreId?: number }
  | { kind: "delegation" }
  | { kind: "user"; id: number }
  | { kind: "change"; id: number };

/** "Dept-I: Production Engineering" sits beside its code, so the prefix would say the same thing twice. */
const unitName = (name: string) => name.replace(/^(?:Dept-[IVX]+|TSG):\s*/, "");

const ICON = 16;
const SCREEN_ICONS: Record<Screen, ReactNode> = {
  home: <LayoutGrid size={ICON} />, approvals: <BadgeCheck size={ICON} />, users: <UsersIcon size={ICON} />, delegation: <ArrowLeftRight size={ICON} />,
  departments: <Building2 size={ICON} />, centres: <Factory size={ICON} />, labs: <FlaskConical size={ICON} />, categories: <Layers size={ICON} />,
  types: <FileText size={ICON} />, templates: <Files size={ICON} />, routes: <Flag size={ICON} />, committees: <UsersRound size={ICON} />,
  holidays: <CalendarDays size={ICON} />, years: <CalendarRange size={ICON} />, lookups: <ListChecks size={ICON} />, log: <History size={ICON} />,
};
const SECTION_ICONS: Record<string, ReactNode> = {
  home: <LayoutGrid size={ICON} />, approvals: <BadgeCheck size={ICON} />, people: <UsersIcon size={ICON} />, organisation: <Building2 size={ICON} />,
  studies: <FileText size={ICON} />, workflow: <Flag size={ICON} />, log: <History size={ICON} />,
};

export function MasterDataPage() {
  const session = useSession();
  const user = session.data?.user;
  const toast = useToast();
  const queryClient = useQueryClient();
  const admin = Boolean(user && !user.impersonator && user.roles.some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN"));
  const pcc = isPccCoordinator(user);
  const enabled = Boolean((admin && user?.managingInstitute) || pcc || isMasterApprover(user));
  const scope = admin ? user?.managingInstitute?.id : user?.instituteId;

  const [params, setParams] = useSearchParams();
  // The Approvals tab is for those who decide changes: the I/C PCC and Head TSG (L-II).
  const approver = isMasterApprover(user);
  const asked = screenOf(params.toString());
  const screen = asked === "approvals" && !approver ? "home" : asked;
  const section = sectionOf(screen);
  // The PCC sidebar lists the sections. The administrator's does not, so the page does.
  const inPcc = useLocation().pathname.startsWith("/pcc");
  // In the PCC portal the groups and their registers sit in the sidebar, as in the wireframe.
  // The tabs stay for the administrator, a collapsed sidebar and narrow screens.
  const outlet = useOutletContext<{ sideMenu?: boolean } | undefined>();
  const sideMenu = Boolean(inPcc && outlet?.sideMenu);
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("all");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [deptView, setDeptView] = useView("departments", "cards");
  const [labView, setLabView] = useView("labs", "cards");

  const get = <T,>(key: string, path: string) => ({ queryKey: [`md-${key}`, scope], enabled, queryFn: () => api<T>(`/api/crud/v1/admin/${path}`) });
  const registers = useQuery(get<Registers>("registers", "registers"));
  const users = useQuery(get<{ data: PortalUser[] }>("users", "users"));
  const roles = useQuery(get<{ data: Role[] }>("roles", "roles"));
  const departments = useQuery(get<{ data: Department[] }>("departments", "departments"));
  const types = useQuery(get<{ data: ProjectType[] }>("types", "project-types"));
  const centres = useQuery(get<{ data: WorkCentre[] }>("centres", "work-centres"));
  const delegations = useQuery(get<{ data: Delegation[] }>("delegations", "delegations"));
  const fields = useQuery(get<{ data: FormField[] }>("fields", "form-fields"));
  const stages = useQuery(get<{ data: Stage[] }>("stages", "matrix"));
  const log = useQuery(get<{ data: AuditRow[]; total: number }>("log", "audit?limit=200&masters=1"));
  const catalogues = useQuery(get<Catalogues>("catalogues", "catalogues"));
  const changes = useQuery(get<{ data: Change[] }>("changes", "changes"));
  const all = [registers, users, roles, departments, types, centres, delegations, fields, stages, log, catalogues, changes];

  if (!admin && !pcc && !isMasterApprover(user)) return <Banner>Master data is kept by the PCC coordinator.</Banner>;
  if (admin && !user?.managingInstitute) {
    return (
      <div>
        <h1 className="md-title">Master data</h1>
        <p className="md-sub">Choose a workflow first. Each workflow has its own registers.</p>
        <Link to="/admin" className="md-btn primary">Choose a workflow</Link>
      </div>
    );
  }

  const refresh = () => queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("md-") });
  const close = () => setPanel(null);
  function done(change: SaveResult["change"]) {
    close();
    void refresh();
    if (change.status === "PENDING") toast.push("Sent for approval", `${change.approver} has been notified.`, "success");
    else toast.push("Saved", undefined, "success");
  }
  function said(message: string) {
    close();
    void refresh();
    toast.push(message, undefined, "success");
  }
  function go(id: Screen, department = "all", query = "") {
    setParams(id === "home" ? {} : { screen: id });
    setQ(query);
    close();
    setDept(department);
  }

  const term = q.trim().toLowerCase();
  const hit = (...parts: Array<string | number | null | undefined>) => !term || parts.join(" ").toLowerCase().includes(term);
  const canEdit = Boolean(registers.data?.canEdit);
  const info = registers.data?.registers;
  const userRows = users.data?.data || [];
  const deptRows = departments.data?.data || [];
  const typeRows = types.data?.data || [];
  const centreRows = centres.data?.data || [];
  const stageRows = stages.data?.data || [];
  const roleRows = roles.data?.data || [];
  const changeRows = changes.data?.data || [];
  const cat = catalogues.data;
  const logRows = (log.data?.data || []).filter((row) => !SIGN_IN.has(row.action.toLowerCase()));
  function finderHits(): FinderHit[] {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) return [];
    const out: FinderHit[] = [];
    const add = (id: Screen, kind: string, label: string, extra = "") => {
      if (out.length >= 8 || !`${label} ${extra}`.toLowerCase().includes(needle)) return;
      out.push({ screen: id, kind, label, query: label });
    };
    for (const row of userRows) add("users", "User", row.name, `${row.cpf} ${row.designation || ""}`);
    for (const row of deptRows) add("departments", "Department", unitName(row.name), row.code);
    for (const row of centreRows) add("centres", "Work centre", row.name, `${row.code} ${row.coordinator || ""}`);
    for (const row of typeRows) add("types", "Study type", row.name, row.code);
    for (const row of cat?.labs || []) add("labs", "Laboratory", row.name, `${row.code} ${row.departmentName}`);
    for (const row of cat?.tests || []) add("labs", "Test", row.name, row.code);
    for (const row of cat?.categories || []) add("categories", "Category", row.name, row.code);
    return out;
  }
  const pendingRows = changeRows.filter((row) => row.status === "PENDING");
  const waiting = new Map<string, number>();
  for (const row of pendingRows) for (const item of row.items) if (item.entityId) waiting.set(`${row.register}:${item.entityId}`, row.id);

  const deptOptions = deptRows.filter((row) => row.active).map((row): [string, string] => [row.code, `${row.code} · ${unitName(row.name)}`]);
  const roleOptions = roleRows.map((row): [string, string] => [row.code, row.name]);

  const open = (entry: Entry) => setPanel({ kind: "entry", entry });
  const ctx: Ctx = {
    canEdit,
    open,
    grant: (start) => setPanel({ kind: "grant", ...start }),
    /** A row with a request waiting shows that instead of an edit button. */
    action: (register, id, edit) => {
      const request = waiting.get(`${register}:${id}`);
      if (request) return <button type="button" className="md-wait" onClick={(event) => { event.stopPropagation(); setPanel({ kind: "change", id: request }); }}>Awaiting approval</button>;
      return canEdit ? <button type="button" className="md-text" onClick={(event) => { event.stopPropagation(); edit(); }}>Edit</button> : null;
    },
  };

  const add: Partial<Record<Screen, { label: string; run: () => void }>> = {
    users: { label: "Grant a role", run: () => setPanel({ kind: "grant" }) },
    delegation: { label: "Add delegation", run: () => setPanel({ kind: "delegation" }) },
    departments: { label: "Add department", run: () => open(departmentEntry()) },
    types: { label: "Add study type", run: () => open(typeEntry(deptOptions, undefined, dept === "all" ? undefined : dept)) },
    centres: { label: "Add work centre", run: () => open(centreEntry()) },
    labs: { label: "Add laboratory", run: () => open(labEntry(deptOptions)) },
    categories: { label: "Add category", run: () => open(categoryEntry(roleOptions)) },
    templates: { label: "Add template", run: () => open(fileEntry()) },
    committees: { label: "Add committee", run: () => open(committeeEntry()) },
    holidays: { label: "Add holiday", run: () => open(holidayEntry()) },
    years: { label: "Add financial year", run: () => open({ register: "years", title: "Add financial year", values: { name: "" }, fields: [{ key: "name", label: "Financial year", required: true, hint: "For example 2028-29. It runs from 1 April to 31 March." }] }) },
    lookups: { label: "Add code", run: () => open(lookupEntry(cat?.lookups || [])) },
  };
  const bulk: Partial<Record<Screen, RegisterKey>> = { departments: "departments", types: "types", centres: "centres", labs: "labs", categories: "categories", holidays: "holidays", lookups: "lookups" };
  const bulkKey = bulk[screen];
  const openBulk = (register: RegisterKey, what: string) => setPanel({ kind: "bulk", register, title: `Upload ${what}` });

  const counts: Partial<Record<Screen, number>> = {
    approvals: pendingRows.length, users: userRows.length, delegation: delegations.data?.data.length, departments: deptRows.length, centres: centreRows.length, labs: cat?.labs.length,
    categories: cat?.categories.length, types: typeRows.length, templates: cat?.files.length, committees: cat?.committees.length, holidays: cat?.holidays.length, years: cat?.years.length, lookups: cat?.lookups.length,
  };
  const failed = all.find((query) => query.isError);
  const loading = all.some((query) => query.isLoading);
  const current = panel?.kind === "change" ? changeRows.find((row) => row.id === panel.id) : null;
  const person = panel?.kind === "user" ? userRows.find((row) => row.id === panel.id) : null;

  return (
    <div className="md-app">
        <header className="md-head">
          <div>
            {inPcc ? <p className="md-crumb"><Link to="/pcc">Dashboard</Link><i>›</i>{screen === "home" ? <b>Master data</b> : <><button type="button" className="md-text" onClick={() => go("home")}>Master data</button><i>›</i><b>{TITLES[screen]}</b></>}</p> : null}
            <h1>{TITLES[screen]}</h1>
            <p>{SUBTITLES[screen] || "Changes that wait for a decision, and those already decided."}</p>
          </div>
          <div className="md-tools">
            {screen === "home" ? <Finder value={q} onChange={setQ} hits={finderHits()} onPick={(hit) => go(hit.screen, "all", hit.query)} /> : SEARCH[screen] ? <SearchBox value={q} onChange={setQ} label={SEARCH[screen]!} /> : null}
            {canEdit && add[screen] ? <button type="button" className="md-btn primary" onClick={add[screen]!.run}><Plus size={15} aria-hidden="true" /> {add[screen]!.label}</button> : null}
          </div>
        </header>
        <div className={sideMenu ? "md-tabs-fallback" : undefined}>
        <Tabs
          look="seg" label="Master data" value={section.id} onChange={(id) => go(SECTIONS.find((item) => item.id === id)!.screens[0])}
          items={SECTIONS.filter((item) => item.id !== "approvals" || approver).map((item) => ({
            id: item.id, label: item.label, sub: item.sub, icon: SECTION_ICONS[item.id],
            count: item.id === "approvals" ? pendingRows.length || undefined : item.screens.length > 1 ? item.screens.length : undefined,
            title: item.screens.length > 1 ? item.screens.map((id) => TITLES[id]).join(", ") : undefined,
          }))}
        />
        </div>
        {section.screens.length > 1 || screen === "departments" || screen === "labs" || (canEdit && bulkKey) ? (
          <div className="md-viewbar">
            {section.screens.length > 1 ? <div className={sideMenu ? "md-tabs-fallback" : undefined}><Tabs look="toggle" label={section.label} value={screen} onChange={(id) => go(id as Screen)} items={section.screens.map((id) => ({ id, label: TITLES[id], count: counts[id], icon: SCREEN_ICONS[id] }))} /></div> : null}
            <div className="md-tools">
              {screen === "departments" ? <ViewToggle view={deptView} onChange={setDeptView} /> : screen === "labs" ? <ViewToggle view={labView} onChange={setLabView} /> : null}
              {canEdit && bulkKey && info?.[bulkKey].bulk ? <button type="button" className="md-btn" onClick={() => openBulk(bulkKey, TITLES[screen].toLowerCase())}><Upload size={14} aria-hidden="true" /> Bulk upload</button> : null}
            </div>
          </div>
        ) : null}
        {failed ? <Banner>{errorText(failed.error)}</Banner> : null}
        {loading ? <p className="md-empty" role="status">Loading…</p> : failed ? null : (
          <>
            {screen === "home" ? (
              <Home
                tiles={[
                  { label: "Users", value: userRows.length, note: `${userRows.filter((row) => !row.assignments.length).length} without a role`, icon: <UsersIcon size={17} />, onClick: () => go("users") },
                  { label: "Departments", value: deptRows.filter((row) => row.active).length, note: `${cat?.labs.length ?? 0} laboratories`, icon: <Building2 size={17} />, onClick: () => go("departments") },
                  { label: "Study types", value: typeRows.filter((row) => row.active).length, note: `${cat?.categories.length ?? 0} categories`, icon: <FileText size={17} />, onClick: () => go("types") },
                  { label: "Work centres", value: centreRows.filter((row) => row.active).length, note: `${centreRows.reduce((sum, row) => sum + (row.installations?.length || 0), 0)} installations`, icon: <Factory size={17} />, onClick: () => go("centres") },
                ]}
                attention={[
                  [changeRows.filter((row) => row.canDecide).length, "change for you to approve", "changes for you to approve", "approvals", "gold"],
                  ...(approver ? [[changeRows.filter((row) => row.mine && row.status === "PENDING").length, "of your changes awaits approval", "of your changes await approval", "approvals", "gold"] as Attention] : []),
                  [userRows.filter((row) => row.active && !row.assignments.length).length, "user has no role yet", "users have no role yet", "users", "red"],
                  [centreRows.filter((row) => row.active && !row.coordinator).length, "work centre has no coordinator", "work centres have no coordinator", "centres", "red"],
                  [deptRows.filter((row) => row.active && !row.head).length, "department has no head", "departments have no head", "departments", "red"],
                  [(cat?.files || []).filter((row) => row.active && !row.documentId).length, "template has no file", "templates have no file", "templates", "red"],
                  ...(cat?.holidays.some((row) => row.date >= today()) ? [] : [[0, "No holidays are listed for the coming months", "", "holidays", "gold"] as Attention]),
                ]}
                studies={deptRows.filter((row) => row.active && (row.studyCount || 0) > 0).map((row) => ({ code: row.code, name: unitName(row.name), n: row.studyCount || 0 })).sort((a, b) => b.n - a.n)}
                roles={Object.entries(userRows.flatMap((row) => row.assignments.map((item) => item.roleName)).reduce<Record<string, number>>((acc, name) => ({ ...acc, [name]: (acc[name] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 7)}
                recent={logRows.slice(0, 5)}
                shortcuts={[
                  ...(canEdit ? [{ label: "Add work centre", icon: <Plus size={14} />, run: () => open(centreEntry()) }, { label: "Add study type", icon: <Plus size={14} />, run: () => open(typeEntry(deptOptions)) }, { label: "Grant a role", icon: <UserRound size={14} />, run: () => setPanel({ kind: "grant" }) }] : []),
                  { label: "Review approval route", icon: <Flag size={14} />, run: () => go("routes") },
                  { label: "Template versions", icon: <Files size={14} />, run: () => go("templates") },
                  { label: "Change log", icon: <History size={14} />, run: () => go("log") },
                ]}
                onOpen={go}
              />
            ) : null}
            {screen === "approvals" ? <Approvals rows={changeRows} onOpen={(id) => setPanel({ kind: "change", id })} /> : null}
            {screen === "users" ? <Users rows={userRows.filter((row) => hit(row.name, row.cpf, row.place, row.designation, ...row.assignments.map((item) => item.roleName)))} onOpen={(id) => setPanel({ kind: "user", id })} onGrant={canEdit ? (officer) => setPanel({ kind: "grant", officer }) : undefined} /> : null}
            {screen === "delegation" ? <Delegations rows={(delegations.data?.data || []).filter((row) => hit(row.fromName, row.toName, row.role, row.reason))} canEdit={canEdit} onDone={said} /> : null}
            {screen === "departments" ? <Departments ctx={ctx} view={deptView} rows={deptRows.filter((row) => hit(row.code, row.name, row.head, row.section))} onStudies={(code) => go("types", code)} onLabs={(code) => go("labs", code)} /> : null}
            {screen === "centres" ? <Centres ctx={ctx} rows={centreRows.filter((row) => hit(row.code, row.name, row.type, row.coordinator, ...(row.installations || []).map((site) => site.name)))} onBulk={() => openBulk("installations", "installations")} /> : null}
            {screen === "labs" ? <Labs ctx={ctx} view={labView} dept={dept} onAllDepts={() => setDept("all")} labs={cat?.labs || []} tests={cat?.tests || []} hit={hit} departments={deptOptions} types={typeRows} onBulk={() => openBulk("tests", "tests")} /> : null}
            {screen === "categories" ? <Categories ctx={ctx} rows={(cat?.categories || []).filter((row) => hit(row.code, row.name))} roles={roleOptions} /> : null}
            {screen === "types" ? <Types ctx={ctx} rows={typeRows.filter((row) => hit(row.code, row.name, row.departmentCode))} departments={deptRows} options={deptOptions} dept={dept} onDept={setDept} /> : null}
            {screen === "templates" ? <Templates ctx={ctx} files={(cat?.files || []).filter((row) => hit(row.code, row.name, row.fileName))} fields={(fields.data?.data || []).filter((row) => hit(row.label, row.page))} /> : null}
            {screen === "routes" ? <Routes ctx={ctx} rows={stageRows} roles={roleOptions} approver={info?.stages.approver || null} busyRoutes={new Set(pendingRows.filter((row) => row.action === "reorder").map((row) => stageRows.find((stage) => stage.id === row.items[0]?.entityId)?.workflow || ""))} onDone={done} /> : null}
            {screen === "committees" ? <Committees ctx={ctx} rows={(cat?.committees || []).filter((row) => hit(row.code, row.name) || (cat?.members || []).some((item) => item.committee === row.code && hit(item.person)))} members={(cat?.members || []).filter((row) => hit(row.person, row.committee, row.role))} onBulk={() => openBulk("members", "committee members")} /> : null}
            {screen === "holidays" ? (
              <Sheet title="Holidays" file="holidays" unit={["holiday", "holidays"]} rows={(cat?.holidays || []).filter((row) => hit(row.name, fmtDate(row.date)))} empty="No holidays yet. Upload the list for the year, or add them one at a time." columns={[
                { head: "Date", value: (row: Holiday) => row.date, cell: (row) => fmtDate(row.date), className: "mono" },
                { head: "Day", cell: (row) => new Date(`${row.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" }) },
                { head: "Holiday", value: (row) => row.name, className: "name" },
                { head: "", className: "act", cell: (row) => ctx.action("holidays", row.id, () => open(holidayEntry(row))) },
              ]} />
            ) : null}
            {screen === "years" ? (
              <Sheet title="Financial years" file="financial-years" unit={["year", "years"]} rows={cat?.years || []} empty="No financial years yet." tools={pcc ? <Link className="md-btn sm" to="/pcc/cycles">Open or close the AWP window</Link> : null} columns={[
                { head: "Financial year", value: (row: Year) => row.name, cell: (row) => <span className="md-code">{row.name}</span> },
                { head: "Starts", value: (row) => row.start, cell: (row) => fmtDate(row.start), className: "mono" },
                { head: "Ends", value: (row) => row.end, cell: (row) => fmtDate(row.end), className: "mono" },
                { head: "Status", value: (row) => row.status, cell: (row) => <Tag tone={row.status === "Current" ? "green" : "line"}>{row.status}</Tag> },
                { head: "AWP window", value: (row) => row.window, cell: (row) => <Tag tone={row.window === "Open" ? "green" : "line"}>{row.window}</Tag> },
              ]} />
            ) : null}
            {screen === "lookups" ? (
              <Sheet title="Code lists" file="code-lists" unit={["value", "values"]} rows={(cat?.lookups || []).filter((row) => hit(row.group, row.code, row.name))} empty="No code lists yet." rowClass={(row) => (row.active ? "" : "off")} columns={[
                { head: "Code list", value: (row: Lookup) => row.group, cell: (row) => <Tag>{row.group}</Tag> },
                { head: "Code", value: (row) => row.code, className: "mono" },
                { head: "Label", value: (row) => row.name, className: "name" },
                { head: "Order", value: (row) => row.order, className: "mono" },
                { head: "", className: "act", cell: (row) => (row.shared ? <Tag>Shared default</Tag> : ctx.action("lookups", row.id, () => open(lookupEntry(cat?.lookups || [], row)))) },
              ]} />
            ) : null}
            {screen === "log" ? (
              <Sheet title="Changes" file="change-log" unit={["entry", "entries"]} rows={logRows.filter((row) => hit(logText(row), row.actorName, actionName(row.action)))} empty="No change matches that search." tools={(log.data?.total || 0) > 200 ? <small>Latest 200 of {log.data?.total}</small> : null} columns={[
                { head: "When", value: (row: AuditRow) => row.createdAt, cell: (row) => formatWhen(row.createdAt), className: "mono" },
                { head: "Officer", value: (row) => row.actorName || "System", cell: (row) => <Who name={row.actorName || "System"} /> },
                { head: "Action", value: (row) => actionName(row.action), cell: (row) => <Tag tone={row.action === "approve" ? "green" : row.action === "reject" || row.action === "delete" ? "red" : "line"}>{actionName(row.action)}</Tag> },
                { head: "Change", value: logText, className: "name" },
                { head: "Remarks", value: (row) => row.payload?.remarks || "" },
              ]} />
            ) : null}
          </>
        )}
        {panel?.kind === "entry" ? <EntryForm key={`${panel.entry.register}-${panel.entry.id ?? "new"}`} entry={panel.entry} approver={info?.[panel.entry.register].approver || null} onDone={done} onClose={close} /> : null}
        {panel?.kind === "bulk" && info ? <BulkUpload register={panel.register} info={info[panel.register]} title={panel.title} onClose={close} onDone={(change) => done(change)} /> : null}
        {panel?.kind === "grant" ? <GrantRole roles={roleRows} departments={deptRows} centres={centreRows} start={panel} onDone={done} onClose={close} /> : null}
        {panel?.kind === "delegation" ? <GrantDelegation onDone={done} onClose={close} /> : null}
        {person ? <UserDrawer user={person} roles={roleRows} canEdit={canEdit} onGrant={() => setPanel({ kind: "grant", officer: person })} onDone={done} onClose={close} /> : null}
        {current ? <ChangeDrawer change={current} onDone={said} onClose={close} /> : null}
    </div>
  );
}

type Ctx = {
  canEdit: boolean;
  open: (entry: Entry) => void;
  grant: (start: { roleCode?: string; centreId?: number }) => void;
  action: (register: RegisterKey, id: number, edit: () => void) => ReactNode;
};

// Entries: what each form asks for ---------------------------------------------

const start = (row: object | undefined, keys: string[], blank: Record<string, Value> = {}) =>
  Object.fromEntries(keys.map((key) => [key, (row ? ((row as Record<string, Value>)[key] ?? null) : (blank[key] ?? null)) as Value]));

function departmentEntry(row?: Department): Entry {
  return {
    register: "departments", id: row?.id, title: row ? `Edit ${row.code}` : "Add department", withdraw: row ? { active: row.active } : undefined,
    values: start(row, ["code", "name", "section", "headCpf"]),
    fields: [
      { key: "code", label: "Code", required: true, fixed: true },
      { key: "name", label: "Department", required: true },
      { key: "section", label: "Sections" },
      { key: "headCpf", label: "Head of department", kind: "officer", start: row?.head && row.headCpf ? { name: row.head, cpf: row.headCpf } : null },
    ],
  };
}

function typeEntry(departments: Array<[string, string]>, row?: ProjectType, department?: string): Entry {
  return {
    register: "types", id: row?.id, title: row ? `Edit ${row.code}` : "Add study type", withdraw: row ? { active: row.active } : undefined,
    values: start(row, ["departmentCode", "code", "name"], { departmentCode: department || null }),
    fields: [
      { key: "departmentCode", label: "Department", kind: "select", options: departments, required: true, fixed: true },
      { key: "code", label: "Code", required: true, fixed: true },
      { key: "name", label: "Study", required: true },
    ],
  };
}

function centreEntry(row?: WorkCentre): Entry {
  return {
    register: "centres", id: row?.id, title: row ? `Edit ${row.name}` : "Add work centre", withdraw: row ? { active: row.active } : undefined,
    values: start(row, ["code", "name", "type"], { type: "ASSET" }),
    fields: [{ key: "code", label: "Code", required: true, fixed: true }, { key: "name", label: "Work centre", required: true }, { key: "type", label: "Type", kind: "select", options: CENTRE_TYPES, required: true }],
  };
}

function installationEntry(centre: WorkCentre, row?: { id: number; code: string; name: string; kind: string | null }): Entry {
  return {
    register: "installations", id: row?.id, title: row ? `Edit ${row.name}` : `Add installation to ${centre.name}`, withdraw: row ? { active: true } : undefined,
    values: { centreCode: centre.code, ...start(row, ["code", "name", "kind"]) },
    fields: [{ key: "code", label: "Code", required: true, fixed: true }, { key: "name", label: "Installation", required: true }, { key: "kind", label: "Kind", hint: "Platform, plant, field or line" }],
  };
}

function labEntry(departments: Array<[string, string]>, row?: Lab): Entry {
  return {
    register: "labs", id: row?.id, title: row ? `Edit ${row.name}` : "Add laboratory", withdraw: row ? { active: row.active } : undefined,
    values: start(row, ["code", "name", "departmentCode", "inchargeCpf"]),
    fields: [
      { key: "code", label: "Code", required: true, fixed: true },
      { key: "name", label: "Laboratory", required: true },
      { key: "departmentCode", label: "Department", kind: "select", options: departments, required: true },
      { key: "inchargeCpf", label: "In-charge", kind: "officer", start: row?.incharge && row.inchargeCpf ? { name: row.incharge, cpf: row.inchargeCpf } : null },
    ],
  };
}

function testEntry(labs: Lab[], types: ProjectType[], lab?: string, row?: LabTest): Entry {
  return {
    register: "tests", id: row?.id, title: row ? `Edit ${row.code}` : "Add test", withdraw: row ? { active: row.active } : undefined,
    values: start(row, ["labCode", "code", "name", "standard", "studyCode"], { labCode: lab || null }),
    fields: [
      { key: "labCode", label: "Laboratory", kind: "select", options: labs.filter((item) => item.active).map((item) => [item.code, item.name]), required: true },
      { key: "code", label: "Code", required: true, fixed: true },
      { key: "name", label: "Test", required: true },
      { key: "standard", label: "Method or standard" },
      { key: "studyCode", label: "Study type", kind: "select", options: types.filter((item) => item.active).map((item) => [item.code, `${item.code} · ${item.name}`]) },
    ],
  };
}

function categoryEntry(roles: Array<[string, string]>, row?: Category): Entry {
  return {
    register: "categories", id: row?.id, title: row ? `Edit ${row.name}` : "Add category", withdraw: row ? { active: row.active } : undefined,
    note: row ? undefined : "A new category also needs an approval route before proposals can use it.",
    values: { ...start(row, ["code", "name", "needsCycle", "selectable"], { needsCycle: false, selectable: true }), submitters: [...(row?.submitterRoles || [])].sort() },
    fields: [
      { key: "code", label: "Code", required: true, fixed: true },
      { key: "name", label: "Category", required: true },
      { key: "needsCycle", label: "Needs AWP cycle", kind: "bool", required: true },
      { key: "selectable", label: "Chosen at submission", kind: "bool", required: true },
      { key: "submitters", label: "Who may submit", kind: "many", options: roles.filter(([code]) => ["WC_COORDINATOR", "WC_L2", "L3_PROPOSER"].includes(code) || row?.submitterRoles.includes(code)) },
    ],
  };
}

function fileEntry(row?: TemplateFile): Entry {
  return {
    register: "files", id: row?.id, title: row ? `Edit ${row.name}` : "Add template", withdraw: row ? { active: row.active } : undefined,
    values: start(row, ["code", "name", "documentId"]),
    fields: [
      { key: "code", label: "Code", required: true, fixed: true },
      { key: "name", label: "Template", required: true },
      { key: "documentId", label: row?.documentId ? "New version" : "File", kind: "file", hint: row?.fileName ? `Version ${row.version} now: ${row.fileName}` : "Word, Excel, PowerPoint or PDF" },
    ],
  };
}

function fieldEntry(row: FormField): Entry {
  return {
    register: "fields", id: row.id, title: `Edit ${row.label}`,
    values: { name: row.label, required: row.required, placeholder: row.placeholder },
    fields: [{ key: "name", label: "Label", required: true }, { key: "required", label: "Required", kind: "bool", required: true }, { key: "placeholder", label: "Hint" }],
  };
}

function stageEntry(workflow: string, next: number, roles: Array<[string, string]>, row?: Stage): Entry {
  return {
    register: "stages", id: row?.id, title: row ? `Edit ${row.stageName}` : `Add stage to ${routeName(workflow).toLowerCase()}`, withdraw: row ? { active: row.active } : undefined,
    values: row
      ? { workflow, code: row.stageCode, name: row.stageName, roleCode: row.assigneeRoleCode || null, hours: row.hours, remindHours: row.remindHours, escalateRole: row.escalateRole }
      : { workflow, code: "", name: "", order: next, roleCode: null, hours: null, remindHours: null, escalateRole: null },
    fields: [
      { key: "code", label: "Code", required: true, fixed: true },
      { key: "name", label: "Stage", required: true },
      { key: "roleCode", label: "Who acts", kind: "select", options: roles },
      { key: "hours", label: "Time allowed", kind: "hours" },
      { key: "remindHours", label: "Reminder before the target", kind: "hours" },
      { key: "escalateRole", label: "Escalates to", kind: "select", options: roles },
    ],
  };
}

function committeeEntry(row?: Committee): Entry {
  return {
    register: "committees", id: row?.id, title: row ? `Edit ${row.code}` : "Add committee", withdraw: row ? { active: row.active } : undefined,
    values: start(row, ["code", "name"]),
    fields: [{ key: "code", label: "Code", required: true, fixed: true }, { key: "name", label: "Committee", required: true }],
  };
}

function memberEntry(committees: Committee[], row?: Member): Entry {
  return {
    register: "members", id: row?.id, title: row ? `Edit ${row.person}` : "Add member",
    values: row ? { committeeCode: row.committee, cpf: row.cpf, role: row.role, starts: row.starts, ends: row.ends } : { committeeCode: committees.length === 1 ? committees[0].code : null, cpf: null, role: "MEMBER", starts: today(), ends: null },
    fields: [
      { key: "committeeCode", label: "Committee", kind: "select", options: committees.map((item) => [item.code, item.name]), required: true, fixed: true },
      ...(row ? [] : [{ key: "cpf", label: "Officer", kind: "officer" as const, required: true }]),
      { key: "role", label: "Member role", kind: "select", options: MEMBER_ROLES, required: true },
      { key: "starts", label: "Valid from", kind: "date", required: true },
      { key: "ends", label: "Valid till", kind: "date" },
    ],
  };
}

function holidayEntry(row?: Holiday): Entry {
  return { register: "holidays", id: row?.id, title: row ? "Edit holiday" : "Add holiday", remove: Boolean(row), values: start(row, ["date", "name"]), fields: [{ key: "date", label: "Date", kind: "date", required: true, fixed: true }, { key: "name", label: "Holiday", required: true }] };
}

function lookupEntry(rows: Lookup[], row?: Lookup): Entry {
  return {
    register: "lookups", id: row?.id, title: row ? `Edit ${row.code}` : "Add code", withdraw: row ? { active: row.active } : undefined,
    values: start(row, ["group", "code", "name", "order"], { order: 1 }),
    fields: [
      { key: "group", label: "Code list", required: true, fixed: true, list: [...new Set(rows.map((item) => item.group))], hint: row ? undefined : "Pick an existing list or type a new one, such as REJECTION_REASON" },
      { key: "code", label: "Code", required: true, fixed: true },
      { key: "name", label: "Label", required: true },
      { key: "order", label: "Order", kind: "number" },
    ],
  };
}

// Screens ----------------------------------------------------------------------

type FinderHit = { screen: Screen; kind: string; label: string; query: string };

function Finder({ value, onChange, hits, onPick }: { value: string; onChange: (value: string) => void; hits: FinderHit[]; onPick: (hit: FinderHit) => void }) {
  const [open, setOpen] = useState(false);
  const ready = value.trim().length >= 2;
  return (
    <div className="md-find" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false); }}>
      <SearchBox value={value} onChange={(next) => { onChange(next); setOpen(true); }} label="Search master data: users, work centres, studies, labs…" />
      {open && ready ? (
        <div className="md-hits" role="listbox">
          {hits.length ? hits.map((hit) => (
            <button key={`${hit.screen}-${hit.kind}-${hit.label}`} type="button" role="option" onMouseDown={(event) => event.preventDefault()} onClick={() => { onPick(hit); setOpen(false); }}>
              <Tag>{hit.kind}</Tag><span>{hit.label}</span><small>Open</small>
            </button>
          )) : <p>No master data matches “{value.trim()}”.</p>}
        </div>
      ) : null}
    </div>
  );
}

type Attention = [number, string, string, Screen, "red" | "gold"];

function Home({ tiles, attention, studies, roles, recent, shortcuts, onOpen }: {
  tiles: Parameters<typeof StatTiles>[0]["items"]; attention: Attention[]; studies: Array<{ code: string; name: string; n: number }>; roles: Array<[string, number]>;
  recent: AuditRow[]; shortcuts: Array<{ label: string; icon: ReactNode; run: () => void }>; onOpen: (id: Screen, department?: string) => void;
}) {
  const needs = attention.filter(([count, , many]) => count > 0 || !many);
  const most = Math.max(1, ...studies.map((row) => row.n));
  const mostRole = Math.max(1, ...roles.map(([, n]) => n));
  return (
    <>
      <StatTiles items={tiles} />
      <div className="md-home">
        <section className="md-card">
          <header><h2>Needs attention{needs.length ? <span className="md-pill">{needs.length}</span> : null}</h2></header>
          {needs.length ? needs.map(([count, single, many, id, tone]) => (
            <button key={single} type="button" className="md-row" onClick={() => onOpen(id)}>
              <span className={`md-ico ${tone === "gold" ? "gold" : ""}`} aria-hidden="true">{tone === "gold" ? <Clock size={16} /> : id === "centres" ? <MapPin size={16} /> : <AlertTriangle size={16} />}</span>
              <span>{count ? `${count} ` : ""}{count > 1 ? many : single}</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          )) : <p className="md-row static"><span className="md-ico green" aria-hidden="true"><ShieldCheck size={16} /></span>Every register is complete.</p>}
        </section>
        <section className="md-card">
          <header><h2>Recent changes</h2><button type="button" className="md-text" onClick={() => onOpen("log")}>View all</button></header>
          {recent.length ? recent.map((row) => <div key={row.id} className="md-row static"><div><b className="md-link">{logText(row)}</b><small>{formatWhen(row.createdAt)} · {row.actorName || "System"} · {actionName(row.action)}</small></div></div>) : <p className="md-row static">No changes yet.</p>}
        </section>
        <section className="md-card">
          <header><h2>Study types by department</h2><button type="button" className="md-text" onClick={() => onOpen("types")}>Open study types</button></header>
          {studies.length ? (
            <ul className="md-bars">
              {studies.map((row) => (
                <li key={row.code} title={`${row.code} · ${row.name}: ${row.n}`}>
                  <span><b>{row.code}</b>{row.name}</span>
                  <i aria-hidden="true"><i style={{ width: `${Math.max(3, (row.n / most) * 100)}%` }} /></i>
                  <em>{row.n}</em>
                </li>
              ))}
            </ul>
          ) : <p className="md-empty">No study types yet.</p>}
        </section>
        <section className="md-card">
          <header><h2>Officers by role</h2><button type="button" className="md-text" onClick={() => onOpen("users")}>Open users</button></header>
          {roles.length ? (
            <ul className="md-bars">
              {roles.map(([name, n]) => (
                <li key={name} title={`${name}: ${n}`}>
                  <span>{name}</span>
                  <i aria-hidden="true"><i style={{ width: `${Math.max(3, (n / mostRole) * 100)}%`, background: "#8d5b00" }} /></i>
                  <em>{n}</em>
                </li>
              ))}
            </ul>
          ) : <p className="md-empty">No roles granted yet.</p>}
        </section>
      </div>
      <section className="md-card" style={{ marginTop: 18 }}>
        <header><h2>Shortcuts</h2><span className="md-quiet">Common jobs for the PCC cell</span></header>
        <div className="md-shortcuts">{shortcuts.map((item) => <button key={item.label} type="button" className="md-btn" onClick={item.run}>{item.icon}{item.label}</button>)}</div>
      </section>
    </>
  );
}

function Users({ rows, onOpen, onGrant }: { rows: PortalUser[]; onOpen: (id: number) => void; onGrant?: (user: PortalUser) => void }) {
  const [role, setRole] = useState("all");
  const names = [...new Set(rows.flatMap((row) => row.assignments.map((item) => item.roleName)))].sort();
  const shown = role === "all" ? rows : role === "none" ? rows.filter((row) => !row.assignments.length) : rows.filter((row) => row.assignments.some((item) => item.roleName === role));
  const waiting = rows.filter((row) => row.active && !row.assignments.length);
  return (
    <>
      {waiting.length ? (
        <div className="md-banner warn">
          <i aria-hidden="true"><AlertTriangle size={17} /></i>
          <div><b>{waiting.length === 1 ? "1 user is awaiting a role" : `${waiting.length} users are awaiting a role`}</b>{waiting.slice(0, 3).map((row) => `${row.name} · CPF ${row.cpf}`).join("; ")}{waiting.length > 3 ? " …" : ""}</div>
          {onGrant && waiting.length === 1 ? <button type="button" className="md-btn sm primary" onClick={() => onGrant(waiting[0])}>Assign role</button> : <button type="button" className="md-btn sm" onClick={() => setRole("none")}>Show them</button>}
        </div>
      ) : null}
      <Sheet
        title="Users" file="users" unit={["user", "users"]} rows={shown} empty="No users match." rowClass={(row) => (row.active ? "" : "off")}
        tools={<select className="md-select" aria-label="Role" value={role} onChange={(event) => setRole(event.target.value)}><option value="all">All roles</option><option value="none">No role yet</option>{names.map((name) => <option key={name}>{name}</option>)}</select>}
        columns={[
          { head: "Name · CPF", value: (row) => row.name, cell: (row) => <Who name={row.name} sub={`CPF ${row.cpf}`} /> },
          { head: "Designation / place", value: (row) => [row.designation, row.place].filter(Boolean).join(" · "), cell: (row) => <><span className="name">{row.designation || "—"}</span>{row.place ? <span className="sub">{row.place}</span> : null}</> },
          { head: "Role", value: (row) => row.assignments.map((item) => `${item.roleName}${item.unit ? ` (${item.unit})` : ""}`).join("; "), cell: (row) => (row.assignments.length ? row.assignments.map((item) => <Tag key={item.id} tone="line">{item.roleName}{item.unit ? ` · ${item.unit}` : ""}</Tag>) : <Tag tone="red">No role yet</Tag>) },
          { head: "Status", value: (row) => (row.active ? "Active" : "Inactive"), cell: (row) => <Tag tone={row.active ? "green" : "line"}>{row.active ? "Active" : "Inactive"}</Tag> },
          { head: "", className: "act", cell: (row) => <button type="button" className="md-btn sm" aria-label={`Open ${row.name}`} onClick={() => onOpen(row.id)}>Open</button> },
        ]}
      />
    </>
  );
}

function Delegations({ rows, canEdit, onDone }: { rows: Delegation[]; canEdit: boolean; onDone: (message: string) => void }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<number | null>(null);
  const end = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/admin/delegations/${id}`, { method: "DELETE" }),
    onSuccess: () => onDone("Delegation ended."),
    onError: (err) => toast.push("Could not end the delegation", errorText(err), "critical"),
  });
  const left = (row: Delegation) => (row.until ? daysLeft(row.until) : null);
  return (
    <Sheet
      title="Delegations" file="delegations" unit={["delegation", "delegations"]} rows={rows} empty="No role is delegated at present." rowClass={(row) => ((left(row) ?? 0) < 0 ? "off" : "")}
      columns={[
        { head: "From", value: (row) => row.fromName, cell: (row) => <Who name={row.fromName || "—"} sub={row.fromCpf ? `CPF ${row.fromCpf}` : null} /> },
        { head: "Covered by", value: (row) => row.toName, cell: (row) => <Who name={row.toName} sub={`CPF ${row.toCpf}`} /> },
        { head: "Role", value: (row) => row.role, cell: (row) => <Tag>{row.role}</Tag> },
        { head: "Until", value: (row) => row.until, cell: (row) => { const days = left(row); return <span className="md-until"><b>{fmtDate(row.until)}</b>{days == null ? null : <small>{days < 0 ? "Ended" : days === 0 ? "Last day" : `${days} day${days === 1 ? "" : "s"} left`}</small>}</span>; } },
        { head: "Reason", value: (row) => row.reason, cell: (row) => <span className="md-reason">{row.reason || "—"}</span> },
        { head: "", className: "act", cell: (row) => (!canEdit || (left(row) ?? 0) < 0 ? null : confirm === row.id ? <span className="md-bar"><button type="button" className="md-btn sm danger" disabled={end.isPending} onClick={() => end.mutate(row.id)}>End it</button><button type="button" className="md-btn sm" onClick={() => setConfirm(null)}>Keep</button></span> : <button type="button" className="md-btn sm" onClick={() => setConfirm(row.id)}>End now</button>) },
      ]}
    />
  );
}

function Departments({ ctx, rows, view, onStudies, onLabs }: { ctx: Ctx; rows: Department[]; view: "cards" | "table"; onStudies: (code: string) => void; onLabs: (code: string) => void }) {
  const studies = (row: Department) => `${row.studyCount || 0} ${row.studyCount === 1 ? "study" : "studies"}`;
  const labs = (row: Department) => (row.labCount ? <button type="button" className="md-text" onClick={() => onLabs(row.code)}>{row.labCount} {row.labCount === 1 ? "laboratory" : "laboratories"}</button> : <span className="md-muted">None</span>);
  const most = Math.max(1, ...rows.map((row) => row.studyCount || 0));
  return (
    <>
      {view === "cards" ? (
        rows.length ? (
          <div className="md-cards">
            {rows.map((row) => (
              <article key={row.id} className={`md-tile ${row.active ? "" : "off"}`}>
                <div className="md-tile-top"><span className="md-ico" aria-hidden="true"><Building2 size={18} /></span><span className="md-bar"><span className="md-code">{row.code}</span>{row.active ? null : <Tag>Withdrawn</Tag>}{ctx.action("departments", row.id, () => ctx.open(departmentEntry(row)))}</span></div>
                <h3>{unitName(row.name)}</h3>
                {row.section ? <p>{row.section}</p> : null}
                <footer>
                  {row.head ? <Who name={row.head} sub="Head of department" /> : <span className="md-tag red">No head set</span>}
                  <Meter value={row.studyCount || 0} max={most}><button type="button" className="md-text" onClick={() => onStudies(row.code)}>{studies(row)}</button></Meter>
                </footer>
                <div className="md-tile-meta"><span><FlaskConical size={13} aria-hidden="true" /> Laboratories</span>{labs(row)}</div>
              </article>
            ))}
          </div>
        ) : <p className="md-empty">No department matches that search.</p>
      ) : (
        <Sheet title="Departments" file="departments" unit={["department", "departments"]} rows={rows} empty="No department matches that search." rowClass={(row) => (row.active ? "" : "off")} columns={[
          { head: "Code", value: (row) => row.code, cell: (row) => <span className="md-code">{row.code}</span> },
          { head: "Department", value: (row) => row.name, cell: (row) => <><span className="name">{unitName(row.name)}</span>{row.section ? <span className="sub">{row.section}</span> : null}</> },
          { head: "Head", value: (row) => row.head || "", cell: (row) => (row.head ? <Who name={row.head} /> : <Tag tone="red">No head set</Tag>) },
          { head: "Studies", value: (row) => row.studyCount || 0, cell: (row) => <Meter value={row.studyCount || 0} max={most}><button type="button" className="md-text" onClick={() => onStudies(row.code)}>{studies(row)}</button></Meter> },
          { head: "Laboratories", value: (row) => row.labCount || 0, cell: labs },
          { head: "", className: "act", cell: (row) => ctx.action("departments", row.id, () => ctx.open(departmentEntry(row))) },
        ]} />
      )}
    </>
  );
}

function Centres({ ctx, rows, onBulk }: { ctx: Ctx; rows: WorkCentre[]; onBulk: () => void }) {
  const [type, setType] = useState("all");
  const shown = type === "all" ? rows : type === "none" ? rows.filter((row) => row.active && !row.coordinator) : rows.filter((row) => row.type === type);
  const missing = rows.filter((row) => row.active && !row.coordinator).length;
  return (
    <>
      <Sheet
        key={type} title="Work centres" file="work-centres" unit={["work centre", "work centres"]} rows={shown} empty="No work centre matches that search." rowClass={(row) => (row.active ? "" : "off")}
        tools={<>
          <select className="md-select" aria-label="Type" value={type} onChange={(event) => setType(event.target.value)}><option value="all">All types</option>{CENTRE_TYPES.filter(([id]) => rows.some((row) => row.type === id)).map(([id, label]) => <option key={id} value={id}>{label}</option>)}{missing ? <option value="none">No coordinator ({missing})</option> : null}</select>
          {ctx.canEdit ? <button type="button" className="md-btn sm" onClick={onBulk}><Upload size={14} aria-hidden="true" /> Upload installations</button> : null}
        </>}
        columns={[
          { head: "Code", value: (row) => row.code, cell: (row) => <span className="md-code">{row.code}</span> },
          { head: "Work centre", value: (row) => row.name, className: "name" },
          { head: "Type", value: (row) => nameIn(CENTRE_TYPES, row.type) },
          { head: "Coordinator", value: (row) => row.coordinator || "", cell: (row) => (row.coordinator ? <Who name={row.coordinator} /> : ctx.canEdit && row.active ? <button type="button" className="md-text" onClick={() => ctx.grant({ roleCode: "WC_COORDINATOR", centreId: row.id })}>Set coordinator</button> : <Tag>None</Tag>) },
          { head: "Installations", value: (row) => (row.installations || []).map((site) => site.name).join("; "), cell: (row) => <span className="md-sites">{(row.installations || []).map((site) => (ctx.canEdit ? <button key={site.id} type="button" title="Edit installation" onClick={() => ctx.open(installationEntry(row, site))}>{site.name}</button> : <Tag key={site.id}>{site.name}</Tag>))}{ctx.canEdit && row.active ? <button type="button" className="add" aria-label={`Add installation to ${row.name}`} onClick={() => ctx.open(installationEntry(row))}>+ Add</button> : row.installations?.length ? null : "—"}</span> },
          { head: "", className: "act", cell: (row) => ctx.action("centres", row.id, () => ctx.open(centreEntry(row))) },
        ]}
      />
    </>
  );
}

function Labs({ ctx, view, dept, onAllDepts, labs, tests, hit, departments, types, onBulk }: {
  ctx: Ctx; view: "cards" | "table"; dept: string; onAllDepts: () => void; labs: Lab[]; tests: LabTest[]; hit: (...parts: Array<string | null>) => boolean; departments: Array<[string, string]>; types: ProjectType[]; onBulk: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const of = (lab: Lab) => tests.filter((test) => test.labCode === lab.code);
  const shown = labs.filter((lab) => (dept === "all" || lab.departmentCode === dept) && hit(lab.code, lab.name, lab.departmentCode, lab.incharge, ...of(lab).flatMap((test) => [test.code, test.name, test.standard])));
  const lab = shown.find((item) => item.code === picked) || null;
  const codes = new Set((lab ? [lab] : shown).map((item) => item.code));
  const testRows = tests.filter((test) => codes.has(test.labCode));
  return (
    <>
      {dept !== "all" ? (
        <p className="md-filter-note">Laboratories of <b>{departments.find(([code]) => code === dept)?.[1] || dept}</b><button type="button" className="md-text" onClick={onAllDepts}>Show all departments</button></p>
      ) : null}
      {view === "cards" ? (
        shown.length ? (
          <div className="md-cards">
            {shown.map((row) => (
              <article key={row.id} className={`md-tile ${row.active ? "" : "off"} ${lab?.id === row.id ? "picked" : ""}`}>
                <div className="md-tile-top"><span className="md-ico" aria-hidden="true"><FlaskConical size={18} /></span><span className="md-bar"><span className="md-code" title={row.departmentName}>{row.departmentCode}</span>{row.active ? null : <Tag>Withdrawn</Tag>}{ctx.action("labs", row.id, () => ctx.open(labEntry(departments, row)))}</span></div>
                <h3>{row.name}</h3>
                <p>{row.code}</p>
                <footer>{row.incharge ? <Who name={row.incharge} sub="In-charge" /> : <span className="md-tag red">No in-charge set</span>}</footer>
                <div className="md-tile-meta"><span><ListChecks size={13} aria-hidden="true" /> Tests and methods</span><button type="button" className="md-text" aria-pressed={lab?.id === row.id} onClick={() => setPicked(lab?.id === row.id ? null : row.code)}>{lab?.id === row.id ? "Show all tests" : <b>{of(row).length}</b>}</button></div>
              </article>
            ))}
          </div>
        ) : <p className="md-empty">No laboratory matches that search.</p>
      ) : (
        <Sheet title="Laboratories" file="laboratories" unit={["laboratory", "laboratories"]} rows={shown} empty="No laboratory matches that search." rowClass={(row) => (row.active ? "" : "off")} columns={[
          { head: "Code", value: (row) => row.code, cell: (row) => <span className="md-code">{row.code}</span> },
          { head: "Laboratory", value: (row) => row.name, className: "name" },
          { head: "Department", value: (row) => row.departmentCode, className: "mono" },
          { head: "In-charge", value: (row) => row.incharge || "", cell: (row) => (row.incharge ? <Who name={row.incharge} sub={row.inchargeDesignation} /> : <Tag tone="red">Not set</Tag>) },
          { head: "Tests", value: (row) => of(row).length, className: "mono" },
          { head: "", className: "act", cell: (row) => ctx.action("labs", row.id, () => ctx.open(labEntry(departments, row))) },
        ]} />
      )}
      <Sheet
        key={lab?.code || "all"} title={lab ? `Tests in ${lab.name}` : "Tests and methods"} file="tests" unit={["test", "tests"]} rows={testRows} rowClass={(row) => (row.active ? "" : "off")}
        empty="No tests yet. Add them one at a time, or upload the list."
        tools={ctx.canEdit ? <><button type="button" className="md-btn sm" onClick={onBulk}><Upload size={14} aria-hidden="true" /> Upload tests</button><button type="button" className="md-btn sm primary" onClick={() => ctx.open(testEntry(labs, types, lab?.code))}><Plus size={14} aria-hidden="true" /> Add test</button></> : null}
        columns={[
          { head: "Code", value: (row) => row.code, cell: (row) => <span className="md-code">{row.code}</span> },
          { head: "Test", value: (row) => row.name, className: "name" },
          { head: "Method or standard", value: (row) => row.standard || "" },
          { head: "Study type", value: (row) => (row.studyCode ? `${row.studyCode} ${row.studyName}` : "") },
          ...(lab ? [] : [{ head: "Laboratory", value: (row: LabTest) => labs.find((item) => item.code === row.labCode)?.name || row.labCode }]),
          { head: "", className: "act", cell: (row) => ctx.action("tests", row.id, () => ctx.open(testEntry(labs, types, undefined, row))) },
        ]}
      />
    </>
  );
}

function Categories({ ctx, rows, roles }: { ctx: Ctx; rows: Category[]; roles: Array<[string, string]> }) {
  return (
      <Sheet title="Categories" file="categories" unit={["category", "categories"]} rows={rows} empty="No categories yet." rowClass={(row) => (row.active ? "" : "off")} columns={[
        { head: "Code", value: (row) => row.code, cell: (row) => <span className="md-code">{row.code}</span> },
        { head: "Category", value: (row) => row.name, className: "name" },
        { head: "Needs AWP cycle", value: (row) => (row.needsCycle ? "Yes" : "No"), cell: (row) => <YesNo value={row.needsCycle} /> },
        { head: "Chosen at submission", value: (row) => (row.selectable ? "Yes" : "No"), cell: (row) => <YesNo value={row.selectable} /> },
        { head: "Who may submit", value: (row) => row.submitters || "No one directly" },
        { head: "", className: "act", cell: (row) => ctx.action("categories", row.id, () => ctx.open(categoryEntry(roles, row))) },
      ]} />
  );
}

function Types({ ctx, rows, departments, options, dept, onDept }: { ctx: Ctx; rows: ProjectType[]; departments: Department[]; options: Array<[string, string]>; dept: string; onDept: (value: string) => void }) {
  const shown = dept === "all" ? rows : rows.filter((row) => row.departmentCode === dept);
  const names = new Map(departments.map((item) => [item.code, `${item.code} · ${unitName(item.name)}`]));
  const owners = departments.filter((item) => (item.active && rows.some((row) => row.departmentCode === item.code)) || item.code === dept);
  return (
    <>
      <Tabs
        look="seg" label="Department" value={dept} onChange={onDept}
        items={[{ id: "all", label: "All", icon: <Layers size={15} />, count: rows.length }, ...owners.map((item) => ({ id: item.code, label: item.code, sub: unitName(item.name).length > 16 ? `${unitName(item.name).slice(0, 15)}…` : unitName(item.name), title: unitName(item.name), count: rows.filter((row) => row.departmentCode === item.code).length }))]}
      />
      <Sheet key={dept} title={dept === "all" ? "Study types" : names.get(dept)} file="study-types" unit={["study", "studies"]} rows={shown} empty="No study matches that search." rowClass={(row) => (row.active ? "" : "off")}
        columns={[
        { head: "Code", value: (row) => row.code, cell: (row) => <span className="md-code">{row.code}</span> },
        { head: "Study", value: (row) => row.name, className: "name" },
        { head: "Department", value: (row: ProjectType) => names.get(row.departmentCode || "") || row.departmentCode || "—", cell: (row) => <Tag tone="line">{names.get(row.departmentCode || "") || row.departmentCode || "—"}</Tag> },
        { head: "", className: "act", cell: (row) => ctx.action("types", row.id, () => ctx.open(typeEntry(options, row))) },
      ]} />
    </>
  );
}

function Templates({ ctx, files, fields }: { ctx: Ctx; files: TemplateFile[]; fields: FormField[] }) {
  const link = (id: number) => `/api/crud/v1/wc/files/${id}`;
  return (
    <>
      <Sheet title="Standard files" file="templates" unit={["template", "templates"]} rows={files} empty="No template matches that search." rowClass={(row) => (row.active ? "" : "off")} columns={[
        { head: "Code", value: (row) => row.code, cell: (row) => <span className="md-code">{row.code}</span> },
        { head: "Template", value: (row) => row.name, className: "name" },
        { head: "File", value: (row) => row.fileName || "", cell: (row) => (row.documentId ? <a className="md-text" href={link(row.documentId)}>{row.fileName}</a> : <span className="md-quiet">No file yet</span>) },
        { head: "Version", value: (row) => row.version || "", className: "mono" },
        { head: "Earlier versions", cell: (row) => (row.versions.length > 1 ? row.versions.slice(1).map((old) => <span key={old.version} className="md-line"><a className="md-text" href={link(old.documentId)}>Version {old.version}</a> {fmtDate(old.approvedAt)}</span>) : "—") },
        { head: "", className: "act", cell: (row) => ctx.action("files", row.id, () => ctx.open(fileEntry(row))) },
      ]} />
      <Sheet title="Proposal form" file="proposal-form" unit={["field", "fields"]} rows={fields} empty="No field matches that search." sortable={false} columns={[
        { head: "Field", value: (row) => row.label, cell: (row) => <><span className="name">{row.label}</span>{row.placeholder ? <span className="sub">{row.placeholder}</span> : null}</> },
        { head: "Page", value: (row) => row.page },
        { head: "Required", value: (row) => (row.required ? "Yes" : "No"), cell: (row) => <YesNo value={row.required} /> },
        { head: "Shown on", value: (row) => (row.appliesTo.includes("SCHEDULED") ? "Every proposal" : "Unscheduled and short-term") },
        { head: "", className: "act", cell: (row) => ctx.action("fields", row.id, () => ctx.open(fieldEntry(row))) },
      ]} />
    </>
  );
}

function Routes({ ctx, rows, roles, approver, busyRoutes, onDone }: { ctx: Ctx; rows: Stage[]; roles: Array<[string, string]>; approver: string | null; busyRoutes: Set<string>; onDone: (change: SaveResult["change"]) => void }) {
  const toast = useToast();
  // Only the routes of the three project categories are shown (the wireframe has no coordinator handover route).
  const names = [...new Set(rows.map((row) => row.workflow))].filter((id) => ROUTE_ORDER.includes(id)).sort((a, b) => (ROUTE_ORDER.indexOf(a) + 1 || 99) - (ROUTE_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const [route, setRoute] = useState(names[0] || "");
  const [order, setOrder] = useState<number[] | null>(null);
  const stored = rows.filter((row) => row.workflow === route).sort((a, b) => a.stageOrder - b.stageOrder);
  const shown = order ? order.map((id) => stored.find((row) => row.id === id)!).filter(Boolean) : stored;
  const moved = Boolean(order && order.some((id, index) => id !== stored[index]?.id));
  const save = useMutation({
    mutationFn: () => api<SaveResult>(`/api/crud/v1/admin/routes/${route}/order`, { method: "POST", body: JSON.stringify({ ids: order }) }),
    onSuccess: ({ change }) => { setOrder(null); onDone(change); },
    onError: (err) => toast.push("Could not save the order", errorText(err), "critical"),
  });
  function move(index: number, step: 1 | -1) {
    const ids = shown.map((row) => row.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    setOrder(ids);
  }
  if (!names.length) return <p className="md-empty">No approval route is stored.</p>;
  const locked = busyRoutes.has(route);
  return (
    <>
      <Tabs
        look="seg" label="Route" value={route} onChange={(id) => { setRoute(id); setOrder(null); }}
        items={[
          ...names.map((id) => ({ id, label: routeName(id), icon: ROUTE_INFO[id]?.icon || <ArrowLeftRight size={15} />, sub: ROUTE_INFO[id]?.sub || "Between coordinators", count: rows.filter((row) => row.workflow === id && row.active).length })),
          { id: COMPARE, label: "Compare all", icon: <LayoutGrid size={15} />, sub: "Side by side" },
        ]}
      />
      {route === COMPARE ? <CompareRoutes rows={rows} names={names.filter((id) => ROUTE_INFO[id])} /> : null}
      {route === COMPARE ? null : <>
      <ol className="md-flow">{shown.filter((row) => row.active).map((row, index) => <li key={row.id}><i aria-hidden="true">{index + 1}</i><b>{row.stageName}</b>{row.roleName ? <small>{row.roleName}</small> : null}{row.hours ? <em>{durationText(row.hours)}</em> : null}</li>)}</ol>
      {moved ? <div className="md-notice"><span>The order has changed on this screen only.{approver ? ` ${approver} approves it before it takes effect.` : ""}</span><span className="md-bar"><button type="button" className="md-btn sm" onClick={() => setOrder(null)}>Undo</button><button type="button" className="md-btn sm primary" disabled={save.isPending} onClick={() => save.mutate()}>{approver ? "Send for approval" : "Save order"}</button></span></div> : null}
      {locked ? <div className="md-notice"><span>A new order for this route is waiting for approval.</span></div> : null}
      <Sheet
        key={route} title="Stages" file={`route-${route}`} unit={["stage", "stages"]} rows={shown} empty="No stages yet." sortable={false} numbered={false} rowClass={(row) => (row.active ? "" : "off")}
        tools={ctx.canEdit ? <button type="button" className="md-btn sm primary" onClick={() => ctx.open(stageEntry(route, stored.length + 1, roles))}><Plus size={14} aria-hidden="true" /> Add stage</button> : null}
        columns={[
          { head: "Order", className: "mono", value: (row) => shown.indexOf(row) + 1, cell: (row) => { const index = shown.indexOf(row); return <span className="md-order">{index + 1}{ctx.canEdit && !locked ? <><button type="button" aria-label={`Move ${row.stageName} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={13} /></button><button type="button" aria-label={`Move ${row.stageName} down`} disabled={index === shown.length - 1} onClick={() => move(index, 1)}><ArrowDown size={13} /></button></> : null}</span>; } },
          { head: "Stage", value: (row) => row.stageName, className: "name" },
          { head: "Who acts", value: (row) => row.roleName || "—" },
          { head: "Time allowed", value: (row) => durationText(row.hours) || "Not set", cell: (row) => (row.hours ? <Tag tone="line">{durationText(row.hours)}</Tag> : <span className="md-quiet">Not set</span>) },
          { head: "Reminder", value: (row) => (row.remindHours ? `${durationText(row.remindHours)} before` : "—"), cell: (row) => (row.remindHours ? <Tag tone="line">{durationText(row.remindHours)} before</Tag> : "—") },
          { head: "Escalates to", value: (row) => row.escalateName || "—", cell: (row) => (row.escalateName ? <Tag tone="line">{row.escalateName}</Tag> : "—") },
          { head: "", className: "act", cell: (row) => ctx.action("stages", row.id, () => ctx.open(stageEntry(route, 0, roles, row))) },
        ]}
      />
      </>}
    </>
  );
}

const COMPARE = "__compare";

/** Every category route side by side: who acts at each stage and the time allowed. */
function CompareRoutes({ rows, names }: { rows: Stage[]; names: string[] }) {
  const codes: string[] = [];
  for (const id of names) for (const row of rows.filter((item) => item.workflow === id && item.active).sort((a, b) => a.stageOrder - b.stageOrder)) if (!codes.includes(row.stageCode)) codes.push(row.stageCode);
  const at = (id: string, code: string) => rows.find((row) => row.workflow === id && row.stageCode === code && row.active);
  return (
    <section className="md-sheet">
      <header><h2>Approval routes compared<span className="md-pill">{names.length} routes</span></h2></header>
      <div className="md-scroll">
        <table>
          <thead><tr><th>Stage</th>{names.map((id) => <th key={id}>{routeName(id)}</th>)}</tr></thead>
          <tbody>
            {codes.map((code) => (
              <tr key={code}>
                <td className="name">{names.map((id) => at(id, code)?.stageName).find(Boolean)}</td>
                {names.map((id) => {
                  const stage = at(id, code);
                  return <td key={id}>{stage ? <><span className="name">{stage.roleName || "—"}</span><span className="sub">{stage.hours ? durationText(stage.hours) : "Time not set"}</span></> : <span className="md-quiet">Not in this route</span>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Committees({ ctx, rows, members, onBulk }: { ctx: Ctx; rows: Committee[]; members: Member[]; onBulk: () => void }) {
  const state = (row: Member) => (row.starts > today() ? "Upcoming" : row.ends && row.ends < today() ? "Ended" : "Active");
  return (
    <>
      <div className="md-cards">
        {rows.map((row) => (
          <article key={row.id} className={`md-tile ${row.active ? "" : "off"}`}>
            <div className="md-tile-top"><span className="md-code">{row.code}</span>{ctx.action("committees", row.id, () => ctx.open(committeeEntry(row)))}</div>
            <h3>{row.name}</h3>
            <footer><span>{row.members} {row.members === 1 ? "member" : "members"}</span></footer>
          </article>
        ))}
      </div>
      <Sheet
        title="Members" file="committee-members" unit={["member", "members"]} rows={members} empty="No members yet."
        tools={ctx.canEdit ? <><button type="button" className="md-btn sm" onClick={onBulk}><Upload size={14} aria-hidden="true" /> Upload members</button><button type="button" className="md-btn sm primary" onClick={() => ctx.open(memberEntry(rows))}><Plus size={14} aria-hidden="true" /> Add member</button></> : null}
        columns={[
          { head: "Member", value: (row) => row.person, cell: (row) => <Who name={row.person} sub={`CPF ${row.cpf}`} /> },
          { head: "Committee", value: (row) => row.committee, cell: (row) => <span className="md-code">{row.committee}</span> },
          { head: "Role", value: (row) => nameIn(MEMBER_ROLES, row.role) },
          { head: "Valid from", value: (row) => row.starts, cell: (row) => fmtDate(row.starts), className: "mono" },
          { head: "Valid till", value: (row) => row.ends, cell: (row) => fmtDate(row.ends), className: "mono" },
          { head: "Status", value: state, cell: (row) => <Tag tone={state(row) === "Active" ? "green" : "line"}>{state(row)}</Tag> },
          { head: "", className: "act", cell: (row) => ctx.action("members", row.id, () => ctx.open(memberEntry(rows, row))) },
        ]}
      />
    </>
  );
}

const ACTIONS: Record<string, string> = {
  create: "Added", update: "Edited", bulk: "File upload", reorder: "Reordered", request: "Requested", approve: "Approved", reject: "Not approved", withdraw_request: "Request withdrawn",
  assign: "Role granted", revoke: "Role removed", delegate: "Delegated", end_delegation: "Delegation ended", delete: "Deleted",
};
function actionName(action: string) {
  return ACTIONS[action.toLowerCase()] || action.replace(/_/g, " ").toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase());
}
function logText(row: AuditRow) {
  return row.payload?.summary || [row.entity?.replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase()), row.payload?.name].filter(Boolean).join(": ") || "—";
}

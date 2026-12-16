import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, errorText } from "../../api";
import { cx } from "../../lib/format";
import { useSession } from "../../auth";
import { Card, Stepper, Tabs } from "../wc/wcui";
import { Hero, RowLink, Table, day, stageStep, STAGE_STEPS, waitingWith } from "./chrome";
import { CoordinatorHome, WcHome } from "./homes";
import { ActionBar, ChangeRequestForm, DecisionPanel, FormRenderer, type AllowedAction, type CatalogueField } from "./widgets";

const API = "/api/crud/v1";

type Initiative = {
  proposal_id: number;
  proposal_no: string | null;
  acknowledgement_no?: string | null;
  status: string;
  stage_code: string | null;
  title: string | null;
  department_id?: number | null;
  vertical?: string | null;
  category_name?: string | null;
  planned_end?: string | null;
  priority?: string | null;
  open_reviews?: string | null;
  return_remarks?: string | null;
  entered_stage_at?: string | null;
  prior_decision?: string | null;
};

function useList() {
  return useQuery({
    queryKey: ["dnt-initiatives"],
    queryFn: () => api<{ initiatives: Initiative[] }>(`${API}/dnt/initiatives`),
  });
}

function List({ title, stages, empty }: { title: string; stages?: string[]; empty: string }) {
  const query = useList();
  const rows = (query.data?.initiatives || []).filter((row) => !stages || stages.includes(row.stage_code || ""));
  return (
    <section className="grid gap-4">
      <h1 className="text-2xl font-bold text-wc-ink">{title}</h1>
      {query.isLoading ? <p className="text-sm text-wc-ink2">Loading…</p> : null}
      {!rows.length && !query.isLoading ? <p className="text-sm text-wc-ink2">{empty}</p> : null}
      {rows.length ? (
        <Card>
          <Table headers={["DI number", "Initiative", "Vertical", "Stage", "With", "Planned end"]}>
            {rows.map((row) => (
              <RowLink key={row.proposal_id} id={row.proposal_id} cells={[row.proposal_no || "No number yet", row.title, row.vertical || "Not assigned", row.stage_code, waitingWith(row.stage_code, row.status), day(row.planned_end)]} />
            ))}
          </Table>
        </Card>
      ) : null}
    </section>
  );
}

export function RegisterPage() {
  const queryClient = useQueryClient();
  const catalogue = useQuery({ queryKey: ["dnt-catalogue"], queryFn: () => api<{ categories: { category_code: string; category_name: string }[]; fields: CatalogueField[] }>(`${API}/dnt/catalogue`) });
  const [category, setCategory] = useState("NEW_APPLICATION");
  const [values, setValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const created = await api<{ proposalId: number }>(`${API}/dnt/initiatives`, {
        method: "POST",
        body: JSON.stringify({ categoryCode: category, title: values.title || "Untitled", priority: values.priority || null, implementationMode: values.implementation_mode || null, idempotencyKey: crypto.randomUUID() }),
      });
      await api(`${API}/dnt/initiatives/${created.proposalId}`, {
        method: "PUT",
        body: JSON.stringify({
          ...values,
          businessOwner: values.business_owner ? { name: values.business_owner } : undefined,
          projectOwner: values.project_owner ? { name: values.project_owner } : undefined,
        }),
      });
      return created.proposalId;
    },
    onSuccess: async (id) => {
      setMessage(`Draft ${id} is saved. Submit it from the initiative page.`);
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiatives"] });
    },
    onError: (err) => setMessage(errorText(err)),
  });
  return (
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">Register initiative</h1>
      <p className="mt-1 text-sm text-wc-ink2">Draft · no number yet. A DI number and an acknowledgement are issued only when you submit.</p>
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div>
      <label className="grid max-w-md gap-1 text-sm font-semibold text-wc-ink">Category
        <select aria-label="Category" className="h-10 rounded-lg border border-wc-line px-2" value={category} onChange={(event) => setCategory(event.target.value)}>
          {(catalogue.data?.categories || []).map((item) => <option key={item.category_code} value={item.category_code}>{item.category_name}</option>)}
        </select>
      </label>
      <div className="mt-4">
        <FormRenderer fields={catalogue.data?.fields || []} values={values} onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))} />
      </div>
      </div>
      <Card title="Submission">
        <ul className="grid gap-1 text-sm">
          {(catalogue.data?.fields || []).filter((field) => field.required).map((field) => (
            <li key={field.field_key} className={values[field.field_key]?.trim() ? "text-[#2f7d32]" : "text-wc-ink2"}>{values[field.field_key]?.trim() ? "Done" : "Needed"} · {field.label}</li>
          ))}
        </ul>
        <p className="mt-3 text-[12.5px] text-wc-ink2">Save the draft here. Submit it from the initiative, which is when the number is issued. A return creates the next version.</p>
        {message ? <p className="mt-3 text-sm text-wc-ink">{message}</p> : null}
        <button type="button" className="mt-4 h-10 rounded-lg bg-wc-gold px-4 font-semibold text-white" disabled={save.isPending} onClick={() => save.mutate()}>Save draft</button>
      </Card>
      </div>
    </section>
  );
}

export function MinePage() { return <List title="My initiatives" empty="You have no initiatives in your scope." />; }
export function BaselinePage() { return <AgreementsPage initial="baseline" />; }
export function ChangesPage() { return <AgreementsPage initial="change" />; }
export function ScrutinyPage() { return <CoordinatorHome />; }
export function AssignPage() { return <CoordinatorHome initial="assign" />; }
export function RoleHome() {
  const permissions = useSession().data?.user?.permissions || [];
  if (permissions.includes("DNT_SUBMIT")) return <WcHome />;
  if (permissions.includes("DNT_SCRUTINY")) return <CoordinatorHome />;
  if (permissions.includes("CD_APPROVE")) return <PortfolioPage title="Portfolio dashboard" />;
  if (permissions.includes("DGC_DECIDE")) return <DgcPage />;
  if (permissions.includes("CIS_REVIEW")) return <CisPage />;
  if (permissions.includes("CISO_REVIEW")) return <CisoPage />;
  if (permissions.includes("REVIEW_REQUEST")) return <AssessPage />;
  return <PortfolioPage />;
}

function AgreementsPage({ initial }: { initial: "baseline" | "change" }) {
  const queryClient = useQueryClient();
  const list = useList();
  const [tab, setTab] = useState(initial);
  const baselines = (list.data?.initiatives || []).filter((row) => row.stage_code === "BASELINE");
  const changes = (list.data?.initiatives || []).filter((row) => ["EXECUTION", "UAT"].includes(row.stage_code || ""));
  const rows = tab === "baseline" ? baselines : changes;
  const [id, setId] = useState<number | null>(null);
  const selected = id ?? rows[0]?.proposal_id ?? null;
  const detail = useQuery({
    enabled: selected != null,
    queryKey: ["dnt-initiative", selected],
    queryFn: () => api<Detail>(`${API}/dnt/initiatives/${selected}`),
  });
  const actions = useQuery({
    enabled: selected != null,
    queryKey: ["dnt-actions", selected],
    queryFn: () => api<{ actions: AllowedAction[] }>(`${API}/dnt/initiatives/${selected}/actions`),
  });
  const [checked, setChecked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const plan = (detail.data?.plans || []).find((item) => item.baseline_no === 1) || detail.data?.plans?.[0];
  const milestones = (detail.data?.milestones || []).filter((item) => !plan || item.plan_id === plan.plan_id);
  const openChange = (detail.data?.changes || []).find((item) => ["PENDING_WC", "PENDING_CD", "DRAFT"].includes(item.status));
  async function act(action: AllowedAction, remarks: string, key: string) {
    try {
      await api(`${API}/dnt/initiatives/${selected}/actions`, { method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify({ action: action.actionCode, remarks }) });
      setNotice(null);
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiatives"] });
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiative", selected] });
    } catch (err) { setNotice(errorText(err)); }
  }
  return (
    <div className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold text-wc-ink">Agreements</h1>
        <p className="mt-1 text-sm text-wc-ink2">Plans and timeline changes that need your agreement as the work-centre IT coordinator.</p>
      </header>
      <Tabs value={tab} onChange={(next) => { setTab(next); setId(null); }} items={[{ id: "baseline", label: "Baseline to agree", count: baselines.length }, { id: "change", label: "Change requests", count: changes.length }]} />
      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <Card title="Waiting">
          <ul className="grid gap-2">
            {rows.map((row) => (
              <li key={row.proposal_id}>
                <button type="button" className="text-left text-sm font-semibold text-wc-ink" onClick={() => setId(row.proposal_id)}>{row.proposal_no || "No number yet"}<span className="block font-normal text-wc-ink2">{row.title}</span></button>
              </li>
            ))}
          </ul>
          {!rows.length ? <p className="text-sm text-wc-ink2">Nothing is waiting.</p> : null}
        </Card>
        {selected && detail.data ? (
          <div className="grid gap-4">
            <Card title={detail.data.title || "Initiative"} right={<span>{detail.data.proposal_no}</span>}>
              {tab === "baseline" ? (
                <>
                  <p className="mb-3 text-sm text-wc-ink2">Baseline {plan?.baseline_no ?? "—"} · {plan?.status || "draft"} · ends {day(plan?.planned_end)}. Milestones owned by the work centre are commitments. Check them before agreeing.</p>
                  <Table headers={["Milestone", "Planned end", "Gate"]}>
                    {milestones.map((item) => (
                      <tr key={item.milestone_name} className="border-t border-wc-line"><td className="px-3 py-2">{item.milestone_name}</td><td className="px-3 py-2">{day(item.planned_end)}</td><td className="px-3 py-2">{item.is_deployment_gate ? "●" : ""}</td></tr>
                    ))}
                  </Table>
                  {!milestones.length ? <p className="mt-2 text-sm text-wc-ink2">The vertical has not saved milestones on this plan.</p> : null}
                  <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} /> Timelines were discussed with the vertical team and the work centre can meet its milestones.</label>
                </>
              ) : (
                <div className="grid gap-2 text-sm">
                  <p>Cumulative delay <b className={Number(openChange?.cumulative_delay_days) > 30 ? "text-[#9b2c2c]" : ""}>{openChange?.cumulative_delay_days ?? "—"}</b> days · route {openChange?.route || "—"} · {openChange?.status || "no open change"}</p>
                  <p className="text-wc-ink2">{openChange?.reason || "Open the initiative to see the request."}</p>
                  {Number(openChange?.cumulative_delay_days) > 30 ? <p className="rounded-lg bg-wc-peach px-3 py-2">This goes to Chief Digital after you agree.</p> : null}
                </div>
              )}
            </Card>
            <Card title="Your decision">
              <ActionBar
                actions={actions.data?.actions || []}
                notice={notice}
                disabledCodes={tab === "baseline" && !checked ? ["AGREE"] : []}
                onAct={(action, remarks, key) => void act(action, remarks, key)}
              />
              <p className="mt-2 text-[12.5px] text-wc-ink2">Agree makes baseline 1 the agreed plan and execution starts. A change within 30 cumulative days is agreed here. Above 30 days the agreement sends it to Chief Digital.</p>
            </Card>
          </div>
        ) : <p className="text-sm text-wc-ink2">{selected ? "Loading…" : "Choose an initiative."}</p>}
      </div>
    </div>
  );
}

export function ApprovalsPage() { return <List title="Approval inbox" stages={["CD_APPROVE"]} empty="Chief Digital has nothing waiting." />; }
export function EscalationsPage() {
  const query = useQuery({ queryKey: ["dnt-portfolio"], queryFn: () => api<{ portfolio: { proposal_id?: number; di_number?: string; title?: string; open_change_requests?: number }[] }>(`${API}/dnt/portfolio`) });
  const rows = (query.data?.portfolio || []).filter((row) => Number(row.open_change_requests) > 0);
  return (
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">Escalated change requests</h1>
      <p className="mt-1 text-sm text-wc-ink2">Only Chief Digital decides a change that has gone past the work centre.</p>
      {query.isError ? <p role="alert" className="mt-3 text-sm">{errorText(query.error)}</p> : null}
      {!rows.length && !query.isLoading ? <p className="mt-3 text-sm text-wc-ink2">No change request is waiting for Chief Digital.</p> : null}
      <ul className="mt-4 grid gap-2">
        {rows.map((row, index) => (
          <li key={index} className="rounded-2xl border border-wc-line bg-white px-4 py-3 text-sm">
            <b>{row.di_number || "No number yet"}</b> {row.title} · open {row.open_change_requests}
          </li>
        ))}
      </ul>
    </section>
  );
}
export function ClarificationsPage() { return <List title="Clarifications from DGC" stages={["VERTICAL_CLARIFY"]} empty="DGC has not asked this vertical for clarification." />; }
export function ExecutionPage() { return <List title="Execution tracker" stages={["EXECUTION", "EXECUTION_HOLD", "UAT", "UAT_HOLD", "DEPLOYMENT"]} empty="No initiative is in execution." />; }
export function AssessPage() { return <List title="Assessment workspace" stages={["VERTICAL_ASSESS"]} empty="No initiative is with the vertical for assessment." />; }

export function PortfolioPage({ title = "Portfolio" }: { title?: string }) {
  const [params] = useSearchParams();
  const term = (params.get("q") || "").trim().toLowerCase();
  const query = useQuery({ queryKey: ["dnt-portfolio"], queryFn: () => api<{ portfolio: Record<string, unknown>[] }>(`${API}/dnt/portfolio`) });
  const rows = (query.data?.portfolio || []).filter((row) => !term || `${row.di_number || ""} ${row.title || ""}`.toLowerCase().includes(term));
  return (
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">{title}</h1>
      {query.isError ? <p role="alert" className="mt-3 text-sm text-wc-ink">{errorText(query.error)}</p> : null}
      {!rows.length ? <p className="mt-3 text-sm text-wc-ink2">The portfolio is empty.</p> : null}
      <div className="mt-4 overflow-x-auto rounded-2xl border border-wc-line bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="text-wc-ink2"><tr><th className="px-3 py-2">DI</th><th className="px-3 py-2">Title</th><th className="px-3 py-2">Stage</th><th className="px-3 py-2">Slippage</th></tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-wc-line">
                <td className="px-3 py-2">{String(row.di_number || "—")}</td>
                <td className="px-3 py-2">{String(row.title || "")}</td>
                <td className="px-3 py-2">{String(row.workflow_stage || "")}</td>
                <td className="px-3 py-2">{String(row.cumulative_delay_days ?? "—")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function DashboardPage() { return <PortfolioPage title="Portfolio dashboard" />; }

export function MeetingsPage() {
  const queryClient = useQueryClient();
  const meetings = useQuery({ queryKey: ["dnt-meetings"], queryFn: () => api<{ meetings: { meeting_id: number; meeting_no: string; meeting_date: string; venue: string | null; status: string; line_count: number }[]; members: string[] }>(`${API}/dnt/meetings`) });
  const list = useQuery({ queryKey: ["dnt-initiatives"], queryFn: () => api<{ initiatives: Initiative[] }>(`${API}/dnt/initiatives`) });
  const [open, setOpen] = useState(false);
  const [meetingNo, setMeetingNo] = useState("");
  const [meetingDate, setMeetingDate] = useState("");
  const [venue, setVenue] = useState("Corporate D&T, New Delhi");
  const [toast, setToast] = useState<string | null>(null);
  const rows = list.data?.initiatives || [];
  const pool = rows.filter((row) => row.stage_code === "AWAITING_DGC");
  const blocked = rows.filter((row) => row.stage_code === "VERTICAL_ASSESS");
  const returning = pool.filter((row) => row.prior_decision).length;
  const frozen = [...(meetings.data?.meetings || [])].filter((meeting) => meeting.status === "FROZEN").sort((a, b) => String(b.meeting_date).localeCompare(String(a.meeting_date)))[0];
  const upcoming = [...(meetings.data?.meetings || [])].filter((meeting) => meeting.status === "PLANNED").sort((a, b) => String(a.meeting_date).localeCompare(String(b.meeting_date)))[0] || frozen;
  async function create() {
    if (!meetingDate) { setToast("Choose the meeting date."); return; }
    if (!meetingNo.trim()) { setToast("Enter the meeting number."); return; }
    try {
      await api(`${API}/dnt/meetings`, { method: "POST", body: JSON.stringify({ meetingNo, meetingDate, venue }) });
      setOpen(false);
      setToast(`${meetingNo} created as PLANNED.`);
      await queryClient.invalidateQueries({ queryKey: ["dnt-meetings"] });
    } catch (err) { setToast(errorText(err)); }
  }
  async function freeze(id: number, no: string) {
    if (!pool.length) { setToast("Pool is empty – nothing to freeze."); return; }
    if (!window.confirm(`Freeze agenda of ${no}? ${pool.length} case(s) in the pool move to this meeting. Cases joining later go to the next meeting.`)) return;
    try {
      await api(`${API}/dnt/meetings/${id}/freeze`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      setToast(`${no} frozen with ${pool.length} lines.`);
      await queryClient.invalidateQueries({ queryKey: ["dnt-meetings"] });
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiatives"] });
    } catch (err) { setToast(errorText(err)); }
  }
  async function cancel(id: number, no: string, status: string) {
    if (!window.confirm(`Cancel ${no}?${status === "FROZEN" ? " Undecided lines return to the pool." : ""}`)) return;
    try {
      await api(`${API}/dnt/meetings/${id}/cancel`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      setToast(`${no} cancelled.`);
      await queryClient.invalidateQueries({ queryKey: ["dnt-meetings"] });
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiatives"] });
    } catch (err) { setToast(errorText(err)); }
  }
  return (
    <section>
      <div className="mb-4 flex items-start gap-3">
        <h1 className="dnt-title mb-0">DGC pool & meetings</h1>
        <span className="flex-1" />
        <button type="button" className="dnt-btn" onClick={() => setOpen(true)}>＋ Create DGC meeting</button>
      </div>
      <section className="dnt-hero">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="dnt-pill">AWAITING-DGC POOL</span>
            <span className="text-[13px] text-[var(--dnt-mut)]">cases that passed the CIS / CISO gate</span>
          </div>
          <h2>{pool.length} cases ready for the next DGC</h2>
          <p className="mb-3.5 text-[13.5px] text-[var(--dnt-mut)]">Freezing a meeting’s agenda takes every case in the pool at that moment. Cases joining later go to the following meeting. DGC meeting frequency is not fixed; meetings are created here.</p>
          {upcoming ? <span className="dnt-chip info">Next: {upcoming.meeting_no} · {upcoming.status === "PLANNED" ? "planned" : upcoming.status.toLowerCase()} · {day(upcoming.meeting_date)}</span> : null}
        </div>
        <div className="dnt-tiles">
          <div className="dnt-tile"><div className="v">{pool.length}</div><div className="l">in pool</div></div>
          <div className="dnt-tile"><div className="v">{returning}</div><div className="l">returning (clarified / postponed)</div></div>
          <div className="dnt-tile"><div className="v dark">{frozen?.line_count || 0}</div><div className="l">on frozen agenda{frozen ? ` ${frozen.meeting_no}` : ""}</div></div>
          <div className="dnt-tile"><div className="v">{blocked.length}</div><div className="l">blocked at gate</div></div>
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div>
          <div className="dnt-card">
            <h3 className="mb-2 text-[15px] font-bold">In the pool</h3>
            <table className="dnt-table">
              <thead><tr><th>DI number</th><th>Initiative</th><th>Vertical</th><th>Gate passed</th><th>History</th></tr></thead>
              <tbody>
                {pool.map((row) => (
                  <tr key={row.proposal_id}>
                    <td className="dnt-mono">{row.proposal_no || "—"}</td>
                    <td>{row.title}</td>
                    <td>{row.vertical || "—"}</td>
                    <td>{day(row.entered_stage_at)}</td>
                    <td>{row.prior_decision ? <span className="dnt-chip warn">{row.prior_decision.replaceAll("_", " ")}</span> : "—"}</td>
                  </tr>
                ))}
                {!pool.length ? <tr><td colSpan={5} className="text-[var(--dnt-mut)]">The pool is empty.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <div className="dnt-card mt-4">
            <h3 className="mb-2 text-[15px] font-bold">Not yet in pool – blocked at gate</h3>
            <table className="dnt-table">
              <thead><tr><th>DI number</th><th>Initiative</th><th>Vertical</th><th>Still open</th></tr></thead>
              <tbody>
                {blocked.map((row) => (
                  <tr key={row.proposal_id}>
                    <td className="dnt-mono">{row.proposal_no || "—"}</td>
                    <td>{row.title}</td>
                    <td>{row.vertical || "—"}</td>
                    <td>{row.open_reviews ? <span className="dnt-chip warn">{row.open_reviews}</span> : "—"}</td>
                  </tr>
                ))}
                {!blocked.length ? <tr><td colSpan={4} className="text-[var(--dnt-mut)]">Nothing is blocked at the gate.</td></tr> : null}
              </tbody>
            </table>
            <p className="dnt-note"><b>20</b> Information only – the coordinator can follow up but cannot push a case past the gate.</p>
          </div>
        </div>
        <div className="dnt-card">
          <h3 className="mb-2 text-[15px] font-bold">DGC meetings</h3>
          {(meetings.data?.meetings || []).map((meeting) => (
            <div key={meeting.meeting_id} className="dnt-arow">
              <span className={`dnt-tag${meeting.status === "HELD" || meeting.status === "COMPLETED" ? " ok" : meeting.status === "CANCELLED" ? " bad" : ""}`}>{meeting.status === "PLANNED" ? "PLANNED" : meeting.status}</span>
              <div className="min-w-0 flex-1">
                <b>{meeting.meeting_no}</b>
                <div className="text-[12.5px] text-[var(--dnt-mut)]">{day(meeting.meeting_date)}{meeting.line_count ? ` · ${meeting.line_count} agenda line${meeting.line_count === 1 ? "" : "s"}` : ""}{meeting.venue ? ` · ${meeting.venue}` : ""}</div>
              </div>
              {meeting.status === "PLANNED" ? (
                <>
                  <button type="button" className="dnt-btn sm" onClick={() => void freeze(meeting.meeting_id, meeting.meeting_no)}>Freeze agenda</button>
                  <button type="button" className="dnt-btn-dan sm" onClick={() => void cancel(meeting.meeting_id, meeting.meeting_no, meeting.status)}>Cancel</button>
                </>
              ) : null}
              {meeting.status === "FROZEN" ? (
                <>
                  <Link className="dnt-btn-sec sm" to={`/dnt/meetings/${meeting.meeting_id}`}>Open</Link>
                  <button type="button" className="dnt-btn-dan sm" onClick={() => void cancel(meeting.meeting_id, meeting.meeting_no, meeting.status)}>Cancel</button>
                </>
              ) : null}
            </div>
          ))}
          {open ? (
            <form className="mt-3 border-t border-[var(--dnt-line)] pt-2.5" onSubmit={(event) => { event.preventDefault(); void create(); }}>
              <b>New meeting</b>
              <label className="mt-2 block text-[12.5px] text-[var(--dnt-mut)]" htmlFor="mNo">Meeting number</label>
              <input id="mNo" aria-label="Meeting number" value={meetingNo} onChange={(event) => setMeetingNo(event.target.value)} />
              <label className="mt-2 block text-[12.5px] text-[var(--dnt-mut)]" htmlFor="mDate">Date</label>
              <input id="mDate" aria-label="Meeting date" type="date" value={meetingDate} onChange={(event) => setMeetingDate(event.target.value)} />
              <label className="mt-2 block text-[12.5px] text-[var(--dnt-mut)]" htmlFor="mVenue">Venue</label>
              <input id="mVenue" aria-label="Venue" value={venue} onChange={(event) => setVenue(event.target.value)} />
              <p className="mt-2 text-[12.5px] text-[var(--dnt-mut)]">Members from the DGC role: {(meetings.data?.members || []).join(", ") || "none assigned"}</p>
              <div className="mt-2.5 flex gap-2">
                <button className="dnt-btn sm" type="submit">Create</button>
                <button className="dnt-btn-sec sm" type="button" onClick={() => setOpen(false)}>Cancel</button>
              </div>
            </form>
          ) : null}
          <p className="dnt-note"><b>21</b> <b>Freeze agenda</b> moves every pooled case onto this meeting. Once frozen, decisions are taken on the DGC meeting screen. <b>Cancel</b> after freeze returns undecided lines to the pool.</p>
        </div>
      </div>
      {toast ? <p role="status" className="dnt-toast">{toast}</p> : null}
    </section>
  );
}

export function NotificationsPage() {
  const query = useQuery({ queryKey: ["dnt-notifications"], queryFn: () => api<{ notifications: { notification_id: number; subject: string | null; body: string | null; status: string; created_at: string }[] }>(`${API}/dnt/notifications`) });
  const rows = query.data?.notifications || [];
  return (
    <section>
      <h1 className="dnt-title">Notifications</h1>
      {!rows.length ? <p className="text-[13.5px] text-[var(--dnt-mut)]">No notifications.</p> : null}
      <ul className="grid gap-2">
        {rows.map((row) => (
          <li key={row.notification_id} className="dnt-card">
            <b>{row.subject || "Notification"}</b>
            <p className="text-[13px] text-[var(--dnt-mut)]">{row.body}</p>
            <p className="text-[12px] text-[var(--dnt-mut)]">{day(row.created_at)} · {row.status}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MeetingDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["dnt-meeting", id], queryFn: () => api<{ meeting: { status: string; meeting_no: string }; items: Record<string, unknown>[] }>(`${API}/dnt/meetings/${id}`) });
  const [message, setMessage] = useState<string | null>(null);
  async function freeze() {
    try {
      await api(`${API}/dnt/meetings/${id}/freeze`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      setMessage("Agenda frozen. Every pooled case is now with DGC.");
      await queryClient.invalidateQueries({ queryKey: ["dnt-meeting", id] });
    } catch (err) { setMessage(errorText(err)); }
  }
  async function cancel() {
    try {
      await api(`${API}/dnt/meetings/${id}/cancel`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      setMessage("Meeting cancelled. Undecided cases returned to the pool.");
      await queryClient.invalidateQueries({ queryKey: ["dnt-meeting", id] });
    } catch (err) { setMessage(errorText(err)); }
  }
  return (
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">{query.data?.meeting?.meeting_no || "Meeting"}</h1>
      <p className="text-sm text-wc-ink2">{query.data?.meeting?.status}</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="h-10 rounded-lg bg-wc-gold px-3 font-semibold text-white" onClick={() => void freeze()}>Freeze agenda</button>
        <button type="button" className="h-10 rounded-lg border border-wc-line bg-white px-3 font-semibold" onClick={() => void cancel()}>Cancel meeting</button>
      </div>
      {message ? <p className="mt-2 text-sm">{message}</p> : null}
      <ul className="mt-4 grid gap-2 text-sm">
        {(query.data?.items || []).map((item) => <li key={String(item.agenda_item_id)} className="rounded-xl bg-white px-3 py-2">{String(item.proposal_no || item.proposal_id)} · {String(item.title || "")}</li>)}
      </ul>
    </section>
  );
}

export function DgcPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"agenda" | "execution">("agenda");
  const [meetingId, setMeetingId] = useState<number | null>(null);
  const meetings = useQuery({ queryKey: ["dnt-meetings"], queryFn: () => api<{ meetings: { meeting_id: number; meeting_no: string; status: string }[] }>(`${API}/dnt/meetings`) });
  const frozenMeetings = (meetings.data?.meetings || []).filter((meeting) => meeting.status === "FROZEN");
  const frozen = frozenMeetings.find((meeting) => meeting.meeting_id === meetingId) || frozenMeetings[0];
  const meeting = useQuery({
    enabled: Boolean(frozen),
    queryKey: ["dnt-meeting", frozen?.meeting_id],
    queryFn: () => api<{ items: Parameters<typeof DecisionPanel>[0]["line"][] }>(`${API}/dnt/meetings/${frozen?.meeting_id}`),
  });
  const portfolio = useQuery({ queryKey: ["dnt-portfolio"], queryFn: () => api<{ portfolio: Record<string, unknown>[] }>(`${API}/dnt/portfolio`) });
  const [message, setMessage] = useState<string | null>(null);
  const [vertical, setVertical] = useState("");
  const [which, setWhich] = useState("");
  async function decide(lineId: number, decision: string, remarks: string) {
    try {
      await api(`${API}/dnt/meetings/${frozen?.meeting_id}/items/${lineId}/decision`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ decision, remarks }),
      });
      setMessage("Decision recorded.");
      await queryClient.invalidateQueries({ queryKey: ["dnt-meeting", frozen?.meeting_id] });
    } catch (err) {
      setMessage(err instanceof ApiError && err.code === "stage_changed" ? errorText(err) : errorText(err));
    }
  }
  const lines = meeting.data?.items || [];
  const verticals = [...new Set(lines.map((line) => line.vertical).filter(Boolean))] as string[];
  const shown = lines.filter((line) => (!vertical || line.vertical === vertical) && (which === "open" ? !line.decision : which === "done" ? Boolean(line.decision) : true));
  const running = (portfolio.data?.portfolio || []).filter((row) => ["EXECUTION", "UAT", "DEPLOYMENT"].includes(String(row.workflow_stage)));
  const over = running.filter((row) => Number(row.cumulative_delay_days) > 30).length;
  return (
    <section className="grid gap-4">
      <Hero
        kicker={frozen ? "Agenda frozen" : "No frozen agenda"}
        title="DGC meeting"
        text="Each line is decided on its own. Remarks are required for every decision except Cleared. A line can be decided once."
        actions={
          <label className="grid gap-1 text-sm font-semibold text-wc-ink">Meeting
            <select aria-label="Meeting" className="h-10 rounded-lg border border-wc-line bg-white px-2" value={frozen?.meeting_id ?? ""} onChange={(event) => setMeetingId(Number(event.target.value))}>
              {frozenMeetings.map((item) => <option key={item.meeting_id} value={item.meeting_id}>{item.meeting_no}</option>)}
            </select>
          </label>
        }
        tiles={[
          { value: lines.length, label: "lines on the agenda" },
          { value: lines.filter((line) => line.decision).length, label: "decided", tone: "dark" },
          { value: lines.filter((line) => line.carried_from_agenda_item_id).length, label: "returning cases" },
          { value: over, label: "projects over 30 days" },
        ]}
      />
      <Tabs value={tab} onChange={setTab} items={[{ id: "agenda", label: "Frozen agenda", count: lines.length }, { id: "execution", label: "In execution", count: running.length }]} />
      {message ? <p role="alert" className="text-sm">{message}</p> : null}
      {tab === "agenda" ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-2">
            <select aria-label="Vertical" className="h-10 rounded-lg border border-wc-line px-2" value={vertical} onChange={(event) => setVertical(event.target.value)}>
              <option value="">All verticals</option>
              {verticals.map((name) => <option key={name}>{name}</option>)}
            </select>
            <select aria-label="Lines" className="h-10 rounded-lg border border-wc-line px-2" value={which} onChange={(event) => setWhich(event.target.value)}>
              <option value="">All lines</option>
              <option value="open">Undecided</option>
              <option value="done">Decided</option>
            </select>
          </div>
          {shown.map((line) => (
            <DecisionPanel key={line.agenda_item_id} line={line} onDecide={(decision, remarks) => void decide(line.agenda_item_id, decision, remarks)} />
          ))}
          {!shown.length ? <p className="text-sm text-wc-ink2">No frozen agenda line matches.</p> : null}
        </div>
      ) : (
        <Card title="Portfolio in execution">
          <Table headers={["DI number", "Initiative", "Vertical", "Stage", "Baseline end", "Forecast", "Slip", "Open change", "CIS", "CISO"]}>
            {running.map((row, index) => (
              <tr key={index} className="border-t border-wc-line text-sm">
                <td className="px-3 py-2">{String(row.di_number || "—")}</td>
                <td className="px-3 py-2">{String(row.title || "")}</td>
                <td className="px-3 py-2">{String(row.vertical || "—")}</td>
                <td className="px-3 py-2">{String(row.workflow_stage || "")}</td>
                <td className="px-3 py-2">{day(String(row.planned_end || ""))}</td>
                <td className="px-3 py-2">{day(String(row.forecast_end || ""))}</td>
                <td className={cx("px-3 py-2", Number(row.cumulative_delay_days) > 30 && "font-bold text-[#9b2c2c]")}>{String(row.cumulative_delay_days ?? "—")}</td>
                <td className="px-3 py-2">{String(row.open_change_requests ?? 0)}</td>
                <td className="px-3 py-2">{String(row.cis_status || "—")}</td>
                <td className="px-3 py-2">{String(row.ciso_status || "—")}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </section>
  );
}

export function ReviewQueue({ kind }: { kind: "CIS" | "CISO" }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["dnt-reviews", kind], queryFn: () => api<{ reviews: { review_id: number; review_type: string; proposal_no: string | null; title: string | null; status: string; phase: string; assigned_to_user_id: number | null }[] }>(`${API}/dnt/reviews?type=${kind}`) });
  const session = useSession();
  const [queueTab, setQueueTab] = useState<"open" | "mine">("open");
  const rows = (query.data?.reviews || []).filter((review) => review.review_type === kind);
  const mineId = session.data?.user?.id;
  const visible = rows.filter((review) => queueTab === "mine" ? String(review.assigned_to_user_id || "") === String(mineId || "") : !review.assigned_to_user_id);
  const [findings, setFindings] = useState("");
  const [conditions, setConditions] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  async function refresh(text: string) {
    setMessage(text);
    await queryClient.invalidateQueries({ queryKey: ["dnt-reviews", kind] });
  }
  async function claim(id: number) {
    try {
      await api(`${API}/dnt/reviews/${id}/claim`, { method: "POST" });
      await refresh("Claimed. Only you can act on it now.");
    } catch (err) { setMessage(errorText(err)); }
  }
  async function release(id: number) {
    try {
      await api(`${API}/dnt/reviews/${id}/release`, { method: "POST" });
      await refresh("Released back to the queue.");
    } catch (err) { setMessage(errorText(err)); }
  }
  async function act(id: number, action: string) {
    try {
      await api(`${API}/dnt/reviews/${id}/actions`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ action, findings, conditions, remarks: findings }),
      });
      await refresh(`${action} recorded.`);
    } catch (err) { setMessage(errorText(err)); }
  }
  return (
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">{kind} review queue</h1>
      <p className="mt-1 text-sm text-wc-ink2">An unclaimed review is visible to every {kind} official. After you claim it, only you see it and act on it. Release puts it back.</p>
      <div className="mt-3"><Tabs value={queueTab} onChange={setQueueTab} items={[{ id: "open", label: "Unclaimed", count: rows.filter((review) => !review.assigned_to_user_id).length }, { id: "mine", label: "My reviews", count: rows.filter((review) => String(review.assigned_to_user_id || "") === String(mineId || "")).length }]} /></div>
      {message ? <p className="mt-2 text-sm">{message}</p> : null}
      {!visible.length && !query.isLoading ? <p className="mt-3 text-sm text-wc-ink2">{queueTab === "mine" ? "You have not claimed a review." : "Nothing is waiting to be claimed."}</p> : null}
      <ul className="mt-4 grid gap-3">
        {visible.map((review) => (
          <li key={review.review_id} className="rounded-2xl border border-wc-line bg-white p-4">
            <p className="font-semibold">{review.proposal_no || "Draft"} · {review.title}</p>
            <p className="text-sm text-wc-ink2">{review.assigned_to_user_id ? "Claimed" : "In the queue"} · {review.status}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="h-9 rounded-lg bg-wc-gold px-3 text-sm font-semibold text-white" onClick={() => void claim(review.review_id)}>Claim</button>
              <button type="button" className="h-9 rounded-lg border border-wc-line px-3 text-sm font-semibold" onClick={() => void release(review.review_id)}>Release</button>
            </div>
            <label className="mt-3 grid gap-1 text-sm font-semibold">Findings
              <textarea aria-label="Findings" className="min-h-16 rounded-lg border border-wc-line px-2 py-2" value={findings} onChange={(event) => setFindings(event.target.value)} />
            </label>
            <label className="mt-2 grid gap-1 text-sm font-semibold">Conditions
              <textarea aria-label="Conditions" className="min-h-16 rounded-lg border border-wc-line px-2 py-2" value={conditions} onChange={(event) => setConditions(event.target.value)} />
            </label>
            <div className="mt-2 flex gap-2">
              {(review.phase === "DETAILED" ? ["CLEAR", "CLEAR_WITH_CONDITIONS", "BLOCK"] : ["COMPLETE", "NOT_REQUIRED"]).map((action) => (
                <button key={action} type="button" className="h-9 rounded-lg bg-wc-ink px-3 text-sm font-semibold text-white" onClick={() => void act(review.review_id, action)}>{action.replaceAll("_", " ")}</button>
              ))}
            </div>
            {kind === "CISO" ? <CisoFile reviewId={review.review_id} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CisoFile({ reviewId }: { reviewId: number }) {
  return <p className="mt-2 text-xs text-wc-ink3">Restricted files for review {reviewId} are read only through the CISO document path.</p>;
}

export function CisPage() { return <ReviewQueue kind="CIS" />; }
export function CisoPage() { return <ReviewQueue kind="CISO" />; }

export function ChangePage() {
  const list = useList();
  const [id, setId] = useState<number | null>(null);
  const detail = useQuery({
    enabled: id != null,
    queryKey: ["dnt-initiative", id],
    queryFn: () => api<Detail>(`${API}/dnt/initiatives/${id}`),
  });
  const baseline = (detail.data?.plans || []).find((plan) => plan.baseline_no === 1);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">Change request</h1>
      <label className="mt-3 grid max-w-md gap-1 text-sm font-semibold">Initiative
        <select aria-label="Initiative" className="h-10 rounded-lg border border-wc-line px-2" value={id ?? ""} onChange={(event) => setId(Number(event.target.value))}>
          <option value="">Choose</option>
          {(list.data?.initiatives || []).map((row) => <option key={row.proposal_id} value={row.proposal_id}>{row.proposal_no || row.proposal_id}</option>)}
        </select>
      </label>
      {baseline ? (
        <div className="mt-4 max-w-xl">
          <ChangeRequestForm baselineEnd={String(baseline.planned_end).slice(0, 10)} onSubmit={async (plannedEnd, reason) => {
            try {
              await api(`${API}/dnt/initiatives/${id}/changes`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ plannedEnd, reason }) });
              setMessage("Change request raised.");
            } catch (err) { setMessage(errorText(err)); }
          }} />
        </div>
      ) : null}
      {message ? <p className="mt-3 text-sm">{message}</p> : null}
    </section>
  );
}

type Detail = Initiative & {
  versions: { version_id: number; version_no: number; title: string | null; scope_of_work: string | null; problem_statement?: string | null; change_reason: string | null }[];
  plans: { plan_id: number; baseline_no: number; revision_no: number; status: string; planned_end: string | null }[];
  milestones: { plan_id: number; milestone_name: string; planned_end: string | null; status: string; is_deployment_gate: boolean }[];
  reviews: { review_id: number; review_type: string; phase?: string; status: string; confidentiality: string; restricted?: boolean; findings?: string | null }[];
  decisions: { meeting_no: string; decision: string | null; remarks: string | null; carried_from_agenda_item_id: number | null }[];
  documents: { document_id: number; title?: string; confidentiality: string; restricted?: boolean }[];
  events: { action_code: string; remarks: string | null; from_stage: string | null; to_stage: string | null; performed_at?: string | null }[];
  workstreams: { stream: string; status: string | null }[];
  clarifications: { clarification_id: number; question: string; response: string | null; status: string }[];
  changes: { change_request_id: number; route: string; status: string; cumulative_delay_days: number; reason?: string | null }[];
};

export function InitiativePage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["dnt-initiative", id], queryFn: () => api<Detail>(`${API}/dnt/initiatives/${id}`) });
  const actions = useQuery({ queryKey: ["dnt-actions", id], queryFn: () => api<{ actions: AllowedAction[] }>(`${API}/dnt/initiatives/${id}/actions`) });
  const [notice, setNotice] = useState<string | null>(null);
  const [planEnd, setPlanEnd] = useState("2027-06-30");
  const [planRows, setPlanRows] = useState<{ name: string; end: string; gate: boolean }[]>([{ name: "Build", end: "2027-06-30", gate: false }]);
  const [detailTab, setDetailTab] = useState<"overview" | "plan" | "dgc" | "versions" | "timeline">("overview");
  const [departmentId, setDepartmentId] = useState("");
  const [cisOfficial, setCisOfficial] = useState("");
  const [cisoOfficial, setCisoOfficial] = useState("");
  const allowed = actions.data?.actions || [];
  const needsAssign = allowed.some((action) => action.actionCode === "ASSIGN");
  const needsCis = allowed.some((action) => action.actionCode === "REQUEST_CIS" || action.actionCode.startsWith("REQUEST_CIS_"));
  const needsCiso = allowed.some((action) => action.actionCode.startsWith("REQUEST_CISO"));
  const verticals = useQuery({
    enabled: needsAssign,
    queryKey: ["dnt-catalogue"],
    queryFn: () => api<{ verticals: { department_id: number; department_name: string }[] }>(`${API}/dnt/catalogue`),
  });
  const cisOfficials = useQuery({
    enabled: needsCis,
    queryKey: ["dnt-officials", "CIS_OFFICIAL"],
    queryFn: () => api<{ officials: { user_id: number; full_name: string }[] }>(`${API}/dnt/officials?role=CIS_OFFICIAL`),
  });
  const cisoOfficials = useQuery({
    enabled: needsCiso,
    queryKey: ["dnt-officials", "CISO_OFFICIAL"],
    queryFn: () => api<{ officials: { user_id: number; full_name: string }[] }>(`${API}/dnt/officials?role=CISO_OFFICIAL`),
  });
  const data = query.data;
  const previous = data?.versions?.length ? data.versions[data.versions.length - 2] : null;
  const current = data?.versions?.[data.versions.length - 1];
  async function act(action: AllowedAction, remarks: string, key: string) {
    if (action.remarksMandatory && !remarks.trim()) {
      setNotice("Enter the remarks this action requires.");
      return;
    }
    if (action.actionCode === "ASSIGN" && !departmentId) {
      setNotice("Choose the vertical that will assess this initiative.");
      return;
    }
    const named = action.actionCode.startsWith("REQUEST_CISO")
      ? cisoOfficial
      : action.actionCode === "REQUEST_CIS" || action.actionCode.startsWith("REQUEST_CIS_")
        ? cisOfficial
        : "";
    try {
      await api(`${API}/dnt/initiatives/${id}/actions`, {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify({
          action: action.actionCode,
          remarks,
          departmentId: action.actionCode === "ASSIGN" ? Number(departmentId) : undefined,
          assigneeUserId: named ? Number(named) : undefined,
        }),
      });
      setNotice(null);
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiative", id] });
      await queryClient.invalidateQueries({ queryKey: ["dnt-actions", id] });
    } catch (err) {
      if (err instanceof ApiError && err.code === "stage_changed") {
        setNotice(errorText(err));
        await queryClient.invalidateQueries({ queryKey: ["dnt-initiative", id] });
        await queryClient.invalidateQueries({ queryKey: ["dnt-actions", id] });
        return;
      }
      setNotice(errorText(err));
    }
  }
  async function savePlan() {
    const rows = planRows.filter((row) => row.name.trim());
    await api(`${API}/dnt/initiatives/${id}/plan`, { method: "PUT", body: JSON.stringify({ plannedEnd: rows[rows.length - 1]?.end || planEnd, milestones: rows.map((row, index) => ({ code: `M${index + 1}`, name: row.name, plannedEnd: row.end, isDeploymentGate: row.gate })) }) });
    setNotice("Indicative plan saved.");
    await queryClient.invalidateQueries({ queryKey: ["dnt-initiative", id] });
  }
  if (query.isError) return <p role="alert" className="text-sm text-wc-ink">{errorText(query.error)}</p>;
  if (!data) return <p className="text-sm text-wc-ink2">Loading the initiative…</p>;
  const openPreliminary = (data.reviews || []).filter((review) => review.phase === "PRELIM" && (review.status === "REQUESTED" || review.status === "IN_PROGRESS"));
  return (
    <section className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold text-wc-ink">{data.proposal_no || "No number yet"}</h1>
        <p className="text-sm text-wc-ink2">{data.title} · {data.stage_code} · {data.status}{data.priority ? ` · ${data.priority}` : ""}{data.vertical ? ` · ${data.vertical}` : ""}</p>
        <div className="mt-4"><Stepper steps={STAGE_STEPS} current={stageStep(data.stage_code)} compact /></div>
        <div className="mt-2 flex flex-wrap gap-2">
          {(data.workstreams || []).map((stream) => <span key={stream.stream} className="rounded-full bg-wc-yellow px-2 py-0.5 text-xs font-semibold">{stream.stream} {stream.status || ""}</span>)}
        </div>
      </header>
      {data.stage_code === "WC_REWORK" && previous && current ? (
        <section className="rounded-2xl border border-wc-line bg-white p-4">
          <h2 className="font-bold">Returned for rework</h2>
          <p className="text-sm">Previous scope: {previous.scope_of_work || "—"}</p>
          <p className="text-sm">Current scope: {current.scope_of_work || "—"}</p>
          <p className="text-sm text-wc-ink2">{previous.change_reason || "The coordinator's remarks are on the timeline."}</p>
        </section>
      ) : null}
      {(data.stage_code === "VERTICAL_ASSESS" || data.stage_code === "VERTICAL_CLARIFY") ? (
        <section className="rounded-2xl border border-wc-line bg-white p-4">
          <h2 className="font-bold">Indicative plan</h2>
          <p className="mt-1 text-sm text-wc-ink2">At least one milestone is required before Send to DGC. Tick Gate for a milestone that must be complete before go-live.</p>
          <table className="mt-3 min-w-full text-left text-sm">
            <thead className="text-wc-ink2"><tr><th className="py-1">Milestone</th><th>Planned end</th><th>Gate</th></tr></thead>
            <tbody>
              {planRows.map((row, index) => (
                <tr key={index}>
                  <td className="py-1 pr-2"><input aria-label="Milestone name" className="h-10 w-full rounded-lg border border-wc-line px-2" value={row.name} onChange={(event) => setPlanRows((current) => current.map((item, at) => at === index ? { ...item, name: event.target.value } : item))} /></td>
                  <td className="py-1 pr-2"><input aria-label="Milestone end" type="date" className="h-10 rounded-lg border border-wc-line px-2" value={row.end} onChange={(event) => { setPlanEnd(event.target.value); setPlanRows((current) => current.map((item, at) => at === index ? { ...item, end: event.target.value } : item)); }} /></td>
                  <td><input aria-label="Deployment gate" type="checkbox" checked={row.gate} onChange={(event) => setPlanRows((current) => current.map((item, at) => at === index ? { ...item, gate: event.target.checked } : item))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="mt-2 h-9 rounded-lg border border-wc-line px-3 text-sm font-semibold" onClick={() => setPlanRows((current) => [...current, { name: "", end: planEnd, gate: false }])}>Add milestone</button>
          <button type="button" className="ml-2 mt-2 h-10 rounded-lg bg-wc-gold px-3 font-semibold text-white" onClick={() => void savePlan()}>Save plan</button>
          <p className="mt-2 text-sm text-wc-ink2">A save during clarification creates a new indicative version. Gate status is the open preliminary reviews.</p>
          <ul className="mt-2 text-sm">{data.reviews.map((review) => <li key={review.review_id}>{review.review_type} {review.phase} {review.status}</li>)}</ul>
        </section>
      ) : null}
      <section>
        <h2 className="font-bold text-wc-ink">Actions</h2>
        {needsAssign ? (
          <label className="mt-2 grid max-w-md gap-1 text-sm font-semibold text-wc-ink">Vertical
            <select aria-label="Vertical" className="h-10 rounded-lg border border-wc-line px-2" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">Choose a vertical</option>
              {(verticals.data?.verticals || []).map((item) => <option key={item.department_id} value={item.department_id}>{item.department_name}</option>)}
            </select>
          </label>
        ) : null}
        {needsCis ? (
          <label className="mt-2 grid max-w-md gap-1 text-sm font-semibold text-wc-ink">CIS official
            <select aria-label="CIS official" className="h-10 rounded-lg border border-wc-line px-2" value={cisOfficial} onChange={(event) => setCisOfficial(event.target.value)}>
              <option value="">Leave unassigned in the queue</option>
              {(cisOfficials.data?.officials || []).map((item) => <option key={item.user_id} value={item.user_id}>{item.full_name}</option>)}
            </select>
          </label>
        ) : null}
        {needsCiso ? (
          <label className="mt-2 grid max-w-md gap-1 text-sm font-semibold text-wc-ink">CISO official
            <select aria-label="CISO official" className="h-10 rounded-lg border border-wc-line px-2" value={cisoOfficial} onChange={(event) => setCisoOfficial(event.target.value)}>
              <option value="">Leave unassigned in the queue</option>
              {(cisoOfficials.data?.officials || []).map((item) => <option key={item.user_id} value={item.user_id}>{item.full_name}</option>)}
            </select>
          </label>
        ) : null}
        {data.stage_code === "VERTICAL_ASSESS" ? (
          <p role="status" className="mt-2 text-sm text-wc-ink">
            {openPreliminary.length
              ? `Gate blocked. Still open: ${openPreliminary.map((review) => `${review.review_type} ${review.status}`).join(", ")}.`
              : "Gate passed. Send to DGC is enabled."}
          </p>
        ) : null}
        <ActionBar actions={allowed} disabledCodes={openPreliminary.length ? ["SEND_TO_DGC"] : []} notice={notice} onAct={(action, remarks, key) => void act(action, remarks, key)} />
      </section>
      <Tabs value={detailTab} onChange={setDetailTab} items={[
        { id: "overview", label: "Overview" },
        { id: "plan", label: "Plan baselines" },
        { id: "dgc", label: "DGC history" },
        { id: "versions", label: "Versions" },
        { id: "timeline", label: "Timeline" },
      ]} />
      <section hidden={detailTab !== "overview"} className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Initiative</h2>
        <p className="mt-2 text-sm">Acknowledgement {data.acknowledgement_no || "not issued"}</p>
        <p className="mt-1 text-sm">{current?.problem_statement || current?.scope_of_work || "The case text is on the version."}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <p className="rounded-xl bg-wc-yellow-soft px-3 py-2 text-sm"><b className="block text-[11px] uppercase text-wc-ink2">Baselines</b>{data.plans.length}</p>
          <p className="rounded-xl bg-wc-yellow-soft px-3 py-2 text-sm"><b className="block text-[11px] uppercase text-wc-ink2">Open changes</b>{(data.changes || []).filter((item) => !["APPROVED", "REJECTED"].includes(item.status)).length}</p>
          <p className="rounded-xl bg-wc-yellow-soft px-3 py-2 text-sm"><b className="block text-[11px] uppercase text-wc-ink2">Latest cumulative slip</b>{data.changes?.[data.changes.length - 1]?.cumulative_delay_days ?? "—"}</p>
        </div>
      </section>
      <section hidden={detailTab !== "plan"} className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Plan baselines</h2>
        <table className="mt-2 min-w-full text-left text-sm">
          <thead className="text-wc-ink2"><tr><th className="py-1">Baseline</th><th>Status</th><th>End</th><th>Milestones</th></tr></thead>
          <tbody>
            {data.plans.map((plan) => (
              <tr key={plan.plan_id} className="border-t border-wc-line">
                <td className="py-2">{plan.baseline_no === 0 ? "Indicative" : `Baseline ${plan.baseline_no}`} rev {plan.revision_no}</td>
                <td>{plan.status}</td>
                <td>{day(plan.planned_end)}</td>
                <td>{data.milestones.filter((item) => item.plan_id === plan.plan_id).map((item) => `${item.milestone_name} ${day(item.planned_end)}${item.is_deployment_gate ? " ●" : ""}`).join(", ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Reviews</h2>
        <ul className="mt-2 text-sm">
          {data.reviews.map((review) => <li key={review.review_id}>{review.restricted ? `${review.review_type} restricted — locked` : `${review.review_type} ${review.phase || ""} ${review.status} ${review.findings || ""}`}</li>)}
        </ul>
      </section>
      <section hidden={detailTab !== "dgc"} className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">DGC history</h2>
        <ul className="mt-2 text-sm">{data.decisions.map((row, index) => <li key={index}>{row.meeting_no}: {row.decision || "pending"} {row.remarks || ""} {row.carried_from_agenda_item_id ? "(carried forward)" : ""}</li>)}</ul>
      </section>
      <section className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Documents</h2>
        <ul className="mt-2 text-sm">{data.documents.map((doc) => <li key={doc.document_id}>{doc.restricted ? "Restricted — locked. No file can be downloaded." : doc.title}</li>)}</ul>
      </section>
      <section hidden={detailTab !== "versions"} className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Versions</h2>
        <ul className="mt-2 text-sm">{data.versions.map((version) => <li key={version.version_id}>v{version.version_no} {version.title} {version.change_reason || ""}</li>)}</ul>
      </section>
      <section hidden={detailTab !== "timeline"} className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Timeline</h2>
        <ol className="mt-2 text-sm">{data.events.map((event, index) => <li key={index}>{day(event.performed_at)} {event.action_code} {event.from_stage || ""} → {event.to_stage || ""} {event.remarks || ""}</li>)}</ol>
      </section>
      {data.stage_code === "DEPLOYMENT" ? (
        <section className="rounded-2xl border border-wc-line bg-white p-4">
          <h2 className="font-bold">Deployment gate</h2>
          <ul className="mt-2 text-sm">{data.milestones.filter((item) => item.is_deployment_gate).map((item) => <li key={item.milestone_name}>{item.milestone_name}: {item.status}</li>)}</ul>
        </section>
      ) : null}
      {(data.clarifications || []).map((item) => (
        <form key={item.clarification_id} className="rounded-2xl border border-wc-line bg-white p-4" onSubmit={async (event) => {
          event.preventDefault();
          const response = new FormData(event.currentTarget).get("response");
          await api(`${API}/dnt/clarifications/${item.clarification_id}/answer`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ response }) });
          await queryClient.invalidateQueries({ queryKey: ["dnt-initiative", id] });
        }}>
          <h2 className="font-bold">Clarification</h2>
          <p className="text-sm">{item.question}</p>
          {item.status === "OPEN" ? <><textarea name="response" aria-label="Clarification response" className="mt-2 min-h-16 w-full rounded-lg border border-wc-line px-2 py-2" /><button className="mt-2 h-10 rounded-lg bg-wc-gold px-3 font-semibold text-white" type="submit">Answer</button></> : <p className="text-sm">{item.response}</p>}
        </form>
      ))}
    </section>
  );
}

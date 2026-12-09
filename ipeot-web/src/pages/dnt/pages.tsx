import { useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, errorText } from "../../api";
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
  priority?: string | null;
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
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">{title}</h1>
      {query.isLoading ? <p className="mt-3 text-sm text-wc-ink2">Loading…</p> : null}
      {!rows.length && !query.isLoading ? <p className="mt-3 text-sm text-wc-ink2">{empty}</p> : null}
      <ul className="mt-4 grid gap-2">
        {rows.map((row) => (
          <li key={row.proposal_id}>
            <Link className="block rounded-2xl border border-wc-line bg-white px-4 py-3" to={`/dnt/initiatives/${row.proposal_id}`}>
              <span className="font-semibold text-wc-ink">{row.proposal_no || "No number yet"}</span>
              <span className="ml-2 text-sm text-wc-ink2">{row.title}</span>
              <span className="ml-2 rounded-full bg-wc-yellow px-2 py-0.5 text-xs font-semibold text-wc-ink">{row.stage_code}</span>
            </Link>
          </li>
        ))}
      </ul>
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
      <p className="mt-1 text-sm text-wc-ink2">The form comes from the D&T catalogue. A number is issued only when you submit.</p>
      <label className="mt-4 grid max-w-md gap-1 text-sm font-semibold text-wc-ink">Category
        <select aria-label="Category" className="h-10 rounded-lg border border-wc-line px-2" value={category} onChange={(event) => setCategory(event.target.value)}>
          {(catalogue.data?.categories || []).map((item) => <option key={item.category_code} value={item.category_code}>{item.category_name}</option>)}
        </select>
      </label>
      <div className="mt-4">
        <FormRenderer fields={catalogue.data?.fields || []} values={values} onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))} />
      </div>
      {message ? <p className="mt-3 text-sm text-wc-ink">{message}</p> : null}
      <button type="button" className="mt-4 h-10 rounded-lg bg-wc-gold px-4 font-semibold text-white" onClick={() => save.mutate()}>Save draft</button>
    </section>
  );
}

export function MinePage() { return <List title="My initiatives" empty="You have no initiatives in your scope." />; }
export function BaselinePage() { return <List title="Agree baseline" stages={["BASELINE"]} empty="No baseline is waiting for the work centre." />; }
export function ChangesPage() { return <List title="Agree change request" stages={["EXECUTION", "UAT"]} empty="No agreed initiative is ready for a change." />; }
export function ScrutinyPage() { return <List title="Scrutiny queue" stages={["DNT_SCRUTINY"]} empty="The scrutiny queue is empty." />; }
export function AssignPage() { return <List title="Assign to vertical" stages={["DNT_ASSIGN"]} empty="Nothing is waiting to be assigned." />; }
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
  const query = useQuery({ queryKey: ["dnt-portfolio"], queryFn: () => api<{ portfolio: Record<string, unknown>[] }>(`${API}/dnt/portfolio`) });
  const rows = query.data?.portfolio || [];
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
  const query = useQuery({ queryKey: ["dnt-meetings"], queryFn: () => api<{ meetings: { meeting_id: number; meeting_no: string; meeting_date: string; status: string }[] }>(`${API}/dnt/meetings`) });
  const [meetingNo, setMeetingNo] = useState("");
  const [meetingDate, setMeetingDate] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  async function create() {
    try {
      await api(`${API}/dnt/meetings`, { method: "POST", body: JSON.stringify({ meetingNo, meetingDate }) });
      setMessage("Meeting created.");
      await queryClient.invalidateQueries({ queryKey: ["dnt-meetings"] });
    } catch (err) { setMessage(errorText(err)); }
  }
  return (
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">DGC meetings</h1>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void create(); }}>
        <input aria-label="Meeting number" className="h-10 rounded-lg border border-wc-line px-2" placeholder="Meeting number" value={meetingNo} onChange={(event) => setMeetingNo(event.target.value)} />
        <input aria-label="Meeting date" type="date" className="h-10 rounded-lg border border-wc-line px-2" value={meetingDate} onChange={(event) => setMeetingDate(event.target.value)} />
        <button className="h-10 rounded-lg bg-wc-gold px-3 font-semibold text-white" type="submit">Create meeting</button>
      </form>
      {message ? <p className="mt-2 text-sm">{message}</p> : null}
      <ul className="mt-4 grid gap-2">
        {(query.data?.meetings || []).map((meeting) => (
          <li key={meeting.meeting_id}><Link className="block rounded-2xl border border-wc-line bg-white px-4 py-3" to={`/dnt/meetings/${meeting.meeting_id}`}>{meeting.meeting_no} · {meeting.meeting_date} · {meeting.status}</Link></li>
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
  return (
    <section>
      <h1 className="text-2xl font-bold text-wc-ink">DGC meeting</h1>
      <label className="mt-3 grid max-w-md gap-1 text-sm font-semibold text-wc-ink">Meeting
        <select aria-label="Meeting" className="h-10 rounded-lg border border-wc-line px-2" value={frozen?.meeting_id ?? ""} onChange={(event) => setMeetingId(Number(event.target.value))}>
          {frozenMeetings.map((item) => <option key={item.meeting_id} value={item.meeting_id}>{item.meeting_no}</option>)}
        </select>
      </label>
      <div className="mt-3 flex gap-2">
        <button type="button" className="rounded-full bg-white px-3 py-1 text-sm font-semibold" onClick={() => setTab("agenda")}>Frozen agenda</button>
        <button type="button" className="rounded-full bg-white px-3 py-1 text-sm font-semibold" onClick={() => setTab("execution")}>In execution</button>
      </div>
      {message ? <p role="alert" className="mt-3 text-sm">{message}</p> : null}
      {tab === "agenda" ? (
        <div className="mt-4 grid gap-3">
          {(meeting.data?.items || []).map((line) => (
            <DecisionPanel key={line.agenda_item_id} line={line} onDecide={(decision, remarks) => void decide(line.agenda_item_id, decision, remarks)} />
          ))}
          {!meeting.data?.items?.length ? <p className="text-sm text-wc-ink2">No frozen agenda is open.</p> : null}
        </div>
      ) : (
        <ul className="mt-4 grid gap-2">
          {!portfolio.data?.portfolio?.length ? <li className="text-sm text-wc-ink2">No project is in execution.</li> : null}
          {(portfolio.data?.portfolio || []).filter((row) => ["EXECUTION", "UAT", "DEPLOYMENT"].includes(String(row.workflow_stage))).map((row, index) => (
            <li key={index} className="rounded-2xl border border-wc-line bg-white px-4 py-3 text-sm">
              <b>{String(row.di_number || "—")}</b> {String(row.title || "")}
              <span className="block text-wc-ink2">Baseline {String(row.planned_end || "—")} · forecast {String(row.forecast_end || "—")} · slippage <span className={Number(row.cumulative_delay_days) > 30 ? "font-bold text-[#9b2c2c]" : ""}>{String(row.cumulative_delay_days ?? "—")}</span> · open changes {String(row.open_change_requests ?? 0)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ReviewQueue({ kind }: { kind: "CIS" | "CISO" }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["dnt-reviews", kind], queryFn: () => api<{ reviews: { review_id: number; review_type: string; proposal_no: string | null; title: string | null; status: string; phase: string; assigned_to_user_id: number | null }[] }>(`${API}/dnt/reviews?type=${kind}`) });
  const rows = (query.data?.reviews || []).filter((review) => review.review_type === kind);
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
      <p className="mt-1 text-sm text-wc-ink2">Unassigned reviews are visible to every {kind} official. A claimed review stays with that official.</p>
      {message ? <p className="mt-2 text-sm">{message}</p> : null}
      {!rows.length && !query.isLoading ? <p className="mt-3 text-sm text-wc-ink2">The {kind} queue is empty.</p> : null}
      <ul className="mt-4 grid gap-3">
        {rows.map((review) => (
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
  versions: { version_id: number; version_no: number; title: string | null; scope_of_work: string | null; change_reason: string | null }[];
  plans: { plan_id: number; baseline_no: number; revision_no: number; status: string; planned_end: string | null }[];
  milestones: { plan_id: number; milestone_name: string; planned_end: string | null; status: string; is_deployment_gate: boolean }[];
  reviews: { review_id: number; review_type: string; phase?: string; status: string; confidentiality: string; restricted?: boolean; findings?: string | null }[];
  decisions: { meeting_no: string; decision: string | null; remarks: string | null; carried_from_agenda_item_id: number | null }[];
  documents: { document_id: number; title?: string; confidentiality: string; restricted?: boolean }[];
  events: { action_code: string; remarks: string | null; from_stage: string | null; to_stage: string | null }[];
  workstreams: { stream: string; status: string | null }[];
  clarifications: { clarification_id: number; question: string; response: string | null; status: string }[];
  changes: { change_request_id: number; route: string; status: string; cumulative_delay_days: number }[];
};

export function InitiativePage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["dnt-initiative", id], queryFn: () => api<Detail>(`${API}/dnt/initiatives/${id}`) });
  const actions = useQuery({ queryKey: ["dnt-actions", id], queryFn: () => api<{ actions: AllowedAction[] }>(`${API}/dnt/initiatives/${id}/actions`) });
  const [notice, setNotice] = useState<string | null>(null);
  const [planEnd, setPlanEnd] = useState("2027-06-30");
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
    await api(`${API}/dnt/initiatives/${id}/plan`, { method: "PUT", body: JSON.stringify({ plannedEnd: planEnd, milestones: [{ code: "BUILD", name: "Build", plannedEnd: planEnd }] }) });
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
        <p className="text-sm text-wc-ink2">{data.title} · {data.stage_code} · {data.status}</p>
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
          <label className="mt-2 grid max-w-xs gap-1 text-sm font-semibold">Milestone end
            <input aria-label="Milestone end" type="date" className="h-10 rounded-lg border border-wc-line px-2" value={planEnd} onChange={(event) => setPlanEnd(event.target.value)} />
          </label>
          <button type="button" className="mt-2 h-10 rounded-lg bg-wc-gold px-3 font-semibold text-white" onClick={() => void savePlan()}>Save plan</button>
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
      <section className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-wc-line bg-white p-4">
          <h2 className="font-bold">Versions</h2>
          <ul className="mt-2 text-sm">{data.versions.map((version) => <li key={version.version_id}>v{version.version_no} {version.title}</li>)}</ul>
        </div>
        <div className="rounded-2xl border border-wc-line bg-white p-4">
          <h2 className="font-bold">Plan baselines</h2>
          <ul className="mt-2 text-sm">{data.plans.map((plan) => <li key={plan.plan_id}>Baseline {plan.baseline_no} rev {plan.revision_no} · {plan.status} · {String(plan.planned_end || "").slice(0, 10)}</li>)}</ul>
        </div>
      </section>
      <section className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Reviews</h2>
        <ul className="mt-2 text-sm">
          {data.reviews.map((review) => <li key={review.review_id}>{review.restricted ? `${review.review_type} restricted — locked` : `${review.review_type} ${review.status} ${review.findings || ""}`}</li>)}
        </ul>
      </section>
      <section className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">DGC history</h2>
        <ul className="mt-2 text-sm">{data.decisions.map((row, index) => <li key={index}>{row.meeting_no}: {row.decision || "pending"} {row.carried_from_agenda_item_id ? "(carried forward)" : ""}</li>)}</ul>
      </section>
      <section className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Documents</h2>
        <ul className="mt-2 text-sm">{data.documents.map((doc) => <li key={doc.document_id}>{doc.restricted ? "Restricted — locked. No file can be downloaded." : doc.title}</li>)}</ul>
      </section>
      <section className="rounded-2xl border border-wc-line bg-white p-4">
        <h2 className="font-bold">Timeline</h2>
        <ol className="mt-2 text-sm">{data.events.map((event, index) => <li key={index}>{event.action_code} {event.from_stage || ""} → {event.to_stage || ""} {event.remarks || ""}</li>)}</ol>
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

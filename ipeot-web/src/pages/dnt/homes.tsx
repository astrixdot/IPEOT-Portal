import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, errorText } from "../../api";
import { useSession } from "../../auth";
import { Card, btnClass } from "../wc/wcui";
import { Hero, Mix, RowLink, Table, day, stageGroup, waitingWith } from "./chrome";
import type { AllowedAction } from "./widgets";

type Row = {
  proposal_id: number;
  proposal_no: string | null;
  status: string;
  stage_code: string | null;
  title: string | null;
  vertical: string | null;
  category_name: string | null;
  planned_end: string | null;
  return_remarks: string | null;
  open_reviews: string | null;
  priority: string | null;
  version_no?: number | null;
  problem_statement?: string | null;
  work_centre_name?: string | null;
  returned_at?: string | null;
  entered_stage_at?: string | null;
  approved_at?: string | null;
  business_owner?: string | null;
  prior_decision?: string | null;
};

function waited(value: string | null | undefined) {
  if (!value) return null;
  const then = new Date(value);
  if (Number.isNaN(then.getTime())) return null;
  const now = new Date();
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(then.getFullYear(), then.getMonth(), then.getDate())) / 86400000);
}

function waitLabel(days: number | null) {
  if (days == null) return "—";
  if (days <= 0) return "today";
  return days === 1 ? "1 day" : `${days} days`;
}

const ACTION_LABEL: Record<string, string> = {
  FORWARD: "Forward to Chief Digital",
  RETURN: "Return for rework",
  REJECT: "Reject",
};

function useRows() {
  return useQuery({ queryKey: ["dnt-initiatives"], queryFn: () => api<{ initiatives: Row[] }>("/api/crud/v1/dnt/initiatives") });
}

export function WcHome() {
  const session = useSession();
  const query = useRows();
  const rows = query.data?.initiatives || [];
  const [stage, setStage] = useState("");
  const place = session.data?.user?.orgUnitName || "This work centre";
  const draft = rows.filter((row) => row.status === "DRAFT" || !row.stage_code).length;
  const rework = rows.filter((row) => row.stage_code === "WC_REWORK").length;
  const agree = rows.filter((row) => row.stage_code === "BASELINE").length;
  const execution = rows.filter((row) => stageGroup(row.stage_code, row.status) === "execution" || stageGroup(row.stage_code, row.status) === "deployed").length;
  const intake = rows.filter((row) => stageGroup(row.stage_code, row.status) === "intake").length;
  const dgc = rows.filter((row) => stageGroup(row.stage_code, row.status) === "dgc").length;
  const running = rows.filter((row) => stageGroup(row.stage_code, row.status) === "execution").length;
  const deployed = rows.filter((row) => stageGroup(row.stage_code, row.status) === "deployed").length;
  const shown = rows.filter((row) => !stage || stageGroup(row.stage_code, row.status) === stage);
  return (
    <div className="grid gap-4">
      <Hero
        kicker="Open all year"
        title={`${place} — digital initiatives with D&T`}
        text="Register a need whenever it arises. D&T scrutinises it, Chief Digital approves it in principle, a vertical assesses it, and the Digital Governing Council gives final clearance."
        actions={<Link className={btnClass("primary")} to="/dnt/register">Register initiative</Link>}
        tiles={[
          { value: draft, label: "saved as draft" },
          { value: rework, label: "returned for rework" },
          { value: agree, label: "awaiting your agreement" },
          { value: execution, label: "in execution", tone: "green" },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="This work centre">
          <p className="text-[30px] leading-none font-bold">{rows.length} <span className="text-sm font-medium text-wc-ink2">initiatives</span></p>
          <Mix parts={[{ label: "Scrutiny / approval", n: intake, color: "#c98a2c" }, { label: "Assessment and DGC", n: dgc, color: "#e07a3d" }, { label: "Execution", n: running, color: "#3f6ea6" }, { label: "Deployed", n: deployed, color: "#7fb069" }]} />
        </Card>
        <Card title="Action needed from you">
          <p className="text-[30px] leading-none font-bold text-wc-gold">{rework + agree}</p>
          <p className="mt-2 text-sm text-wc-ink2">Rework and baselines waiting for this work centre. A change past 30 days is agreed here and then goes to Chief Digital.</p>
        </Card>
      </div>
      <Card title="My initiatives" right={
        <select aria-label="Stage" className="h-9 rounded-lg border border-wc-line px-2" value={stage} onChange={(event) => setStage(event.target.value)}>
          <option value="">All stages</option>
          <option value="intake">Scrutiny and approval</option>
          <option value="dgc">Assessment and DGC</option>
          <option value="execution">Execution</option>
          <option value="deployed">Deployed</option>
        </select>
      }>
        <Table headers={["DI number", "Initiative", "Category", "Vertical", "Stage", "With", "Planned end"]}>
          {shown.map((row) => (
            <RowLink key={row.proposal_id} id={row.proposal_id} cells={[
              row.proposal_no || "No number yet",
              row.title,
              row.category_name || "—",
              row.vertical || "Not assigned",
              row.stage_code || row.status,
              waitingWith(row.stage_code, row.status),
              day(row.planned_end),
            ]} />
          ))}
        </Table>
        {!shown.length ? <p className="mt-3 text-sm text-wc-ink2">No initiative is in this stage.</p> : null}
        <p className="mt-3 text-[12.5px] text-wc-ink2">A draft has no DI number. “With” is the person who must act next.</p>
      </Card>
    </div>
  );
}

type ScrutinyDetail = Row & {
  missingFields?: string[];
  similar?: { proposal_no: string | null; title: string; score: number }[];
  versions?: { version_no: number; title: string | null; problem_statement?: string | null; scope_of_work?: string | null; expected_deliverables?: string | null; change_reason?: string | null }[];
};

function priorityChip(priority: string | null | undefined) {
  const tone = priority === "HIGH" ? "bad" : priority === "LOW" ? "grey" : priority === "MEDIUM" ? "warn" : "";
  return <span className={`dnt-chip ${tone}`}>{priority || "—"}</span>;
}

export function CoordinatorHome({ initial = "queue" }: { initial?: "queue" | "assign" | "returned" }) {
  const queryClient = useQueryClient();
  const query = useRows();
  const rows = query.data?.initiatives || [];
  const [tab, setTab] = useState<"queue" | "assign" | "returned">(initial === "assign" ? "assign" : initial === "returned" ? "returned" : "queue");
  const scrutiny = rows.filter((row) => row.stage_code === "DNT_SCRUTINY");
  const assign = rows.filter((row) => row.stage_code === "DNT_ASSIGN");
  const returned = rows.filter((row) => row.stage_code === "WC_REWORK");
  const chief = rows.filter((row) => row.stage_code === "CD_APPROVE");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = scrutiny.find((row) => row.proposal_id === selectedId) || scrutiny[0] || null;
  const detail = useQuery({
    enabled: selected != null && tab === "queue",
    queryKey: ["dnt-initiative", selected?.proposal_id],
    queryFn: () => api<ScrutinyDetail>(`/api/crud/v1/dnt/initiatives/${selected?.proposal_id}`),
  });
  const actions = useQuery({
    enabled: selected != null && tab === "queue",
    queryKey: ["dnt-actions", selected?.proposal_id],
    queryFn: () => api<{ actions: AllowedAction[] }>(`/api/crud/v1/dnt/initiatives/${selected?.proposal_id}/actions`),
  });
  const verticals = useQuery({
    queryKey: ["dnt-catalogue"],
    queryFn: () => api<{ verticals: { department_id: number; department_name: string }[] }>("/api/crud/v1/dnt/catalogue"),
  });
  const [remarks, setRemarks] = useState("");
  const [appropriate, setAppropriate] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [owners, setOwners] = useState<Record<number, string>>({});
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const workload = new Map<string, { assess: number; execution: number }>();
  for (const row of rows) {
    if (!row.vertical) continue;
    const entry = workload.get(row.vertical) || { assess: 0, execution: 0 };
    if (row.stage_code === "VERTICAL_ASSESS") entry.assess += 1;
    if (stageGroup(row.stage_code) === "execution") entry.execution += 1;
    workload.set(row.vertical, entry);
  }
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function act(action: AllowedAction) {
    if (!selected) return;
    if (action.remarksMandatory && !remarks.trim()) {
      setNotice("Remarks are mandatory to return or reject.");
      return;
    }
    const next = scrutiny.filter((row) => row.proposal_id !== selected.proposal_id)[0];
    try {
      await api(`/api/crud/v1/dnt/initiatives/${selected.proposal_id}/actions`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ action: action.actionCode, remarks }),
      });
      const verb = action.actionCode === "FORWARD" ? "forwarded to Chief Digital" : action.actionCode === "RETURN" ? `returned to ${selected.work_centre_name || "the work centre"} for rework` : "rejected; work centre notified";
      setToast(`${selected.proposal_no || "Initiative"}: ${verb}.`);
      setRemarks("");
      setNotice(null);
      setSelectedId(next?.proposal_id ?? null);
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiatives"] });
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiative", selected.proposal_id] });
    } catch (err) {
      setNotice(errorText(err));
      if (err instanceof ApiError && err.code === "stage_changed") {
        await queryClient.invalidateQueries({ queryKey: ["dnt-initiatives"] });
        await queryClient.invalidateQueries({ queryKey: ["dnt-initiative", selected.proposal_id] });
      }
    }
  }

  async function assignTo(row: Row) {
    const departmentId = chosen[row.proposal_id];
    if (!departmentId) return;
    const name = owners[row.proposal_id]?.trim();
    try {
      await api(`/api/crud/v1/dnt/initiatives/${row.proposal_id}/actions`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ action: "ASSIGN", departmentId: Number(departmentId), projectOwner: name ? { name } : undefined }),
      });
      const vertical = (verticals.data?.verticals || []).find((item) => String(item.department_id) === departmentId);
      setToast(`${row.proposal_no || "Initiative"} assigned to ${vertical?.department_name || "the vertical"}. Vertical head notified.`);
      await queryClient.invalidateQueries({ queryKey: ["dnt-initiatives"] });
    } catch (err) {
      setToast(errorText(err));
    }
  }

  const current = detail.data?.versions?.[detail.data.versions.length - 1];
  const previous = (detail.data?.versions?.length || 0) > 1 ? detail.data?.versions?.[detail.data.versions.length - 2] : null;
  const changed = previous && current
    ? ([["title", "Title"], ["problem_statement", "Business problem"], ["scope_of_work", "Scope"], ["expected_deliverables", "Expected outcomes"]] as const)
      .filter(([key]) => (current[key] || "") !== (previous[key] || ""))
      .map(([, label]) => label)
    : [];
  const versionNo = detail.data?.version_no || selected?.version_no || 1;

  return (
    <div>
      <h1 className="dnt-title">Scrutiny & assignment</h1>
      <section className="dnt-hero">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="dnt-pill">D&T COORDINATION CELL</span>
            <span className="text-[13px] text-[var(--dnt-mut)]">initiative intake from all work centres</span>
          </div>
          <h2>{scrutiny.length + assign.length} initiatives waiting for you</h2>
          <p className="mb-3.5 text-[13.5px] text-[var(--dnt-mut)]">Scrutinise new and resubmitted initiatives, forward to Chief Digital, then assign approved ones to a vertical.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="dnt-btn" onClick={() => setTab("queue")}>Open scrutiny queue</button>
            <button type="button" className="dnt-btn-sec" onClick={() => setTab("assign")}>Assign to vertical</button>
          </div>
        </div>
        <div className="dnt-tiles">
          <div className="dnt-tile"><div className="v">{scrutiny.length}</div><div className="l">awaiting scrutiny</div></div>
          <div className="dnt-tile"><div className="v">{assign.length}</div><div className="l">approved, to assign</div></div>
          <div className="dnt-tile"><div className="v dark">{returned.length}</div><div className="l">returned to work centre</div></div>
          <div className="dnt-tile"><div className="v">{chief.length}</div><div className="l">with Chief Digital</div></div>
        </div>
      </section>
      <div className="dnt-tabs" role="tablist">
        {([
          ["queue", "Scrutiny queue", scrutiny.length],
          ["assign", "Assign to vertical", assign.length],
          ["returned", "Returned to work centre", returned.length],
        ] as const).map(([id, label, count]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label} <span className="dnt-chip">{count}</span></button>
        ))}
      </div>
      {tab === "queue" ? (
        <div className="dnt-split">
          <div>
            {scrutiny.map((row) => {
              const waiting = waited(row.entered_stage_at);
              const on = row.proposal_id === selected?.proposal_id;
              return (
                <button key={row.proposal_id} type="button" className={`dnt-qrow${on ? " sel" : ""}`} onClick={() => { setSelectedId(row.proposal_id); setRemarks(""); setNotice(null); }}>
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <span className="dnt-mono">{row.proposal_no || "No number yet"}</span>
                    {(row.version_no || 1) > 1 ? <span className="dnt-chip warn">Resubmitted v{row.version_no}</span> : <span className="dnt-chip info">New</span>}
                    <span className="ml-auto text-[12.5px] text-[var(--dnt-mut)]">{waiting == null ? "—" : waiting <= 0 ? "today" : `${waiting} d waiting`}</span>
                  </div>
                  <b className="block text-[var(--dnt-ink)]">{row.title}</b>
                  <div className="text-[12.5px] text-[var(--dnt-mut)]">{row.work_centre_name || "—"} · {row.category_name || "—"}</div>
                </button>
              );
            })}
            {!scrutiny.length ? <p className="text-[13.5px] text-[var(--dnt-mut)]">No initiatives awaiting scrutiny.</p> : null}
          </div>
          <div className="dnt-card">
            {!selected || !detail.data ? <p className="text-[13.5px] text-[var(--dnt-mut)]">{selected ? "Loading…" : "Select an initiative."}</p> : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="m-0 text-[15px] font-bold">{detail.data.title}</h3>
                  <span className="dnt-mono">{detail.data.proposal_no}</span>
                  {priorityChip(detail.data.priority)}
                </div>
                <div className="dnt-kv mt-2.5 text-[13.5px]">
                  <div>Work centre</div><div>{detail.data.work_centre_name || "—"}</div>
                  <div>Category</div><div>{detail.data.category_name || "—"}</div>
                  <div>Business problem</div><div>{detail.data.problem_statement || "—"}</div>
                  <div>Version</div>
                  <div>v{versionNo}{versionNo > 1 ? <span className="ml-1 rounded bg-[#fff1d4] px-1">changed: {changed.length ? changed.join(", ") : current?.change_reason || "resubmitted"}</span> : null}</div>
                  <div>Full form</div><div><Link to={`/dnt/initiatives/${selected.proposal_id}`}>open initiative</Link></div>
                </div>
                <h3 className="mt-3.5 mb-1 text-[15px] font-bold">Scrutiny checklist</h3>
                <ul className="m-0 grid gap-1 p-0 text-[13.5px]">
                  <li className="flex gap-2">{detail.data.missingFields?.length ? <span className="font-extrabold text-[var(--dnt-bad)]">!</span> : <span className="font-extrabold text-[var(--dnt-ok)]">✓</span>}{detail.data.missingFields?.length ? `Mandatory fields still open: ${detail.data.missingFields.join(", ")}` : "Mandatory fields complete"}</li>
                  <li className="flex gap-2">{detail.data.business_owner ? <span className="font-extrabold text-[var(--dnt-ok)]">✓</span> : <span className="font-extrabold text-[var(--dnt-bad)]">!</span>}{detail.data.business_owner ? `Business owner identified: ${detail.data.business_owner}` : "Business owner not identified"}</li>
                  <li className="flex gap-2">{detail.data.similar?.length ? <span className="font-extrabold text-[var(--dnt-bad)]">!</span> : <span className="font-extrabold text-[var(--dnt-ok)]">✓</span>}{detail.data.similar?.length ? `Possible duplicate: ${detail.data.similar.map((item) => `${item.proposal_no || "Draft"} “${item.title}”`).join("; ")}` : "No similar initiative found"}</li>
                  <li><label className="flex items-center gap-2 text-[var(--dnt-ink)]"><input type="checkbox" checked={appropriate} onChange={(event) => setAppropriate(event.target.checked)} /> Category and priority appropriate</label></li>
                </ul>
                <label className="mt-2 block text-[12.5px] text-[var(--dnt-mut)]" htmlFor="scRem">Remarks <span>(mandatory to return or reject)</span></label>
                <textarea id="scRem" aria-label="Remarks" value={remarks} onChange={(event) => setRemarks(event.target.value)} />
                {notice ? <p role="alert" className="dnt-err">{notice}</p> : null}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {[...(actions.data?.actions || [])].sort((a, b) => ["FORWARD", "RETURN", "REJECT"].indexOf(a.actionCode) - ["FORWARD", "RETURN", "REJECT"].indexOf(b.actionCode)).map((action) => (
                    <button key={action.actionCode} type="button" className={action.actionCode === "REJECT" ? "dnt-btn-dan" : action.actionCode === "FORWARD" ? "dnt-btn" : "dnt-btn-sec"} onClick={() => void act(action)}>
                      {ACTION_LABEL[action.actionCode] || action.actionCode.replaceAll("_", " ")}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
      {tab === "assign" ? (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <div>
            <p className="dnt-note"><b>19</b> Only initiatives approved in principle by Chief Digital appear here. Choosing a vertical sets the initiative’s department; that vertical’s head and members then see it. A project owner may be named here if the work centre left it blank.</p>
            <div className="dnt-card">
              <table className="dnt-table">
                <thead><tr><th>Initiative</th><th>Approved</th><th>Vertical</th><th>Project owner</th><th></th></tr></thead>
                <tbody>
                  {assign.map((row) => (
                    <tr key={row.proposal_id}>
                      <td><span className="dnt-mono">{row.proposal_no || "No number yet"}</span><br />{row.title}<div className="text-[12.5px] text-[var(--dnt-mut)]">{row.work_centre_name || "—"}</div></td>
                      <td className="whitespace-nowrap">{day(row.approved_at)}</td>
                      <td>
                        <select aria-label="Vertical" value={chosen[row.proposal_id] || ""} onChange={(event) => setChosen((current) => ({ ...current, [row.proposal_id]: event.target.value }))}>
                          <option value="">Choose vertical</option>
                          {(verticals.data?.verticals || []).map((item) => {
                            const load = workload.get(item.department_name);
                            const active = (load?.assess || 0) + (load?.execution || 0);
                            return <option key={item.department_id} value={item.department_id}>{item.department_name} ({active} active)</option>;
                          })}
                        </select>
                      </td>
                      <td><input aria-label="Project owner" placeholder="optional" value={owners[row.proposal_id] || ""} onChange={(event) => setOwners((current) => ({ ...current, [row.proposal_id]: event.target.value }))} /></td>
                      <td><button type="button" className="dnt-btn sm" disabled={!chosen[row.proposal_id]} onClick={() => void assignTo(row)}>Assign</button></td>
                    </tr>
                  ))}
                  {!assign.length ? <tr><td colSpan={5} className="text-[var(--dnt-mut)]">Nothing to assign.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
          <div className="dnt-card">
            <h3 className="mb-2 text-[15px] font-bold">Vertical workload</h3>
            <table className="dnt-table">
              <thead><tr><th>Vertical</th><th>Assessment</th><th>Execution</th></tr></thead>
              <tbody>
                {(verticals.data?.verticals || []).map((item) => {
                  const load = workload.get(item.department_name) || { assess: 0, execution: 0 };
                  return <tr key={item.department_id}><td>{item.department_name}</td><td>{load.assess}</td><td>{load.execution}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {tab === "returned" ? (
        <div className="dnt-card">
          <table className="dnt-table">
            <thead><tr><th>Initiative</th><th>Work centre</th><th>Returned</th><th>Your remarks</th><th>Waiting</th></tr></thead>
            <tbody>
              {returned.map((row) => {
                const waiting = waited(row.returned_at || row.entered_stage_at);
                return (
                  <tr key={row.proposal_id}>
                    <td><Link to={`/dnt/initiatives/${row.proposal_id}`}><span className="dnt-mono">{row.proposal_no || "No number yet"}</span></Link><br />{row.title}</td>
                    <td>{row.work_centre_name || "—"}</td>
                    <td className="whitespace-nowrap">{day(row.returned_at)}</td>
                    <td>{row.return_remarks || "—"}</td>
                    <td>{waiting != null && waiting > 5 ? <span className="dnt-chip warn">{waitLabel(waiting)}</span> : waitLabel(waiting)}</td>
                  </tr>
                );
              })}
              {!returned.length ? <tr><td colSpan={5} className="text-[var(--dnt-mut)]">No initiatives returned to a work centre.</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}
      {toast ? <p role="status" className="dnt-toast">{toast}</p> : null}
    </div>
  );
}


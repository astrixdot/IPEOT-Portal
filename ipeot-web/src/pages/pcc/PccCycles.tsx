import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { Banner } from "../../ui";
import { btnClass, fmtDate, wcInput } from "../wc/wcui";
import { cx } from "../../lib/format";
import { useToast } from "../../lib/toast";
import { SearchBox, Sheet, Tag, Who, fmtDate as day } from "../masters/parts";
import { PCC, Pick, TitleCell, Where, distinct, plural, positionName, useSend, type Row } from "./kit";

type Tab = "submissions" | "consolidated" | "window" | "past";

function toLocalInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local is the PCC's clock. Send the absolute instant so the save does not shift by the offset from UTC. */
function asInstant(local: string) {
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? local : d.toISOString();
}

/** Suggests the next cycle after `code` (e.g. AWP-2026-27 → 2027-28), opening now and closing in 30 days. */
function nextCycle(code?: string) {
  const m = (code || "").match(/(\d{4})-(\d{2})/);
  const now = new Date();
  const start = m ? Number(m[1]) + 1 : now.getMonth() >= 3 ? now.getFullYear() + 1 : now.getFullYear();
  const fy = `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
  const open = new Date(now);
  open.setMinutes(0, 0, 0);
  open.setHours(open.getHours() + 1);
  const close = new Date(open);
  close.setDate(close.getDate() + 30);
  close.setHours(17, 30, 0, 0);
  return { title: `IPEOT AWP ${fy}`, cycleCode: `AWP-${fy}`, fyLabel: fy, openAt: toLocalInput(open.toISOString()), closeAt: toLocalInput(close.toISOString()) };
}

/** Dates to start from when a cycle has none stored (cycles brought in from the old system). */
function suggestWindow(c: { submission_open_at: string | null; submission_close_at: string | null }) {
  const plan = nextCycle();
  return {
    openAt: c.submission_open_at ? toLocalInput(c.submission_open_at) : plan.openAt,
    closeAt: c.submission_close_at ? toLocalInput(c.submission_close_at) : plan.closeAt,
  };
}

export function PccCycles() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["pcc-cycles"],
    queryFn: () =>
      api<{
        cycles: Array<{
          cycle_id: number;
          cycle_code: string;
          title: string;
          status: string;
          submission_open_at: string | null;
          submission_close_at: string | null;
          days_left: number | null;
          invited: number;
          proposals: number;
          drafts: number;
          fy_label: string | null;
          fy_start: string | null;
          fy_end: string | null;
        }>;
        workCentres: Array<{
          work_centre_id: string;
          link_shared_at: string | null;
          work_centre_name: string;
          coordinator_name: string;
          submitted: string;
          drafts: string;
          last_activity: string | null;
        }>;
      }>("/api/crud/v1/pcc/cycles"),
  });
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("submissions");
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState(() => nextCycle());
  const [extendTo, setExtendTo] = useState("");
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const [shownId, setShownId] = useState<number | null>(null);
  const [edit, setEdit] = useState({ title: "", openAt: "", closeAt: "" });

  const cycles = q.data?.cycles || [];
  const open = cycles.find((c) => c.status === "OPEN");
  const latest = open || cycles[0];
  const past = cycles.filter((c) => c.cycle_id !== open?.cycle_id);
  const latestClose = latest?.submission_close_at || "";
  const undated = Boolean(latest && (!latest.submission_open_at || !latest.submission_close_at));
  const startEdit = () => {
    if (!latest) return;
    setEdit({ title: latest.title, ...suggestWindow(latest) });
    setEditing(true);
  };
  // The close-date box starts at the current close date, so it is never blank.
  useEffect(() => {
    if (latestClose) setExtendTo(toLocalInput(latestClose));
  }, [latestClose]);

  const create = useMutation({
    mutationFn: () => api("/api/crud/v1/pcc/cycles", { method: "POST", body: JSON.stringify({ ...form, openAt: asInstant(form.openAt), closeAt: asInstant(form.closeAt) }) }),
    onSuccess: async () => {
      setShowNew(false);
      await qc.invalidateQueries({ queryKey: ["pcc-cycles"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const extend = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/pcc/cycles/${id}/extend`, { method: "POST", body: JSON.stringify({ closeAt: asInstant(extendTo), reason: reason || "Extended by PCC" }) }),
    onSuccess: () => {
      setExtendTo("");
      setReason("");
      qc.invalidateQueries({ queryKey: ["pcc-cycles"] });
      qc.invalidateQueries({ queryKey: ["pcc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const saveEdit = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/pcc/cycles/${id}`, { method: "PUT", body: JSON.stringify({ ...edit, openAt: asInstant(edit.openAt), closeAt: asInstant(edit.closeAt) }) }),
    onSuccess: () => {
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["pcc-cycles"] });
      qc.invalidateQueries({ queryKey: ["pcc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const close = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/pcc/cycles/${id}/close`, { method: "POST", body: "{}" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pcc-cycles"] });
      qc.invalidateQueries({ queryKey: ["pcc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  function onCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    create.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.04em] text-[var(--text3)]">AWP</p>
          <h1 className="mt-1 text-[26px] font-semibold tracking-[-0.02em]">Annual Work Plan</h1>
        </div>
        <button type="button" className="rounded-xl bg-[var(--primary)] px-[22px] py-[11px] text-sm font-semibold text-white" onClick={() => {
            const newest = [...cycles].sort((a, b) => b.cycle_code.localeCompare(a.cycle_code))[0];
            setForm(nextCycle(newest?.cycle_code));
            setError("");
            setShowNew(true);
          }}>+ New cycle</button>
      </div>
      <div className="flex gap-6 border-b border-[var(--border)] text-sm" role="tablist">
        {(
          [
            ["submissions", "Submissions"],
            ["consolidated", "Consolidated AWP"],
            ["window", "Window & settings"],
            ["past", "Past cycles"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={cx("pb-2", tab === id ? "border-b-2 border-[var(--primary)] font-semibold text-[var(--primary)]" : "text-[var(--text2)] hover:text-[var(--text)]")}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? <Banner>{error}</Banner> : null}

      {tab === "submissions" ? (
        <>
          {open ? (
            <section className="rounded-2xl border border-teal/25 bg-surface p-5">
              <h2 className="font-display text-2xl font-semibold">{open.title}</h2>
              {open.submission_open_at && open.submission_close_at ? (
                <p className="mt-1 text-sm text-ink-3">
                  Window open {fmtDate(open.submission_open_at)} → {fmtDate(open.submission_close_at)} · {open.days_left} days left
                </p>
              ) : (
                <p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-ink-2">
                  <span className="rounded-full bg-[#fff1c4] px-2.5 py-0.5 text-xs font-semibold text-[#7a5a00]">Dates not set</span>
                  The opening and closing dates of this window are not recorded.
                  <button type="button" className="font-semibold text-[var(--primary)]" onClick={() => { setTab("window"); startEdit(); }}>Set the dates</button>
                </p>
              )}
              <div className="mt-5 grid gap-3 sm:grid-cols-4">
                {[
                  ["Work centres invited", open.invited],
                  ["Have submitted", q.data?.workCentres.filter((w) => Number(w.submitted) > 0).length ?? 0],
                  ["Proposals submitted", open.proposals],
                  ["Drafts not yet sent", open.drafts],
                ].map(([l, n]) => (
                  <div key={String(l)} className="rounded-xl bg-bg px-4 py-3">
                    <p className="text-xs text-ink-3">{l}</p>
                    <p className="font-display text-2xl font-semibold tabular">{n}</p>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <p className="text-sm text-ink-3">No open AWP cycle. Open one with New cycle, or review earlier plans under Past cycles.</p>
          )}

          <ByCentre cycleId={open?.cycle_id ?? null} centres={q.data?.workCentres || []} />
        </>
      ) : null}

      {tab === "consolidated" ? latest ? (
        <>
          <label className="flex items-center gap-2 text-sm text-ink-2">
            AWP cycle
            <select className={cx(wcInput, "max-w-xs")} value={shownId ?? latest.cycle_id} onChange={(e) => setShownId(Number(e.target.value))}>
              {cycles.map((c) => <option key={c.cycle_id} value={c.cycle_id}>{c.title} · {c.proposals} proposals</option>)}
            </select>
          </label>
          {(() => { const c = cycles.find((x) => x.cycle_id === (shownId ?? latest.cycle_id)) || latest; return <Consolidated key={c.cycle_id} id={c.cycle_id} title={c.title} />; })()}
        </>
      ) : <p className="text-sm text-ink-3">No AWP cycle yet.</p> : null}

      {tab === "window" ? (
        latest ? (
          <section className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold">{latest.title}</h2>
                <p className="mt-1 text-sm text-ink-3">
                  {latest.cycle_code} · {undated ? "Window dates not set" : `${fmtDate(latest.submission_open_at)} → ${fmtDate(latest.submission_close_at)}`}
                </p>
              </div>
              <span className={cx("rounded-full px-3 py-1 text-xs font-bold", latest.status === "OPEN" ? "bg-wc-green text-wc-green-ink" : "bg-[#f1ede3] text-wc-ink2")}>{latest.status === "OPEN" ? "Open" : latest.status === "CLOSED" ? "Closed" : latest.status}</span>
            </div>
            <dl className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                ["Days left", undated ? "—" : latest.status === "OPEN" ? latest.days_left ?? "—" : 0],
                ["Work centres invited", latest.invited],
                ["Proposals", latest.proposals],
              ].map(([l, n]) => (
                <div key={String(l)} className="rounded-xl bg-bg px-4 py-3">
                  <dt className="text-xs text-ink-3">{l}</dt>
                  <dd className="font-display text-2xl font-semibold tabular">{n}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex flex-col gap-4 border-t border-line pt-5">
              {latest.status !== "OPEN" ? (
                <p className="text-sm text-ink-2">This window is closed. Edit the dates, or extend the close date, to open it again.</p>
              ) : null}
              {undated && !editing ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f2d56a] bg-[#fffbe6] px-4 py-3 text-sm text-[#4d3800]">
                  <span>The opening and closing dates are not recorded for this cycle. Set them so the days left, reminders and the dashboard work.</span>
                  <button type="button" className={btnClass("primary")} onClick={startEdit}>Set the dates</button>
                </div>
              ) : null}
              {editing || undated ? (editing ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs font-semibold text-ink-2">
                    Title
                    <input className={cx(wcInput, "mt-1")} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} required />
                  </label>
                  <label className="text-xs font-semibold text-ink-2">
                    Opens
                    <input type="datetime-local" className={cx(wcInput, "mt-1")} value={edit.openAt} onChange={(e) => setEdit({ ...edit, openAt: e.target.value })} required />
                  </label>
                  <label className="text-xs font-semibold text-ink-2">
                    Closes
                    <input type="datetime-local" className={cx(wcInput, "mt-1")} value={edit.closeAt} onChange={(e) => setEdit({ ...edit, closeAt: e.target.value })} required />
                  </label>
                </div>
              ) : null) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-ink-2">
                    Close date
                    <input type="datetime-local" className={cx(wcInput, "mt-1")} value={extendTo} onChange={(e) => setExtendTo(e.target.value)} />
                  </label>
                  <label className="text-xs font-semibold text-ink-2">
                    Reason
                    <input className={cx(wcInput, "mt-1")} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why the window is being extended" />
                  </label>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {editing ? (
                  <>
                    <button type="button" className={btnClass("primary")} disabled={!edit.title || !edit.openAt || !edit.closeAt || edit.closeAt <= edit.openAt || saveEdit.isPending} onClick={() => saveEdit.mutate(latest.cycle_id)}>
                      Save changes
                    </button>
                    <button type="button" className={btnClass("outline")} onClick={() => setEditing(false)}>Cancel</button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={btnClass("outline")}
                    onClick={startEdit}
                  >
                    Edit
                  </button>
                )}
                {undated ? null : <button type="button" className={btnClass("primary")} disabled={editing || !extendTo || extendTo === toLocalInput(latest.submission_close_at || "") || extend.isPending} onClick={() => extend.mutate(latest.cycle_id)}>
                  Extend window
                </button>}
                <button type="button" className={btnClass("outline")} disabled={close.isPending} onClick={() => close.mutate(latest.cycle_id)}>
                  Close cycle
                </button>
              </div>
            </div>
          </section>
        ) : (
          <p className="text-sm text-ink-3">No AWP cycle yet. Use New cycle to open the first window.</p>
        )
      ) : null}

      {tab === "past" ? <PastCycles cycles={past} all={cycles} /> : null}

      {showNew ? (
        <form onSubmit={onCreate} className="fixed inset-0 z-50 grid place-items-center bg-navy/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-surface p-5 shadow-pop space-y-3">
            <h3 className="font-display text-lg font-semibold">New AWP cycle</h3>
            {error ? <Banner>{error}</Banner> : null}
            <label className="block text-xs font-semibold text-ink-2">Title<input className={cx(wcInput, "mt-1")} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-ink-2">Cycle code<input className={cx(wcInput, "mt-1")} required value={form.cycleCode} onChange={(e) => setForm({ ...form, cycleCode: e.target.value })} /></label>
              <label className="text-xs font-semibold text-ink-2">Financial year<input className={cx(wcInput, "mt-1")} required value={form.fyLabel} onChange={(e) => setForm({ ...form, fyLabel: e.target.value })} /></label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-ink-2">Opens<input type="datetime-local" className={cx(wcInput, "mt-1")} required value={form.openAt} onChange={(e) => setForm({ ...form, openAt: e.target.value })} /></label>
              <label className="text-xs font-semibold text-ink-2">Closes<input type="datetime-local" className={cx(wcInput, "mt-1")} required min={form.openAt} value={form.closeAt} onChange={(e) => setForm({ ...form, closeAt: e.target.value })} /></label>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" className={btnClass("outline")} onClick={() => setShowNew(false)}>Cancel</button>
              <button type="submit" className={btnClass("primary")}>Save & invite coordinators</button>
            </div>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/** The AWP link goes to every coordinator; a reminder goes only to those who have not submitted. */
type Centre = { work_centre_id: string; link_shared_at: string | null; work_centre_name: string; coordinator_name: string; submitted: string; drafts: string; last_activity: string | null };

const centreState = (w: Centre): [string, "green" | "gold" | "red"] =>
  Number(w.submitted) > 0 ? ["Submitted", "green"] : Number(w.drafts) > 0 ? ["In progress", "gold"] : ["Not started", "red"];

/** The open cycle, centre by centre: who has submitted, who is drafting, who has not started. */
function ByCentre({ cycleId, centres }: { cycleId: number | null; centres: Centre[] }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [shared, setShared] = useState("");
  const rows = centres.map((w) => ({ ...w, id: Number(w.work_centre_id) }));
  const shown = rows.filter(
    (w) =>
      (!state || centreState(w)[0] === state) &&
      (!shared || (shared === "yes") === Boolean(w.link_shared_at)) &&
      (!q.trim() || `${w.work_centre_name} ${w.coordinator_name || ""}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  return (
    <>
      {cycleId ? <div className="flex justify-end"><TellCentres cycleId={cycleId} centres={centres} /></div> : null}
      <Sheet
        title="By work centre"
        file="awp-by-work-centre"
        unit={["work centre", "work centres"]}
        rows={shown}
        empty={rows.length ? "No work centre matches." : "No work centres are invited to an open cycle."}
        tools={
          <>
            <SearchBox value={q} onChange={setQ} label="Search centre or coordinator" />
            <Pick label="All statuses" value={state} onChange={setState} options={["Submitted", "In progress", "Not started"]} />
            <Pick label="AWP link: all" value={shared} onChange={setShared} options={[["yes", "Link shared"], ["no", "Link not shared"]]} />
          </>
        }
        columns={[
          { head: "Work centre", value: (w: Centre) => w.work_centre_name, className: "name" },
          { head: "Coordinator", value: (w) => w.coordinator_name || "", cell: (w) => (w.coordinator_name ? <Who name={w.coordinator_name} /> : <Tag tone="red">Not set</Tag>) },
          { head: "Status", value: (w) => centreState(w)[0], cell: (w) => <Tag tone={centreState(w)[1]}>{centreState(w)[0]}</Tag> },
          { head: "Submitted", value: (w) => Number(w.submitted), className: "mono" },
          { head: "Drafts", value: (w) => Number(w.drafts), className: "mono" },
          { head: "Link shared", value: (w) => w.link_shared_at || "", cell: (w) => (w.link_shared_at ? day(w.link_shared_at) : <Tag>Not shared</Tag>) },
          { head: "Last activity", value: (w) => w.last_activity || "", cell: (w) => (w.last_activity ? new Date(w.last_activity).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"), className: "mono" },
        ]}
      />
    </>
  );
}

function TellCentres({ cycleId, centres }: { cycleId: number; centres: Array<{ work_centre_id: string; submitted: string }> }) {
  const toast = useToast();
  const send = useSend<{ sent: number; missed: string[] }>();
  const late = centres.filter((w) => Number(w.submitted) === 0);
  const link = `${window.location.origin}/wc/awp`;
  const tell = (kind: "share" | "remind", list: typeof centres) =>
    send.mutate({ path: `/cycles/${cycleId}/${kind}`, body: { workCentreIds: list.map((w) => Number(w.work_centre_id)) }, done: (out) => `${kind === "share" ? "AWP link sent" : "Reminder sent"} to ${plural(out.sent, "coordinator")}.` });
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="md-btn" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.push("Link copied", link, "success"), () => toast.push("Copy this link", link))}>Copy AWP link</button>
      <button type="button" className="md-btn" disabled={!late.length || send.isPending} onClick={() => tell("remind", late)}>Remind {late.length ? `${late.length} yet to submit` : "coordinators"}</button>
      <button type="button" className="md-btn primary" disabled={!centres.length || send.isPending} onClick={() => tell("share", centres)}>Share AWP link</button>
    </div>
  );
}

function Consolidated({ id, title }: { id: number; title: string }) {
  const q = useQuery({ queryKey: ["pcc-cycle", id], queryFn: () => api<{ proposals: Row[] }>(`${PCC}/cycles/${id}`) });
  const [only, setOnly] = useState({ centre: "", dept: "", state: "" });
  const rows = q.data?.proposals || [];
  if (q.isLoading) return <p className="text-sm text-ink-3">Loading…</p>;
  if (q.isError) return <Banner>{errorText(q.error)}</Banner>;
  return (
    <Sheet
      title={title} file="consolidated-awp" unit={["proposal", "proposals"]} empty={rows.length ? "No proposal matches these filters." : "No proposal has been submitted in this cycle yet."}
      rows={rows.filter((row) => (!only.centre || row.centre === only.centre) && (!only.dept || row.dept === only.dept) && (!only.state || row.position === only.state))}
      tools={<>
        <Pick label="All work centres" value={only.centre} onChange={(centre) => setOnly({ ...only, centre })} options={distinct(rows.map((row) => row.centre))} />
        <Pick label="All departments" value={only.dept} onChange={(dept) => setOnly({ ...only, dept })} options={distinct(rows.map((row) => row.dept))} />
        <Pick label="All statuses" value={only.state} onChange={(state) => setOnly({ ...only, state })} options={distinct(rows.map((row) => row.position)).map((code) => [code, positionName(code)])} />
      </>}
      columns={[
        { head: "Number", value: (row: Row) => row.no, className: "mono" },
        { head: "Proposal", value: (row) => row.title, cell: (row) => <TitleCell id={row.id} title={row.title} sub={row.type} /> },
        { head: "Work centre", value: (row) => row.centre }, { head: "Department", value: (row) => row.dept, className: "mono" }, { head: "Category", value: (row) => row.category },
        { head: "Submitted", value: (row) => row.submittedAt, cell: (row) => day(row.submittedAt), className: "mono" },
        { head: "Status", value: (row) => positionName(row.position), cell: (row) => <Where code={row.position} /> },
      ]}
    />
  );
}

type CycleRow = { cycle_id: number; cycle_code: string; title: string; status: string; submission_open_at: string | null; submission_close_at: string | null; proposals: number; fy_label: string | null; fy_start: string | null; fy_end: string | null };

/** Earlier cycles. Cycles brought in from the old system may have no window recorded; the PCC can enter it here. */
function PastCycles({ cycles, all }: { cycles: CycleRow[]; all: CycleRow[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [editId, setEditId] = useState<number | null>(null);
  const [dates, setDates] = useState({ openAt: "", closeAt: "" });
  const save = useMutation({
    mutationFn: (c: CycleRow) => api(`/api/crud/v1/pcc/cycles/${c.cycle_id}`, { method: "PUT", body: JSON.stringify({ title: c.title, openAt: asInstant(dates.openAt), closeAt: asInstant(dates.closeAt) }) }),
    onSuccess: () => {
      setEditId(null);
      toast.push("Dates saved", "", "success");
      qc.invalidateQueries({ queryKey: ["pcc-cycles"] });
    },
    onError: (err) => toast.push("Could not save", errorText(err)),
  });
  const startEdit = (c: CycleRow) => {
    // Suggest the usual AWP window for that year: November and December before the year starts.
    const y = c.fy_start ? new Date(c.fy_start).getFullYear() - 1 : new Date().getFullYear();
    setDates({
      openAt: c.submission_open_at ? toLocalInput(c.submission_open_at) : `${y}-11-01T10:00`,
      closeAt: c.submission_close_at ? toLocalInput(c.submission_close_at) : `${y}-12-31T17:30`,
    });
    setEditId(c.cycle_id);
  };
  const th = "px-5 py-3 text-left text-xs font-semibold text-[var(--text3)]";
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="px-5 pt-5 pb-3">
        <h2 className="font-display text-lg font-semibold">Past cycles</h2>
      </div>
      {cycles.length === 0 ? <p className="px-5 pb-5 text-sm text-ink-3">No earlier cycles.</p> : (
        <table className="grid-table w-full text-sm">
          <thead className="border-y border-line"><tr><th className={th}>Cycle</th><th className={th}>Financial year</th><th className={th}>Window opened</th><th className={th}>Window closed</th><th className={th}>Status</th><th className={`${th} text-right`}>Proposals</th><th className={th} /></tr></thead>
          <tbody className="divide-y divide-line">
            {cycles.map((c) => {
              const on = editId === c.cycle_id;
              const later = all.some((other) => other.cycle_id !== c.cycle_id && (other.fy_start || "") > (c.fy_start || ""));
              const closeMs = new Date(dates.closeAt).getTime();
              const openMs = new Date(dates.openAt).getTime();
              const datesOk = Boolean(dates.openAt && dates.closeAt) && !Number.isNaN(openMs) && !Number.isNaN(closeMs) && closeMs > openMs;
              const mustBePast = on && later && closeMs > Date.now();
              return (
                <tr key={c.cycle_id}>
                  <td className="px-5 py-3"><div className="font-medium">{c.title}</div><div className="text-xs text-ink-3">{c.cycle_code}</div></td>
                  <td className="px-5 py-3 text-ink-2">{c.fy_label ? <>{c.fy_label}<div className="text-xs text-ink-3">{fmtDate(c.fy_start)} → {fmtDate(c.fy_end)}</div></> : "—"}</td>
                  {on ? (
                    <>
                      <td className="px-5 py-2"><input type="datetime-local" className={wcInput} value={dates.openAt} onChange={(e) => setDates({ ...dates, openAt: e.target.value })} aria-label="Window opened" /></td>
                      <td className="px-5 py-2"><input type="datetime-local" className={wcInput} min={dates.openAt} value={dates.closeAt} onChange={(e) => setDates({ ...dates, closeAt: e.target.value })} aria-label="Window closed" /></td>
                    </>
                  ) : (
                    <>
                      <td className="px-5 py-3 text-ink-2">{c.submission_open_at ? fmtDate(c.submission_open_at) : <span className="text-ink-3">Not recorded</span>}</td>
                      <td className="px-5 py-3 text-ink-2">{c.submission_close_at ? fmtDate(c.submission_close_at) : <span className="text-ink-3">Not recorded</span>}</td>
                    </>
                  )}
                  <td className="px-5 py-3"><span className="rounded-full bg-[#f1ede3] px-2.5 py-0.5 text-xs font-semibold text-wc-ink2">{c.status === "OPEN" ? "Open" : c.status === "CLOSED" ? "Closed" : c.status}</span></td>
                  <td className="px-5 py-3 text-right tabular">{c.proposals}</td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    {on ? (
                      <span className="inline-flex flex-col items-end gap-1">
                        <span className="inline-flex gap-2">
                          <button type="button" className={btnClass("outline")} onClick={() => setEditId(null)}>Cancel</button>
                          <button type="button" className={btnClass("primary")} disabled={!datesOk || mustBePast || save.isPending} onClick={() => save.mutate(c)}>Save</button>
                        </span>
                        {mustBePast ? <span className="max-w-[220px] text-left text-xs text-ink-3">A later cycle already exists, so this close date has to be one that has passed.</span> : null}
                      </span>
                    ) : (
                      <button type="button" className="text-sm font-semibold text-[var(--primary)]" onClick={() => startEdit(c)}>{c.submission_open_at && c.submission_close_at ? "Edit dates" : "Add dates"}</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

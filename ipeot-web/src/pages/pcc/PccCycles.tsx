import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { Banner } from "../../ui";
import { btnClass, fmtDate, wcInput } from "../wc/wcui";
import { cx } from "../../lib/format";

type Tab = "submissions" | "window" | "past";

function toLocalInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
          submission_open_at: string;
          submission_close_at: string;
          days_left: number;
          invited: number;
          proposals: number;
          drafts: number;
        }>;
        workCentres: Array<{
          work_centre_name: string;
          coordinator_name: string;
          submitted: number;
          drafts: number;
          last_activity: string | null;
        }>;
      }>("/api/crud/v1/pcc/cycles"),
  });
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("submissions");
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ title: "IPEOT AWP 2028-29", cycleCode: "AWP-2028-29", fyLabel: "2028-29", openAt: "", closeAt: "" });
  const [extendTo, setExtendTo] = useState("");
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState({ title: "", openAt: "", closeAt: "" });

  const cycles = q.data?.cycles || [];
  const open = cycles.find((c) => c.status === "OPEN");
  const latest = open || cycles[0];
  const past = cycles.filter((c) => c.cycle_id !== open?.cycle_id);

  const create = useMutation({
    mutationFn: () => api("/api/crud/v1/pcc/cycles", { method: "POST", body: JSON.stringify(form) }),
    onSuccess: async () => {
      setShowNew(false);
      await qc.invalidateQueries({ queryKey: ["pcc-cycles"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const extend = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/pcc/cycles/${id}/extend`, { method: "POST", body: JSON.stringify({ closeAt: extendTo, reason: reason || "Extended by PCC" }) }),
    onSuccess: () => {
      setExtendTo("");
      setReason("");
      qc.invalidateQueries({ queryKey: ["pcc-cycles"] });
      qc.invalidateQueries({ queryKey: ["pcc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const saveEdit = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/pcc/cycles/${id}`, { method: "PUT", body: JSON.stringify(edit) }),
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
    create.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.04em] text-[var(--text3)]">AWP</p>
          <h1 className="mt-1 text-[26px] font-semibold tracking-[-0.02em]">Annual Work Plan</h1>
        </div>
        <button type="button" className="rounded-xl bg-[var(--primary)] px-[22px] py-[11px] text-sm font-semibold text-white" onClick={() => setShowNew(true)}>+ New cycle</button>
      </div>
      <div className="flex gap-6 border-b border-[var(--border)] text-sm" role="tablist">
        {(
          [
            ["submissions", "Submissions"],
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
              <p className="mt-1 text-sm text-ink-3">
                Window open {fmtDate(open.submission_open_at)} → {fmtDate(open.submission_close_at)} · {open.days_left} days left
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-4">
                {[
                  ["Work centres invited", open.invited],
                  ["Have submitted", q.data?.workCentres.filter((w) => w.submitted > 0).length ?? 0],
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

          <section className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="border-b border-line px-5 py-4">
              <h2 className="font-display text-lg font-semibold">By work centre</h2>
            </div>
            {(q.data?.workCentres || []).length === 0 ? (
              <p className="px-5 py-8 text-sm text-ink-3">No work centres are invited to an open cycle.</p>
            ) : (
              <table className="min-w-full text-left text-sm">
                <thead className="bg-bg text-xs uppercase text-ink-3">
                  <tr>
                    <th className="px-5 py-3">Work centre</th>
                    <th className="px-5 py-3">Coordinator</th>
                    <th className="px-5 py-3">Submitted</th>
                    <th className="px-5 py-3">Drafts</th>
                    <th className="px-5 py-3">Last activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(q.data?.workCentres || []).map((w, i) => (
                    <tr key={i}>
                      <td className="px-5 py-3 font-medium">{w.work_centre_name}</td>
                      <td className="px-5 py-3 text-ink-2">{w.coordinator_name || "—"}</td>
                      <td className="px-5 py-3 tabular">{w.submitted}</td>
                      <td className="px-5 py-3 tabular">{w.drafts}</td>
                      <td className="px-5 py-3 text-xs text-ink-3">{w.last_activity ? new Date(w.last_activity).toLocaleString("en-IN") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : null}

      {tab === "window" ? (
        latest ? (
          <section className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold">{latest.title}</h2>
                <p className="mt-1 text-sm text-ink-3">
                  {latest.cycle_code} · {fmtDate(latest.submission_open_at)} → {fmtDate(latest.submission_close_at)}
                </p>
              </div>
              <span className={cx("rounded-full px-3 py-1 text-xs font-bold", latest.status === "OPEN" ? "bg-wc-green text-wc-green-ink" : "bg-[#f1ede3] text-wc-ink2")}>{latest.status}</span>
            </div>
            <dl className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                ["Days left", latest.status === "OPEN" ? latest.days_left : 0],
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
              {editing ? (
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
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-ink-2">
                    New close date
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
                  <button type="button" className={btnClass("primary")} disabled={!edit.title || !edit.openAt || !edit.closeAt || saveEdit.isPending} onClick={() => saveEdit.mutate(latest.cycle_id)}>
                    Save changes
                  </button>
                ) : (
                  <button
                    type="button"
                    className={btnClass("outline")}
                    onClick={() => {
                      setEdit({ title: latest.title, openAt: toLocalInput(latest.submission_open_at), closeAt: toLocalInput(latest.submission_close_at) });
                      setEditing(true);
                    }}
                  >
                    Edit
                  </button>
                )}
                <button type="button" className={btnClass("primary")} disabled={editing || !extendTo || extend.isPending} onClick={() => extend.mutate(latest.cycle_id)}>
                  Extend window
                </button>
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

      {tab === "past" ? (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="font-display text-lg font-semibold">Past cycles</h2>
          {past.length === 0 ? <p className="mt-3 text-sm text-ink-3">No earlier cycles.</p> : null}
          <ul className="mt-3 divide-y divide-line">
            {past.map((c) => (
              <li key={c.cycle_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span className="font-medium">
                  {c.title} · {c.cycle_code}
                </span>
                <span className="text-ink-3">
                  {fmtDate(c.submission_open_at)} → {fmtDate(c.submission_close_at)} · {c.status} · {c.proposals} proposals
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {showNew ? (
        <form onSubmit={onCreate} className="fixed inset-0 z-50 grid place-items-center bg-navy/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-5 shadow-pop space-y-3">
            <h3 className="font-display text-lg font-semibold">New AWP cycle</h3>
            <input className={wcInput} placeholder="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input className={wcInput} placeholder="Cycle code" required value={form.cycleCode} onChange={(e) => setForm({ ...form, cycleCode: e.target.value })} />
            <input className={wcInput} placeholder="FY label" required value={form.fyLabel} onChange={(e) => setForm({ ...form, fyLabel: e.target.value })} />
            <label className="text-xs text-ink-3">Opens<input type="datetime-local" className={cx(wcInput, "mt-1")} required value={form.openAt} onChange={(e) => setForm({ ...form, openAt: e.target.value })} /></label>
            <label className="text-xs text-ink-3">Closes<input type="datetime-local" className={cx(wcInput, "mt-1")} required value={form.closeAt} onChange={(e) => setForm({ ...form, closeAt: e.target.value })} /></label>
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

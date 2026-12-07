import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { Banner, btn, field } from "../../ui";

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
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ title: "IPEOT AWP 2028-29", cycleCode: "AWP-2028-29", fyLabel: "2028-29", openAt: "", closeAt: "" });
  const [extendTo, setExtendTo] = useState("");

  const open = (q.data?.cycles || []).find((c) => c.status === "OPEN");

  const create = useMutation({
    mutationFn: () => api("/api/crud/v1/pcc/cycles", { method: "POST", body: JSON.stringify(form) }),
    onSuccess: async () => {
      setShowNew(false);
      await qc.invalidateQueries({ queryKey: ["pcc-cycles"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const extend = useMutation({
    mutationFn: () => api(`/api/crud/v1/pcc/cycles/${open!.cycle_id}/extend`, { method: "POST", body: JSON.stringify({ closeAt: extendTo }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pcc-cycles"] }),
    onError: (err) => setError(errorText(err)),
  });

  const close = useMutation({
    mutationFn: () => api(`/api/crud/v1/pcc/cycles/${open!.cycle_id}/close`, { method: "POST", body: "{}" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pcc-cycles"] }),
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
      <div className="flex gap-6 border-b border-[var(--border)] text-sm">
        <span className="border-b-2 border-[var(--primary)] pb-2 font-semibold text-[var(--primary)]">Submissions</span>
        <span className="pb-2 text-[var(--text2)]">Window &amp; settings</span>
        <span className="pb-2 text-[var(--text2)]">Past cycles</span>
      </div>

      {error ? <Banner>{error}</Banner> : null}

      {open ? (
        <section className="rounded-2xl border border-teal/25 bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold">{open.title}</h2>
              <p className="mt-1 text-sm text-ink-3">
                Window open {new Date(open.submission_open_at).toLocaleDateString("en-IN")} → {new Date(open.submission_close_at).toLocaleDateString("en-IN")} · {open.days_left} days left
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input type="datetime-local" className={field} value={extendTo} onChange={(e) => setExtendTo(e.target.value)} />
              <button type="button" className={btn} disabled={!extendTo || extend.isPending} onClick={() => extend.mutate()}>Extend window</button>
              <button type="button" className={btn} onClick={() => close.mutate()}>Close cycle</button>
            </div>
          </div>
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
        <p className="text-sm text-ink-3">No open AWP cycle.</p>
      )}

      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-lg font-semibold">By work centre</h2>
        </div>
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
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-semibold">Past cycles</h2>
        <ul className="mt-3 divide-y divide-line">
          {(q.data?.cycles || []).map((c) => (
            <li key={c.cycle_id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
              <span className="font-medium">{c.title} · {c.cycle_code}</span>
              <span className="text-ink-3">
                {new Date(c.submission_open_at).toLocaleDateString("en-IN")} → {new Date(c.submission_close_at).toLocaleDateString("en-IN")} · {c.status} · {c.proposals} proposals
              </span>
            </li>
          ))}
        </ul>
      </section>

      {showNew ? (
        <form onSubmit={onCreate} className="fixed inset-0 z-50 grid place-items-center bg-navy/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-5 shadow-pop space-y-3">
            <h3 className="font-display text-lg font-semibold">New AWP cycle</h3>
            <input className={field} placeholder="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input className={field} placeholder="Cycle code" required value={form.cycleCode} onChange={(e) => setForm({ ...form, cycleCode: e.target.value })} />
            <input className={field} placeholder="FY label" required value={form.fyLabel} onChange={(e) => setForm({ ...form, fyLabel: e.target.value })} />
            <label className="text-xs text-ink-3">Opens<input type="datetime-local" className={`${field} mt-1`} required value={form.openAt} onChange={(e) => setForm({ ...form, openAt: e.target.value })} /></label>
            <label className="text-xs text-ink-3">Closes<input type="datetime-local" className={`${field} mt-1`} required value={form.closeAt} onChange={(e) => setForm({ ...form, closeAt: e.target.value })} /></label>
            <div className="flex gap-2 justify-end">
              <button type="button" className={btn} onClick={() => setShowNew(false)}>Cancel</button>
              <button type="submit" className={`${btn} bg-navy text-white`}>Save & invite coordinators</button>
            </div>
          </div>
        </form>
      ) : null}
    </div>
  );
}

import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";

type Dash = {
  cycle: {
    title: string;
    cycle_code: string;
    submission_close_at: string;
    days_left: number;
    invited: number;
    submitted_wcs: number;
  } | null;
  counts: {
    received: number;
    awp: number;
    unscheduled: number;
    short_term: number;
    inbox: number;
    actionsToday: number;
    actionsTotal: number;
  };
  byDepartment: Array<{ department_code: string; department_name: string; n: number }>;
};

export function PccDashboard() {
  const q = useQuery({ queryKey: ["pcc-dashboard"], queryFn: () => api<Dash>("/api/crud/v1/pcc/dashboard") });
  const d = q.data;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-8">
      <header>
        <p className="text-[11px] font-semibold tracking-[0.16em] text-teal-ink uppercase">PRAGATI · PCC · IPEOT</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-ink">
          {greet}
        </h1>
        <p className="mt-1 text-sm text-ink-3">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", year: "numeric" })}</p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Link to="/pcc/inbox" className="rounded-2xl border border-line bg-surface p-5 shadow-card transition hover:border-teal/40">
          <p className="text-xs font-semibold tracking-wide text-ink-3 uppercase">Project Center</p>
          <p className="mt-3 font-display text-4xl font-semibold tabular text-ink">{d?.counts.inbox ?? "—"}</p>
          <p className="mt-1 text-sm text-ink-2">new proposals · need a look</p>
        </Link>
        <Link to="/pcc/actions" className="rounded-2xl border border-line bg-surface p-5 shadow-card transition hover:border-teal/40">
          <p className="text-xs font-semibold tracking-wide text-ink-3 uppercase">Actions taken</p>
          <p className="mt-3 font-display text-4xl font-semibold tabular text-ink">{d?.counts.actionsTotal ?? "—"}</p>
          <p className="mt-1 text-sm text-ink-2">{d?.counts.actionsToday ?? 0} today</p>
        </Link>
        <Link to="/pcc/cycles" className="rounded-2xl border border-teal/30 bg-gradient-to-br from-[#13272a] to-[#0f6b73] p-5 text-white shadow-card">
          <p className="text-xs font-semibold tracking-wide text-white/70 uppercase">AWP window</p>
          <p className="mt-3 font-display text-4xl font-semibold tabular">{d?.cycle?.days_left ?? "—"}</p>
          <p className="mt-1 text-sm text-white/80">days left · {d?.cycle?.title || "No open cycle"}</p>
          {d?.cycle ? (
            <p className="mt-3 text-xs text-white/65">
              Closes {new Date(d.cycle.submission_close_at).toLocaleDateString("en-IN")} · {d.cycle.submitted_wcs} of {d.cycle.invited} work centres in
            </p>
          ) : null}
        </Link>
      </div>

      <section className="grid gap-4 sm:grid-cols-4">
        {[
          ["Received", d?.counts.received],
          ["AWP", d?.counts.awp],
          ["Unscheduled", d?.counts.unscheduled],
          ["Short-term", d?.counts.short_term],
        ].map(([label, n]) => (
          <div key={String(label)} className="rounded-xl border border-line bg-surface px-4 py-4">
            <p className="text-xs text-ink-3 uppercase tracking-wide">{label}</p>
            <p className="mt-1 font-display text-3xl font-semibold tabular">{n ?? 0}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-semibold">By department</h2>
        <ul className="mt-4 space-y-2">
          {(d?.byDepartment || []).map((row) => (
            <li key={row.department_code} className="flex items-center justify-between text-sm">
              <span className="text-ink-2">{row.department_name}</span>
              <span className="font-semibold tabular text-ink">{row.n}</span>
            </li>
          ))}
          {(d?.byDepartment || []).length === 0 ? <li className="text-sm text-ink-3">No proposals yet.</li> : null}
        </ul>
      </section>
    </div>
  );
}

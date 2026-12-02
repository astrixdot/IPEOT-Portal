import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, FilePlus2, KeyRound, RefreshCw, Send } from "lucide-react";
import { api } from "../../api";
import { cx } from "../../lib/format";

type Dash = {
  cycle: {
    cycle_code: string;
    title: string;
    submission_open_at: string;
    submission_close_at: string;
    days_left: number;
    work_centre_name: string;
    work_centre_type: string;
  } | null;
  counts: {
    submitted: number;
    draft: number;
    returned: number;
    scheduled: number;
    unscheduled: number;
    short_term: number;
    actionNeeded: number;
    completed3y: number;
  };
  recentUnscheduled: Array<{
    proposal_id: number;
    proposal_no: string;
    title: string;
    first_submitted_at: string;
    submitter_name: string;
    designation: string;
    org_unit_name: string;
    department_name: string;
    type_name: string;
  }>;
  projects: Array<{
    proposal_id: number;
    proposal_no: string;
    title: string;
    original_category_name: string;
    final_category_name: string;
    wc_display_label: string;
    status: string;
  }>;
  latestFromIpeot: Array<{
    notification_id: number;
    subject: string;
    body: string;
    notification_type: string;
    created_at: string;
  }>;
  coordinator: { name: string; designation: string };
};

function fmt(d?: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function WcDashboard() {
  const q = useQuery({
    queryKey: ["wc-dashboard"],
    queryFn: () => api<Dash>("/api/crud/v1/wc/dashboard"),
  });
  const d = q.data;
  const c = d?.counts;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-teal-ink uppercase">PRAGATI / {d?.cycle?.work_centre_name || "Work centre"} / Dashboard</p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink">Work Centre Coordinator Dashboard</h1>
        </div>
        <Link to="/wc/notifications" className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-2 hover:border-teal/40">
          <Bell className="size-4 text-teal" /> Notifications
        </Link>
      </header>

      {d?.cycle ? (
        <section className="relative overflow-hidden rounded-2xl border border-teal/25 bg-gradient-to-br from-[#0b2a33] via-[#0e3d45] to-[#126b6e] p-6 text-white shadow-[0_20px_50px_-28px_rgba(15,118,110,0.55)]">
          <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle at 80% 20%, rgba(45,212,191,.35), transparent 40%)" }} />
          <div className="relative flex flex-wrap items-start justify-between gap-6">
            <div>
              <span className="inline-flex rounded-md bg-emerald-400/20 px-2.5 py-1 text-[11px] font-bold tracking-wide text-emerald-200 uppercase">Window open</span>
              <h2 className="mt-3 font-display text-2xl font-semibold">{d.cycle.title}</h2>
              <p className="mt-1 text-sm text-white/70">Scheduled projects · submitted by the coordinator</p>
              <p className="mt-4 text-sm text-teal-100">Submission window closes on {fmt(d.cycle.submission_close_at)}</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link to="/wc/awp" className="inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2.5 text-sm font-semibold text-navy shadow-lg shadow-teal/30">
                  <Send className="size-4" /> Submit AWP proposal
                </Link>
                <span className="inline-flex items-center rounded-lg border border-white/20 px-4 py-2.5 text-sm text-white/80">Download sample format (PPTX)</span>
              </div>
            </div>
            <div className="grid min-w-[10rem] place-items-center rounded-xl bg-white/10 px-8 py-6 backdrop-blur">
              <p className="font-display text-5xl font-semibold tabular">{d.cycle.days_left}</p>
              <p className="mt-1 text-xs tracking-wide text-white/70 uppercase">days left</p>
            </div>
          </div>
          <div className="relative mt-6 grid gap-3 sm:grid-cols-3">
            {[
              [c?.submitted ?? 0, "projects submitted"],
              [c?.draft ?? 0, "saved as draft"],
              [c?.returned ?? 0, "returned for changes"],
            ].map(([n, label]) => (
              <div key={String(label)} className="rounded-xl bg-black/20 px-4 py-3">
                <p className="font-display text-2xl font-semibold tabular">{n}</p>
                <p className="text-xs text-white/65">{label}</p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-dashed border-line bg-surface p-6 text-sm text-ink-3">No open AWP cycle for this work centre.</section>
      )}

      <section className="grid gap-4 md:grid-cols-4">
        {[
          ["Scheduled (AWP)", c?.scheduled ?? 0, "teal"],
          ["Unscheduled", c?.unscheduled ?? 0, "cyan"],
          ["Short-term", c?.short_term ?? 0, "orange"],
          ["Action needed", c?.actionNeeded ?? 0, "rose"],
        ].map(([label, n]) => (
          <div key={String(label)} className="rounded-xl border border-line bg-surface px-4 py-4">
            <p className="text-xs font-medium tracking-wide text-ink-3 uppercase">{label}</p>
            <p className="mt-2 font-display text-3xl font-semibold tabular text-ink">{n}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_0.9fr]">
        <section className="rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-ink">New unscheduled submissions by authorised officers</h3>
              <p className="text-xs text-ink-3">Sent directly to IPEOT · you are notified of each submission</p>
            </div>
            <Link to="/wc/access" className="text-xs font-semibold text-teal-ink hover:underline">manage who can submit</Link>
          </div>
          <ul className="divide-y divide-line">
            {(d?.recentUnscheduled || []).length === 0 ? (
              <li className="px-5 py-8 text-sm text-ink-3">No recent unscheduled submissions.</li>
            ) : (
              d!.recentUnscheduled.map((item) => (
                <li key={item.proposal_id} className="px-5 py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-mono text-xs text-teal-ink">{item.proposal_no}</p>
                    <p className="text-xs text-ink-3">{fmt(item.first_submitted_at)}</p>
                  </div>
                  <p className="mt-1 text-sm font-medium text-ink">{item.title}</p>
                  <p className="mt-1 text-xs text-ink-3">
                    By {item.submitter_name} · {item.designation}
                    {item.org_unit_name ? ` · ${item.org_unit_name}` : ""}
                    {item.department_name ? ` · ${item.department_name}` : ""}
                    {item.type_name ? ` · ${item.type_name}` : ""}
                  </p>
                </li>
              ))
            )}
          </ul>
        </section>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">Latest from IPEOT</h3>
              <Link to="/wc/notifications" className="text-xs font-semibold text-teal-ink">View all</Link>
            </div>
            <ul className="mt-3 space-y-3">
              {(d?.latestFromIpeot || []).slice(0, 4).map((n) => (
                <li key={n.notification_id} className="border-l-2 border-teal/40 pl-3">
                  <p className="text-[10px] font-semibold tracking-wide text-ink-3 uppercase">{n.notification_type}</p>
                  <p className="text-sm font-medium text-ink">{n.subject}</p>
                  <p className="text-xs text-ink-3 line-clamp-2">{n.body}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5">
            <h3 className="font-display text-lg font-semibold">Quick actions</h3>
            <div className="mt-3 grid gap-2">
              <Link to="/wc/unscheduled" className={cx("flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-bg", "text-ink")}>
                <FilePlus2 className="size-4 text-teal" /> Raise unscheduled request
              </Link>
              <Link to="/wc/access" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-bg">
                <KeyRound className="size-4 text-teal" /> Authorise officer for unscheduled submission
              </Link>
              <Link to="/wc/handover" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-bg">
                <RefreshCw className="size-4 text-teal" /> Hand over coordinator charge
              </Link>
              <Link to="/wc/history" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-bg">
                Completed in last 3 years · {c?.completed3y ?? 0} · Reports available →
              </Link>
            </div>
          </div>
        </aside>
      </div>

      <section className="rounded-2xl border border-line bg-surface overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h3 className="font-display text-lg font-semibold">Proposal / project status</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-bg text-xs tracking-wide text-ink-3 uppercase">
              <tr>
                <th className="px-5 py-3 font-semibold">Proposal</th>
                <th className="px-5 py-3 font-semibold">Submitted as</th>
                <th className="px-5 py-3 font-semibold">IPEOT category</th>
                <th className="px-5 py-3 font-semibold">Current stage</th>
                <th className="px-5 py-3 font-semibold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(d?.projects || []).map((p) => (
                <tr key={p.proposal_id} className="hover:bg-bg/60">
                  <td className="px-5 py-3">
                    <p className="font-medium text-ink">{p.title || "—"}</p>
                    <p className="font-mono text-xs text-ink-3">{p.proposal_no || p.status}</p>
                  </td>
                  <td className="px-5 py-3 text-ink-2">{p.original_category_name || "—"}</td>
                  <td className="px-5 py-3 text-ink-2">{p.final_category_name || "—"}</td>
                  <td className="px-5 py-3">
                    <span className="rounded-md bg-teal/10 px-2 py-1 text-xs font-medium text-teal-ink">{p.wc_display_label || p.status}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Link to={`/wc/proposals/${p.proposal_id}`} className="text-xs font-semibold text-teal-ink hover:underline">Details →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

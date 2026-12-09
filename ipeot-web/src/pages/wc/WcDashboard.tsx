import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, ArrowRight, Download, FilePlus2, FileUp, UserCheck } from "lucide-react";
import { api } from "../../api";
import { cx } from "../../lib/format";
import {
  Card,
  DeptChip,
  Empty,
  Loading,
  PageHead,
  Pill,
  RigSkyline,
  WC_API,
  btnClass,
  categoryTone,
  fmtDate,
  fmtShort,
  fmtTime,
  fmtWhen,
  useWcContext,
  type Tone,
  type WcCycle,
} from "./wcui";

export type WcProposalRow = {
  proposal_id: number;
  proposal_no: string | null;
  status: string;
  cycle_id: number | null;
  title: string | null;
  installation_text: string | null;
  department_code: string | null;
  department_name: string | null;
  dept_short: string | null;
  section_name: string | null;
  type_name: string | null;
  submitter_name: string | null;
  submitter_designation: string | null;
  submitter_unit: string | null;
  by_coordinator: boolean;
  first_submitted_at: string | null;
  last_submitted_at: string | null;
  created_at: string;
  original_category_code: string | null;
  final_category_code: string | null;
  submitted_as: string;
  final_category: string;
  stage_label: string;
  stage_tone: Tone;
  stage_since: string | null;
  project_id: number | null;
  open_actions: number;
  is_new?: boolean;
};

type Dashboard = {
  cycle: WcCycle | null;
  fyLabel: string | null;
  counts: {
    submitted: number;
    draft: number;
    returned: number;
    fyTotal: number;
    scheduled: number;
    unscheduled: number;
    short_term: number;
    actionNeeded: number;
    completed3y: number;
  };
  recentUnscheduled: WcProposalRow[];
  projects: WcProposalRow[];
  latestFromIpeot: { notification_id: number; subject: string; notification_type: string | null; created_at: string; proposal_no: string | null; entity_id: number | null; status: string }[];
};

export function notifTone(type?: string | null): Tone {
  switch (type) {
    case "Asset submission":
      return "blue";
    case "Reminder":
      return "yellow";
    case "Follow-up":
      return "peach";
    case "Review":
      return "red";
    case "Update":
      return "green";
    default:
      return "tan";
  }
}

export function WcDashboard() {
  const navigate = useNavigate();
  const ctx = useWcContext();
  const q = useQuery({ queryKey: ["wc-dashboard"], queryFn: () => api<Dashboard>(`${WC_API}/dashboard`) });
  const d = q.data;
  const wcName = ctx.data?.workCentre?.work_centre_name || "Work centre";

  return (
    <>
      <PageHead crumbs={[{ label: "PRAGATI" }, { label: wcName }, { label: "Dashboard" }]} title="Work Centre Coordinator Dashboard" />
      {!d ? (
        <Loading label={q.isError ? "The dashboard could not be loaded." : "Loading dashboard…"} />
      ) : (
        <>
          <Hero cycle={d.cycle} counts={d.counts} />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card className="md:col-span-2" bodyClass="p-5">
              <p className="text-[12.5px] text-wc-ink2">
                All IPEOT projects of this work centre · FY {d.fyLabel || "—"} · final category as decided by IPEOT
              </p>
              <p className="mt-2 flex items-baseline gap-2">
                <span className="text-[34px] leading-none font-bold text-wc-ink tabular-nums">{d.counts.fyTotal}</span>
                <span className="text-[13px] text-wc-ink2">projects</span>
              </p>
              <MixBar parts={[d.counts.scheduled, d.counts.unscheduled, d.counts.short_term]} />
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-wc-ink2">
                <Legend color="#c98a1e" label="Scheduled (AWP)" n={d.counts.scheduled} />
                <Legend color="#f3a35c" label="Unscheduled" n={d.counts.unscheduled} />
                <Legend color="#7fb0dc" label="Short-term" n={d.counts.short_term} />
              </div>
            </Card>
            <StatCard to="/wc/notifications" title="Action needed from work centre" n={d.counts.actionNeeded} foot="Data / sample / clarification" tone="peach" />
            <StatCard to="/wc/history" title="Completed in last 3 years" n={d.counts.completed3y} foot="Reports available →" tone="green" />
          </div>

          <Card
            title={
              <span className="flex flex-wrap items-center gap-2">
                New unscheduled submissions by authorised asset officers
                {d.recentUnscheduled.filter((p) => p.is_new).length ? <Pill tone="gold">{d.recentUnscheduled.filter((p) => p.is_new).length} NEW</Pill> : null}
              </span>
            }
            right={
              <span>
                Sent directly to IPEOT · you are notified of each submission ·{" "}
                <Link to="/wc/access" className="font-semibold text-wc-gold no-underline hover:underline">
                  manage who can submit
                </Link>
              </span>
            }
          >
            {d.recentUnscheduled.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {d.recentUnscheduled.map((p) => (
                  <button
                    key={p.proposal_id}
                    type="button"
                    onClick={() => navigate(`/wc/proposals/${p.proposal_id}`)}
                    className={cx(
                      "group flex flex-col gap-1.5 rounded-[14px] border p-4 text-left transition hover:shadow-wc",
                      p.is_new ? "border-[#f3cf62] bg-wc-yellow-soft/60" : "border-wc-line bg-white",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-mono font-semibold text-wc-gold">{p.proposal_no}</span>
                      <span className="flex items-center gap-2 text-wc-ink3">
                        {p.is_new ? <i className="size-2 rounded-full bg-wc-amber" /> : null}
                        {fmtWhen(p.first_submitted_at)}
                      </span>
                    </span>
                    <span className="text-[14px] font-semibold text-wc-ink group-hover:text-wc-gold">{p.title}</span>
                    <span className="text-[12px] text-wc-ink2">
                      By {p.submitter_name} · {p.submitter_designation}
                      {p.submitter_unit ? `, ${p.submitter_unit}` : ""} · {p.dept_short} · {p.type_name}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <Empty>No unscheduled submissions by asset officers yet.</Empty>
            )}
          </Card>

          <Card title="Project-wise status — click a project for details, timeline, report & feedback" bodyClass="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-wc-line-soft bg-wc-panel text-[11.5px] tracking-wide text-wc-ink3 uppercase">
                    <th className="px-5 py-2.5 font-semibold">Proposal / project</th>
                    <th className="px-3 py-2.5 font-semibold">Submitted as</th>
                    <th className="px-3 py-2.5 font-semibold">IPEOT category</th>
                    <th className="px-3 py-2.5 font-semibold">Current stage</th>
                    <th className="px-5 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {d.projects.map((r) => (
                    <tr key={r.proposal_id} onClick={() => navigate(`/wc/proposals/${r.proposal_id}`)} className="cursor-pointer border-b border-wc-line-soft last:border-0 hover:bg-wc-yellow-soft/50">
                      <td className="px-5 py-3">
                        <p className="font-mono text-[11.5px] font-semibold text-wc-gold">{r.proposal_no}</p>
                        <p className="font-semibold text-wc-ink">{r.title}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-wc-ink2">
                          <DeptChip code={r.department_code} label={r.dept_short} />
                          <span>
                            {r.type_name} · by {r.by_coordinator ? "Coordinator" : r.submitter_name}
                          </span>
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <Pill tone={r.submitted_as === "AWP" ? "yellow" : "peach"}>{r.submitted_as}</Pill>
                      </td>
                      <td className="px-3 py-3">
                        <Pill tone={categoryTone(r.final_category_code, r.final_category)}>{r.final_category}</Pill>
                      </td>
                      <td className="px-3 py-3">
                        <Pill tone={r.stage_tone} dot>
                          {r.stage_label}
                        </Pill>
                        <p className="mt-1 text-[11.5px] text-wc-ink3">since {fmtShort(r.stage_since)}</p>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <span className="font-semibold whitespace-nowrap text-wc-gold">Details →</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!d.projects.length ? <div className="p-5"><Empty>No proposals submitted from this work centre yet.</Empty></div> : null}
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            <Card
              title="Latest from IPEOT"
              right={
                <Link to="/wc/notifications" className="font-semibold text-wc-gold no-underline hover:underline">
                  View all
                </Link>
              }
              bodyClass="p-2"
            >
              {d.latestFromIpeot.length ? (
                <ul>
                  {d.latestFromIpeot.map((n) => (
                    <li key={n.notification_id}>
                      <Link to={`/wc/notifications?id=${n.notification_id}`} className="flex items-start gap-3 rounded-xl px-3 py-2.5 no-underline hover:bg-wc-yellow-soft/60">
                        <Pill tone={notifTone(n.notification_type)} className="mt-0.5">
                          {n.notification_type || "Update"}
                        </Pill>
                        <span className="min-w-0 flex-1">
                          <span className="block font-mono text-[11.5px] text-wc-gold">{n.proposal_no || "—"}</span>
                          <span className={cx("block text-[13px] text-wc-ink", n.status === "UNREAD" && "font-semibold")}>{n.subject}</span>
                        </span>
                        <span className="text-[11.5px] whitespace-nowrap text-wc-ink3">{fmtWhen(n.created_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>Nothing from IPEOT yet.</Empty>
              )}
            </Card>
            <Card title="Quick actions" bodyClass="flex flex-col gap-2.5 p-4">
              <QuickAction to="/wc/unscheduled" icon={FilePlus2} label="+ Raise unscheduled request" primary />
              <QuickAction to="/wc/access" icon={UserCheck} label="Authorise officer for unscheduled submission" />
              <QuickAction to="/wc/handover" icon={ArrowLeftRight} label="Hand over coordinator charge" />
            </Card>
          </div>
        </>
      )}
    </>
  );
}

function Hero({ cycle, counts }: { cycle: WcCycle | null; counts: Dashboard["counts"] }) {
  if (!cycle) {
    return (
      <Card>
        <p className="text-[14px] text-wc-ink2">No AWP cycle has been announced for this work centre yet. Unscheduled requests can be raised at any time.</p>
      </Card>
    );
  }
  const open = new Date(cycle.submission_open_at).getTime();
  const close = new Date(cycle.submission_close_at).getTime();
  const now = Date.now();
  const pct = Math.min(100, Math.max(0, ((now - open) / Math.max(1, close - open)) * 100));
  const closedEarly = cycle.status === "CLOSED" && now < close;
  return (
    <section className="relative overflow-hidden rounded-[18px] border border-[#f1d98f] shadow-wc" style={{ background: "linear-gradient(115deg,#fff4cf 0%,#fffaf0 55%,#fff1c4 100%)" }}>
      <RigSkyline className="pointer-events-none absolute right-0 bottom-0 h-[130px] w-[360px]" opacity={0.55} />
      <div className="relative grid gap-6 p-6 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Pill tone={cycle.is_open ? "gold" : "gray"} className="tracking-[0.08em]">
              {cycle.is_open ? "WINDOW OPEN" : "WINDOW CLOSED"}
            </Pill>
            <span className="text-[12.5px] text-wc-ink2">{cycle.title} · scheduled projects · submitted by the coordinator</span>
          </div>
          <h2 className="mt-3 text-[20px] font-bold text-wc-ink">
            {cycle.is_open ? (
              <>
                Submission window closes on {fmtDate(cycle.submission_close_at)}, {fmtTime(cycle.submission_close_at)}
              </>
            ) : closedEarly ? (
              <>Submission window closed by IPEOT PCC · was due {fmtDate(cycle.submission_close_at)}</>
            ) : (
              <>Submission window closed on {fmtDate(cycle.submission_close_at)}, {fmtTime(cycle.submission_close_at)}</>
            )}
          </h2>
          <div className="mt-4">
            <div className="relative h-2.5 rounded-full bg-[#f6e7bd]">
              <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#e9b44c] to-[#b4721f]" style={{ width: `${pct}%` }} />
              {now < close ? <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-wc-gold shadow" style={{ left: `${pct}%` }} /> : null}
            </div>
            <div className="mt-1.5 flex justify-between text-[11.5px] text-wc-ink3">
              <span>{fmtDate(cycle.submission_open_at)}</span>
              <span className="font-semibold text-wc-ink2">Today · {fmtShort(new Date())}</span>
              <span>{fmtDate(cycle.submission_close_at)}</span>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link to="/wc/awp" className={btnClass("primary")}>
              <FileUp className="size-4" /> Submit AWP proposal
            </Link>
            <a href={`${WC_API}/template?kind=awp`} className={btnClass("outline")}>
              <Download className="size-4 text-wc-gold" /> Download sample format (PPTX)
            </a>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 self-center">
          <Tile n={cycle.is_open ? cycle.days_left : 0} label={cycle.is_open ? "days left" : "days left · closed"} accent />
          <Tile n={counts.submitted} label="projects submitted" />
          <Tile n={counts.draft} label="saved as draft" />
          <Tile n={counts.returned} label="returned for changes" warn={counts.returned > 0} />
        </div>
      </div>
    </section>
  );
}

function Tile({ n, label, accent, warn }: { n: number; label: string; accent?: boolean; warn?: boolean }) {
  return (
    <div className={cx("rounded-[14px] border bg-white/85 px-4 py-3.5 backdrop-blur-sm", accent ? "border-[#f3cf62]" : "border-wc-line")}>
      <p className={cx("text-[28px] leading-none font-bold tabular-nums", accent ? "text-wc-gold" : warn ? "text-wc-peach-ink" : "text-wc-ink")}>{n}</p>
      <p className="mt-1.5 text-[12px] text-wc-ink2">{label}</p>
    </div>
  );
}

function MixBar({ parts }: { parts: number[] }) {
  const total = parts.reduce((a, b) => a + b, 0) || 1;
  const colors = ["#c98a1e", "#f3a35c", "#7fb0dc"];
  return (
    <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-wc-line-soft">
      {parts.map((p, i) => (p ? <span key={i} style={{ width: `${(p / total) * 100}%`, background: colors[i] }} /> : null))}
    </div>
  );
}

function Legend({ color, label, n }: { color: string; label: string; n: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <i className="size-2.5 rounded-sm" style={{ background: color }} />
      {label} <b className="text-wc-ink">{n}</b>
    </span>
  );
}

function StatCard({ to, title, n, foot, tone }: { to: string; title: string; n: number; foot: string; tone: "peach" | "green" }) {
  return (
    <Link to={to} className="group flex flex-col justify-between rounded-[16px] border border-wc-line bg-white p-5 no-underline shadow-wc transition hover:border-[#f3cf62]">
      <p className="text-[13px] font-semibold text-wc-ink">{title}</p>
      <p className={cx("mt-2 text-[34px] leading-none font-bold tabular-nums", tone === "peach" ? "text-wc-peach-ink" : "text-wc-green-ink")}>{n}</p>
      <p className="mt-2 flex items-center gap-1 text-[12.5px] text-wc-ink2 group-hover:text-wc-gold">{foot}</p>
    </Link>
  );
}

function QuickAction({ to, icon: Icon, label, primary }: { to: string; icon: typeof FilePlus2; label: string; primary?: boolean }) {
  return (
    <Link
      to={to}
      className={cx(
        "flex items-center gap-3 rounded-[12px] border px-4 py-3 text-[13.5px] font-semibold no-underline transition",
        primary ? "border-transparent bg-gradient-to-b from-[#b4721f] to-[#8e5713] text-white" : "border-wc-line bg-white text-wc-ink hover:bg-wc-yellow-soft",
      )}
    >
      <Icon className={cx("size-4", primary ? "text-white" : "text-wc-gold")} />
      <span className="flex-1">{label}</span>
      <ArrowRight className="size-4 opacity-70" />
    </Link>
  );
}
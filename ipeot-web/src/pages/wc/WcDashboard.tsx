import { useMemo } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  FlaskConical,
  Hourglass,
  Inbox,
  Megaphone,
  ShieldCheck,
  UserCheck,
  XCircle,
  FileCheck2,
  type LucideIcon,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../../api";
import { cx } from "../../lib/format";
import { Card, Empty, Loading, Pill, WC_API, fmtDate, fmtWhen, useWcContext, type Tone, type WcCycle } from "./wcui";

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
  project_status?: string | null;
  open_actions: number;
  return_remarks?: string | null;
  is_new?: boolean;
};

type Dashboard = {
  cycle: WcCycle | null;
  fyLabel: string | null;
  scope?: CycleScope | null;
  cycles?: CycleScope[];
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
  access?: { submitters: number; viewers: number; expiring: number; pending: number };
  returnedAll?: number;
  newUnscheduled?: number;
};

export type CycleScope = { cycle_id: number; title: string; status: string; fy_label: string | null; is_open: boolean; period: string | null };

/** A proposal is in a cycle by its cycle, or, when it has none (unscheduled), by the year in its number. */
export function inCycle(p: { cycle_id: number | null; proposal_no: string | null }, cycle: CycleScope) {
  if (p.cycle_id != null) return Number(p.cycle_id) === Number(cycle.cycle_id);
  return Boolean(cycle.period && (p.proposal_no || "").split("/")[2] === cycle.period);
}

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

// Chart colours. The three category hues pass the colour-blind and lightness checks together;
// they sit below 3:1 on white, so the donut always carries a legend with counts.
const GOLD = "#b77900";
const CATEGORY = [
  { key: "scheduled", label: "AWP (scheduled)", color: "#c98a1e" },
  { key: "unscheduled", label: "Unscheduled", color: "#257de0" },
  { key: "short_term", label: "Short-term", color: "#00b894" },
] as const;
const INK3 = "#8a7352";
const GRID = "#f3ead2";

type Phase = "action" | "review" | "study" | "done" | "closed";
const PHASES: { id: Phase; label: string; icon: LucideIcon }[] = [
  { id: "action", label: "Needs your action", icon: BellRing },
  { id: "review", label: "Under IPEOT review", icon: Hourglass },
  { id: "study", label: "Study in progress", icon: FlaskConical },
  { id: "done", label: "Report published", icon: FileCheck2 },
  { id: "closed", label: "Not accepted", icon: XCircle },
];

function phaseOf(p: WcProposalRow): Phase {
  if (p.status === "REJECTED") return "closed";
  if (p.status === "RETURNED" || p.open_actions > 0) return "action";
  if (p.project_status === "COMPLETED") return "done";
  if (p.project_id) return "study";
  return "review";
}

export function WcDashboard() {
  const ctx = useWcContext();
  const q = useQuery({ queryKey: ["wc-dashboard"], queryFn: () => api<Dashboard>(`${WC_API}/dashboard`) });
  const d = q.data;

  const fyProjects = useMemo(() => {
    if (d?.scope) return (d.projects || []).filter((p) => inCycle(p, d.scope!));
    const period = fyPeriod(d?.fyLabel || null);
    return (d?.projects || []).filter((p) => period && (p.proposal_no || "").split("/")[2] === period);
  }, [d?.projects, d?.fyLabel, d?.scope]);

  const phases = useMemo(() => {
    const counts = Object.fromEntries(PHASES.map((p) => [p.id, 0])) as Record<Phase, number>;
    for (const p of fyProjects) counts[phaseOf(p)] += 1;
    return counts;
  }, [fyProjects]);

  const waiting = useMemo(
    () =>
      (d?.projects || [])
        .filter((p) => phaseOf(p) === "action")
        .sort((a, b) => stamp(a) - stamp(b)),
    [d?.projects],
  );

  const monthly = useMemo(() => monthlySubmissions(d?.projects || []), [d?.projects]);

  const user = ctx.data?.user;
  const coordinator = ctx.data?.isCoordinator ?? true;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const cycle = d?.cycle || ctx.data?.cycle || null;
  const pending = d?.access?.pending || 0;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12.5px] text-wc-ink3">{today}</p>
          <h1 className="mt-1 text-[30px] leading-tight font-bold tracking-[-0.01em] text-wc-ink">
            {greet}
            {user?.name ? `, ${user.name.split(" ")[0]}` : ""}
          </h1>
          <p className="mt-1 inline-flex items-center gap-1.5 text-[13.5px] text-wc-ink2">
            <ShieldCheck className="size-4 text-wc-gold" />
            {ctx.data?.workCentre?.work_centre_name || "Work centre"}
            {d?.scope ? <span className="text-wc-ink3">· {d.scope.title}{d.scope.is_open ? " (open)" : ""}</span> : d?.fyLabel ? <span className="text-wc-ink3">· FY {d.fyLabel}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {coordinator ? (
            <Link to="/wc/access" className="inline-flex h-10 items-center gap-2 rounded-[11px] border border-wc-line bg-white px-4 text-[13.5px] font-semibold text-wc-ink no-underline shadow-[0_1px_2px_rgb(0_0_0/0.06)] hover:bg-wc-yellow-soft">
              <UserCheck className="size-4 text-wc-gold" /> User access
              {pending ? <Pill tone="gold">{pending} pending</Pill> : null}
            </Link>
          ) : null}
          <Link to="/wc/unscheduled" className="wc-btn-primary inline-flex h-10 items-center gap-2 rounded-[11px] px-4 text-[13.5px] font-semibold no-underline shadow-[0_3px_10px_-6px_rgb(0_0_0/0.35)]">
            <FilePlus2 className="size-4" /> Raise unscheduled request
          </Link>
        </div>
      </header>

      {!d ? (
        <Loading label={q.isError ? "The dashboard could not be loaded." : "Loading dashboard…"} />
      ) : (
        <>
          {/* 1. Four numbers */}
          <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Kpi to="/wc/workspace" icon={BellRing} label="Waiting on you" value={waiting.length} warn />
            <Kpi to="/wc/workspace?view=projects&fy=1" icon={ClipboardList} label={d.scope ? `Projects in ${d.scope.title.replace(/^IPEOT\s+/, "")}` : `Projects in FY ${d.fyLabel || "—"}`} value={d.counts.fyTotal} />
            <Kpi to="/wc/workspace?view=projects&fy=1" icon={FlaskConical} label="Studies in progress" value={d.projects.filter((p) => phaseOf(p) === "study").length} />
            <Kpi to="/wc/history" icon={FileCheck2} label="Reports in last 3 years" value={d.counts.completed3y} />
          </section>

          {/* 2. Charts */}
          <section className="grid gap-4 lg:grid-cols-2 xl:grid-cols-[1fr_1fr_1.3fr]">
            <CycleCard cycle={cycle} counts={d.counts} />
            <Card title={d.scope ? `${d.scope.title.replace(/^IPEOT\s+/, "")} by category` : "This year by category"} bodyClass="p-4">
              <CategoryDonut counts={d.counts} />
            </Card>
            <Card title="Proposals submitted · last 12 months" bodyClass="p-4" className="lg:col-span-2 xl:col-span-1">
              <MonthlyBars rows={monthly} />
            </Card>
          </section>

          {/* 3. Stages + what to do */}
          <section className="grid gap-4 xl:grid-cols-2">
            <Card title={d.scope ? `Where ${d.scope.title.replace(/^IPEOT\s+/, "")} projects are` : "Where this year's projects are"} bodyClass="p-4">
              <StageBars counts={phases} />
            </Card>
            <WaitingList rows={waiting} />
          </section>

          {/* 4. Activity */}
          <section className="grid gap-4 xl:grid-cols-2">
            <Feed items={d.latestFromIpeot.slice(0, 5)} />
            <OfficerSubmissions rows={d.recentUnscheduled.slice(0, 4)} />
          </section>
        </>
      )}
    </div>
  );
}

function Kpi({ to, icon: Icon, label, value, warn }: { to: string; icon: LucideIcon; label: string; value: number; warn?: boolean }) {
  const hot = warn && value > 0;
  return (
    <Link to={to} className="group flex items-center gap-4 rounded-[16px] border border-wc-line bg-white px-5 py-4 no-underline shadow-wc transition hover:border-[var(--wc-card-line)]">
      <span className={cx("grid size-11 shrink-0 place-items-center rounded-[12px]", hot ? "bg-[#fde8d8] text-[#b4541a]" : "bg-wc-yellow-soft text-wc-gold")}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx("block text-[30px] leading-none font-bold tracking-[-0.02em] tabular-nums", hot ? "text-[#b4541a]" : "text-wc-ink")}>{value}</span>
        <span className="mt-1 block truncate text-[12.5px] font-semibold text-wc-ink2">{label}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-wc-ink3 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

function CycleCard({ cycle, counts }: { cycle: WcCycle | null; counts: Dashboard["counts"] }) {
  if (!cycle) {
    return (
      <Card title="AWP window" bodyClass="p-4">
        <Empty>No AWP cycle has been announced yet. Unscheduled requests can be raised at any time.</Empty>
      </Card>
    );
  }
  const open = new Date(cycle.submission_open_at).getTime();
  const close = new Date(cycle.submission_close_at).getTime();
  const pct = Math.min(100, Math.max(0, ((Date.now() - open) / Math.max(1, close - open)) * 100));
  return (
    <section className="flex flex-col rounded-[16px] border border-[var(--wc-card-line)] bg-[var(--wc-card-bg)] p-5 shadow-wc">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[14.5px] font-semibold text-wc-ink">
          <CalendarClock className="size-4 text-wc-gold" /> AWP window
        </span>
        <Pill tone={cycle.is_open ? "gold" : "gray"}>{cycle.is_open ? "Open" : "Closed"}</Pill>
      </div>
      <div className="mt-4 flex items-end gap-2">
        <span className="text-[40px] leading-none font-bold text-wc-gold tabular-nums">{cycle.is_open ? cycle.days_left : 0}</span>
        <span className="pb-1 text-[13px] text-wc-ink2">{cycle.is_open ? `days left · closes ${fmtDate(cycle.submission_close_at)}` : `closed ${fmtDate(cycle.submission_close_at)}`}</span>
      </div>
      <div className="mt-3 h-2 rounded-full bg-wc-yellow-soft" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Window elapsed">
        <div className="h-full rounded-full bg-gradient-to-r from-wc-yellow to-wc-gold" style={{ width: `${pct}%` }} />
      </div>
      <dl className="mt-auto grid grid-cols-3 gap-2 pt-5 text-center">
        <Mini n={counts.submitted} label="submitted" />
        <Mini n={counts.draft} label="drafts" />
        <Mini n={counts.returned} label="returned" warn={counts.returned > 0} />
      </dl>
      <Link to="/wc/awp" className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-semibold text-wc-gold no-underline hover:underline">
        {cycle.title} <ArrowRight className="size-3.5" />
      </Link>
    </section>
  );
}

function Mini({ n, label, warn }: { n: number; label: string; warn?: boolean }) {
  return (
    <div className="rounded-[10px] border border-wc-line bg-white py-2">
      <dd className={cx("text-[20px] leading-none font-bold tabular-nums", warn ? "text-wc-peach-ink" : "text-wc-ink")}>{n}</dd>
      <dt className="mt-1 text-[11.5px] text-wc-ink3">{label}</dt>
    </div>
  );
}

function ChartTip({ active, payload, label, unit = "proposals" }: { active?: boolean; payload?: { name?: string; value?: number; payload?: { label?: string } }[]; label?: string; unit?: string }) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div className="rounded-[10px] border border-wc-line bg-white px-3 py-2 text-[12px] shadow-wc">
      <p className="font-semibold text-wc-ink">{label || item.payload?.label || item.name}</p>
      <p className="text-wc-ink2">
        {item.value} {unit}
      </p>
    </div>
  );
}

function CategoryDonut({ counts }: { counts: Dashboard["counts"] }) {
  const data = CATEGORY.map((c) => ({ ...c, value: counts[c.key] }));
  const total = data.reduce((sum, c) => sum + c.value, 0);
  if (!total) return <Empty>No projects in this financial year yet.</Empty>;
  return (
    <div className="flex items-center gap-4">
      <div className="relative h-[160px] w-[160px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data.filter((c) => c.value)} dataKey="value" nameKey="label" innerRadius={50} outerRadius={74} paddingAngle={2} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
              {data.filter((c) => c.value).map((c) => (
                <Cell key={c.key} fill={c.color} />
              ))}
            </Pie>
            <Tooltip content={<ChartTip unit="projects" />} />
          </PieChart>
        </ResponsiveContainer>
        <span className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <span>
            <span className="block text-[24px] leading-none font-bold text-wc-ink tabular-nums">{total}</span>
            <span className="text-[11px] text-wc-ink3">projects</span>
          </span>
        </span>
      </div>
      <ul className="flex flex-1 flex-col gap-2.5 text-[12.5px]">
        {data.map((c) => (
          <li key={c.key} className="flex items-center gap-2">
            <i className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
            <span className="flex-1 text-wc-ink2">{c.label}</span>
            <span className="font-bold text-wc-ink tabular-nums">{c.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MonthlyBars({ rows }: { rows: { label: string; value: number }[] }) {
  if (!rows.some((r) => r.value)) return <Empty>No proposals submitted in the last 12 months.</Empty>;
  return (
    <div className="h-[190px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={{ fill: INK3, fontSize: 11 }} tickLine={false} axisLine={false} interval={0} />
          <YAxis allowDecimals={false} tick={{ fill: INK3, fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "#fff3cc" }} content={<ChartTip />} />
          <Bar dataKey="value" fill={GOLD} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function StageBars({ counts }: { counts: Record<Phase, number> }) {
  const total = PHASES.reduce((sum, p) => sum + counts[p.id], 0);
  if (!total) return <Empty>No projects in this financial year yet.</Empty>;
  const max = Math.max(...PHASES.map((p) => counts[p.id]));
  return (
    <ul className="flex flex-col gap-3" aria-label="Projects by stage">
      {PHASES.map(({ id, label, icon: Icon }) => (
        <li key={id} className="grid grid-cols-[26px_150px_1fr_32px] items-center gap-2" title={`${label}: ${counts[id]} of ${total}`}>
          <Icon className={cx("size-4", id === "action" && counts[id] ? "text-[#b4541a]" : "text-wc-gold")} />
          <span className="truncate text-[13px] text-wc-ink2">{label}</span>
          <span className="h-2.5 rounded-full bg-wc-line-soft">
            <span className="block h-full rounded-full" style={{ width: `${(counts[id] / max) * 100}%`, minWidth: counts[id] ? 6 : 0, background: id === "action" ? "#e8742a" : GOLD }} />
          </span>
          <span className="text-right text-[14px] font-bold text-wc-ink tabular-nums">{counts[id]}</span>
        </li>
      ))}
    </ul>
  );
}

function WaitingList({ rows }: { rows: WcProposalRow[] }) {
  const navigate = useNavigate();
  return (
    <Card
      title="Waiting on you"
      right={
        rows.length > 5 ? (
          <Link to="/wc/workspace" className="font-semibold text-wc-gold no-underline hover:underline">
            All {rows.length}
          </Link>
        ) : null
      }
      bodyClass="p-0"
    >
      {rows.length ? (
        <ul className="divide-y divide-wc-line-soft">
          {rows.slice(0, 5).map((p) => (
            <li key={p.proposal_id}>
              <button type="button" onClick={() => navigate(`/wc/proposals/${p.proposal_id}`)} className="group flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-wc-yellow-soft/50">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#fde8d8] text-[#b4541a]">
                  {p.status === "RETURNED" ? <ArrowLeftRight className="size-4" /> : <BellRing className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold text-wc-ink group-hover:text-wc-gold">{p.title}</span>
                  <span className="block truncate text-[12px] text-wc-ink3">
                    <span className="font-mono text-wc-gold">{p.proposal_no}</span> · {p.status === "RETURNED" ? "Returned for changes" : `${p.open_actions} request${p.open_actions > 1 ? "s" : ""} from IPEOT`}
                  </span>
                </span>
                <span className="shrink-0 text-[11.5px] text-wc-ink3">{fmtWhen(p.stage_since || p.last_submitted_at || p.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
          <CheckCircle2 className="size-8 text-[#5aa469]" />
          <p className="text-[13.5px] font-semibold text-wc-ink">All caught up</p>
          <p className="text-[12.5px] text-wc-ink3">IPEOT has everything it asked for.</p>
        </div>
      )}
    </Card>
  );
}

function Feed({ items }: { items: Dashboard["latestFromIpeot"] }) {
  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <Megaphone className="size-4 text-wc-gold" /> Latest from IPEOT
        </span>
      }
      right={
        <Link to="/wc/workspace" className="font-semibold text-wc-gold no-underline hover:underline">
          View all
        </Link>
      }
      bodyClass="p-2"
    >
      {items.length ? (
        <ul>
          {items.map((n) => (
            <li key={n.notification_id}>
              <Link to={`/wc/workspace?id=${n.notification_id}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 no-underline hover:bg-wc-yellow-soft/60">
                <span className={cx("size-2 shrink-0 rounded-full", n.status === "UNREAD" ? "bg-wc-amber" : "bg-transparent")} aria-label={n.status === "UNREAD" ? "Unread" : undefined} />
                <Pill tone={notifTone(n.notification_type)}>{n.notification_type || "Update"}</Pill>
                <span className={cx("min-w-0 flex-1 truncate text-[13px] text-wc-ink", n.status === "UNREAD" && "font-semibold")}>{n.subject}</span>
                <span className="text-[11.5px] whitespace-nowrap text-wc-ink3">{fmtWhen(n.created_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nothing from IPEOT yet.</Empty>
      )}
    </Card>
  );
}

function OfficerSubmissions({ rows }: { rows: WcProposalRow[] }) {
  const navigate = useNavigate();
  const fresh = rows.filter((p) => p.is_new).length;
  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <Inbox className="size-4 text-wc-gold" /> From your officers
          {fresh ? <Pill tone="gold">{fresh} new</Pill> : null}
        </span>
      }
      right={
        <Link to="/wc/access" className="font-semibold text-wc-gold no-underline hover:underline">
          Who can submit
        </Link>
      }
      bodyClass="p-2"
    >
      {rows.length ? (
        <ul>
          {rows.map((p) => (
            <li key={p.proposal_id}>
              <button type="button" onClick={() => navigate(`/wc/proposals/${p.proposal_id}`)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-wc-yellow-soft/60">
                <span className={cx("size-2 shrink-0 rounded-full", p.is_new ? "bg-wc-amber" : "bg-transparent")} />
                <span className="min-w-0 flex-1">
                  <span className={cx("block truncate text-[13px] text-wc-ink", p.is_new && "font-semibold")}>{p.title}</span>
                  <span className="block truncate text-[11.5px] text-wc-ink3">
                    {p.submitter_name} · {p.dept_short}
                  </span>
                </span>
                <span className="text-[11.5px] whitespace-nowrap text-wc-ink3">{fmtWhen(p.first_submitted_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No unscheduled submissions by your officers yet.</Empty>
      )}
    </Card>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthlySubmissions(projects: WcProposalRow[]) {
  const now = new Date();
  const rows = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: MONTHS[d.getMonth()], value: 0 };
  });
  const index = new Map(rows.map((r, i) => [r.key, i]));
  for (const p of projects) {
    if (!p.first_submitted_at) continue;
    const d = new Date(p.first_submitted_at);
    const i = index.get(`${d.getFullYear()}-${d.getMonth()}`);
    if (i !== undefined) rows[i].value += 1;
  }
  return rows;
}

function stamp(p: WcProposalRow) {
  return new Date(p.stage_since || p.last_submitted_at || p.created_at).getTime();
}

function fyPeriod(fyLabel: string | null) {
  const match = /^(\d{4})-(\d{2})$/.exec(fyLabel || "");
  return match ? `${match[1].slice(2)}-${match[2]}` : null;
}

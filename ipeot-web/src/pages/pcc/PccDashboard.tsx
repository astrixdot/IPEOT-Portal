import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, Building2, CalendarClock, CornerUpLeft, Hammer, Inbox, Stamp, Users } from "lucide-react";
import { api } from "../../api";

type Dash = {
  year: string;
  years: Array<{ year: string; title: string; status: string }>;
  cycle: {
    title: string;
    submission_open_at: string | null;
    submission_close_at: string | null;
    days_left: number | null;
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
  flow: { project_center: number; with_departments: number; published: number; returned: number; tac: number; in_execution: number };
};

/** Fixed category colours, checked for colour-blind separation; each always sits beside its label and count. */
const CATEGORY = [
  { key: "awp", label: "AWP (scheduled)", color: "#e0a100" },
  { key: "unscheduled", label: "Unscheduled", color: "#8d5b00" },
  { key: "short_term", label: "Short-term", color: "#0a7fb0" },
] as const;

const card = "rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(42,29,22,.06)]";
const heading = "text-[15px] font-semibold text-[var(--text)]";
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—");

export function PccDashboard() {
  const [year, setYear] = useState("all");
  const q = useQuery({
    queryKey: ["pcc-dashboard", year],
    queryFn: () => api<Dash>(`/api/crud/v1/pcc/dashboard?year=${encodeURIComponent(year)}`),
    placeholderData: (previous) => previous,
  });
  const d = q.data;
  const yearName = year === "all" ? "All years" : d?.years.find((row) => row.year === year)?.title || year;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const cats = CATEGORY.map((c) => ({ ...c, n: Number(d?.counts[c.key] || 0) }));
  const flow = [
    { label: "At the PCC", n: d?.flow?.project_center ?? d?.counts.inbox ?? 0, to: "/pcc/inbox", icon: Inbox },
    { label: "Returned", n: d?.flow?.returned ?? 0, to: "/pcc/mis", icon: CornerUpLeft },
    { label: "With departments", n: d?.flow?.with_departments ?? 0, to: "/pcc/mis", icon: Building2 },
    { label: "At TAC", n: d?.flow?.tac ?? 0, to: "/pcc/tac", icon: Users },
    { label: "Approved", n: d?.flow?.published ?? 0, to: "/pcc/mis", icon: BadgeCheck },
    { label: "In execution", n: d?.flow?.in_execution ?? 0, to: "/pcc/mis", icon: Hammer },
  ];

  return (
    <>
      <p className="text-xs tracking-[0.04em] text-[var(--text3)]">{today}</p>
      <h1 className="mt-1 mb-6 text-[26px] font-semibold tracking-[-0.02em]">
        {greet}
      </h1>

      <section className="grid grid-cols-1 gap-[18px] md:grid-cols-3">
        <Link to="/pcc/inbox" className={`${card} group flex min-h-[136px] flex-col justify-between px-6 py-5 no-underline`}>
          <span className="flex items-center justify-between text-[13px] font-medium text-[var(--text2)]">
            Project Center
            <span className="grid size-9 place-items-center rounded-lg bg-[var(--tint)] text-[var(--tint-text)]"><Inbox className="size-[18px]" strokeWidth={1.8} /></span>
          </span>
          <span>
            <span className="block text-[40px] leading-none font-semibold tracking-[-0.03em] text-[var(--text)] tabular-nums">{d?.counts.inbox ?? "—"}</span>
            <span className="mt-1.5 flex items-center gap-1 text-[13px] text-[var(--text3)]">
              proposals to route <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </span>
        </Link>
        <Tile to="/pcc/actions" label="Actions taken" icon={Stamp} value={d?.counts.actionsTotal} note={`${d?.counts.actionsToday ?? 0} today`} />
        <CycleTile cycle={d?.cycle || null} />
      </section>

      <div className="mt-[22px] mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-[var(--text2)]">
          Category, departments and where proposals stand are for <b className="font-semibold text-[var(--text)]">{yearName}</b>
        </p>
        <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 text-[13px] text-[var(--text2)]">
          Year
          <select className="bg-transparent font-semibold text-[var(--text)] outline-none" aria-label="Year" value={year} onChange={(event) => setYear(event.target.value)}>
            <option value="all">All years</option>
            {(d?.years || []).map((row) => (
              <option key={row.year} value={row.year}>{row.title}{row.status === "OPEN" ? " · open" : ""}</option>
            ))}
          </select>
        </label>
      </div>

      <section className="grid grid-cols-1 gap-[18px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className={`${card} p-6`}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={heading}>Proposals by category</h2>
            <Link to="/pcc/mis" className="text-[13px] font-medium text-[var(--primary)] no-underline">Open MIS</Link>
          </div>
          <Donut data={cats} />
        </div>
        <div className={`${card} p-6`}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={heading}>Proposals per department</h2>
            <span className="text-xs text-[var(--text3)]">{yearName}</span>
          </div>
          <DeptBars rows={d?.byDepartment || []} />
        </div>
      </section>

      <section className={`${card} mt-[18px] px-6 pt-5 pb-6`}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={heading}>Where proposals stand</h2>
          <span className="text-xs text-[var(--text3)]">{yearName}</span>
        </div>
        <ol className="mt-5 grid grid-cols-2 gap-y-6 sm:grid-cols-3 xl:grid-cols-6">
          {flow.map((step, i) => (
            <li key={step.label} className="relative">
              {i < flow.length - 1 ? <span aria-hidden className="absolute top-[19px] right-3 left-[52px] hidden h-px bg-[var(--border)] xl:block" /> : null}
              <Link to={step.to} className="group relative flex flex-col items-start no-underline">
                <span className="grid size-10 place-items-center rounded-full border border-[var(--border)] bg-[var(--tint)] text-[var(--tint-text)] transition-colors group-hover:border-[var(--primary)]">
                  <step.icon className="size-[18px]" strokeWidth={1.8} />
                </span>
                <b className="mt-3 text-[24px] leading-none font-semibold tracking-[-0.02em] text-[var(--text)] tabular-nums">{step.n}</b>
                <span className="mt-1 text-[13px] text-[var(--text2)] group-hover:text-[var(--text)]">{step.label}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function Tile({ to, label, icon: Icon, value, note }: { to: string; label: string; icon: typeof Inbox; value?: number; note: string }) {
  return (
    <Link to={to} className={`${card} flex min-h-[136px] flex-col justify-between px-6 py-5 no-underline`}>
      <span className="flex items-center justify-between text-[13px] font-medium text-[var(--text2)]">
        {label}
        <span className="grid size-9 place-items-center rounded-lg bg-[var(--tint)] text-[var(--tint-text)]"><Icon className="size-[18px]" strokeWidth={1.8} /></span>
      </span>
      <span>
        <span className="block text-[40px] leading-none font-semibold tracking-[-0.03em] text-[var(--text)] tabular-nums">{value ?? "—"}</span>
        <span className="mt-1.5 block text-[13px] text-[var(--text3)]">{note}</span>
      </span>
    </Link>
  );
}

function CycleTile({ cycle }: { cycle: Dash["cycle"] }) {
  const invited = Number(cycle?.invited || 0);
  const done = Number(cycle?.submitted_wcs || 0);
  const pct = invited ? Math.round((done / invited) * 100) : 0;
  return (
    <Link to="/pcc/cycles" className={`${card} flex min-h-[136px] flex-col justify-between px-6 py-5 no-underline`}>
      <span className="flex items-center justify-between text-[13px] font-medium text-[var(--text2)]">
        {cycle?.title || "AWP window"}
        <span className="grid size-9 place-items-center rounded-lg bg-[var(--tint)] text-[var(--tint-text)]"><CalendarClock className="size-[18px]" strokeWidth={1.8} /></span>
      </span>
      {cycle ? (
        <span>
          {cycle.submission_close_at ? (
            <span className="flex items-baseline gap-2">
              <span className="text-[40px] leading-none font-semibold tracking-[-0.03em] text-[var(--text)] tabular-nums">{cycle.days_left}</span>
              <span className="text-[13px] text-[var(--text3)]">days left · closes {day(cycle.submission_close_at)}</span>
            </span>
          ) : (
            <span className="flex items-center gap-2 text-[13px] text-[var(--text2)]">
              <span className="rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-xs font-semibold text-[var(--tint-text)]">Dates not set</span>
              Set them in AWP Cycles
            </span>
          )}
          <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-[var(--track)]" role="img" aria-label={`${done} of ${invited} work centres have submitted`}>
            <span className="block h-full rounded-full bg-[var(--primary)]" style={{ width: `${pct}%` }} />
          </span>
          <span className="mt-1.5 block text-xs text-[var(--text3)]">
            {done} of {invited} work centres have submitted
          </span>
        </span>
      ) : (
        <span className="text-[13px] text-[var(--text3)]">No window is open. Start one from AWP Cycles.</span>
      )}
    </Link>
  );
}

/** Donut with a 2px gap between slices, the total in the middle; hovering a slice or its legend row shows that slice. */
function Donut({ data }: { data: Array<{ key: string; label: string; color: string; n: number }> }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = data.reduce((s, x) => s + x.n, 0);
  const R = 62;
  const C = 2 * Math.PI * R;
  const gap = data.filter((x) => x.n).length > 1 ? 2 : 0;
  const active = data.find((x) => x.key === hover);
  let offset = 0;
  const slices = data.map((x) => {
    const len = total ? (x.n / total) * C : 0;
    const s = { ...x, len, offset };
    offset += len;
    return s;
  });
  return (
    <div className="mt-5 flex flex-wrap items-center gap-8">
      <div className="relative size-[168px] shrink-0">
        <svg viewBox="0 0 168 168" className="size-full -rotate-90" role="img" aria-label={`Proposals by category: ${data.map((x) => `${x.label} ${x.n}`).join(", ")}`}>
          <circle cx="84" cy="84" r={R} fill="none" stroke="var(--track)" strokeWidth="22" />
          {slices.map((x) =>
            x.n ? (
              <circle
                key={x.key}
                cx="84"
                cy="84"
                r={R}
                fill="none"
                stroke={x.color}
                strokeWidth={hover === x.key ? 26 : 22}
                strokeDasharray={`${Math.max(0.5, x.len - gap)} ${C}`}
                strokeDashoffset={-x.offset}
                opacity={hover && hover !== x.key ? 0.4 : 1}
                className="transition-all"
                onMouseEnter={() => setHover(x.key)}
                onMouseLeave={() => setHover(null)}
              >
                <title>{`${x.label}: ${x.n}`}</title>
              </circle>
            ) : null,
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-[28px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{active ? active.n : total}</div>
            <div className="mx-auto mt-1 max-w-[90px] text-[11px] leading-tight text-[var(--text3)]">{active ? active.label : "proposals"}</div>
          </div>
        </div>
      </div>
      <ul className="grid min-w-[220px] flex-1 gap-1">
        {data.map((x) => (
          <li
            key={x.key}
            className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors ${hover === x.key ? "bg-[var(--tint)]" : ""}`}
            onMouseEnter={() => setHover(x.key)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: x.color }} />
            <span className="flex-1 text-[var(--text2)]">{x.label}</span>
            <b className="font-semibold text-[var(--text)] tabular-nums">{x.n}</b>
            <span className="w-10 text-right text-xs text-[var(--text3)] tabular-nums">{total ? Math.round((x.n / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One bar per department, longest first, the count at the end of each bar. */
function DeptBars({ rows }: { rows: Dash["byDepartment"] }) {
  const max = Math.max(1, ...rows.map((x) => x.n));
  if (!rows.length) return <p className="mt-6 text-sm text-[var(--text3)]">No proposals yet.</p>;
  return (
    <ul className="mt-5 grid gap-2.5">
      {rows.map((r) => {
        const name = (r.department_name.split(":")[1] || r.department_name).trim();
        return (
          <li key={r.department_code} className="group grid grid-cols-[minmax(0,190px)_minmax(0,1fr)_44px] items-center gap-3 text-sm" title={`${r.department_code} · ${name}: ${r.n} proposals`}>
            <span className="truncate text-[var(--text2)]"><b className="mr-1.5 font-semibold text-[var(--text)]">{r.department_code}</b>{name}</span>
            <span className="h-[18px] overflow-hidden rounded-[4px] bg-[var(--track)]">
              <span className="block h-full rounded-[4px] bg-[#e0a100] transition-[filter] group-hover:brightness-90" style={{ width: `${Math.max(2, (r.n / max) * 100)}%` }} />
            </span>
            <b className="text-right font-semibold text-[var(--text)] tabular-nums">{r.n}</b>
          </li>
        );
      })}
    </ul>
  );
}

import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";

type Dash = {
  cycle: {
    title: string;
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
  flow: { project_center: number; with_departments: number; published: number; returned: number };
};

export function PccDashboard() {
  const q = useQuery({ queryKey: ["pcc-dashboard"], queryFn: () => api<Dash>("/api/crud/v1/pcc/dashboard") });
  const d = q.data;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const received = d?.counts.received || 0;
  const awp = d?.counts.awp || 0;
  const uns = d?.counts.unscheduled || 0;
  const st = d?.counts.short_term || 0;
  const total = Math.max(received, awp + uns + st, 1);
  const a1 = (awp / total) * 100;
  const a2 = a1 + (uns / total) * 100;
  const elapsed = d?.cycle ? Math.min(100, Math.max(8, 100 - (d.cycle.days_left / 45) * 100)) : 0;
  const depts = d?.byDepartment || [];
  const max = Math.max(1, ...depts.map((x) => x.n));
  const flow = [
    ["Project Center", d?.flow?.project_center ?? d?.counts.inbox ?? 0, "/pcc/inbox"],
    ["With departments", d?.flow?.with_departments ?? 0, "/pcc/mis"],
    ["TAC", 0, "/pcc/tac"],
    ["In execution", 0, "/pcc/mis"],
    ["Published", d?.flow?.published ?? 0, "/pcc/reports"],
  ] as const;

  const card = "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[0_1px_2px_rgba(42,29,22,.06)]";

  return (
    <>
      <p className="text-xs tracking-[0.04em] text-[var(--text3)]">{today}</p>
      <h1 className="mt-1 mb-6 text-[26px] font-semibold tracking-[-0.02em]">{greet}</h1>

      <section className="grid grid-cols-1 gap-[18px] lg:grid-cols-3">
        <Link to="/pcc/inbox" className="flex min-h-[150px] flex-col rounded-xl px-6 py-[22px] no-underline" style={{ background: "var(--hero)", color: "var(--hero-text)" }}>
          <span className="text-[13px] font-medium text-[var(--hero-sub)]">Project Center</span>
          <span className="mt-2.5 text-[44px] leading-none font-semibold tracking-[-0.03em]">{d?.counts.inbox ?? 0}</span>
          <span className="mt-1 text-[13px] text-[var(--hero-sub)]">new proposals need a look</span>
        </Link>
        <Link to="/pcc/actions" className={`${card} flex min-h-[150px] flex-col no-underline`}>
          <span className="text-[13px] font-medium text-[var(--text2)]">Actions taken</span>
          <span className="mt-2.5 text-[44px] leading-none font-semibold tracking-[-0.03em]">{d?.counts.actionsTotal ?? 0}</span>
          <span className="mt-1 text-[13px] text-[var(--text3)]">{d?.counts.actionsToday ?? 0} today</span>
        </Link>
        <Link to="/pcc/cycles" className={`${card} flex min-h-[150px] items-center gap-[18px] no-underline`}>
          <div
            className="grid size-[86px] shrink-0 place-items-center rounded-full"
            style={{ background: `conic-gradient(var(--c1) 0 ${elapsed}%, var(--track) ${elapsed}% 100%)` }}
            aria-label="AWP window elapsed"
          >
            <div className="grid size-[64px] place-items-center rounded-full bg-[var(--surface)] text-center">
              <div>
                <div className="text-xl leading-none font-semibold">{d?.cycle?.days_left ?? "—"}</div>
                <div className="text-[10px] text-[var(--text3)]">days</div>
              </div>
            </div>
          </div>
          <span>
            <span className="block text-[13px] font-medium text-[var(--text2)]">{d?.cycle?.title || "No open AWP"}</span>
            <span className="mt-1.5 block text-[13px] text-[var(--text3)]">
              {d?.cycle ? `Closes ${new Date(d.cycle.submission_close_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · ${d.cycle.submitted_wcs} of ${d.cycle.invited} in` : "— days left"}
            </span>
          </span>
        </Link>
      </section>

      <section className="mt-[18px] grid grid-cols-1 gap-[18px] lg:grid-cols-[1.2fr_1fr]">
        <div className={card}>
          <div className="mb-4 text-xs font-semibold tracking-[0.06em] text-[var(--text3)]">BY DEPARTMENT</div>
          <div className="flex items-center gap-[18px]">
            <div
              className="grid size-[130px] shrink-0 place-items-center rounded-full"
              style={{ background: `conic-gradient(var(--c1) 0 ${a1}%, var(--c2) ${a1}% ${a2}%, var(--c3) ${a2}% 100%)` }}
            >
              <div className="grid size-[92px] place-items-center rounded-full bg-[var(--surface)] text-center">
                <div>
                  <div className="text-[26px] leading-none font-semibold">{received}</div>
                  <div className="text-[11px] text-[var(--text3)]">received</div>
                </div>
              </div>
            </div>
            <ul className="grid gap-2.5 text-[var(--text2)]">
              <li className="before:mr-2.5 before:inline-block before:size-[9px] before:rounded-full before:bg-[var(--c1)] before:content-['']">AWP · {awp}</li>
              <li className="before:mr-2.5 before:inline-block before:size-[9px] before:rounded-full before:bg-[var(--c2)] before:content-['']">Unscheduled · {uns}</li>
              <li className="before:mr-2.5 before:inline-block before:size-[9px] before:rounded-full before:bg-[var(--c3)] before:content-['']">Short-term · {st}</li>
            </ul>
          </div>
        </div>
        <div className={card}>
          <div className="mb-4 text-xs font-semibold tracking-[0.06em] text-[var(--text3)]">PROPOSALS PER DEPARTMENT</div>
          <div className="flex h-[130px] items-end gap-3.5 pt-2.5">
            {depts.map((dept, i) => (
              <div key={dept.department_code} className="flex h-full w-11 flex-col items-center justify-end">
                <span className="mb-1 text-xs font-semibold">{dept.n}</span>
                <div className="w-full rounded-t-lg" style={{ height: Math.round((dept.n / max) * 100), background: i === 0 ? "var(--c1)" : "var(--c2)" }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3.5">
            {depts.map((dept) => (
              <span key={dept.department_code} className="w-11 text-center text-xs text-[var(--text3)]">{dept.department_code}</span>
            ))}
          </div>
        </div>
      </section>

      <section className={`${card} mt-[18px]`}>
        <div className="mb-1.5 text-xs font-semibold tracking-[0.06em] text-[var(--text3)]">FLOW</div>
        <div className="grid grid-cols-2 md:grid-cols-5">
          {flow.map(([label, n, href], i) => (
            <Link key={label} to={href} className="relative pt-[22px] text-[var(--text)] no-underline">
              <span className="absolute top-[5px] right-0 left-0 h-0.5 bg-[var(--border)]" />
              <span className={`absolute top-0 left-0 size-3 rounded-full border-2 border-[var(--c2)] ${i === 0 ? "border-[var(--c1)] bg-[var(--c1)]" : "bg-[var(--surface)]"}`} />
              <b className="block text-[26px] font-semibold tracking-[-0.02em]">{n}</b>
              <span className="text-[13px] text-[var(--text2)]">{label}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

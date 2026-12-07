import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { useSession } from "../auth";

const NAV = [
  { to: "/pcc", label: "Dashboard", end: true, badgeKey: null as null | "inbox" | "actions" },
  { to: "/pcc/inbox", label: "Project Center", badgeKey: "inbox" as const },
  { to: "/pcc/actions", label: "Actions taken", badgeKey: "actions" as const, divider: true },
  { to: "/pcc/cycles", label: "AWP Cycles" },
  { to: "/pcc/tac", label: "TAC" },
  { to: "/pcc/reports", label: "Reports & Closure", divider: true },
  { to: "/pcc/mis", label: "MIS" },
  { to: "/pcc/knowledge", label: "Knowledge & AI", divider: true },
  { to: "/pcc/work-centres", label: "Work Centres" },
  { to: "/pcc/notifications", label: "Notifications" },
  { to: "/pcc/audit", label: "Audit Trail" },
];

const THEMES = [
  ["ongc", "ONGC Gold"],
  ["sand", "Sand"],
  ["forest", "Forest"],
  ["slate", "Slate"],
  ["oxblood", "Oxblood"],
  ["blush", "Burgundy Light"],
  ["maroon", "Maroon & Gold"],
  ["rose", "Wine & Rosewood"],
  ["plum", "Plum"],
  ["garnet", "Garnet & Charcoal"],
  ["teal", "Teal"],
  ["navy", "Navy"],
  ["bright", "Bright yellow"],
] as const;

type ThemeId = (typeof THEMES)[number][0];

function applyTheme(next: ThemeId) {
  document.documentElement.dataset.theme = next;
  localStorage.setItem("pragati-theme", next);
}

export function PccShell() {
  const session = useSession();
  const user = session.data?.user;
  const navigate = useNavigate();
  const [theme, setTheme] = useState<ThemeId>((document.documentElement.dataset.theme as ThemeId) || "blush");
  const queryClient = useQueryClient();
  const dash = useQuery({
    queryKey: ["pcc-dashboard"],
    queryFn: () =>
      api<{
        cycle: { title: string; submission_close_at: string; days_left: number } | null;
        counts: { inbox: number; actionsTotal: number };
      }>("/api/crud/v1/pcc/dashboard"),
  });

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    queryClient.clear();
    navigate("/login", { replace: true });
  }

  const badges: Record<string, number> = {
    inbox: dash.data?.counts.inbox || 0,
    actions: dash.data?.counts.actionsTotal || 0,
  };
  const close = dash.data?.cycle?.submission_close_at
    ? new Date(dash.data.cycle.submission_close_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

  function chooseTheme(next: ThemeId) {
    setTheme(next);
    applyTheme(next);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]" style={{ fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif" }}>
      <header className="flex flex-wrap items-center gap-4 border-b border-[var(--border)] bg-[var(--surface)] px-7 py-3.5">
        <div className="flex items-baseline">
          <span className="text-[17px] font-bold tracking-[0.22em] text-[var(--primary)]">PRAGATI</span>
          <small className="ml-2.5 text-xs font-medium tracking-normal text-[var(--text3)]">IPEOT · ONGC</small>
        </div>
        <input
          className="mx-auto hidden h-10 max-w-[520px] min-w-[180px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text3)] md:block"
          placeholder="Search proposals, work centres…"
        />
        <div className="ml-auto flex items-center gap-[18px] text-sm">
          <div className="flex max-w-full flex-wrap gap-1.5" role="group" aria-label="Palette">
            {THEMES.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={theme === id}
                onClick={() => chooseTheme(id)}
                className={`rounded-full border px-3 py-1.5 text-xs ${
                  theme === id
                    ? "border-[var(--primary)] bg-[var(--primary)] font-semibold text-[var(--on-primary,#fff)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text2)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="font-medium text-[var(--accent)]">Ask AI</span>
          <NavLink to="/pcc/notifications" className="font-medium text-[var(--accent)] no-underline">
            Alerts
          </NavLink>
          <button type="button" onClick={logout} className="text-left">
            <b className="block text-sm font-semibold text-[var(--text)]">{user?.name || "PCC Officer"}</b>
            <span className="block text-xs text-[var(--text3)]">AWP Cell · IPEOT Panvel</span>
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="PCC navigation" className="flex w-[240px] shrink-0 flex-col gap-0.5 bg-[var(--sidebar)] px-3.5 py-[22px]">
          {NAV.map((item) => (
            <span key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-[10px] px-3.5 py-2.5 text-sm no-underline ${
                    isActive ? "bg-[var(--sb-active)] font-semibold text-[var(--sb-active-text)]" : "text-[var(--sidebar-text)]"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>{item.label}</span>
                    {item.badgeKey && badges[item.badgeKey] ? (
                      <i className={`rounded-full px-2 py-px text-[11px] font-bold not-italic ${isActive ? "bg-white/90 text-[var(--primary)]" : "bg-[var(--nav-line)] text-[var(--sidebar-text)]"}`}>
                        {badges[item.badgeKey]}
                      </i>
                    ) : null}
                  </>
                )}
              </NavLink>
              {item.divider ? <hr className="my-2.5 border-0 border-t border-[var(--nav-line)]" /> : null}
            </span>
          ))}
          <div className="flex-1" />
          <p className="px-3.5 py-3 text-xs leading-relaxed text-[var(--text3)]">
            {dash.data?.cycle?.title || "AWP"} open
            <br />
            closes {close}
          </p>
        </nav>
        <main className="min-w-0 flex-1 px-9 py-8">
          <div className="mx-auto flex max-w-[1240px] flex-col">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

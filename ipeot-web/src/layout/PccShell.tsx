import { useEffect, useRef, useState, type FormEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  BookOpen,
  Building2,
  CalendarRange,
  BadgeCheck,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  FileBarChart,
  FileText,
  Flag,
  FolderKanban,
  History,
  Users,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  ScrollText,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Stamp,
  X,
} from "lucide-react";
import { api } from "../api";
import { can, isMasterApprover, isPccCoordinator } from "../access";
import { SECTIONS, TITLES, screenOf, sectionOf } from "../pages/masters/sections";
import { useSession } from "../auth";
import { cx, initials } from "../lib/format";
import { Count, RigSkyline } from "../pages/wc/wcui";
import { ImpersonationBar } from "./ImpersonationBar";
import { InstituteSwitch } from "./InstituteSwitch";

type BadgeKey = "inbox" | "actions";
type NavItem = { to: string; label: string; icon: typeof Bell; end?: boolean; badgeKey?: BadgeKey; divider?: boolean; permission?: string };

/** Master data groups, as in the wireframe: they open under "Master data" in the sidebar. */
const GROUP_ICONS: Record<string, typeof Bell> = { home: LayoutGrid, approvals: BadgeCheck, people: Users, organisation: Building2, studies: FileText, workflow: Flag, log: History };

const NAV: NavItem[] = [
  { to: "/pcc", label: "Dashboard", icon: LayoutDashboard, end: true, permission: "PCC_DASHBOARD" },
  { to: "/pcc/inbox", label: "Project Center", icon: FolderKanban, badgeKey: "inbox", permission: "PCC_PROJECT_CENTER" },
  { to: "/pcc/actions", label: "Actions taken", icon: Stamp, badgeKey: "actions", divider: true, permission: "PCC_ACTIONS_READ" },
  { to: "/pcc/cycles", label: "AWP Cycles", icon: CalendarRange, permission: "PCC_CYCLE_MANAGE" },
  { to: "/pcc/tac", label: "TAC", icon: ClipboardList, permission: "PCC_TAC_MANAGE" },
  { to: "/pcc/reports", label: "Reports & Closure", icon: FileBarChart, divider: true, permission: "PCC_REPORTS_READ" },
  { to: "/pcc/mis", label: "MIS", icon: ScrollText, permission: "PCC_MIS_READ" },
  { to: "/pcc/knowledge", label: "Knowledge & AI", icon: Sparkles, divider: true, permission: "PCC_KNOWLEDGE_READ" },
  { to: "/pcc/work-centres", label: "Work Centres", icon: Building2, divider: true, permission: "PCC_WORK_CENTRES" },
  { to: "/pcc/masters", label: "Master data", icon: LayoutGrid },
  { to: "/pcc/notifications", label: "Notifications", icon: Bell, permission: "NOTIF_READ" },
  { to: "/pcc/audit", label: "Audit Trail", icon: Shield, permission: "PCC_AUDIT_READ" },
];

export function PccShell() {
  const session = useSession();
  const user = session.data?.user;
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("pragati-side-collapsed") === "1");
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [q, setQ] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const [params] = useSearchParams();
  const onMasters = location.pathname.startsWith("/pcc/masters");
  const approver = isMasterApprover(user);
  const mdScreen = screenOf(params.toString());
  const mdSection = sectionOf(mdScreen === "approvals" && !approver ? "home" : mdScreen).id;
  const [mdOpen, setMdOpen] = useState<string | null>(mdSection);
  useEffect(() => setMdOpen(mdSection), [mdSection]);
  // Same query, and so the same cache, as the Approvals tab on the page.
  const mdChanges = useQuery({
    queryKey: ["md-changes", user?.instituteId],
    enabled: onMasters && approver,
    queryFn: () => api<{ data: Array<{ status: string }> }>("/api/crud/v1/admin/changes"),
  });
  const mdPending = (mdChanges.data?.data || []).filter((row) => row.status === "PENDING").length;
  const dash = useQuery({
    queryKey: ["pcc-dashboard"],
    queryFn: () =>
      api<{
        cycle: { title: string; submission_close_at: string; days_left: number } | null;
        counts: { inbox: number; actionsTotal: number };
      }>("/api/crud/v1/pcc/dashboard"),
    retry: false,
  });

  useEffect(() => {
    setNavOpen(false);
    setMenuOpen(false);
    setAiOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuOpen]);

  function toggleNav() {
    setCollapsed((value) => {
      localStorage.setItem("pragati-side-collapsed", value ? "0" : "1");
      return !value;
    });
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    queryClient.clear();
    navigate("/login", { replace: true });
  }

  function search(e: FormEvent) {
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    navigate(`/pcc/mis?q=${encodeURIComponent(term)}`);
  }

  const held = new Set((user?.roles || []).map((role) => (role.departmentCode ? `${role.code}@${role.departmentCode}` : role.code)));
  const roleLabel = [held.has("DEPT_HOD@TSG") && "L-II", held.has("DEPT_IC@PCC") && "I/C PCC", held.has("PCC_AWP_CELL") && "AWP Cell coordinator"].filter(Boolean).join(" · ") || "PCC";

  const badges: Record<BadgeKey, number> = {
    inbox: dash.data?.counts.inbox || 0,
    actions: dash.data?.counts.actionsTotal || 0,
  };
  const cycle = dash.data?.cycle;
  const close = cycle?.submission_close_at
    ? new Date(cycle.submission_close_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : null;

  const goMd = (screen: string) => (setNavOpen(false), navigate(screen === "home" ? "/pcc/masters" : `/pcc/masters?screen=${screen}`));
  const masterGroups = () => (
    <ul className="md-side" aria-label="Master data">
      {SECTIONS.filter((group) => group.id !== "approvals" || approver).map((group) => {
        const Icon = GROUP_ICONS[group.id] || LayoutGrid;
        const single = group.screens.length === 1;
        const open = !single && mdOpen === group.id;
        const here = mdSection === group.id;
        const count = group.id === "approvals" ? mdPending : single ? 0 : group.screens.length;
        return (
          <li key={group.id}>
            <button
              type="button"
              className={cx("md-side-group", here && "here", single && here && "on")}
              aria-expanded={single ? undefined : open}
              aria-current={single && here ? "page" : undefined}
              onClick={() => (single ? goMd(group.screens[0]) : setMdOpen(open ? null : group.id))}
            >
              <Icon className="size-[17px] shrink-0 text-[#6b5320]" strokeWidth={1.8} />
              <span className="flex-1 whitespace-nowrap">{group.label}</span>
              {count ? <span className={cx("md-side-n", group.id === "approvals" && "gold")}>{count}</span> : null}
              {single ? null : <ChevronRight className={cx("size-[14px] shrink-0 text-wc-ink3 transition-transform", open && "rotate-90")} />}
            </button>
            {open ? (
              <ul>
                {group.screens.map((id) => (
                  <li key={id}>
                    <button type="button" className={cx("md-side-item", mdScreen === id && "on")} aria-current={mdScreen === id ? "page" : undefined} onClick={() => goMd(id)}>
                      {TITLES[id]}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );

  const sidebar = (rail: boolean) => (
    <nav aria-label="PCC navigation" className={cx("relative flex h-full flex-col overflow-x-hidden overflow-y-auto pt-4 pb-0 scroll-thin", rail ? "px-2" : "px-3")}>
      <ul className="flex flex-col gap-0.5">
        {NAV.filter((item) => !item.permission || isPccCoordinator(user) || can(user, item.permission)).map((item) => {
          const badge = item.badgeKey ? badges[item.badgeKey] : 0;
          const Icon = item.icon;
          return (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                title={item.label}
                className={({ isActive }) =>
                  cx(
                    "relative flex items-center gap-3 rounded-[12px] py-2.5 text-[13.5px] no-underline transition",
                    rail ? "justify-center px-2" : "px-3",
                    isActive ? "wc-nav-on" : "text-wc-ink2 hover:bg-[var(--wc-nav-hover)]",
                  )
                }
              >
                <Icon className="size-[18px] shrink-0 text-[#6b5320]" strokeWidth={1.8} />
                {rail ? <span className="sr-only">{item.label}</span> : <span className="flex-1 whitespace-nowrap">{item.label}</span>}
                {!rail && badge ? <Count n={badge} /> : null}
                {rail && badge ? <i className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-wc-gold" /> : null}
              </NavLink>
              {item.to === "/pcc/masters" && onMasters && !rail ? masterGroups() : null}
              {item.divider ? <hr className={cx("my-2 border-0 border-t border-[#f0d995]", rail ? "mx-1" : "mx-3")} /> : null}
            </li>
          );
        })}
      </ul>
      {rail || dash.isError ? null : (
        <div className={cx("mx-1 mt-5 rounded-[14px] border px-3.5 py-3", cycle ? "border-[var(--wc-cycle-line)] bg-[var(--wc-cycle-bg)]" : "border-wc-line bg-white")}>
          <p className="text-[12px] font-semibold text-wc-ink">{cycle ? cycle.title : "No open AWP cycle"}</p>
          <p className="text-[12px] text-wc-ink2">{cycle ? close ? `Closes ${close} · ${cycle.days_left} day${cycle.days_left === 1 ? "" : "s"} left` : "Open, no closing date set" : "Open a cycle when the next AWP is called"}</p>
        </div>
      )}
      <div className={cx("mx-1 mt-3 flex flex-col gap-1.5 text-[12px]", rail && "items-center")}>
        <button type="button" onClick={() => setHelpOpen(true)} className={cx("inline-flex items-center gap-2 text-left font-medium text-wc-gold hover:underline", rail && "justify-center")} title="Help & user manual">
          <BookOpen className="size-3.5" /> {rail ? <span className="sr-only">Help & user manual</span> : "Help & user manual"}
        </button>
        {rail ? null : (
          <span className="inline-flex items-center gap-2 text-wc-ink3">
            <ShieldCheck className="size-3.5" /> Signed in via ONGC SSO · 2FA
          </span>
        )}
      </div>
      <div className="min-h-[24px] flex-1" />
      <button type="button" onClick={toggleNav} className={cx("mx-1 mb-2 hidden items-center gap-2 rounded-[12px] px-3 py-2 text-[12.5px] font-semibold text-wc-ink2 hover:bg-white/70 lg:inline-flex", rail && "justify-center px-0")} aria-label={rail ? "Expand navigation" : "Collapse navigation"}>
        {rail ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Collapse</>}
      </button>
      {rail ? null : <RigSkyline className="pointer-events-none -mx-3 mt-2 w-[calc(100%+24px)]" />}
    </nav>
  );

  return (
    <div className="wc-theme flex min-h-screen flex-col">
      <ImpersonationBar />
      <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-[var(--wc-line)] px-4 py-2.5 shadow-[0_2px_12px_rgb(20_35_50/0.04)] lg:gap-5 lg:px-6" style={{ background: "var(--wc-header)" }}>
        <button type="button" className="grid size-9 place-items-center rounded-lg text-wc-ink lg:hidden" onClick={() => setNavOpen(true)} aria-label="Open navigation">
          <Menu className="size-5" />
        </button>
        <div className="flex items-center gap-3">
          <img src="/brand/ongc-emblem.svg" alt="ONGC" className="h-11 w-11 object-contain" />
          <span className="hidden h-9 w-px bg-[var(--wc-rule)] sm:block" />
          <img src="/brand/ongc-wordmark.jpg" alt="ONGC — Energy: Now and Next" className="hidden h-9 w-auto object-contain sm:block" />
          <span className="hidden h-9 w-px bg-[var(--wc-rule)] md:block" />
          <div className="leading-tight">
            <p className="text-[19px] font-bold tracking-[0.12em] text-wc-ink">PRAGATI</p>
            <p className="text-[11.5px] font-medium text-wc-ink2">Project Coordination Cell</p>
          </div>
          <InstituteSwitch />
        </div>
        <form onSubmit={search} className="mx-auto hidden max-w-[460px] min-w-[200px] flex-1 md:block">
          <label className="flex h-10 items-center gap-2.5 rounded-full border border-[#f3e2b0] bg-white/95 px-4 shadow-[0_2px_10px_-6px_rgb(150_100_20/0.5)]">
            <Search className="size-4 text-wc-ink2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full bg-transparent text-[13px] text-wc-ink outline-none placeholder:text-wc-ink3"
              placeholder="Search proposals, work centres, accession no."
              aria-label="Search"
            />
          </label>
        </form>
        <div className="ml-auto flex items-center gap-3 lg:gap-5">
          <div className="relative">
            <button type="button" onClick={() => setAiOpen((v) => !v)} className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-wc-gold">
              Ask AI <Sparkles className="size-4 text-wc-amber" />
            </button>
            {aiOpen ? (
              <div className="pop absolute right-0 z-40 mt-3 w-[300px] rounded-[14px] border border-wc-line bg-white p-4 text-[12.5px] text-wc-ink2 shadow-wc">
                <p className="font-semibold text-wc-ink">Ask PRAGATI AI</p>
                <p className="mt-1">Search reports and PCRs you are allowed to see. The knowledge index connects in a later phase.</p>
                <button type="button" className="mt-3 rounded-lg bg-wc-yellow-soft px-3 py-1.5 text-left font-semibold text-wc-ink hover:bg-wc-yellow" onClick={() => navigate("/pcc/knowledge")}>
                  Open Knowledge & AI
                </button>
              </div>
            ) : null}
          </div>
          <NavLink to="/pcc/notifications" className="relative grid size-9 place-items-center rounded-full text-wc-ink hover:bg-white/60" aria-label="Notifications">
            <Bell className="size-5" strokeWidth={1.8} />
          </NavLink>
          <div className="relative" ref={menuRef}>
            <button type="button" onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-2.5 rounded-full py-1 pr-1 pl-1 hover:bg-white/50" aria-haspopup="menu" aria-expanded={menuOpen}>
              <span className="wc-avatar grid size-9 place-items-center rounded-full text-[12.5px] font-bold">{initials(user?.name || "PCC")}</span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-[13px] font-semibold text-wc-ink">{user?.name || "PCC Officer"}</span>
                <span className="block text-[11px] text-wc-ink2">{roleLabel}</span>
              </span>
              <ChevronDown className="size-4 text-wc-ink2" />
            </button>
            {menuOpen ? (
              <div role="menu" className="pop absolute right-0 z-40 mt-2 w-[250px] rounded-[14px] border border-wc-line bg-white p-2 shadow-wc">
                <div className="px-3 py-2 text-[12px] text-wc-ink2">
                  <p>
                    {user?.designation || "PCC"} · CPF {user?.cpf}
                  </p>
                </div>
                <hr className="my-1 border-0 border-t border-wc-line-soft" />
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setHelpOpen(true); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] text-wc-ink hover:bg-wc-yellow-soft">
                  <BookOpen className="size-4 text-wc-gold" /> Help & user manual
                </button>
                <button type="button" role="menuitem" onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] text-wc-red-ink hover:bg-wc-red">
                  <LogOut className="size-4" /> Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-0 px-0 pb-4 lg:gap-3 lg:pr-4">
        <aside className={cx("no-print sticky top-[64px] hidden h-[calc(100vh-64px-16px)] shrink-0 transition-[width] duration-200 lg:block", collapsed ? "w-[76px]" : "w-[264px]")}>{sidebar(collapsed)}</aside>
        {navOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button type="button" className="absolute inset-0 bg-[#3a2a05]/30" onClick={() => setNavOpen(false)} aria-label="Close navigation" />
            <aside className="slide-in absolute inset-y-0 left-0 w-[272px] overflow-y-auto" style={{ background: "linear-gradient(180deg,#fff3cc,#fff8e4)" }}>
              <button type="button" className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-lg text-wc-ink" onClick={() => setNavOpen(false)} aria-label="Close">
                <X className="size-5" />
              </button>
              {sidebar(false)}
            </aside>
          </div>
        ) : null}
        <main className="min-w-0 flex-1 rounded-none border-wc-line bg-wc-panel/95 px-4 py-6 shadow-[0_10px_40px_-20px_rgb(150_100_20/0.45)] sm:px-6 lg:mt-1 lg:rounded-[20px] lg:border lg:px-8">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-5">
            <Outlet context={{ sideMenu: !collapsed }} />
          </div>
        </main>
      </div>

      {helpOpen ? <HelpDrawer onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}

const MANUAL: { title: string; steps: string[] }[] = [
  {
    title: "Route a new proposal",
    steps: [
      "Project Center lists proposals waiting for the AWP Cell.",
      "Confirm the department and type of study, add a secondary department if needed, then forward. The department I/C is notified.",
      "Return a proposal to the work centre when the submission needs a change. The same number is kept.",
    ],
  },
  {
    title: "Run the AWP window",
    steps: ["AWP Cycles shows who has submitted and who is still drafting.", "Extend the close date or close the window early. Work centres see the change at once."],
  },
  {
    title: "Keep the register",
    steps: ["MIS is the project register across work centres.", "Actions taken and Audit Trail record every forward, return and master change. Entries cannot be edited."],
  },
];

function HelpDrawer({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50">
      <button type="button" className="absolute inset-0 bg-[#3a2a05]/30" onClick={onClose} aria-label="Close help" />
      <aside className="slide-in absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col bg-wc-panel shadow-2xl">
        <header className="flex items-center justify-between border-b border-wc-line px-6 py-4">
          <div>
            <p className="text-[11px] font-bold tracking-[0.14em] text-wc-gold uppercase">PRAGATI</p>
            <h2 className="text-[17px] font-bold text-wc-ink">PCC coordinator — user manual</h2>
          </div>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg text-wc-ink hover:bg-wc-yellow-soft" aria-label="Close">
            <X className="size-5" />
          </button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {MANUAL.map((s) => (
            <section key={s.title}>
              <h3 className="text-[14px] font-semibold text-wc-ink">{s.title}</h3>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-wc-ink2">
                {s.steps.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </section>
          ))}
          <p className="rounded-xl bg-wc-yellow-soft px-4 py-3 text-[12.5px] text-wc-gold-d">Login is through ONGC SSO (domain / CPF + 2FA).</p>
        </div>
      </aside>
    </div>
  );
}

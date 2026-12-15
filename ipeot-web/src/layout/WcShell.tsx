import { useEffect, useRef, useState, type FormEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  FilePlus2,
  FileUp,
  History,
  KeyRound,
  CalendarRange,
  ClipboardList,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api";
import { useSession } from "../auth";
import { cx, initials } from "../lib/format";
import { Count, RigSkyline, fmtDate, useWcContext } from "../pages/wc/wcui";
import { ImpersonationBar } from "./ImpersonationBar";
import { InstituteSwitch } from "./InstituteSwitch";

type NavItem = { to: string; label: string; icon: typeof Bell; end?: boolean; perm: string[]; badge?: () => string | number | null; divider?: boolean };

const TYPE_LABEL: Record<string, string> = { ASSET: "Asset", PLANT: "Plant", SERVICE: "Services", SERVICES: "Services", INSTITUTE: "Institute" };

function dntScope(assignments: { role_code: string; department_name: string | null; work_centre_name: string | null }[], roles: { code: string }[]) {
  const codes = new Set(assignments.map((item) => item.role_code).concat(roles.map((role) => role.code)));
  const named = (code: string) => assignments.find((item) => item.role_code === code);
  if (codes.has("DNT_COORDINATOR")) return { kind: "SUPPORT UNIT", name: "D&T Coordination Cell", role: "D&T coordinator" };
  if (codes.has("WC_COORDINATOR")) return { kind: "WORK CENTRE", name: named("WC_COORDINATOR")?.work_centre_name || "Work centre", role: "WC IT coordinator" };
  if (codes.has("VERTICAL_HEAD")) return { kind: "VERTICAL", name: named("VERTICAL_HEAD")?.department_name || "Vertical", role: "Vertical head" };
  if (codes.has("VERTICAL_MEMBER")) return { kind: "VERTICAL", name: named("VERTICAL_MEMBER")?.department_name || "Vertical", role: "Vertical member" };
  if (codes.has("DGC_MEMBER")) return { kind: "COMMITTEE", name: "Digital Governing Council", role: "Member" };
  if (codes.has("CHIEF_DIGITAL")) return { kind: "SUPPORT UNIT", name: "Chief Digital", role: "Chief Digital" };
  if (codes.has("CIS_OFFICIAL")) return { kind: "SUPPORT UNIT", name: "Corporate Infocom Services", role: "CIS official" };
  if (codes.has("CISO_OFFICIAL")) return { kind: "SUPPORT UNIT", name: "Chief Information Security Office", role: "CISO official" };
  if (codes.has("WC_L1")) return { kind: "WORK CENTRE", name: named("WC_L1")?.work_centre_name || "Work centre", role: "L1" };
  if (codes.has("WC_VIEWER")) return { kind: "WORK CENTRE", name: named("WC_VIEWER")?.work_centre_name || "Work centre", role: "Viewer" };
  return { kind: "INSTITUTE", name: "Digital & Technology", role: "Member" };
}

function dntCrumb(pathname: string, permissions: string[]) {
  if (pathname.startsWith("/dnt/meetings")) return "DGC pool & meetings";
  if (pathname.startsWith("/dnt/portfolio")) return "Portfolio";
  if (pathname.startsWith("/dnt/notifications")) return "Notifications";
  if (pathname.startsWith("/dnt/register")) return "Register initiative";
  if (pathname.startsWith("/dnt/baseline") || pathname.startsWith("/dnt/changes")) return "Agreements";
  if (pathname.startsWith("/dnt/approvals")) return "Approval inbox";
  if (pathname.startsWith("/dnt/assess")) return "Assessment";
  if (pathname.startsWith("/dnt/cis")) return "CIS review queue";
  if (pathname.startsWith("/dnt/ciso")) return "CISO review queue";
  if (pathname.startsWith("/dnt/dgc")) return "DGC meeting";
  if (pathname.startsWith("/dnt/initiatives")) return "Initiative";
  if (pathname === "/dnt") {
    if (permissions.includes("DNT_SUBMIT")) return "WC dashboard";
    if (permissions.includes("DNT_SCRUTINY")) return "Scrutiny & assignment";
    if (permissions.includes("CD_APPROVE")) return "Portfolio dashboard";
    if (permissions.includes("DGC_DECIDE")) return "DGC meeting";
    if (permissions.includes("CIS_REVIEW")) return "CIS review queue";
    if (permissions.includes("CISO_REVIEW")) return "CISO review queue";
    if (permissions.includes("REVIEW_REQUEST")) return "Assessment";
    return "Portfolio";
  }
  return "Digital & Technology";
}

export function WcShell() {
  const session = useSession();
  const user = session.data?.user;
  const isDnt = user?.instituteCode === "DNT";
  const perms = new Set(user?.permissions || []);
  const ctx = useWcContext(user?.instituteCode !== "DNT");
  const branding = useQuery({
    queryKey: ["dnt-branding", user?.instituteId],
    enabled: isDnt,
    queryFn: () => api<{ branding: { logo?: string; short_name?: string; subtitle?: string }; assignments: { role_code: string; department_name: string | null; work_centre_name: string | null }[] }>("/api/crud/v1/branding"),
  });
  const dntNotes = useQuery({
    queryKey: ["dnt-notifications"],
    enabled: isDnt,
    queryFn: () => api<{ unread: number }>("/api/crud/v1/dnt/notifications"),
  });
  const dntList = useQuery({
    queryKey: ["dnt-initiatives"],
    enabled: isDnt && perms.has("DNT_PORTFOLIO_READ"),
    queryFn: () => api<{ initiatives: { stage_code: string | null }[] }>("/api/crud/v1/dnt/initiatives"),
  });
  const dntMeetings = useQuery({
    queryKey: ["dnt-meetings"],
    enabled: isDnt && (perms.has("DGC_MEETING_MANAGE") || perms.has("DGC_DECIDE")),
    queryFn: () => api<{ meetings: { meeting_no: string; meeting_date: string; status: string }[] }>("/api/crud/v1/dnt/meetings"),
  });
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

  useEffect(() => {
    setNavOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuOpen]);

  const wc = ctx.data?.workCentre;
  const badges = ctx.data?.badges;
  const cycle = ctx.data?.cycle;
  const wcType = TYPE_LABEL[wc?.work_centre_type || ""] || "Work centre";
  const roleLabel = ctx.data?.isCoordinator ? "Coordinator" : "Officer";

  const nav: NavItem[] = [
    { to: "/wc", label: "Dashboard", icon: LayoutDashboard, end: true, perm: ["DASHBOARD_WC"], badge: () => (badges?.new_unscheduled ? `${badges.new_unscheduled} new` : null) },
    { to: "/wc/projects", label: "Project status", icon: ClipboardList, perm: ["DASHBOARD_WC"] },
    {
      to: "/wc/awp",
      label: "AWP Submission",
      icon: FileUp,
      perm: ["PROPOSAL_SUBMIT_SCHEDULED"],
      badge: () => (cycle ? (cycle.is_open ? "OPEN" : "CLOSED") : null),
    },
    { to: "/wc/unscheduled", label: "Unscheduled Request", icon: FilePlus2, perm: ["PROPOSAL_SUBMIT_UNSCHEDULED"], divider: true },
    { to: "/wc/workspace", label: "Workspace", icon: Briefcase, perm: ["NOTIF_READ"], badge: () => badges?.unread || null },
    { to: "/wc/history", label: "IPEOT Project History", icon: History, perm: ["HISTORY_READ", "PROPOSAL_READ"], divider: true },
    { to: "/wc/access", label: "User Access", icon: KeyRound, perm: ["WC_USER_AUTHORIZE", "WC_VIEWER_GRANT"], badge: () => badges?.pending_access || null },
    { to: "/wc/handover", label: "Handover of Charge", icon: ArrowLeftRight, perm: ["HANDOVER_INITIATE"] },
  ].filter((item) => item.perm.some((p) => perms.has(p)));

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
    if (isDnt) {
      navigate(`/dnt/portfolio?q=${encodeURIComponent(term)}`);
      return;
    }
    if (/^\d+$/.test(term) || /IPEOT\//i.test(term)) navigate(`/wc/history?q=${encodeURIComponent(term)}&all=1`);
    else navigate(`/wc/history?q=${encodeURIComponent(term)}`);
  }

  const closeLabel = cycle ? fmtDate(cycle.submission_close_at) : null;
  const scope = dntScope(branding.data?.assignments || [], user?.roles || []);
  const dntRows = dntList.data?.initiatives || [];
  const scrutinyBadge = dntRows.filter((row) => row.stage_code === "DNT_SCRUTINY" || row.stage_code === "DNT_ASSIGN").length;
  const poolBadge = dntRows.filter((row) => row.stage_code === "AWAITING_DGC").length;
  const agreeBadge = dntRows.filter((row) => row.stage_code === "BASELINE").length;
  const nextMeeting = [...(dntMeetings.data?.meetings || [])].filter((meeting) => meeting.status === "PLANNED" || meeting.status === "FROZEN").sort((a, b) => String(a.meeting_date).localeCompare(String(b.meeting_date)))[0];
  const dntGroups: { label: string; items: NavItem[] }[] = [
    {
      label: "WC IT COORDINATOR",
      items: [
        { to: "/dnt", label: "WC dashboard", icon: LayoutDashboard, end: true, perm: ["DNT_SUBMIT"] },
        { to: "/dnt/register", label: "Register initiative", icon: FilePlus2, perm: ["DNT_SUBMIT"], badge: () => "ANY TIME" },
        { to: "/dnt/baseline", label: "Agree baseline", icon: ClipboardList, perm: ["PLAN_AGREE"], badge: () => agreeBadge || null },
      ],
    },
    {
      label: "D&T COORDINATOR",
      items: [
        { to: "/dnt", label: "Scrutiny & assignment", icon: ClipboardList, end: true, perm: ["DNT_SCRUTINY"], badge: () => scrutinyBadge || null },
        { to: "/dnt/meetings", label: "DGC pool & meetings", icon: CalendarRange, perm: ["DGC_MEETING_MANAGE"], badge: () => poolBadge || null },
      ],
    },
    {
      label: "VERTICAL · DGC · CIS / CISO",
      items: [
        { to: "/dnt/approvals", label: "Approval inbox", icon: ClipboardList, perm: ["CD_APPROVE"] },
        { to: "/dnt/dgc", label: "DGC meeting", icon: CalendarRange, perm: ["DGC_DECIDE"] },
        { to: "/dnt/assess", label: "Assessment", icon: Layers, perm: ["REVIEW_REQUEST"] },
        { to: "/dnt/execution", label: "Execution tracker", icon: Layers, perm: ["PLAN_EDIT"] },
        { to: "/dnt/change", label: "Change request", icon: History, perm: ["CHANGE_REQUEST_RAISE"] },
        { to: "/dnt/cis", label: "CIS review queue", icon: ShieldCheck, perm: ["CIS_REVIEW"] },
        { to: "/dnt/ciso", label: "CISO review queue", icon: ShieldCheck, perm: ["CISO_REVIEW"] },
      ],
    },
  ].map((group) => ({ ...group, items: group.items.filter((item) => item.perm.some((permission) => perms.has(permission))) })).filter((group) => group.items.length);
  if (perms.has("DNT_SUBMIT") && perms.has("DNT_SCRUTINY")) {
    const coordinator = dntGroups.find((group) => group.label === "D&T COORDINATOR");
    if (coordinator) coordinator.items = coordinator.items.filter((item) => item.to !== "/dnt");
  }

  const dntSidebar = (rail: boolean) => (
    <nav aria-label="Digital and technology" className={cx("relative flex h-full flex-col overflow-x-hidden overflow-y-auto pt-4 pb-0 scroll-thin", rail ? "px-2" : "px-3")}>
      <p className={cx("mx-1 mb-3 text-[11px] leading-snug text-wc-ink2", rail && "sr-only")}>
        <b className="tracking-[0.12em] text-wc-ink">PRAGATI</b> · D&T · ONGC, New Delhi
        <span className="block text-wc-ink3">Digital Initiative Lifecycle, Governance, Tracking & Implementation</span>
      </p>
      <div className={cx("mx-1 mb-4 rounded-[14px] border border-[var(--wc-card-line)] bg-[var(--wc-card-bg)] px-3.5 py-3", rail && "hidden")}>
        <p className="text-[10.5px] font-bold tracking-[0.14em] text-wc-gold uppercase">{scope.kind}</p>
        <p className="mt-0.5 text-[15px] font-bold text-wc-ink">{scope.name}</p>
        <p className="text-[12px] text-wc-ink2">{scope.role}</p>
      </div>
      <ul className="flex flex-col gap-0.5">
        {dntGroups.map((group) => (
          <li key={group.label}>
            {rail ? null : <p className="mx-3 mt-3 mb-1 text-[10.5px] font-bold tracking-[0.14em] text-[var(--wc-group)] uppercase">{group.label}</p>}
            <ul>
              {group.items.map((item) => {
                const badge = item.badge?.();
                const Icon = item.icon;
                return (
                  <li key={item.to + item.label}>
                    <NavLink to={item.to} end={item.end} title={item.label} className={({ isActive }) => cx("relative flex items-center gap-3 rounded-[12px] py-2.5 text-[13.5px] no-underline transition", rail ? "justify-center px-2" : "px-3", isActive ? "wc-nav-on" : "text-wc-ink2 hover:bg-[var(--wc-nav-hover)]")}>
                      <Icon className="size-[18px] shrink-0 text-[var(--wc-icon)]" strokeWidth={1.8} />
                      {rail ? <span className="sr-only">{item.label}</span> : <span className="flex-1 whitespace-nowrap">{item.label}</span>}
                      {!rail && badge ? <span className="rounded-full bg-wc-badge px-2 py-px text-[10.5px] font-bold text-[var(--wc-badge-ink)]">{badge}</span> : null}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
        <li><hr className="my-2 border-0 border-t border-wc-line" /></li>
        {perms.has("DNT_PORTFOLIO_READ") ? (
          <li>
            <NavLink to="/dnt/portfolio" className={({ isActive }) => cx("flex items-center gap-3 rounded-[12px] py-2.5 text-[13.5px] no-underline", rail ? "justify-center px-2" : "px-3", isActive ? "wc-nav-on" : "text-wc-ink2 hover:bg-[var(--wc-nav-hover)]")}>
              <Layers className="size-[18px] text-[var(--wc-icon)]" />{rail ? <span className="sr-only">Portfolio</span> : "Portfolio"}
            </NavLink>
          </li>
        ) : null}
        <li>
          <NavLink to="/dnt/notifications" className={({ isActive }) => cx("flex items-center gap-3 rounded-[12px] py-2.5 text-[13.5px] no-underline", rail ? "justify-center px-2" : "px-3", isActive ? "wc-nav-on" : "text-wc-ink2 hover:bg-[var(--wc-nav-hover)]")}>
            <Bell className="size-[18px] text-[var(--wc-icon)]" />{rail ? <span className="sr-only">Notifications</span> : "Notifications"}
          </NavLink>
        </li>
      </ul>
      {!rail && nextMeeting ? (
        <div className="mx-1 mt-4 rounded-[14px] border border-[var(--wc-cycle-line)] bg-[var(--wc-cycle-bg)] px-3.5 py-3">
          <p className="text-[13px] font-bold text-wc-ink">{nextMeeting.meeting_no}</p>
          <p className="text-[12px] text-wc-ink2">{fmtDate(nextMeeting.meeting_date)} · {nextMeeting.status === "PLANNED" ? "planned" : "frozen"}</p>
        </div>
      ) : null}
      <div className={cx("mx-1 mt-3 flex flex-col gap-1.5 text-[12px]", rail && "items-center")}>
        <button type="button" onClick={() => setHelpOpen(true)} className={cx("inline-flex items-center gap-2 text-left font-medium text-wc-gold hover:underline", rail && "justify-center")} title="Help & user manual">
          <BookOpen className="size-3.5" /> {rail ? <span className="sr-only">Help & user manual</span> : "Help & user manual"}
        </button>
        {rail ? null : <span className="inline-flex items-center gap-2 text-wc-ink3"><ShieldCheck className="size-3.5" /> Signed in via ONGC SSO · 2FA</span>}
      </div>
      <div className="min-h-[24px] flex-1" />
      <button type="button" onClick={toggleNav} className={cx("mx-1 mb-2 hidden items-center gap-2 rounded-[12px] px-3 py-2 text-[12.5px] font-semibold text-wc-ink2 hover:bg-white/70 lg:inline-flex", rail && "justify-center px-0")} aria-label={rail ? "Expand navigation" : "Collapse navigation"}>
        {rail ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Collapse</>}
      </button>
    </nav>
  );

  const sidebar = (rail: boolean) => (
    <nav aria-label="Work centre navigation" className={cx("relative flex h-full flex-col overflow-x-hidden overflow-y-auto pt-4 pb-0 scroll-thin", rail ? "px-2" : "px-3")}>
      <p className={cx("mx-1 mb-3 text-[11px] leading-snug text-wc-ink2", rail && "sr-only")}>
        <b className="tracking-[0.12em] text-wc-ink">PRAGATI</b> · IPEOT · ONGC, Panvel
        <span className="block text-wc-ink3">Project Approval, Governance, Allocation, Tracking & Implementation</span>
      </p>
      <div className={cx("mx-1 mb-4 rounded-[14px] border border-[var(--wc-card-line)] bg-[var(--wc-card-bg)] px-3.5 py-3", rail && "hidden")}>
        <p className="text-[10.5px] font-bold tracking-[0.14em] text-wc-gold uppercase">Work centre</p>
        <p className="mt-0.5 text-[15px] font-bold text-wc-ink">{wc?.work_centre_name || "—"}</p>
        <p className="text-[12px] text-wc-ink2">{wcType} coordinator</p>
      </div>
      <ul className="flex flex-col gap-0.5">
        {nav.map((item) => {
          const badge = item.badge?.();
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
                <Icon className="size-[18px] shrink-0 text-[var(--wc-icon)]" strokeWidth={1.8} />
                {rail ? <span className="sr-only">{item.label}</span> : <span className="flex-1 whitespace-nowrap">{item.label}</span>}
                {!rail && badge ? (
                  typeof badge === "number" ? (
                    <Count n={badge} />
                  ) : (
                    <span
                      className={cx(
                        "rounded-full px-2 py-px text-[10.5px] font-bold tracking-wide",
                        badge === "CLOSED" ? "bg-[#f1ede3] text-wc-ink3" : "bg-wc-badge text-[#3a2a05]",
                      )}
                    >
                      {badge}
                    </span>
                  )
                ) : null}
                {rail && badge ? <i className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-wc-gold" /> : null}
              </NavLink>
              {item.divider ? <hr className={cx("my-2 border-0 border-t border-[var(--wc-rule)]", rail ? "mx-1" : "mx-3")} /> : null}
            </li>
          );
        })}
      </ul>
      {!rail && cycle ? (
        <div className={cx("mx-1 mt-5 rounded-[14px] border px-3.5 py-3", cycle.is_open ? "border-[var(--wc-cycle-line)] bg-[var(--wc-cycle-bg)]" : "border-wc-line bg-white")}>
          <p className="text-[12px] font-semibold text-wc-ink">
            AWP {cycle.fy_label} {cycle.is_open ? "closes" : "window closed"}
          </p>
          <p className="text-[12px] text-wc-ink2">
            {closeLabel}
            {cycle.is_open ? ` · ${cycle.days_left} day${cycle.days_left === 1 ? "" : "s"}` : cycle.status === "CLOSED" ? " · closed by IPEOT PCC" : ""}
          </p>
        </div>
      ) : null}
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
    <div className={cx("wc-theme flex min-h-screen flex-col", isDnt && "theme-dnt")}>
      <ImpersonationBar />
      <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-[var(--wc-line)] px-4 py-2.5 shadow-[0_2px_12px_rgb(20_35_50/0.04)] lg:gap-5 lg:px-6" style={{ background: "var(--wc-header)" }}>
        <button type="button" className="grid size-9 place-items-center rounded-lg text-wc-ink lg:hidden" onClick={() => setNavOpen(true)} aria-label="Open navigation">
          <Menu className="size-5" />
        </button>
        <div className="flex items-center gap-3">
          <img src="/brand/ongc-emblem.svg" alt="ONGC" className="h-11 w-11 object-contain" />
          <span className="hidden h-9 w-px bg-[var(--wc-rule)] sm:block" />
          <img src="/brand/ongc-wordmark.jpg" alt="ONGC — Energy: Now and Next" className="hidden h-9 w-auto object-contain sm:block" />
          <span className="hidden h-9 w-px bg-[var(--wc-rule)] sm:block" />
          <div className="leading-tight">
            <p className="text-[19px] font-bold tracking-[0.12em] text-wc-ink">PRAGATI</p>
            <p className="text-[11.5px] font-medium text-wc-ink2">{isDnt ? branding.data?.branding.subtitle || "D&T - ONGC" : "IPEOT - ONGC"}</p>
          </div>
          <InstituteSwitch hideSingle={isDnt} />
        </div>
        <form onSubmit={search} className="mx-auto hidden max-w-[460px] min-w-[200px] flex-1 md:block">
          <label className="flex h-10 items-center gap-2.5 rounded-full border border-[var(--wc-field-line)] bg-white/95 px-4 shadow-[0_2px_10px_-6px_rgb(0_0_0/0.25)]">
            <Search className="size-4 text-wc-ink2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full bg-transparent text-[13px] text-wc-ink outline-none placeholder:text-wc-ink3"
              placeholder={isDnt ? "Search initiatives, DI number, verticals" : "Search proposals, work centres, accession no."}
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
                <p className="mt-1">{isDnt ? "Ask about digital initiatives. The search stays inside Digital & Technology." : "Ask about past IPEOT studies for your work centre. Answers cite only reports you are allowed to see."}</p>
                <div className="mt-3 flex flex-col gap-1.5">
                  {(isDnt ? ["Pipeline integrity", "Well test data", "Contract analytics"] : ["Corrosion studies on trunk lines", "Scale mitigation in PWRI", "Heat exchanger adequacy"]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="rounded-lg bg-wc-yellow-soft px-3 py-1.5 text-left text-wc-ink hover:bg-wc-yellow"
                      onClick={() => {
                        setAiOpen(false);
                        navigate(isDnt ? `/dnt/portfolio?q=${encodeURIComponent(s.split(" ")[0])}` : `/wc/history?q=${encodeURIComponent(s.split(" ")[0])}`);
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <NavLink to={isDnt ? "/dnt/notifications" : "/wc/workspace"} className="relative grid size-9 place-items-center rounded-full text-wc-ink hover:bg-white/60" aria-label={isDnt ? "Notifications" : "Workspace"}>
            <Bell className="size-5" strokeWidth={1.8} />
            {isDnt && dntNotes.data?.unread ? <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[#c8102e]" /> : null}
            {!isDnt && badges?.unread ? (
              <span className="absolute -top-0.5 -right-0.5 grid min-w-[17px] place-items-center rounded-full bg-[#e5372a] px-1 text-[10px] leading-[17px] font-bold text-white">{badges.unread}</span>
            ) : null}
          </NavLink>
          <div className="relative" ref={menuRef}>
            <button type="button" onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-2.5 rounded-full py-1 pr-1 pl-1 hover:bg-white/50" aria-haspopup="menu" aria-expanded={menuOpen}>
              <span className="wc-avatar grid size-9 place-items-center rounded-full text-[12.5px] font-bold">{initials(user?.name || "WC")}</span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-[13px] font-semibold text-wc-ink">{user?.name || "Coordinator"}</span>
                <span className="block text-[11px] text-wc-ink2">
                  {isDnt ? dntScope(branding.data?.assignments || [], user?.roles || []).role : `${roleLabel} · ${wc?.work_centre_name || "Work centre"}`}
                </span>
              </span>
              <ChevronDown className="size-4 text-wc-ink2" />
            </button>
            {menuOpen ? (
              <div role="menu" className="pop absolute right-0 z-40 mt-2 w-[250px] rounded-[14px] border border-wc-line bg-white p-2 shadow-wc">
                <div className="px-3 py-2 text-[12px] text-wc-ink2">
                  <p className="text-[13px] font-semibold text-wc-ink">{user?.name}</p>
                  <p>
                    {user?.designation || "—"} · CPF {user?.cpf}
                  </p>
                  <p>
                    {isDnt ? `${dntScope(branding.data?.assignments || [], user?.roles || []).role} · ${dntScope(branding.data?.assignments || [], user?.roles || []).name}` : `${roleLabel} · ${wc?.work_centre_name}`}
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
        <aside className={cx("no-print sticky top-[64px] hidden h-[calc(100vh-64px-16px)] shrink-0 transition-[width] duration-200 lg:block", collapsed ? "w-[76px]" : "w-[264px]")}>{isDnt ? dntSidebar(collapsed) : sidebar(collapsed)}</aside>
        {navOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button type="button" className="absolute inset-0 bg-[#3a2a05]/30" onClick={() => setNavOpen(false)} aria-label="Close navigation" />
            <aside className="slide-in absolute inset-y-0 left-0 w-[272px] overflow-y-auto" style={{ background: "var(--wc-side)" }}>
              <button type="button" className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-lg text-wc-ink" onClick={() => setNavOpen(false)} aria-label="Close">
                <X className="size-5" />
              </button>
              {isDnt ? dntSidebar(false) : sidebar(false)}
            </aside>
          </div>
        ) : null}
        <main className="min-w-0 flex-1 rounded-none border-wc-line bg-wc-panel/95 px-4 py-6 shadow-[0_10px_40px_-20px_rgb(150_100_20/0.45)] sm:px-6 lg:mt-1 lg:rounded-[20px] lg:border lg:px-8">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-5">
            {isDnt ? <p className="dnt-crumb">PRAGATI<span>›</span>Digital & Technology<span>›</span><b>{dntCrumb(location.pathname, user?.permissions || [])}</b></p> : null}
            <Outlet />
          </div>
        </main>
      </div>

      {helpOpen ? <HelpDrawer onClose={() => setHelpOpen(false)} dnt={isDnt} /> : null}
    </div>
  );
}

const DNT_MANUAL: { title: string; steps: string[] }[] = [
  { title: "Scrutiny and assignment", steps: ["Open the scrutiny queue and read the case, the version and the duplicate check.", "Forward to Chief Digital, or return or reject with remarks.", "After Chief Digital approves, assign the initiative to a vertical."] },
  { title: "DGC pool and meetings", steps: ["Cases that pass the gate sit in the pool.", "Create a meeting, then freeze its agenda. Freezing takes every case in the pool.", "Cancel after a freeze returns the undecided lines to the pool."] },
];

const MANUAL: { title: string; steps: string[] }[] = [
  {
    title: "Submit the AWP (scheduled projects)",
    steps: [
      "Open AWP Submission while the window is open. Fill the cover details once.",
      "Add each project on screen, or download the sample PPTX, fill it and upload it — slides are read automatically.",
      "Use “Validate & add to submission” for every project. Drafts are autosaved.",
      "Tick the endorsement and submit. IPEOT PCC is notified and each project gets a number.",
    ],
  },
  {
    title: "Raise an unscheduled request",
    steps: ["Open throughout the year. Explain why it cannot wait for the next AWP.", "IPEOT decides the final category — scheduled, unscheduled or short-term."],
  },
  {
    title: "Respond to IPEOT",
    steps: ["Workspace lists data, sample and clarification requests with due dates.", "Reply, attach data, request more time or assign an officer of your work centre."],
  },
  {
    title: "Manage access and charge",
    steps: ["User Access grants unscheduled-submitter or viewer rights; every grant is audited.", "Handover of Charge transfers the coordinator role after the incoming officer and L-1 approve."],
  },
];

function HelpDrawer({ onClose, dnt = false }: { onClose: () => void; dnt?: boolean }) {
  return (
    <div className="fixed inset-0 z-50">
      <button type="button" className="absolute inset-0 bg-[#3a2a05]/30" onClick={onClose} aria-label="Close help" />
      <aside className="slide-in absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col bg-wc-panel shadow-2xl">
        <header className="flex items-center justify-between border-b border-wc-line px-6 py-4">
          <div>
            <p className="text-[11px] font-bold tracking-[0.14em] text-wc-gold uppercase">PRAGATI</p>
            <h2 className="text-[17px] font-bold text-wc-ink">{dnt ? "Digital & Technology — user manual" : "Work centre coordinator — user manual"}</h2>
          </div>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg text-wc-ink hover:bg-wc-yellow-soft" aria-label="Close">
            <X className="size-5" />
          </button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {(dnt ? DNT_MANUAL : MANUAL).map((s) => (
            <section key={s.title}>
              <h3 className="text-[14px] font-semibold text-wc-ink">{s.title}</h3>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-wc-ink2">
                {s.steps.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </section>
          ))}
          <p className="rounded-xl bg-wc-yellow-soft px-4 py-3 text-[12.5px] text-wc-gold-d">{dnt ? "Login is through ONGC SSO (domain / CPF + 2FA)." : "Login is through ONGC SSO (domain / CPF + 2FA). For portal issues contact the IPEOT AWP Cell."}</p>
        </div>
      </aside>
    </div>
  );
}

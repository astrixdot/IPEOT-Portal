import { useEffect, useRef, useState, type FormEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  FilePlus2,
  FileUp,
  History,
  KeyRound,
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
import { Count, IpeotLogo, OngcLogo, RigSkyline, fmtDate, useWcContext } from "../pages/wc/wcui";
import { InstituteSwitch } from "./InstituteSwitch";

type NavItem = { to: string; label: string; icon: typeof Bell; end?: boolean; perm: string[]; badge?: () => string | number | null; divider?: boolean };

const TYPE_LABEL: Record<string, string> = { ASSET: "Asset", PLANT: "Plant", SERVICE: "Services", SERVICES: "Services", INSTITUTE: "Institute" };

export function WcShell() {
  const session = useSession();
  const user = session.data?.user;
  const ctx = useWcContext();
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
  const perms = new Set(user?.permissions || []);
  const wcType = TYPE_LABEL[wc?.work_centre_type || ""] || "Work centre";
  const roleLabel = ctx.data?.isCoordinator ? "Coordinator" : "Officer";

  const nav: NavItem[] = [
    { to: "/wc", label: "Dashboard", icon: LayoutDashboard, end: true, perm: ["DASHBOARD_WC"], badge: () => (badges?.new_unscheduled ? `${badges.new_unscheduled} new` : null) },
    {
      to: "/wc/awp",
      label: "AWP Submission",
      icon: FileUp,
      perm: ["PROPOSAL_SUBMIT_SCHEDULED"],
      badge: () => (cycle ? (cycle.is_open ? "OPEN" : "CLOSED") : null),
    },
    { to: "/wc/unscheduled", label: "Unscheduled Request", icon: FilePlus2, perm: ["PROPOSAL_SUBMIT_UNSCHEDULED"], divider: true },
    { to: "/wc/notifications", label: "Notifications", icon: Bell, perm: ["NOTIF_READ"], badge: () => badges?.unread || null },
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
    if (/^\d+$/.test(term) || /IPEOT\//i.test(term)) navigate(`/wc/history?q=${encodeURIComponent(term)}&all=1`);
    else navigate(`/wc/history?q=${encodeURIComponent(term)}`);
  }

  const closeLabel = cycle ? fmtDate(cycle.submission_close_at) : null;

  const sidebar = (rail: boolean) => (
    <nav aria-label="Work centre navigation" className={cx("relative flex h-full flex-col overflow-x-hidden overflow-y-auto pt-4 pb-0 scroll-thin", rail ? "px-2" : "px-3")}>
      <p className={cx("mx-1 mb-3 text-[11px] leading-snug text-wc-ink2", rail && "sr-only")}>
        <b className="tracking-[0.12em] text-wc-ink">PRAGATI</b> · IPEOT · ONGC, Panvel
        <span className="block text-wc-ink3">Project Approval, Governance, Allocation, Tracking & Implementation</span>
      </p>
      <div className={cx("mx-1 mb-4 rounded-[14px] border border-[#f1dc9c] bg-white/70 px-3.5 py-3 shadow-[0_1px_2px_rgb(150_100_20/0.06)]", rail && "hidden")}>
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
                    isActive ? "bg-wc-yellow font-semibold text-wc-ink shadow-[0_4px_14px_-8px_rgb(200_150_30/0.8)]" : "text-wc-ink2 hover:bg-white/60",
                  )
                }
              >
                <Icon className="size-[18px] shrink-0 text-[#6b5320]" strokeWidth={1.8} />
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
              {item.divider ? <hr className={cx("my-2 border-0 border-t border-[#f0d995]", rail ? "mx-1" : "mx-3")} /> : null}
            </li>
          );
        })}
      </ul>
      {!rail && cycle ? (
        <div className={cx("mx-1 mt-5 rounded-[14px] border px-3.5 py-3", cycle.is_open ? "border-[#f3cf62] bg-wc-yellow-soft" : "border-wc-line bg-white/70")}>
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
    <div className="wc-theme flex min-h-screen flex-col">
      <header className="no-print sticky top-0 z-30 flex items-center gap-3 px-4 py-2.5 backdrop-blur-[2px] lg:gap-5 lg:px-6" style={{ background: "linear-gradient(90deg, rgb(255 236 170 / 0.92), rgb(255 243 205 / 0.92) 45%, rgb(255 233 160 / 0.92))" }}>
        <button type="button" className="grid size-9 place-items-center rounded-lg text-wc-ink lg:hidden" onClick={() => setNavOpen(true)} aria-label="Open navigation">
          <Menu className="size-5" />
        </button>
        <div className="flex items-center gap-3">
          <OngcLogo className="size-11 rounded-md shadow-sm" />
          <span className="hidden h-9 w-px bg-[#e2c77e] sm:block" />
          <div className="hidden items-center gap-2 sm:flex">
            <IpeotLogo className="size-10" />
            <span className="text-[13px] font-semibold text-wc-ink">IPEOT</span>
          </div>
          <span className="hidden h-9 w-px bg-[#e2c77e] sm:block" />
          <div className="leading-tight">
            <p className="text-[19px] font-bold tracking-[0.12em] text-wc-ink">PRAGATI</p>
            <p className="text-[11.5px] font-medium text-wc-ink2">IPEOT - ONGC</p>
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
                <p className="mt-1">Ask about past IPEOT studies for your work centre. Answers cite only reports you are allowed to see.</p>
                <div className="mt-3 flex flex-col gap-1.5">
                  {["Corrosion studies on trunk lines", "Scale mitigation in PWRI", "Heat exchanger adequacy"].map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="rounded-lg bg-wc-yellow-soft px-3 py-1.5 text-left text-wc-ink hover:bg-wc-yellow"
                      onClick={() => {
                        setAiOpen(false);
                        navigate(`/wc/history?q=${encodeURIComponent(s.split(" ")[0])}`);
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <NavLink to="/wc/notifications" className="relative grid size-9 place-items-center rounded-full text-wc-ink hover:bg-white/60" aria-label="Notifications">
            <Bell className="size-5" strokeWidth={1.8} />
            {badges?.unread ? (
              <span className="absolute -top-0.5 -right-0.5 grid min-w-[17px] place-items-center rounded-full bg-[#e5372a] px-1 text-[10px] leading-[17px] font-bold text-white">{badges.unread}</span>
            ) : null}
          </NavLink>
          <div className="relative" ref={menuRef}>
            <button type="button" onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-2.5 rounded-full py-1 pr-1 pl-1 hover:bg-white/50" aria-haspopup="menu" aria-expanded={menuOpen}>
              <span className="grid size-9 place-items-center rounded-full bg-gradient-to-b from-[#a0661e] to-[#7d4c12] text-[12.5px] font-bold text-white">{initials(user?.name || "WC")}</span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-[13px] font-semibold text-wc-ink">{user?.name || "Coordinator"}</span>
                <span className="block text-[11px] text-wc-ink2">
                  {roleLabel} · {wc?.work_centre_name || "Work centre"}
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
                    {roleLabel} · {wc?.work_centre_name}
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
            <Outlet />
          </div>
        </main>
      </div>

      {helpOpen ? <HelpDrawer onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}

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
    steps: ["Notifications lists data, sample and clarification requests with due dates.", "Reply, attach data, request more time or assign an officer of your work centre."],
  },
  {
    title: "Manage access and charge",
    steps: ["User Access grants unscheduled-submitter or viewer rights; every grant is audited.", "Handover of Charge transfers the coordinator role after the incoming officer and L-1 approve."],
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
            <h2 className="text-[17px] font-bold text-wc-ink">Work centre coordinator — user manual</h2>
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
          <p className="rounded-xl bg-wc-yellow-soft px-4 py-3 text-[12.5px] text-[#6b4c00]">Login is through ONGC SSO (domain / CPF + 2FA). For portal issues contact the IPEOT AWP Cell.</p>
        </div>
      </aside>
    </div>
  );
}

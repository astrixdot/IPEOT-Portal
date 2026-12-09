import { useMemo, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CalendarRange,
  ChevronsLeft,
  ChevronsRight,
  FilePlus2,
  FlaskConical,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Stamp,
  Sun,
  Users,
  Workflow,
  ClipboardList,
  Building2,
  History,
  KeyRound,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { api } from "../api";
import { can, isPccCoordinator, isWcCoordinator } from "../access";
import { useSession } from "../auth";
import { InstituteSwitch } from "./InstituteSwitch";
import { useTheme } from "../lib/theme";
import { cx } from "../lib/format";
import { useMediaQuery } from "../lib/hooks";
import { Avatar } from "../components/ui/primitives";
import type { SessionUser } from "../types";

type NavItem = { to: string; label: string; icon: LucideIcon; permission?: string; end?: boolean; badgeKey?: "pending" };

const wcLinks: NavItem[] = [
  { to: "/wc", label: "WC Dashboard", icon: LayoutDashboard, permission: "DASHBOARD_WC", end: true },
  { to: "/wc/awp", label: "AWP Submission", icon: Send, permission: "PROPOSAL_SUBMIT_SCHEDULED" },
  { to: "/wc/unscheduled", label: "Unscheduled", icon: FilePlus2, permission: "PROPOSAL_SUBMIT_UNSCHEDULED" },
  { to: "/wc/notifications", label: "Notifications", icon: Bell, permission: "NOTIF_READ", badgeKey: "pending" },
  { to: "/wc/history", label: "Project History", icon: History, permission: "HISTORY_READ" },
  { to: "/wc/access", label: "User Access", icon: KeyRound, permission: "WC_USER_AUTHORIZE" },
  { to: "/wc/handover", label: "Handover", icon: RefreshCw, permission: "HANDOVER_INITIATE" },
];

const pccLinks: NavItem[] = [
  { to: "/pcc", label: "Dashboard", icon: LayoutDashboard, permission: "PCC_DASHBOARD", end: true },
  { to: "/pcc/inbox", label: "Project Center", icon: FolderKanban, permission: "PCC_PROJECT_CENTER", badgeKey: "pending" },
  { to: "/pcc/actions", label: "Actions taken", icon: Stamp, permission: "PCC_ACTIONS_READ" },
  { to: "/pcc/cycles", label: "AWP Cycles", icon: CalendarRange, permission: "PCC_CYCLE_MANAGE" },
  { to: "/pcc/tac", label: "TAC", icon: ClipboardList, permission: "PCC_TAC_MANAGE" },
  { to: "/pcc/reports", label: "Reports & Closure", icon: FilePlus2, permission: "PCC_REPORTS_READ" },
  { to: "/pcc/mis", label: "MIS", icon: History, permission: "PCC_MIS_READ" },
  { to: "/pcc/knowledge", label: "Knowledge & AI", icon: Sparkles, permission: "PCC_KNOWLEDGE_READ" },
  { to: "/pcc/work-centres", label: "Work Centres", icon: Building2, permission: "PCC_WORK_CENTRES" },
  { to: "/pcc/notifications", label: "Notifications", icon: Bell, permission: "NOTIF_READ" },
  { to: "/pcc/audit", label: "Audit Trail", icon: Shield, permission: "PCC_AUDIT_READ" },
];

const dashboardLinks: NavItem[] = [
  { to: "/dashboard", label: "MIS Dashboard", icon: LayoutDashboard, permission: "dashboards.read", end: true },
  { to: "/lims", label: "LIMS", icon: FlaskConical, permission: "lims.read" },
];

const workLinks: NavItem[] = [
  { to: "/inbox", label: "Approvals", icon: Stamp, permission: "workflow.act", badgeKey: "pending" },
  { to: "/proposals", label: "Proposals", icon: FilePlus2, permission: "proposals.read" },
  { to: "/awp", label: "Annual programme", icon: CalendarRange, permission: "awp.read" },
  { to: "/projects", label: "Projects", icon: FolderKanban, permission: "projects.read" },
];

const adminLinks: NavItem[] = [
  { to: "/admin/masters", label: "Masters", icon: ClipboardList, permission: "admin.masters.read" },
  { to: "/admin/users", label: "Users", icon: Users, permission: "admin.users.read" },
  { to: "/admin/workflow", label: "Workflow", icon: Workflow, permission: "admin.matrix.read" },
  { to: "/admin/audit", label: "Audit", icon: Settings, permission: "admin.audit.read" },
];

function visible(user: SessionUser, links: NavItem[]) {
  return links.filter((link) => !link.permission || can(user, link.permission));
}

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <div className={cx("flex h-16 items-center gap-3", collapsed ? "justify-center px-0" : "px-5")}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-teal to-cyan shadow-[0_6px_18px_-6px_var(--teal)]">
        <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
          <path d="M6 19c3.2-6.5 6.6-6.5 10 0s6.8 6.5 10 0" stroke="#04202a" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M6 12.5c3.2-6.5 6.6-6.5 10 0s6.8 6.5 10 0" stroke="#04202a" strokeOpacity=".45" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </svg>
      </span>
      {!collapsed ? (
        <div className="min-w-0 leading-tight">
          <p className="font-display text-[15px] font-semibold tracking-tight text-white">PRAGATI</p>
          <p className="truncate text-[11px] text-navy-mute">IPEOT · ONGC, Panvel</p>
        </div>
      ) : null}
    </div>
  );
}

function NavGroup({
  title,
  items,
  collapsed,
  pending,
  onNavigate,
}: {
  title: string;
  items: NavItem[];
  collapsed: boolean;
  pending: number;
  onNavigate?: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      {!collapsed ? <p className="px-5 pb-1.5 text-[10.5px] font-semibold tracking-[0.14em] text-navy-mute uppercase">{title}</p> : <div className="mx-auto mb-2 h-px w-6 bg-white/10" />}
      <ul className="space-y-0.5 px-3">
        {items.map((item) => {
          const badge = item.badgeKey === "pending" ? pending : undefined;
          return (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cx(
                    "group relative flex h-10 items-center gap-3 rounded-lg text-[13.5px] font-medium transition-colors duration-150",
                    collapsed ? "justify-center px-0" : "px-3",
                    isActive ? "bg-white/[0.08] text-white" : "text-navy-ink/75 hover:bg-white/[0.05] hover:text-white",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-teal" aria-hidden /> : null}
                    <item.icon className={cx("size-[18px] shrink-0", isActive ? "text-teal" : "text-navy-mute group-hover:text-navy-ink")} aria-hidden />
                    {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
                    {badge ? (
                      <span className={cx("grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1.5 text-[11px] font-bold text-white tabular dark:text-navy", collapsed ? "absolute top-1 right-1 h-4 min-w-4 px-1 text-[10px]" : "ml-auto")}>
                        {badge}
                        <span className="sr-only"> pending</span>
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Shell() {
  const session = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme, toggle } = useTheme();
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const isLaptop = useMediaQuery("(min-width: 1024px) and (max-width: 1279px)");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const user = session.data?.user;

  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      try {
        return await api<{ data: { myPendingTasks: number } }>("/api/crud/v1/dashboard");
      } catch {
        return { data: { myPendingTasks: 0 } };
      }
    },
    enabled: Boolean(user),
    retry: false,
  });
  const notices = useQuery({
    queryKey: ["notifications"],
    queryFn: async () => {
      try {
        return await api<{ data: { id: number; title: string; body: string | null; createdAt: string; readAt: string | null }[] }>("/api/crud/v1/notifications/mine");
      } catch {
        const wc = await api<{ notifications: Array<{ status: string }> }>("/api/crud/v1/wc/notifications");
        return {
          data: (wc.notifications || []).map((n, i) => ({
            id: i + 1,
            title: "",
            body: null,
            createdAt: "",
            readAt: n.status === "UNREAD" ? null : new Date().toISOString(),
          })),
        };
      }
    },
    enabled: Boolean(user),
    retry: false,
  });

  const sidebarCollapsed = isMobile ? false : collapsed || isLaptop;
  const pending = dashboard.data?.data.myPendingTasks || 0;
  const unread = useMemo(() => (notices.data?.data || []).filter((n) => !n.readAt).length, [notices.data]);

  if (!user) return null;

  const pcc = visible(user, pccLinks);
  const wc = visible(user, wcLinks);
  const dash = visible(user, dashboardLinks);
  const work = visible(user, workLinks);
  const admin = visible(user, adminLinks);
  const wcMode = isWcCoordinator(user);
  const pccMode = isPccCoordinator(user);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    queryClient.clear();
    navigate("/login", { replace: true });
  }

  const sidebar = (
    <nav
      aria-label="Main"
      className={cx("flex h-full flex-col bg-navy transition-[width] duration-200 ease-out", isMobile ? "w-72" : sidebarCollapsed ? "w-[76px]" : "w-64")}
      style={{ backgroundImage: "radial-gradient(120% 60% at 0% 0%, rgb(45 212 191 / 0.10), transparent 60%)" }}
    >
      <div className="flex items-center justify-between">
        <Brand collapsed={sidebarCollapsed && !isMobile} />
        {isMobile ? (
          <button type="button" onClick={() => setMobileOpen(false)} className="mr-3 rounded-lg p-2 text-navy-mute hover:bg-white/5 hover:text-white" aria-label="Close navigation">
            <X className="size-5" aria-hidden />
          </button>
        ) : null}
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto py-4 scroll-thin">
        <NavGroup title="PRAGATI · PCC" items={pcc} collapsed={sidebarCollapsed && !isMobile} pending={unread || pending} onNavigate={() => setMobileOpen(false)} />
        <NavGroup title={wcMode ? "PRAGATI · Work centre" : "Work centre"} items={wc} collapsed={sidebarCollapsed && !isMobile} pending={unread || pending} onNavigate={() => setMobileOpen(false)} />
        {!wcMode && !pccMode ? (
          <>
            <NavGroup title="Dashboards" items={dash} collapsed={sidebarCollapsed && !isMobile} pending={pending} onNavigate={() => setMobileOpen(false)} />
            <NavGroup title="Work" items={work} collapsed={sidebarCollapsed && !isMobile} pending={pending} onNavigate={() => setMobileOpen(false)} />
          </>
        ) : null}
        <NavGroup title="Admin" items={admin} collapsed={sidebarCollapsed && !isMobile} pending={pending} onNavigate={() => setMobileOpen(false)} />
      </div>
      {!isMobile ? (
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          className={cx("m-3 flex h-10 items-center gap-2 rounded-lg text-[13px] text-navy-mute transition-colors hover:bg-white/5 hover:text-white", sidebarCollapsed ? "justify-center" : "px-3")}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {sidebarCollapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /><span>Collapse</span></>}
        </button>
      ) : null}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-[100] focus:m-3 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      {!isMobile ? <aside className="sticky top-0 h-screen shrink-0 no-print">{sidebar}</aside> : null}
      {isMobile && mobileOpen ? (
        <div className="fixed inset-0 z-50 no-print">
          <div className="absolute inset-0 bg-navy/50" onClick={() => setMobileOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0">{sidebar}</div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-line bg-surface/90 px-3 backdrop-blur-md sm:px-5 no-print">
          {isMobile ? (
            <button type="button" onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2" aria-label="Open navigation">
              <Menu className="size-5" />
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-ink-3">Institute of Production Engineering & Ocean Technology</p>
          </div>
          <InstituteSwitch tone="plain" />
          <button type="button" onClick={toggle} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2" aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
            {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </button>
          <div className="relative">
            <button type="button" onClick={() => setNotifOpen((v) => !v)} className="relative rounded-lg p-2 text-ink-2 hover:bg-surface-2" aria-label="Notifications" aria-expanded={notifOpen}>
              <Bell className="size-5" />
              {unread > 0 ? <span className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-orange px-1 text-[10px] font-bold text-white dark:text-navy">{unread}</span> : null}
            </button>
            {notifOpen ? (
              <div className="absolute right-0 mt-2 w-80 rounded-xl border border-line bg-surface p-2 shadow-pop">
                <p className="px-2 py-1.5 text-xs font-semibold tracking-wide text-ink-3 uppercase">Notifications</p>
                <ul className="max-h-72 overflow-y-auto scroll-thin">
                  {(notices.data?.data || []).slice(0, 8).map((n) => (
                    <li key={n.id} className="rounded-lg px-2 py-2 hover:bg-surface-2">
                      <p className="text-sm font-medium text-ink">{n.title}</p>
                      {n.body ? <p className="mt-0.5 line-clamp-2 text-xs text-ink-3">{n.body}</p> : null}
                    </li>
                  ))}
                  {(notices.data?.data || []).length === 0 ? <li className="px-2 py-6 text-center text-sm text-ink-3">No notifications</li> : null}
                </ul>
              </div>
            ) : null}
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <Avatar name={user.name} size="sm" />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-medium text-ink">{user.name}</p>
              <p className="text-[11px] text-ink-3">CPF {user.cpf}</p>
            </div>
          </div>
          <button type="button" onClick={() => void logout()} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2" aria-label="Sign out">
            <LogOut className="size-5" />
          </button>
        </header>
        <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 print-full">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

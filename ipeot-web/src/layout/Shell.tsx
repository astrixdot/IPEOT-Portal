import { useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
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
  LayoutGrid,
  LogOut,
  Menu,
  Stamp,
  Users,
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
import { can, isMasterApprover, isPccCoordinator, isWcCoordinator } from "../access";
import { useSession } from "../auth";
import { MasterDataNav } from "./MasterDataNav";
import { ImpersonationBar } from "./ImpersonationBar";
import { InstituteSwitch } from "./InstituteSwitch";
import { cx, initials } from "../lib/format";
import { useMediaQuery } from "../lib/hooks";
import type { SessionUser } from "../types";

type NavItem = { to: string; label: string; icon: LucideIcon; permission?: string; end?: boolean; badgeKey?: "pending" };

const wcLinks: NavItem[] = [
  { to: "/wc", label: "WC Dashboard", icon: LayoutDashboard, permission: "DASHBOARD_WC", end: true },
  { to: "/wc/awp", label: "AWP Submission", icon: Send, permission: "PROPOSAL_SUBMIT_SCHEDULED" },
  { to: "/wc/unscheduled", label: "Unscheduled", icon: FilePlus2, permission: "PROPOSAL_SUBMIT_UNSCHEDULED" },
  { to: "/wc/workspace", label: "Workspace", icon: Bell, permission: "NOTIF_READ", badgeKey: "pending" },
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
  { to: "/admin", label: "Workflows", icon: LayoutGrid, permission: "admin.masters.read", end: true },
  { to: "/admin/people", label: "People", icon: Users, permission: "admin.users.read" },
  { to: "/admin/masters", label: "Master data", icon: ClipboardList, permission: "admin.masters.read" },
];

function visible(user: SessionUser, links: NavItem[]) {
  return links.filter((link) => !link.permission || can(user, link.permission));
}

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <div className={cx("flex items-center gap-3 px-3 pt-1 pb-3", collapsed && "justify-center px-1")}>
      {!collapsed ? (
        <div className="min-w-0 leading-tight">
          <p className="text-[11px] text-wc-ink3">System administration</p>
        </div>
      ) : (
        <p className="text-[11px] font-bold tracking-[0.12em] text-wc-ink">IPEOT</p>
      )}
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
      {!collapsed ? <p className="px-4 pb-1.5 text-[10.5px] font-bold tracking-[0.14em] text-wc-gold uppercase">{title}</p> : <div className="mx-auto mb-2 h-px w-6 bg-[var(--wc-rule)]" />}
      <ul className="space-y-0.5 px-2">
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
                    "group relative flex items-center gap-3 rounded-[12px] py-2.5 text-[13.5px] transition",
                    collapsed ? "justify-center px-2" : "px-3",
                    isActive ? "wc-nav-on" : "text-wc-ink2 hover:bg-[var(--wc-nav-hover)]",
                  )
                }
              >
                <item.icon className="size-[18px] shrink-0 text-[#6b5320]" strokeWidth={1.8} aria-hidden />
                {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
                {badge ? (
                  <span className={cx("grid h-5 min-w-5 place-items-center rounded-full bg-wc-badge px-1.5 text-[11px] font-bold text-[#302500]", collapsed ? "absolute top-1 right-1 h-4 min-w-4 px-1 text-[10px]" : "ml-auto")}>
                    {badge}
                    <span className="sr-only"> pending</span>
                  </span>
                ) : null}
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
  const location = useLocation();
  const queryClient = useQueryClient();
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
  const onMasters = location.pathname.startsWith("/admin/masters");
  const approver = isMasterApprover(user);
  const mdChanges = useQuery({
    queryKey: ["md-changes", user?.managingInstitute?.id || user?.instituteId],
    enabled: Boolean(user && onMasters && approver),
    queryFn: () => api<{ data: Array<{ status: string }> }>("/api/crud/v1/admin/changes"),
  });
  const mdPending = (mdChanges.data?.data || []).filter((row) => row.status === "PENDING").length;

  if (!user) return null;

  const pcc = visible(user, pccLinks);
  const wc = visible(user, wcLinks);
  const dash = visible(user, dashboardLinks);
  const work = visible(user, workLinks);
  const admin = visible(user, adminLinks);
  const wcMode = isWcCoordinator(user);
  const pccMode = isPccCoordinator(user);
  const adminPersona = !wcMode && !pccMode && user.roles.some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN");

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    queryClient.clear();
    navigate("/login", { replace: true });
  }

  const rail = sidebarCollapsed && !isMobile;
  const sidebar = (
    <nav aria-label="Administration" className="flex h-full flex-col pt-4" style={{ background: "var(--wc-side)" }}>
      <div className="flex items-center justify-between">
        <Brand collapsed={rail} />
        {isMobile ? (
          <button type="button" onClick={() => setMobileOpen(false)} className="mr-3 grid size-8 place-items-center rounded-lg text-wc-ink" aria-label="Close navigation">
            <X className="size-5" aria-hidden />
          </button>
        ) : null}
      </div>
      <div className={cx("mx-3 mb-4 rounded-[14px] border border-[var(--wc-card-line)] bg-[var(--wc-card-bg)] px-3.5 py-3", rail && "hidden")}>
        <p className="text-[10.5px] font-bold tracking-[0.14em] text-wc-gold uppercase">{user.managingInstitute?.code || "IPEOT"}</p>
        <p className="mt-0.5 text-[15px] font-bold text-wc-ink">{adminPersona ? "Portal admin" : user.name}</p>
        <p className="text-[12px] text-wc-ink2">{adminPersona && user.managingInstitute ? user.managingInstitute.name : `CPF ${user.cpf}`}</p>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto pb-4 scroll-thin">
        {adminPersona ? null : (
          <>
            <NavGroup title="PRAGATI · PCC" items={pcc} collapsed={rail} pending={unread || pending} onNavigate={() => setMobileOpen(false)} />
            <NavGroup title={wcMode ? "PRAGATI · Work centre" : "Work centre"} items={wc} collapsed={rail} pending={unread || pending} onNavigate={() => setMobileOpen(false)} />
            {!wcMode && !pccMode ? (
              <>
                <NavGroup title="Dashboards" items={dash} collapsed={rail} pending={pending} onNavigate={() => setMobileOpen(false)} />
                <NavGroup title="Work" items={work} collapsed={rail} pending={pending} onNavigate={() => setMobileOpen(false)} />
              </>
            ) : null}
          </>
        )}
        {admin.length === 0 ? null : (
          <div>
            {!rail ? <p className="px-4 pb-1.5 text-[10.5px] font-bold tracking-[0.14em] text-wc-gold uppercase">Admin</p> : <div className="mx-auto mb-2 h-px w-6 bg-[var(--wc-rule)]" />}
            <ul className="space-y-0.5 px-2">
              {admin.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    title={rail ? item.label : undefined}
                    className={({ isActive }) =>
                      cx(
                        "group relative flex items-center gap-3 rounded-[12px] py-2.5 text-[13.5px] transition",
                        rail ? "justify-center px-2" : "px-3",
                        isActive ? "wc-nav-on" : "text-wc-ink2 hover:bg-[var(--wc-nav-hover)]",
                      )
                    }
                  >
                    <item.icon className="size-[18px] shrink-0 text-[#6b5320]" strokeWidth={1.8} aria-hidden />
                    {rail ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
                  </NavLink>
                  {item.to === "/admin/masters" && onMasters && !rail ? (
                    <MasterDataNav basePath="/admin/masters" approver={approver} pending={mdPending} onNavigate={() => setMobileOpen(false)} />
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {!isMobile ? (
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          className={cx("mx-3 mb-3 inline-flex items-center gap-2 rounded-[12px] px-3 py-2 text-[12.5px] font-semibold text-wc-ink2 hover:bg-white/70", rail && "justify-center px-0")}
          aria-label={rail ? "Expand navigation" : "Collapse navigation"}
        >
          {rail ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Collapse</>}
        </button>
      ) : null}
    </nav>
  );

  return (
    <div className="wc-theme flex min-h-screen flex-col">
      <ImpersonationBar />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-[100] focus:m-3 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-[var(--wc-line)] px-4 py-2.5 lg:gap-5 lg:px-6" style={{ background: "var(--wc-header)" }}>
        {isMobile ? (
          <button type="button" onClick={() => setMobileOpen(true)} className="grid size-9 place-items-center rounded-lg text-wc-ink" aria-label="Open navigation">
            <Menu className="size-5" />
          </button>
        ) : null}
        <div className="flex items-center gap-3">
          <img src="/brand/ongc-emblem.svg" alt="ONGC" className="h-11 w-11 object-contain" />
          <span className="hidden h-9 w-px bg-[var(--wc-rule)] sm:block" />
          <img src="/brand/ongc-wordmark.jpg" alt="ONGC — Energy: Now and Next" className="hidden h-9 w-auto object-contain sm:block" />
          <span className="hidden h-9 w-px bg-[var(--wc-rule)] md:block" />
          <div className="leading-tight">
            <p className="text-[19px] font-bold tracking-[0.12em] text-wc-ink">PRAGATI</p>
            <p className="text-[11.5px] font-medium text-wc-ink2">IPEOT - ONGC</p>
          </div>
          <InstituteSwitch />
        </div>
        <div className="ml-auto flex items-center gap-3">
          <div className="relative">
            <button type="button" onClick={() => setNotifOpen((v) => !v)} className="relative grid size-9 place-items-center rounded-full text-wc-ink hover:bg-white/60" aria-label="Notifications" aria-expanded={notifOpen}>
              <Bell className="size-5" strokeWidth={1.8} />
              {unread > 0 ? <span className="absolute -top-0.5 -right-0.5 grid min-w-[17px] place-items-center rounded-full bg-[#e5372a] px-1 text-[10px] leading-[17px] font-bold text-white">{unread}</span> : null}
            </button>
            {notifOpen ? (
              <div className="absolute right-0 z-40 mt-2 w-80 rounded-[14px] border border-wc-line bg-white p-2 shadow-wc">
                <p className="px-2 py-1.5 text-xs font-semibold tracking-wide text-wc-ink3 uppercase">Notifications</p>
                <ul className="max-h-72 overflow-y-auto scroll-thin">
                  {(notices.data?.data || []).slice(0, 8).map((n) => (
                    <li key={n.id} className="rounded-lg px-2 py-2 hover:bg-wc-yellow-soft">
                      <p className="text-sm font-medium text-wc-ink">{n.title || "Notification"}</p>
                      {n.body ? <p className="mt-0.5 line-clamp-2 text-xs text-wc-ink3">{n.body}</p> : null}
                    </li>
                  ))}
                  {(notices.data?.data || []).length === 0 ? <li className="px-2 py-6 text-center text-sm text-wc-ink3">No notifications</li> : null}
                </ul>
              </div>
            ) : null}
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <span className="wc-avatar grid size-9 place-items-center rounded-full text-[12.5px] font-bold">{initials(user.name)}</span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-semibold text-wc-ink">{user.name}</p>
              <p className="text-[11px] text-wc-ink2">CPF {user.cpf}</p>
            </div>
          </div>
          <button type="button" onClick={() => void logout()} className="grid size-9 place-items-center rounded-full text-wc-ink2 hover:bg-wc-red hover:text-wc-red-ink" aria-label="Sign out">
            <LogOut className="size-5" />
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        {!isMobile ? <aside className={cx("no-print sticky top-[68px] h-[calc(100vh-68px)] shrink-0 border-r border-[var(--wc-line)]", rail ? "w-[76px]" : "w-[264px]")}>{sidebar}</aside> : null}
        {isMobile && mobileOpen ? (
          <div className="fixed inset-0 z-50 no-print">
            <button type="button" className="absolute inset-0 bg-[#3a2a05]/30" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
            <aside className="absolute inset-y-0 left-0 w-[272px] overflow-y-auto" style={{ background: "var(--wc-side)" }}>{sidebar}</aside>
          </div>
        ) : null}
        <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 print-full">
          <Outlet context={{ sideMenu: !rail }} />
        </main>
      </div>
    </div>
  );
}

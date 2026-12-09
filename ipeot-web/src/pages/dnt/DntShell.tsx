import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu } from "lucide-react";
import { api } from "../../api";
import { useSession } from "../../auth";
import { can } from "../../access";
import { InstituteSwitch } from "../../layout/InstituteSwitch";
import { IpeotLogo, OngcLogo } from "../wc/wcui";

const NAV = [
  { to: "/dnt", label: "Register initiative", end: true, perm: "DNT_SUBMIT" },
  { to: "/dnt/mine", label: "My initiatives", perm: "DNT_SUBMIT" },
  { to: "/dnt/baseline", label: "Agree baseline", perm: "PLAN_AGREE" },
  { to: "/dnt/changes", label: "Agree change request", perm: "PLAN_AGREE" },
  { to: "/dnt/scrutiny", label: "Scrutiny queue", perm: "DNT_SCRUTINY" },
  { to: "/dnt/assign", label: "Assign to vertical", perm: "DNT_ASSIGN_VERTICAL" },
  { to: "/dnt/meetings", label: "DGC meetings", perm: "DGC_MEETING_MANAGE" },
  { to: "/dnt/portfolio", label: "Portfolio", perm: "DNT_PORTFOLIO_READ" },
  { to: "/dnt/approvals", label: "Approval inbox", perm: "CD_APPROVE" },
  { to: "/dnt/escalations", label: "Escalated changes", perm: "CHANGE_REQUEST_DECIDE" },
  { to: "/dnt/dashboard", label: "Portfolio dashboard", perm: "CD_APPROVE" },
  { to: "/dnt/assess", label: "Assessment", perm: "REVIEW_REQUEST" },
  { to: "/dnt/clarifications", label: "Clarifications", perm: "DGC_CLARIFY" },
  { to: "/dnt/execution", label: "Execution tracker", perm: "PLAN_EDIT" },
  { to: "/dnt/change", label: "Change request", perm: "CHANGE_REQUEST_RAISE" },
  { to: "/dnt/cis", label: "CIS review queue", perm: "CIS_REVIEW" },
  { to: "/dnt/ciso", label: "CISO review queue", perm: "CISO_REVIEW" },
  { to: "/dnt/dgc", label: "DGC meeting", perm: "DGC_DECIDE" },
];

export function DntShell() {
  const session = useSession();
  const user = session.data?.user;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((item) => can(user, item.perm));

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    queryClient.clear();
    navigate("/login", { replace: true });
  }

  return (
    <div className="wc-theme flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 flex items-center gap-3 px-4 py-2.5" style={{ background: "linear-gradient(90deg, rgb(255 236 170 / 0.92), rgb(255 243 205 / 0.92) 45%, rgb(255 233 160 / 0.92))" }}>
        <button type="button" className="grid size-9 place-items-center rounded-lg text-wc-ink lg:hidden" aria-label="Open navigation" onClick={() => setOpen(true)}>
          <Menu className="size-5" />
        </button>
        <OngcLogo className="size-11 rounded-md" />
        <IpeotLogo className="hidden size-10 sm:block" />
        <div className="leading-tight">
          <p className="text-[19px] font-bold tracking-[0.12em] text-wc-ink">PRAGATI</p>
          <p className="text-[11.5px] font-medium text-wc-ink2">Digital & Technology</p>
        </div>
        <InstituteSwitch />
        <button type="button" className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-wc-ink" onClick={() => void logout()}>
          <LogOut className="size-4" /> Sign out
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Digital and technology" className={`${open ? "fixed inset-0 z-40 bg-wc-page p-4" : "hidden"} w-64 shrink-0 border-r border-wc-line bg-wc-page p-4 lg:block`}>
          <ul className="flex flex-col gap-1">
            {items.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} onClick={() => setOpen(false)} className={({ isActive }) => `block rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? "bg-white text-wc-gold" : "text-wc-ink"}`}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main className="min-w-0 flex-1 bg-wc-page p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

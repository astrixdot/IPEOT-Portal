import { Navigate } from "react-router";
import { can, isMasterApprover, isPccCoordinator, isWcCoordinator } from "./access";
import { useSession } from "./auth";

export function HomeRedirect() {
  const session = useSession();
  const user = session.data?.user;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.roles?.length) return <Navigate to="/no-role" replace />;
  if (!user.impersonator && user.roles.some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN")) return <Navigate to="/admin" replace />;
  const dntPermissions = ["DNT_SUBMIT", "DNT_SCRUTINY", "DNT_PORTFOLIO_READ", "CIS_REVIEW", "CISO_REVIEW", "DGC_DECIDE", "CD_APPROVE", "REVIEW_REQUEST"];
  if (user.instituteCode === "DNT" || dntPermissions.some((permission) => user.permissions.includes(permission))) return <Navigate to="/dnt" replace />;
  if (isPccCoordinator(user)) return <Navigate to="/pcc" replace />;
  if (isMasterApprover(user)) return <Navigate to="/pcc/masters?screen=approvals" replace />;
  if (isWcCoordinator(user)) return <Navigate to="/wc" replace />;
  if (user.roles.some((role) => role.code === "WC_L1")) return <Navigate to="/wc/handover" replace />;
  if (can(user, "dashboards.read")) return <Navigate to="/dashboard" replace />;
  if (can(user, "lims.read")) return <Navigate to="/lims" replace />;
  if (can(user, "workflow.act")) return <Navigate to="/inbox" replace />;
  if (can(user, "proposals.read")) return <Navigate to="/proposals" replace />;
  return <Navigate to="/projects" replace />;
}

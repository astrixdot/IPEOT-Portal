import { Navigate, RouterProvider, createBrowserRouter, useLocation } from "react-router";
import { RequireAuth } from "./RequireAuth";
import { HomeRedirect } from "./HomeRedirect";
import { NoRolePage } from "./pages/NoRolePage";
import { Shell } from "./layout/Shell";
import { PccShell } from "./layout/PccShell";
import { WcShell } from "./layout/WcShell";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AwpPage, InboxPage, ProjectsPage } from "./pages/Lists";
import { AdminHomePage } from "./pages/AdminHomePage";
import { AdminPeoplePage } from "./pages/AdminPeoplePage";
import { MasterDataPage } from "./pages/MasterDataPage";
import { AdminMastersPage } from "./pages/AdminMastersPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { MatrixPage } from "./pages/MatrixPage";
import { AuditPage } from "./pages/AuditPage";
import { ProposalsPage } from "./pages/ProposalsPage";
import { NewProposalPage } from "./pages/NewProposalPage";
import { ProposalDetailPage } from "./pages/ProposalDetailPage";
import { LimsDashboard } from "./pages/LimsDashboard";
import { WcDashboard } from "./pages/wc/WcDashboard";
import { WcProjectStatus } from "./pages/wc/WcProjectStatus";
import { WcAwpSubmission } from "./pages/wc/WcAwpSubmission";
import { WcUnscheduled } from "./pages/wc/WcUnscheduled";
import { WcNotifications } from "./pages/wc/WcNotifications";
import { WcHistory } from "./pages/wc/WcHistory";
import { WcAccess } from "./pages/wc/WcAccess";
import { WcHandover } from "./pages/wc/WcHandover";
import { WcProposalDetail } from "./pages/wc/WcProposalDetail";
import { PccDashboard } from "./pages/pcc/PccDashboard";
import { PccProjectCenter } from "./pages/pcc/PccProjectCenter";
import { PccActions } from "./pages/pcc/PccActions";
import { PccCycles } from "./pages/pcc/PccCycles";
import { PccWorkCentres } from "./pages/pcc/PccWorkCentres";
import { PccMis } from "./pages/pcc/PccMis";
import { PccProposalDetail } from "./pages/pcc/PccProposalDetail";
import { PccNotifications } from "./pages/pcc/PccNotifications";
import { PccAudit } from "./pages/pcc/PccAudit";
import { PccTac, PccTacMeeting } from "./pages/pcc/PccTac";
import { PccReports, PccKnowledge } from "./pages/pcc/PccStubs";
import {
  ApprovalsPage, AssessPage, AssignPage, BaselinePage, ChangePage, ChangesPage, CisPage, CisoPage,
  ClarificationsPage, DashboardPage as DntDashboardPage, DgcPage, EscalationsPage, ExecutionPage,
  InitiativePage, MeetingDetailPage, MeetingsPage, MinePage, NotificationsPage, PortfolioPage, RegisterPage, RoleHome, ScrutinyPage,
} from "./pages/dnt/pages";

function WorkspaceRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/wc/workspace${search}`} replace />;
}

const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    path: "/",
    element: <RequireAuth />,
    children: [
      {
        element: <Shell />,
        children: [
          { index: true, element: <HomeRedirect /> },
          { path: "no-role", element: <NoRolePage /> },
          { path: "dashboard", element: <DashboardPage /> },
          { path: "lims", element: <LimsDashboard /> },
          { path: "awp", element: <AwpPage /> },
          { path: "inbox", element: <InboxPage /> },
          { path: "projects", element: <ProjectsPage /> },
          { path: "proposals", element: <ProposalsPage /> },
          { path: "proposals/new", element: <NewProposalPage /> },
          { path: "proposals/:id", element: <ProposalDetailPage /> },
          { path: "admin", element: <AdminHomePage /> },
          { path: "admin/people", element: <AdminPeoplePage /> },
          { path: "admin/masters", element: <MasterDataPage /> },
          { path: "admin/catalogues", element: <AdminMastersPage /> },
          { path: "admin/users", element: <AdminUsersPage /> },
          { path: "admin/workflow", element: <MatrixPage /> },
          { path: "admin/audit", element: <AuditPage /> },
        ],
      },
      {
        element: <WcShell />,
        children: [
          { path: "wc", element: <WcDashboard /> },
          { path: "wc/projects", element: <WcProjectStatus /> },
          { path: "wc/awp", element: <WcAwpSubmission /> },
          { path: "wc/unscheduled", element: <WcUnscheduled /> },
          { path: "wc/workspace", element: <WcNotifications /> },
          { path: "wc/notifications", element: <WorkspaceRedirect /> },
          { path: "wc/history", element: <WcHistory /> },
          { path: "wc/access", element: <WcAccess /> },
          { path: "wc/handover", element: <WcHandover /> },
          { path: "wc/proposals/:id", element: <WcProposalDetail /> },
          { path: "dnt", element: <RoleHome /> },
          { path: "dnt/register", element: <RegisterPage /> },
          { path: "dnt/mine", element: <MinePage /> },
          { path: "dnt/baseline", element: <BaselinePage /> },
          { path: "dnt/changes", element: <ChangesPage /> },
          { path: "dnt/scrutiny", element: <ScrutinyPage /> },
          { path: "dnt/assign", element: <AssignPage /> },
          { path: "dnt/meetings", element: <MeetingsPage /> },
          { path: "dnt/meetings/:id", element: <MeetingDetailPage /> },
          { path: "dnt/portfolio", element: <PortfolioPage /> },
          { path: "dnt/approvals", element: <ApprovalsPage /> },
          { path: "dnt/escalations", element: <EscalationsPage /> },
          { path: "dnt/dashboard", element: <DntDashboardPage /> },
          { path: "dnt/assess", element: <AssessPage /> },
          { path: "dnt/clarifications", element: <ClarificationsPage /> },
          { path: "dnt/execution", element: <ExecutionPage /> },
          { path: "dnt/change", element: <ChangePage /> },
          { path: "dnt/cis", element: <CisPage /> },
          { path: "dnt/ciso", element: <CisoPage /> },
          { path: "dnt/dgc", element: <DgcPage /> },
          { path: "dnt/initiatives/:id", element: <InitiativePage /> },
          { path: "dnt/notifications", element: <NotificationsPage /> },
        ],
      },
      {
        element: <PccShell />,
        children: [
          { path: "pcc", element: <PccDashboard /> },
          { path: "pcc/inbox", element: <PccProjectCenter /> },
          { path: "pcc/actions", element: <PccActions /> },
          { path: "pcc/cycles", element: <PccCycles /> },
          { path: "pcc/tac", element: <PccTac /> },
          { path: "pcc/tac/:id", element: <PccTacMeeting /> },
          { path: "pcc/reports", element: <PccReports /> },
          { path: "pcc/knowledge", element: <PccKnowledge /> },
          { path: "pcc/mis", element: <PccMis /> },
          { path: "pcc/work-centres", element: <PccWorkCentres /> },
          { path: "pcc/notifications", element: <PccNotifications /> },
          { path: "pcc/audit", element: <PccAudit /> },
          { path: "pcc/masters", element: <MasterDataPage /> },
          { path: "pcc/proposals/:id", element: <PccProposalDetail /> },
        ],
      },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}

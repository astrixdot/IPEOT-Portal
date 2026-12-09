import { RouterProvider, createBrowserRouter } from "react-router";
import { RequireAuth } from "./RequireAuth";
import { HomeRedirect } from "./HomeRedirect";
import { NoRolePage } from "./pages/NoRolePage";
import { Shell } from "./layout/Shell";
import { PccShell } from "./layout/PccShell";
import { WcShell } from "./layout/WcShell";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AwpPage, InboxPage, ProjectsPage } from "./pages/Lists";
import { AdminMastersPage } from "./pages/AdminMastersPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { MatrixPage } from "./pages/MatrixPage";
import { AuditPage } from "./pages/AuditPage";
import { ProposalsPage } from "./pages/ProposalsPage";
import { NewProposalPage } from "./pages/NewProposalPage";
import { ProposalDetailPage } from "./pages/ProposalDetailPage";
import { LimsDashboard } from "./pages/LimsDashboard";
import { WcDashboard } from "./pages/wc/WcDashboard";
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
import { PccTac, PccReports, PccKnowledge } from "./pages/pcc/PccStubs";
import { DntShell } from "./pages/dnt/DntShell";
import {
  ApprovalsPage, AssessPage, AssignPage, BaselinePage, ChangePage, ChangesPage, CisPage, CisoPage,
  ClarificationsPage, DashboardPage as DntDashboardPage, DgcPage, EscalationsPage, ExecutionPage,
  InitiativePage, MeetingDetailPage, MeetingsPage, MinePage, PortfolioPage, RegisterPage, ScrutinyPage,
} from "./pages/dnt/pages";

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
          { path: "admin/masters", element: <AdminMastersPage /> },
          { path: "admin/users", element: <AdminUsersPage /> },
          { path: "admin/workflow", element: <MatrixPage /> },
          { path: "admin/audit", element: <AuditPage /> },
        ],
      },
      {
        element: <WcShell />,
        children: [
          { path: "wc", element: <WcDashboard /> },
          { path: "wc/awp", element: <WcAwpSubmission /> },
          { path: "wc/unscheduled", element: <WcUnscheduled /> },
          { path: "wc/notifications", element: <WcNotifications /> },
          { path: "wc/history", element: <WcHistory /> },
          { path: "wc/access", element: <WcAccess /> },
          { path: "wc/handover", element: <WcHandover /> },
          { path: "wc/proposals/:id", element: <WcProposalDetail /> },
        ],
      },
      {
        element: <DntShell />,
        children: [
          { path: "dnt", element: <RegisterPage /> },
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
          { path: "pcc/reports", element: <PccReports /> },
          { path: "pcc/mis", element: <PccMis /> },
          { path: "pcc/knowledge", element: <PccKnowledge /> },
          { path: "pcc/work-centres", element: <PccWorkCentres /> },
          { path: "pcc/notifications", element: <PccNotifications /> },
          { path: "pcc/audit", element: <PccAudit /> },
          { path: "pcc/proposals/:id", element: <PccProposalDetail /> },
        ],
      },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}

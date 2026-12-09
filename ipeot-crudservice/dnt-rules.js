export const SYSTEM_ACTIONS = new Set(["OPEN", "PROCEED", "PASS", "DECIDE", "UNFREEZE"]);

const DGC_ONLY = new Set(["CLEARED", "CLARIFICATION_SOUGHT", "POSTPONED"]);
const TAC_ONLY = new Set(["APPROVED", "APPROVED_WITH_MODIFICATION", "RETURNED", "DEFERRED"]);

export const DGC_ACTION = {
  CLEARED: "CLEAR",
  CLARIFICATION_SOUGHT: "CLARIFY",
  POSTPONED: "POSTPONE",
  REJECTED: "REJECT",
};

const ACTION_PERMISSION = {
  SUBMIT: "DNT_SUBMIT",
  WITHDRAW: "DNT_SUBMIT",
  RESUBMIT: "DNT_REWORK",
  FORWARD: "DNT_SCRUTINY",
  ASSIGN: "DNT_ASSIGN_VERTICAL",
  REQUEST_CIS: "REVIEW_REQUEST",
  REQUEST_CISO: "REVIEW_REQUEST",
  REQUEST_CIS_DETAILED: "REVIEW_REQUEST",
  REQUEST_CISO_DETAILED: "REVIEW_REQUEST",
  SEND_TO_DGC: "REVIEW_REQUEST",
  CLEAR: "DGC_DECIDE",
  CLARIFY: "DGC_DECIDE",
  POSTPONE: "DGC_DECIDE",
  RESPOND: "DGC_CLARIFY",
  AGREE: "PLAN_AGREE",
  AGREE_WITHIN_TOLERANCE: "PLAN_AGREE",
  AGREE_ESCALATE: "PLAN_AGREE",
  ON_HOLD: "DNT_EXECUTION_CONTROL",
  RESUME: "DNT_EXECUTION_CONTROL",
  TO_UAT: "PLAN_EDIT",
  TO_DEPLOYMENT: "PLAN_EDIT",
  RAISE: "CHANGE_REQUEST_RAISE",
};

export function actionPermission(workflowCode, stageCode, actionCode) {
  if (SYSTEM_ACTIONS.has(actionCode)) return null;
  if (workflowCode === "DNT_CIS_PRELIM" || workflowCode === "DNT_CIS_DETAILED") return "CIS_REVIEW";
  if (workflowCode === "DNT_CISO_PRELIM" || workflowCode === "DNT_CISO_DETAILED") return "CISO_REVIEW";
  if (workflowCode === "DNT_SCHEDULE_CHANGE" && stageCode === "CD_APPROVE") return "CHANGE_REQUEST_DECIDE";
  if (actionCode === "COMPLETE" && stageCode === "DEPLOYMENT") return "DNT_EXECUTION_CONTROL";
  if (actionCode === "APPROVE" && stageCode === "CD_APPROVE") return "CD_APPROVE";
  if (actionCode === "RETURN" && stageCode === "CD_APPROVE") return "CD_APPROVE";
  if (actionCode === "REJECT" && stageCode === "CD_APPROVE") return "CD_APPROVE";
  if (actionCode === "RETURN" && stageCode === "DNT_SCRUTINY") return "DNT_SCRUTINY";
  if (actionCode === "REJECT" && stageCode === "DNT_SCRUTINY") return "DNT_SCRUTINY";
  if (actionCode === "REJECT" && stageCode === "DGC_DECIDE") return "DGC_DECIDE";
  return ACTION_PERMISSION[actionCode] || null;
}

export function changeRoute(cumulativeDelayDays, toleranceDays) {
  return Number(cumulativeDelayDays) <= Number(toleranceDays) ? "WITHIN_TOLERANCE" : "CHIEF_DIGITAL";
}

export function agreeAction(route) {
  if (route === "WITHIN_TOLERANCE") return "AGREE_WITHIN_TOLERANCE";
  if (route === "CHIEF_DIGITAL") return "AGREE_ESCALATE";
  const err = new Error("change_route_unknown");
  err.status = 409;
  err.code = "change_route_unknown";
  throw err;
}

export function decisionAllowed(committeeCode, decision) {
  if (committeeCode === "DGC" && TAC_ONLY.has(decision)) return false;
  if (committeeCode !== "DGC" && DGC_ONLY.has(decision)) return false;
  return true;
}

const INSTITUTE_ROLES = new Set(["DNT_COORDINATOR", "CHIEF_DIGITAL", "DGC_MEMBER", "SYS_ADMIN"]);
const DEPARTMENT_ROLES = new Set(["VERTICAL_HEAD", "VERTICAL_MEMBER"]);
const WORK_CENTRE_ROLES = new Set(["WC_COORDINATOR", "WC_L1", "WC_VIEWER"]);
const REVIEW_ROLES = new Set(["CIS_OFFICIAL", "CISO_OFFICIAL"]);
const RESTRICTED_BROAD = new Set(["CISO_OFFICIAL", "CHIEF_DIGITAL", "DGC_MEMBER"]);

export function portfolioScope(roles) {
  const list = roles || [];
  if (list.some((role) => INSTITUTE_ROLES.has(role.code))) return { kind: "institute" };
  return {
    kind: "limited",
    departmentIds: list.filter((role) => DEPARTMENT_ROLES.has(role.code)).map((role) => role.departmentId).filter(Boolean),
    workCentreIds: list.filter((role) => WORK_CENTRE_ROLES.has(role.code)).map((role) => role.workCentreId).filter(Boolean),
    reviewTypes: list.filter((role) => REVIEW_ROLES.has(role.code)).map((role) => (role.code === "CIS_OFFICIAL" ? "CIS" : "CISO")),
  };
}

export function canReadRestricted(user, departmentId) {
  const permissions = user?.permissions || [];
  if (!permissions.includes("RESTRICTED_DOC_READ")) return false;
  const roles = user?.roles || [];
  if (roles.some((role) => RESTRICTED_BROAD.has(role.code))) return true;
  return roles.some((role) => role.code === "VERTICAL_HEAD" && departmentId != null && String(role.departmentId) === String(departmentId));
}

export const ENDPOINTS = [
  ["POST", "/dnt/initiatives", "DNT_SUBMIT", "SUBMIT"],
  ["PUT", "/dnt/initiatives/:id", "DNT_SUBMIT|DNT_REWORK", "SUBMIT or WC_REWORK"],
  ["GET", "/dnt/initiatives", "DNT_PORTFOLIO_READ", "any, scoped by role"],
  ["GET", "/dnt/initiatives/:id", "DNT_PORTFOLIO_READ", "any, scoped by role"],
  ["POST", "/dnt/initiatives/:id/actions", "the action permission", "the current stage"],
  ["GET", "/dnt/initiatives/:id/actions", "the caller's permissions", "the current stage"],
  ["PUT", "/dnt/initiatives/:id/plan", "PLAN_EDIT", "VERTICAL_ASSESS or VERTICAL_CLARIFY"],
  ["POST", "/dnt/initiatives/:id/changes", "CHANGE_REQUEST_RAISE", "EXECUTION or UAT"],
  ["POST", "/dnt/changes/:id/agree", "PLAN_AGREE", "WC_AGREE"],
  ["POST", "/dnt/changes/:id/decide", "CHANGE_REQUEST_DECIDE", "CD_APPROVE"],
  ["GET", "/dnt/reviews", "CIS_REVIEW|CISO_REVIEW", "unassigned queue or the assignee"],
  ["POST", "/dnt/reviews/:id/claim", "CIS_REVIEW|CISO_REVIEW", "REVIEW"],
  ["POST", "/dnt/reviews/:id/release", "CIS_REVIEW|CISO_REVIEW", "REVIEW"],
  ["POST", "/dnt/reviews/:id/actions", "CIS_REVIEW|CISO_REVIEW", "REVIEW, assignee only"],
  ["GET", "/dnt/reviews/:id", "CIS_REVIEW|CISO_REVIEW|RESTRICTED_DOC_READ", "REVIEW"],
  ["POST", "/dnt/meetings", "DGC_MEETING_MANAGE", "AWAITING_DGC"],
  ["POST", "/dnt/meetings/:id/freeze", "DGC_MEETING_MANAGE", "AWAITING_DGC to DGC_DECIDE"],
  ["POST", "/dnt/meetings/:id/items/:itemId/decision", "DGC_DECIDE", "DGC_DECIDE"],
  ["POST", "/dnt/meetings/:id/cancel", "DGC_MEETING_MANAGE", "DGC_DECIDE to AWAITING_DGC"],
  ["POST", "/dnt/clarifications/:id/answer", "DGC_CLARIFY", "VERTICAL_CLARIFY"],
  ["POST", "/dnt/initiatives/:id/documents", "PLAN_EDIT|CIS_REVIEW|CISO_REVIEW", "any"],
  ["PATCH", "/dnt/documents/:id", "PLAN_EDIT|CIS_REVIEW|CISO_REVIEW", "any"],
  ["GET", "/dnt/documents/:id", "RESTRICTED_DOC_READ plus the vertical rule", "any"],
  ["GET", "/dnt/ciso/documents/:id", "CISO_REVIEW", "any"],
  ["POST", "/dnt/jobs/tolerance", "DNT_JOB_RUN", "agreed plans"],
];

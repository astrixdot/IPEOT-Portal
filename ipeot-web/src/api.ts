export class ApiError extends Error {
  status: number;
  code: string;
  detail?: string;

  constructor(status: number, code: string, detail?: string) {
    super(code);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

const labels: Record<string, string> = {
  invalid_credentials: "CPF or password is not valid.",
  user_not_provisioned: "This CPF is not provisioned in IPEOT. Ask an administrator.",
  inactive_account: "That account is deactivated.",
  already_granted: "That officer already holds this access.",
  request_pending: "An access request is already pending.",
  handover_not_ready: "Incoming acceptance and L-1 approval are required before the master is updated.",
  cannot_deactivate_self: "You cannot deactivate your own account.",
  password_short: "Use a password of at least 8 characters.",
  invalid_cpf: "Enter a valid CPF.",
  ldap_unavailable: "Directory sign-in is unavailable. Try again or contact IT.",
  directory_unavailable: "The corporate directory could not be reached. Try again or contact IT.",
  directory_password_required: "Enter your domain password to search the directory.",
  assignment_not_changed: "That access could not be changed. It may have been revoked, or an installation is not at its work centre.",
  search_too_short: "Type at least 3 characters of the CPF or name.",
  invalid_permissions: "One of the chosen privileges is not recognised.",
  invalid_date: "Enter a valid date. The end date cannot be before the start date.",
  role_required: "Choose a role.",
  unauthenticated: "Sign in again to continue.",
  forbidden: "You do not have access to this action.",
  already_exists: "That code is already in use.",
  invalid_reference: "Choose a valid department or work centre.",
  invalid_code: "Use a short code of letters, numbers, hyphens, or underscores.",
  invalid_name: "Enter a name up to 200 characters.",
  last_admin: "Keep at least one active administrator.",
  department_required: "Choose a department for this assignment.",
  work_centre_required: "Choose a work centre for this assignment.",
  scope_mismatch: "That scope does not match the selected unit.",
  not_found: "That record is no longer available.",
  title_required: "Enter a proposal title.",
  invalid_category: "Choose a category allowed for this study.",
  invalid_platform: "Platform name can contain only letters and numbers, with no spaces.",
  modification_required: "Select at least one modification.",
  invalid_modification: "One of the selected modifications is not part of this study.",
  invalid_count: "Enter a count from 1 to 12.",
  invalid_study: "Choose a study from the catalogue.",
  already_submitted: "This proposal has already been submitted.",
  invalid_action: "That action is not available at this step.",
  remarks_required: "Remarks are required for this decision.",
  task_closed: "This review has already been completed.",
  invalid_year: "Enter a year from 2020 to 2100.",
  invalid_window: "The closing date must be after the opening date.",
  awp_exists: "An AWP cycle with that year and title already exists.",
  awp_window_closed: "Scheduled studies can be filed only while an AWP window is open.",
  invalid_status: "Choose draft, open, or closed.",
  planning_required: "A scheduled study needs a priority from 1 to 5 and a preferred quarter.",
  invalid_priority: "Choose a priority from 1 to 5.",
  invalid_quarter: "Choose a quarter from Q1 to Q4.",
  invalid_attachment: "Attach up to five files, each under 2 MB.",
  invalid_decision: "Choose scheduled or unscheduled, or a TAC outcome for every study.",
  invalid_reroute: "Choose whether to send this on as an in-year study or hold it for the next AWP.",
  outcome_required: "Record the outcome and the effort before closing short-term work.",
  routing_missing: "Choose at least one department to route this study to.",
  nothing_to_consolidate: "Consolidate only after a department HOD has endorsed at least one study.",
  package_in_progress: "This AWP is already with HOI, TAC, or the Director.",
  not_consolidated: "The consolidated AWP has not been generated yet.",
  not_published: "The AWP has not been published yet.",
  tac_items_required: "Record a TAC outcome for every study still on the agenda.",
  invalid_kind: "Choose asset, plant, service, or institute.",
  not_a_member: "That institute is not assigned to this CPF.",
  institute_required: "Choose a workflow first.",
  stage_changed: "This case moved on while you were working. The page has been reloaded.",
  initiative_not_found: "Not found / no access.",
  already_claimed: "Another official has already claimed this review.",
  no_changes: "Nothing has been changed.",
  own_request: "You raised this request, so someone else has to decide it.",
  approver_role_restricted: "Only the administrator can give, lend or remove this role.",
  role_not_granted: "The role was not granted. The officer may already hold it.",
  delegation_not_possible: "This delegation is not possible. The officer may already hold the role.",
  until_required: "Choose the date the delegation ends.",
  date_passed: "That date has already passed.",
  reason_required: "Give the reason.",
  route_changed: "The route has changed since this page was opened. Reload it and try again.",
  already_decided: "This agenda line already has a decision.",
};

export function errorText(err: unknown) {
  if (err instanceof ApiError) {
    if (labels[err.code]) return labels[err.code];
    if (err.detail && err.detail !== err.code && err.status < 500) return err.detail;
    return "The request could not be completed.";
  }
  return "The request could not be completed.";
}

export async function uploadFile(path: string, file: File): Promise<{ documentId: number; fileName: string; size: number }> {
  const res = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
    body: file,
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new ApiError(res.status, body.error || "request_failed", body.message);
  return body as { documentId: number; fileName: string; size: number };
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new ApiError(res.status, body.error || "request_failed", body.message);
  return body as T;
}

/** Fetches a file and hands it to the browser. A body makes it a POST. */
export async function downloadFile(path: string, name: string, body?: unknown) {
  const res = await fetch(path, {
    credentials: "include",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new ApiError(res.status, problem.error || "request_failed", problem.message);
  }
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

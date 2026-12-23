import { httpError } from "./http.js";

export function hasPermission(user, ...codes) {
  if (!user) return false;
  if ((user.roles || []).some((role) => role.code === "ADMIN" || role.code === "SYS_ADMIN")) return true;
  const have = new Set(user.permissions || []);
  return codes.some((code) => have.has(code));
}

export function validateAssignment({ scope, departmentId, workCentreId }) {
  if (!["global", "department", "work_centre"].includes(scope)) return "invalid_scope";
  if (scope === "global" && (departmentId || workCentreId)) return "scope_mismatch";
  if (scope === "department" && (!departmentId || workCentreId)) return "department_required";
  if (scope === "work_centre" && (!workCentreId || departmentId)) return "work_centre_required";
  return null;
}

export function requirePermission(...codes) {
  return (req, res, next) => {
    if (hasPermission(req.session?.user, ...codes)) return next();
    return res.status(403).json({ error: "forbidden" });
  };
}

export function isKeeper(user) {
  if (!user) return false;
  return (user.roles || []).some((role) => role.code === "ADMIN" || role.code === "SYS_ADMIN" || role.code === "PCC_AWP_CELL");
}

export function requireKeeper() {
  return (req, res, next) => {
    if (isKeeper(req.session?.user)) return next();
    return res.status(403).json({ error: "forbidden" });
  };
}

// Who decides master data changes. No role of its own: an existing role held for a named department.
// See migration 049. The I/C PCC approves register changes; Head TSG (L-II) approves the approval route.
export const APPROVERS = [
  { key: "DEPT_IC@PCC", role: "DEPT_IC", department: "PCC", name: "I/C PCC" },
  { key: "DEPT_HOD@TSG", role: "DEPT_HOD", department: "TSG", name: "Head TSG (L-II)" },
];

/** What the user holds, as role codes and as role@department keys. */
export function heldKeys(user) {
  const keys = new Set();
  for (const role of user?.roles || []) {
    keys.add(role.code);
    if (role.departmentCode) keys.add(`${role.code}@${role.departmentCode}`);
  }
  return keys;
}

export const approverName = (key) => APPROVERS.find((item) => item.key === key)?.name || key || null;

export function isApprover(user) {
  const keys = heldKeys(user);
  return APPROVERS.some((item) => keys.has(item.key));
}

/** The coordinator cannot hand out the roles that check the coordinator's own work. */
export function isRestrictedRole(code, departmentCode = null) {
  return code === "ADMIN" || code === "SYS_ADMIN" || APPROVERS.some((item) => item.role === code && item.department === departmentCode);
}

export function isSysAdmin(user) {
  return (user?.roles || []).some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN");
}

/** The administrator and the PCC coordinator manage the people of the workflow. */
export function canManagePeople(user) {
  if (!user) return false;
  return isSysAdmin(user) || (user.roles || []).some((role) => role.code === "PCC_AWP_CELL");
}

export function requireMasterReader() {
  return (req, res, next) => {
    if (isKeeper(req.session?.user) || isApprover(req.session?.user)) return next();
    return res.status(403).json({ error: "forbidden" });
  };
}

/** The institute being worked on: the one an administrator is managing, or the user's own. */
export function instituteId(req) {
  const user = req.session?.user;
  if (isSysAdmin(user) && !req.session?.impersonator && req.session?.managingInstituteId) {
    const managed = Number(req.session.managingInstituteId);
    if (Number.isInteger(managed) && managed > 0) return managed;
  }
  const id = Number(user?.instituteId);
  if (!Number.isInteger(id) || id <= 0) throw httpError(403, "not_a_member");
  return id;
}

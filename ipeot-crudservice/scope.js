/** Role-based project scoping for MIS and lists. */
export function projectScopeClause(user, startParam = 1) {
  const roles = user?.roles || [];
  const codes = new Set(roles.map((role) => role.code));
  if (["ADMIN", "HOI", "PCC", "DIRECTOR", "TAC"].some((code) => codes.has(code))) {
    return { sql: "TRUE", params: [], next: startParam };
  }

  const departmentIds = [
    ...new Set(
      roles
        .map((role) => role.departmentId)
        .concat(user.departmentId ? [user.departmentId] : [])
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const workCentreIds = [
    ...new Set(
      roles
        .map((role) => role.workCentreId)
        .concat(user.workCentreId ? [user.workCentreId] : [])
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];

  if (["HOD", "IC", "CI", "LAB"].some((code) => codes.has(code)) && departmentIds.length) {
    return { sql: `p.department_id = ANY($${startParam}::bigint[])`, params: [departmentIds], next: startParam + 1 };
  }
  if (workCentreIds.length) {
    return { sql: `p.work_centre_id = ANY($${startParam}::bigint[])`, params: [workCentreIds], next: startParam + 1 };
  }
  return { sql: "TRUE", params: [], next: startParam };
}

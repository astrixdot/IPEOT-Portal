import { pool } from "./db.js";

/** Adds each role's department code, so "Department In-charge of PCC" can be told from other in-charges.
 * Runs inside the request, where the institute is already set for master.department. */
async function withDepartmentCodes(principal) {
  const ids = [...new Set((principal.roles || []).map((role) => role.departmentId).filter(Boolean))];
  if (!ids.length) return principal;
  try {
    const { rows } = await pool.query("SELECT department_id::text AS id, department_code AS code FROM master.department WHERE department_id = ANY($1::bigint[])", [ids]);
    const codes = new Map(rows.map((row) => [row.id, row.code]));
    return { ...principal, roles: principal.roles.map((role) => (role.departmentId ? { ...role, departmentCode: codes.get(String(role.departmentId)) || null } : role)) };
  } catch {
    return principal;
  }
}

export async function sessionPrincipal(userId) {
  // Pravah core first; legacy ipeot fallback for unmigrated DBs.
  try {
    await pool.query("SELECT core.apply_due_handovers()");
  } catch {
    /* migration 050 is not applied yet */
  }
  try {
    const { rows } = await pool.query("SELECT core.session_principal($1::bigint) AS principal", [userId]);
    if (rows[0]?.principal) return withDepartmentCodes(rows[0].principal);
  } catch {
    /* fall through */
  }
  const { rows } = await pool.query("SELECT ipeot.session_principal($1::bigint) AS principal", [userId]);
  return rows[0]?.principal ?? null;
}

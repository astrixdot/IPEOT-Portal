import { pool } from "./db.js";

/** Adds each role's department code, so "Department In-charge of PCC" can be told from other in-charges. */
async function withDepartmentCodes(principal) {
  const ids = [...new Set((principal.roles || []).map((role) => role.departmentId).filter(Boolean))];
  if (!ids.length) return principal;
  const client = await pool.connect();
  try {
    // master.department is read per institute, so name the institute for this one query.
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.institute_id', $1, true)", [String(principal.instituteId ?? "")]);
    const { rows } = await client.query("SELECT department_id::text AS id, department_code AS code FROM master.department WHERE department_id = ANY($1::bigint[])", [ids]);
    await client.query("COMMIT");
    const codes = new Map(rows.map((row) => [row.id, row.code]));
    return { ...principal, roles: principal.roles.map((role) => (role.departmentId ? { ...role, departmentCode: codes.get(String(role.departmentId)) || null } : role)) };
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    return principal;
  } finally {
    client.release();
  }
}

export async function sessionPrincipal(userId) {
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

export async function findActiveUserIdByCpf(cpf) {
  try {
    const { rows } = await pool.query(
      `SELECT user_id AS id FROM core.user_account WHERE cpf_no = $1 AND is_active`,
      [cpf],
    );
    if (rows[0]?.id) return rows[0].id;
  } catch {
    /* fall through */
  }
  const { rows } = await pool.query("SELECT id FROM ipeot.users WHERE cpf = $1 AND active", [cpf]);
  return rows[0]?.id ?? null;
}

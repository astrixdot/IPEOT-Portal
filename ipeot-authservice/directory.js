import { pool } from "./db.js";

export async function sessionPrincipal(userId) {
  try {
    const { rows } = await pool.query("SELECT core.session_principal($1::bigint) AS principal", [userId]);
    if (rows[0]?.principal) return rows[0].principal;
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

import { pool } from "./db.js";

export async function sessionPrincipal(userId) {
  // Pravah core first; legacy ipeot fallback for unmigrated DBs.
  try {
    const { rows } = await pool.query("SELECT core.session_principal($1::bigint) AS principal", [userId]);
    if (rows[0]?.principal) return rows[0].principal;
  } catch {
    /* fall through */
  }
  const { rows } = await pool.query("SELECT ipeot.session_principal($1::bigint) AS principal", [userId]);
  return rows[0]?.principal ?? null;
}

import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";

pg.types.setTypeParser(20, (value) => Number(value));

export function dbConfig() {
  const password = process.env.PRAGATI_APP_PASSWORD;
  if (!password) throw new Error("PRAGATI_APP_PASSWORD is required");
  return {
    host: process.env.DEV_DB_HOST,
    port: Number(process.env.DEV_DB_PORT || 5432),
    user: process.env.PRAGATI_APP_USER || "pragati_app",
    password,
    database: process.env.DEV_DB_NAME,
    ssl: process.env.DEV_DB_SSL === "true" ? { rejectUnauthorized: false } : false,
    max: 10,
    application_name: "ipeot-authservice",
  };
}

export const pool = new pg.Pool(dbConfig());
const requestDb = new AsyncLocalStorage();
const rawQuery = pool.query.bind(pool);
const rawConnect = pool.connect.bind(pool);

// A browser that leaves early ends the request while its handler may still be running.
// Its connection goes back to the pool, so the handler must not use it again.
function closedRequest(params, cb) {
  const err = new Error("request_closed");
  const done = typeof cb === "function" ? cb : typeof params === "function" ? params : null;
  if (!done) return Promise.reject(err);
  done(err);
  return undefined;
}

pool.query = function query(text, params, cb) {
  const held = requestDb.getStore();
  if (!held) return rawQuery(text, params, cb);
  return held.over ? closedRequest(params, cb) : held.client.query(text, params, cb);
};

pool.connect = function connect(cb) {
  const held = requestDb.getStore();
  if (!held) return rawConnect(cb);
  const fake = {
    query(text, params, queryCb) {
      const sql = String(text && text.text ? text.text : text)
        .trim()
        .replace(/\s+/g, " ")
        .toUpperCase();
      if (sql === "BEGIN" || sql === "COMMIT") {
        const result = { rows: [], rowCount: 0 };
        const done = typeof queryCb === "function" ? queryCb : typeof params === "function" ? params : null;
        if (done) {
          done(null, result);
          return result;
        }
        return Promise.resolve(result);
      }
      return held.over ? closedRequest(params, queryCb) : held.client.query(text, params, queryCb);
    },
    release() {},
  };
  if (typeof cb === "function") {
    cb(null, fake);
    return undefined;
  }
  return Promise.resolve(fake);
};

function setting(value) {
  return value == null || value === "" ? "" : String(value).slice(0, 80);
}

export function dbContext() {
  return (req, res, next) => {
    // Listen before waiting for a connection. A page that is closed in the meantime
    // would otherwise keep that connection, and the row locks on it, for good.
    let finished = false;
    let closed = res.destroyed || Boolean(req.socket?.destroyed);
    let onClose = () => {};
    res.on("close", () => {
      closed = true;
      onClose();
    });
    rawConnect()
      .then(async (client) => {
        const held = { client, over: false };
        let settled = false;
        const settle = async (commit) => {
          if (settled) return;
          settled = true;
          held.over = true;
          try {
            await client.query(commit ? "COMMIT" : "ROLLBACK");
          } catch {
            try {
              await client.query("ROLLBACK");
            } catch {
              /* connection already finished */
            }
          } finally {
            client.release();
          }
        };
        try {
          await client.query("BEGIN");
          const user = req.session?.user;
          const ip = req.ip || req.headers["x-forwarded-for"] || "";
          await client.query("SELECT set_config('app.institute_id', $1, true)", [setting(user?.instituteId)]);
          await client.query("SELECT set_config('app.user_id', $1, true)", [setting(user?.id)]);
          await client.query("SELECT set_config('app.client_ip', $1, true)", [setting(ip)]);
          res.on("finish", () => {
            finished = true;
            void settle(res.statusCode < 500);
          });
          onClose = () => {
            if (!finished) void settle(false);
          };
          if (closed) return onClose();
          requestDb.run(held, () => next());
        } catch (err) {
          await settle(false);
          next(err);
        }
      })
      .catch(next);
  };
}

pool.on("error", (err) => {
  console.error("pg pool error", err);
});

/** The institute a sign-in line belongs to: the officer's own, or IPEOT when the CPF is unknown. */
export async function instituteOfCpf(cpf) {
  try {
    const { rows } = await pool.query(
      `SELECT COALESCE(
         (SELECT u.home_institute_id FROM core.user_account u WHERE u.cpf_no = $1),
         core.institute_id_of('IPEOT')) AS id`,
      [String(cpf || "")],
    );
    return rows[0]?.id ?? null;
  } catch {
    return null;
  }
}

export async function recordAudit({ entity, entityId, action, actorId, payload, instituteId = null }) {
  try {
    // The row is written for its own institute, which may not be the one this request started with.
    if (instituteId) await pool.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
    await pool.query(
      `INSERT INTO audit.audit_log (institute_id, actor_user_id, action, schema_name, entity_type, entity_id, new_values)
       VALUES (COALESCE($1::bigint, NULLIF(current_setting('app.institute_id', true), '')::bigint), $2, $3, 'app', $4, $5, $6::jsonb)`,
      [instituteId, actorId ?? null, action, entity, entityId == null ? null : String(entityId), JSON.stringify(payload ?? {})],
    );
  } catch {
    await pool.query(
      `INSERT INTO ipeot.audit_log (entity, entity_id, action, actor_id, payload)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [entity, entityId == null ? null : String(entityId), action, actorId ?? null, JSON.stringify(payload ?? {})],
    );
  }
}

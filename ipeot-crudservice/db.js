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
    application_name: "ipeot-crudservice",
  };
}

export const pool = new pg.Pool(dbConfig());
const requestDb = new AsyncLocalStorage();
const rawQuery = pool.query.bind(pool);
const rawConnect = pool.connect.bind(pool);

pool.query = function query(text, params, cb) {
  const client = requestDb.getStore();
  if (client) return client.query(text, params, cb);
  return rawQuery(text, params, cb);
};

pool.connect = function connect(cb) {
  const client = requestDb.getStore();
  if (!client) return rawConnect(cb);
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
      return client.query(text, params, queryCb);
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
    rawConnect()
      .then(async (client) => {
        let settled = false;
        const settle = async (commit) => {
          if (settled) return;
          settled = true;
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
          const oversees = (user?.roles || []).some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN");
          const institute = oversees && req.session?.managingInstituteId && !req.session?.impersonator
            ? req.session.managingInstituteId
            : user?.instituteId;
          await client.query("SELECT set_config('app.institute_id', $1, true)", [setting(institute)]);
          await client.query("SELECT set_config('app.user_id', $1, true)", [setting(user?.id)]);
          await client.query("SELECT set_config('app.client_ip', $1, true)", [setting(ip)]);
          let finished = false;
          res.on("finish", () => {
            finished = true;
            void settle(res.statusCode < 500);
          });
          res.on("close", () => {
            if (!finished) void settle(false);
          });
          requestDb.run(client, () => next());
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

export async function recordAudit({ entity, entityId, action, actorId, payload, instituteId = null }) {
  // Prefer Pravah audit schema; fall back to legacy ipeot.audit_log if present.
  try {
    await pool.query(
      `INSERT INTO audit.audit_log (institute_id, actor_user_id, action, schema_name, entity_type, entity_id, new_values)
       VALUES ($1, $2, $3, 'app', $4, $5, $6::jsonb)`,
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

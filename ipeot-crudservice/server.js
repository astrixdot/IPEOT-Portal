import express, { Router } from "express";
import cors from "cors";
import pg from "pg";
import { dbConfig, dbContext } from "./db.js";
import { sessionMiddleware } from "./session.js";
import { sessionPrincipal } from "./directory.js";
import adminRoutes from "./routes/admin.js";
import masterRoutes from "./routes/masters.js";
import portalRoutes from "./routes/portal.js";
import proposalRoutes from "./routes/proposals.js";
import limsRoutes from "./routes/lims.js";
import wcRoutes from "./routes/wc.js";
import pccRoutes from "./routes/pcc.js";
import pccLifecycleRoutes from "./routes/pcc-lifecycle.js";
import dntRoutes from "./routes/dnt.js";
import { pool } from "./db.js";
import { runToleranceJob } from "./dnt-engine.js";

const app = express();
const port = Number(process.env.PORT || process.env.DEV_PORT || 3034);

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "8mb" }));

if (process.env.CORS_RELAXED === "true") {
  app.use(cors({ origin: true, credentials: true }));
}

app.get("/ping", async (_req, res) => {
  const out = { ok: true, service: "ipeot-crudservice", db: null };
  if (!process.env.DEV_DB_HOST) {
    res.json(out);
    return;
  }
  const client = new pg.Client(dbConfig());
  try {
    await client.connect();
    const result = await client.query("SELECT current_database() AS db");
    out.db = result.rows[0]?.db;
    res.json(out);
  } catch (err) {
    out.ok = false;
    out.db = { error: err.message };
    res.status(503).json(out);
  } finally {
    await client.end().catch(() => {});
  }
});

app.use(sessionMiddleware());
app.use(dbContext());

async function attachUser(req, res, next) {
  try {
    if (!req.session?.user?.id) return next();
    const principal = await sessionPrincipal(req.session.user.id);
    if (!principal) return res.status(401).json({ error: "unauthenticated" });
    req.session.user = principal;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireAuth(req, res, next) {
  if (!req.session?.user?.id) return res.status(401).json({ error: "unauthenticated" });
  return next();
}

const api = Router();
api.use(requireAuth);
api.use(adminRoutes);
api.use(masterRoutes);
api.use(portalRoutes);
api.use(proposalRoutes);
api.use(limsRoutes);
api.use(wcRoutes);
api.use(pccRoutes);
api.use(pccLifecycleRoutes);
api.use(dntRoutes);
app.use("/api/crud/v1", attachUser, api);

app.use((req, res) => {
  res.status(404).json({ error: "not_found", path: req.path });
});

app.use((err, _req, res, _next) => {
  if (res.headersSent || res.destroyed) {
    if (err.message !== "request_closed") console.error(err);
    return undefined;
  }
  if (err.code === "23505") return res.status(409).json({ error: "already_exists" });
  if (err.code === "23503") return res.status(400).json({ error: "invalid_reference" });
  if (err instanceof SyntaxError && "body" in err) return res.status(400).json({ error: "invalid_json" });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  return res.status(status).json({ error: status >= 500 ? "internal_error" : err.message });
});

async function runDailyDnt() {
  if (!process.env.DEV_DB_HOST) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(`SELECT institute_id FROM core.institute WHERE institute_code = 'DNT'`);
    if (!found.rows[0]) {
      await client.query("ROLLBACK");
      return;
    }
    await client.query(`SELECT set_config('app.institute_id', $1, true)`, [String(found.rows[0].institute_id)]);
    await runToleranceJob(client, found.rows[0].institute_id);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("dnt daily job", err.message);
  } finally {
    client.release();
  }
}

app.listen(port, () => {
  console.log(`ipeot-crudservice listening on ${port}`);
  setTimeout(runDailyDnt, 30_000);
  setInterval(runDailyDnt, 24 * 60 * 60 * 1000);
});

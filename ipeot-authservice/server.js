import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import { dbContext, instituteOfCpf, pool, recordAudit } from "./db.js";
import { sessionMiddleware } from "./session.js";
import { findActiveUserIdByCpf, sessionPrincipal } from "./directory.js";
import { LdapError, authenticateLdap, directoryConfigured, ldapConfigured, normalizeLdapUsername, searchDirectory } from "./ldap.js";

const app = express();
const port = Number(process.env.PORT || 9991);
const dummyHash = bcrypt.hashSync("ipeot-timing-pad", 10);

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "32kb" }));

if (process.env.CORS_RELAXED === "true") {
  app.use(cors({ origin: true, credentials: true }));
}

app.get("/ping", (_req, res) => {
  res.json({ ok: true, service: "ipeot-authservice" });
});

app.get("/api/auth/config", (_req, res) => {
  res.set("Cache-Control", "no-store");
  const devHint = process.env.NODE_ENV !== "production";
  res.json({
    ldap: ldapConfigured(),
    directorySearch: directoryConfigured() ? "user" : "portal",
    devHint: devHint ? { cpf: "100010", password: "Ipeot@123" } : null,
  });
});

app.use(sessionMiddleware());
app.use(dbContext());
app.use("/api/auth", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

function isSysAdmin(user) {
  return (user?.roles || []).some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN");
}

async function loadPrincipal(userId, instituteId) {
  if (instituteId) {
    await pool.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
  }
  return sessionPrincipal(userId);
}

async function present(req, user) {
  const out = { ...user, impersonator: req.session.impersonator || null, managingInstitute: null };
  if (req.session.impersonator || !isSysAdmin(user) || !req.session.managingInstituteId) return out;
  await pool.query("SELECT set_config('app.user_id', $1, true)", [String(user.id)]);
  await pool.query("SELECT set_config('app.institute_id', $1, true)", [String(req.session.managingInstituteId)]);
  const { rows } = await pool.query(
    `SELECT institute_id AS id, institute_code AS code, institute_name AS name, members
     FROM core.admin_institutes()
     WHERE institute_id = $1`,
    [req.session.managingInstituteId],
  );
  out.managingInstitute = rows[0] || null;
  if (!rows[0]) delete req.session.managingInstituteId;
  return out;
}

async function localUserId(cpf, password) {
  let rows = [];
  try {
    const r = await pool.query(
      `SELECT user_id AS id, password_hash FROM core.user_account WHERE cpf_no = $1 AND is_active`,
      [cpf],
    );
    rows = r.rows;
  } catch {
    const r = await pool.query(`SELECT id, password_hash FROM ipeot.users WHERE cpf = $1 AND active`, [cpf]);
    rows = r.rows;
  }
  const hash = rows[0]?.password_hash || dummyHash;
  const matches = await bcrypt.compare(password, hash);
  if (!rows[0]?.password_hash || !matches) return null;
  return rows[0].id;
}

app.post("/api/auth/login", async (req, res, next) => {
  const cpf = normalizeLdapUsername(req.body?.cpf);
  const password = String(req.body?.password || "");
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(cpf) || !password) {
    return res.status(401).json({ error: "invalid_credentials" });
  }
  // Development keeps the seeded CPF passwords so the portal can still be checked
  // while LDAP is configured. Production uses LDAP only when a directory is set.
  const allowLocal = process.env.NODE_ENV !== "production" || !ldapConfigured();
  try {
    let userId = null;
    let method = "local";
    if (allowLocal) userId = await localUserId(cpf, password);
    if (!userId && ldapConfigured()) {
      method = "ldap";
      try {
        await authenticateLdap(cpf, password);
      } catch (err) {
        if (err instanceof LdapError && err.kind === "invalid") {
          await recordAudit({ entity: "user", action: "login_failed", instituteId: await instituteOfCpf(cpf), payload: { cpf, method } });
          return res.status(401).json({ error: "invalid_credentials" });
        }
        console.error("ldap", err);
        return res.status(503).json({ error: "ldap_unavailable" });
      }
      userId = await findActiveUserIdByCpf(cpf);
      if (!userId) return res.status(403).json({ error: "user_not_provisioned" });
    } else if (!userId) {
      await recordAudit({ entity: "user", action: "login_failed", instituteId: await instituteOfCpf(cpf), payload: { cpf, method } });
      return res.status(401).json({ error: "invalid_credentials" });
    }
    if (req.body?.instituteId) {
      await pool.query("SELECT set_config('app.institute_id', $1, true)", [String(req.body.instituteId)]);
    }
    const user = await sessionPrincipal(userId);
    if (!user) return res.status(401).json({ error: "invalid_credentials" });
    if (req.body?.instituteId && String(user.instituteId) !== String(req.body.instituteId)) {
      return res.status(403).json({ error: "not_a_member" });
    }
    if (!user.instituteId) {
      return res.json({ chooseInstitute: true, institutes: user.memberships || [] });
    }
    try {
      await pool.query("UPDATE core.user_account SET last_login_at = now() WHERE user_id = $1", [userId]);
    } catch {
      await pool.query("UPDATE ipeot.users SET last_login_at = now() WHERE id = $1", [userId]);
    }
    await recordAudit({
      entity: "user",
      entityId: userId,
      action: "login",
      actorId: userId,
      instituteId: user.instituteId,
      payload: { method },
    });
    delete req.session.impersonator;
    delete req.session.managingInstituteId;
    req.session.user = user;
    return res.json({ user: { ...user, impersonator: null, managingInstitute: null } });
  } catch (err) {
    return next(err);
  }
});

app.post("/api/auth/institute", async (req, res, next) => {
  if (!req.session?.user?.id) return res.status(401).json({ error: "unauthenticated" });
  const instituteId = Number(req.body?.instituteId);
  if (!Number.isInteger(instituteId)) return res.status(400).json({ error: "institute_required" });
  try {
    await pool.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
    const user = await sessionPrincipal(req.session.user.id);
    if (!user?.instituteId || String(user.instituteId) !== String(instituteId)) {
      return res.status(403).json({ error: "not_a_member" });
    }
    req.session.user = user;
    return res.json({ user: { ...user, impersonator: req.session.impersonator || null, managingInstitute: null } });
  } catch (err) {
    return next(err);
  }
});

app.post("/api/auth/manage", async (req, res, next) => {
  if (!req.session?.user?.id || req.session.impersonator || !isSysAdmin(req.session.user)) {
    return res.status(403).json({ error: "forbidden" });
  }
  const instituteId = Number(req.body?.instituteId);
  if (!Number.isInteger(instituteId)) return res.status(400).json({ error: "institute_required" });
  try {
    const { rows } = await pool.query(
      `SELECT institute_id AS id, institute_code AS code, institute_name AS name, members
       FROM core.admin_institutes()
       WHERE institute_id = $1`,
      [instituteId],
    );
    if (!rows[0]) return res.status(404).json({ error: "not_found" });
    req.session.managingInstituteId = instituteId;
    return res.json({ institute: rows[0] });
  } catch (err) {
    return next(err);
  }
});

app.post("/api/auth/impersonate", async (req, res, next) => {
  if (!req.session?.user?.id || req.session.impersonator || !isSysAdmin(req.session.user)) {
    return res.status(403).json({ error: "forbidden" });
  }
  const targetId = Number(req.body?.userId);
  const instituteId = Number(req.session.managingInstituteId || req.session.user.instituteId);
  if (!Number.isInteger(targetId) || targetId <= 0) return res.status(400).json({ error: "invalid_reference" });
  if (!Number.isInteger(instituteId) || instituteId <= 0) return res.status(400).json({ error: "institute_required" });
  if (targetId === Number(req.session.user.id)) return res.status(400).json({ error: "invalid_reference" });
  try {
    await pool.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
    const member = await pool.query(
      `SELECT u.user_id
       FROM core.user_account u
       JOIN core.user_institute_membership m ON m.user_id = u.user_id AND m.institute_id = $2 AND m.status = 'ACTIVE'
       WHERE u.user_id = $1 AND u.is_active`,
      [targetId, instituteId],
    );
    if (!member.rows[0]) return res.status(404).json({ error: "not_found" });
    const admin = { id: req.session.user.id, cpf: req.session.user.cpf, name: req.session.user.name };
    const user = await sessionPrincipal(targetId);
    if (!user?.id) return res.status(404).json({ error: "not_found" });
    req.session.impersonator = admin;
    req.session.user = user;
    await recordAudit({
      entity: "user",
      entityId: targetId,
      action: "impersonate",
      actorId: admin.id,
      instituteId,
      payload: { cpf: user.cpf },
    });
    return res.json({ user: { ...user, impersonator: admin, managingInstitute: null } });
  } catch (err) {
    return next(err);
  }
});

app.post("/api/auth/impersonate/stop", async (req, res, next) => {
  const admin = req.session?.impersonator;
  if (!admin?.id) return res.status(400).json({ error: "invalid_action" });
  try {
    const actingId = req.session.user?.id ?? null;
    const user = await loadPrincipal(admin.id, null);
    if (!user?.id) return res.status(401).json({ error: "unauthenticated" });
    req.session.user = user;
    delete req.session.impersonator;
    await recordAudit({
      entity: "user",
      entityId: actingId,
      action: "impersonate_stop",
      actorId: admin.id,
      instituteId: req.session.managingInstituteId || user.instituteId,
      payload: {},
    });
    return res.json({ user: await present(req, user) });
  } catch (err) {
    return next(err);
  }
});

async function portalDirectory(q) {
  const { rows } = await pool.query(
    `SELECT u.cpf_no AS cpf, u.full_name AS name, u.designation, u.org_unit_name AS department,
            w.work_centre_name AS place, NULL::text AS company, u.email, u.mobile_no AS mobile
     FROM core.user_account u
     LEFT JOIN master.work_centre w ON w.work_centre_id = u.work_centre_id
     WHERE u.cpf_no ILIKE $1 || '%' OR u.full_name ILIKE '%' || $1 || '%'
     ORDER BY u.full_name
     LIMIT 25`,
    [q.replace(/[\\%_]/g, (c) => `\\${c}`)],
  );
  return rows;
}

async function directoryResults(req, res, next, q, password) {
  const peopleManager = isSysAdmin(req.session.user) || (req.session.user?.roles || []).some((role) => role.code === "PCC_AWP_CELL");
  if (!req.session?.user?.id || req.session.impersonator || !peopleManager) {
    return res.status(403).json({ error: "forbidden" });
  }
  if (q.length < 3 || q.length > 64) return res.status(400).json({ error: "search_too_short" });
  const instituteId = Number(req.session.managingInstituteId || req.session.user.instituteId) || null;
  try {
    let source = "portal";
    let people;
    if (directoryConfigured()) {
      if (!password) return res.status(400).json({ error: "directory_password_required" });
      try {
        people = await searchDirectory(q, req.session.user.cpf, password);
        source = "ldap";
      } catch (err) {
        if (err instanceof LdapError && err.kind === "invalid") {
          return res.status(401).json({ error: "invalid_credentials" });
        }
        console.error("ldap directory", err);
        return res.status(503).json({ error: "directory_unavailable" });
      }
    } else {
      people = await portalDirectory(q);
    }
    const cpfs = people.map((person) => person.cpf);
    if (instituteId) await pool.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
    const { rows: accounts } = cpfs.length
      ? await pool.query(
          `SELECT u.cpf_no AS cpf, u.user_id AS "userId", u.is_active AS active,
                  EXISTS (SELECT 1 FROM core.user_institute_membership m
                          WHERE m.user_id = u.user_id AND m.institute_id = $2 AND m.status = 'ACTIVE') AS "inWorkflow"
           FROM core.user_account u WHERE u.cpf_no = ANY($1::text[])`,
          [cpfs, instituteId],
        )
      : { rows: [] };
    const byCpf = new Map(accounts.map((row) => [row.cpf, row]));
    return res.json({
      source,
      results: people.map((person) => ({ ...person, account: byCpf.get(person.cpf) || null })),
    });
  } catch (err) {
    return next(err);
  }
}

// Officer lookup for the administrator's "Add officer" dialog. When LDAP is
// configured, the administrator binds with their own domain password for that search.
app.get("/api/auth/directory", async (req, res, next) => {
  const q = String(req.query.q || "").trim();
  return directoryResults(req, res, next, q, "");
});

app.post("/api/auth/directory", async (req, res, next) => {
  const q = String(req.body?.q || "").trim();
  const password = String(req.body?.password || "");
  return directoryResults(req, res, next, q, password);
});

app.post("/api/auth/logout", (req, res, next) => {
  const actorId = req.session?.user?.id ?? null;
  const actorInstitute = req.session?.user?.instituteId ?? null;
  req.session.destroy(async (err) => {
    if (err) return next(err);
    res.clearCookie("IPEOT_SESSION", { path: "/" });
    try {
      if (actorId) {
        await recordAudit({ entity: "user", entityId: actorId, action: "logout", actorId, instituteId: actorInstitute, payload: {} });
      }
    } catch (auditErr) {
      console.error(auditErr);
    }
    return res.json({ ok: true });
  });
});

app.get("/api/auth/me", async (req, res, next) => {
  if (!req.session?.user?.id) return res.status(401).json({ error: "unauthenticated" });
  try {
    const user = await loadPrincipal(req.session.user.id, req.session.user.instituteId);
    if (!user) return res.status(401).json({ error: "unauthenticated" });
    req.session.user = user;
    return res.json({ user: await present(req, user) });
  } catch (err) {
    return next(err);
  }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "internal_error" });
});

app.listen(port, () => {
  console.log(`ipeot-authservice listening on ${port}`);
});

import { Router } from "express";
import { pool, recordAudit } from "../db.js";
import { requirePermission } from "../authz.js";
import { cleanName, httpError, idParam, page } from "../http.js";

const lims = Router();
const LOW_STOCK = 10;

async function nextSampleCode(client = pool) {
  const year = new Date().getFullYear();
  const { rows } = await client.query(
    `SELECT count(*)::int AS total FROM ipeot.samples WHERE sample_code LIKE $1`,
    [`IPEOT-S-${year}-%`],
  );
  const seq = String((rows[0]?.total || 0) + 1).padStart(4, "0");
  return `IPEOT-S-${year}-${seq}`;
}

lims.get("/lims/dashboard", requirePermission("lims.read"), async (_req, res) => {
  const summary = await pool.query(
    `SELECT
       (SELECT count(*)::int FROM ipeot.samples WHERE status <> 'disposed') AS samples,
       (SELECT count(*)::int FROM ipeot.test_requests WHERE status IN ('requested','assigned','testing')) AS "openTests",
       (SELECT count(*)::int FROM ipeot.test_results WHERE approval_state = 'pending') AS "pendingApprovals",
       (SELECT count(*)::int FROM ipeot.instruments WHERE active) AS instruments,
       (SELECT count(*)::int FROM ipeot.consumables WHERE quantity <= $1) AS "lowStock"`,
    [LOW_STOCK],
  );
  const lifecycle = await pool.query(
    `SELECT status, count(*)::int AS count FROM ipeot.samples GROUP BY status ORDER BY count DESC`,
  );
  const recent = await pool.query(
    `SELECT s.id, s.sample_code AS "sampleCode", s.barcode, s.status, s.received_at AS "receivedAt",
            p.title AS "projectTitle", p.id AS "projectId"
     FROM ipeot.samples s
     LEFT JOIN ipeot.projects p ON p.id = s.project_id
     ORDER BY s.id DESC
     LIMIT 12`,
  );
  res.json({ data: { ...summary.rows[0], lifecycle: lifecycle.rows, recent: recent.rows, lowStockThreshold: LOW_STOCK } });
});

lims.get("/lims/samples", requirePermission("lims.read"), async (req, res) => {
  const { limit, offset } = page(req);
  const status = typeof req.query.status === "string" && req.query.status !== "all" ? req.query.status : null;
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const params = [];
  const filters = [];
  if (status) {
    params.push(status);
    filters.push(`s.status = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    filters.push(`(s.sample_code ILIKE $${params.length} OR s.barcode ILIKE $${params.length} OR p.title ILIKE $${params.length} OR p.wbs_number ILIKE $${params.length})`);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  params.push(limit, offset);
  const { rows } = await pool.query(
    `SELECT s.id, s.sample_code AS "sampleCode", s.barcode, s.status, s.received_at AS "receivedAt",
            s.project_id AS "projectId", p.title AS "projectTitle", p.wbs_number AS "wbsNumber"
     FROM ipeot.samples s
     LEFT JOIN ipeot.projects p ON p.id = s.project_id
     ${where}
     ORDER BY s.id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  res.json({ data: rows });
});

lims.post("/lims/samples", requirePermission("lims.write"), async (req, res) => {
  const projectId = req.body?.projectId == null || req.body.projectId === "" ? null : idParam(req.body.projectId);
  const status = typeof req.body?.status === "string" && req.body.status ? req.body.status : "received";
  const sampleCode = await nextSampleCode();
  const barcode = typeof req.body?.barcode === "string" && req.body.barcode.trim() ? req.body.barcode.trim() : sampleCode;
  if (projectId) {
    const project = await pool.query(`SELECT id FROM ipeot.projects WHERE id = $1`, [projectId]);
    if (!project.rows[0]) throw httpError(404, "project_not_found");
  }
  const { rows } = await pool.query(
    `INSERT INTO ipeot.samples (sample_code, barcode, project_id, received_at, status, custody)
     VALUES ($1, $2, $3, now(), $4, $5::jsonb)
     RETURNING id, sample_code AS "sampleCode", barcode, status, received_at AS "receivedAt", project_id AS "projectId"`,
    [sampleCode, barcode, projectId, status, JSON.stringify([{ at: new Date().toISOString(), by: req.session.user.id, action: "registered" }])],
  );
  await recordAudit({ entity: "sample", entityId: rows[0].id, action: "create", actorId: req.session.user.id, payload: rows[0] });
  res.status(201).json({ data: rows[0] });
});

lims.get("/lims/tests", requirePermission("lims.read"), async (req, res) => {
  const { limit, offset } = page(req);
  const status = typeof req.query.status === "string" && req.query.status !== "all" ? req.query.status : null;
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const urgentOnly = req.query.urgent === "1" || req.query.urgent === "true";
  const params = [];
  const filters = [];
  if (status) {
    params.push(status);
    filters.push(`tr.status = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    filters.push(`(s.sample_code ILIKE $${params.length} OR tm.name ILIKE $${params.length} OR p.wbs_number ILIKE $${params.length} OR p.title ILIKE $${params.length})`);
  }
  if (urgentOnly) {
    filters.push(`(tr.status IN ('requested','assigned','testing') AND s.received_at < now() - interval '5 days')`);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  params.push(limit, offset);
  const { rows } = await pool.query(
    `SELECT tr.id, tr.status, tr.created_at AS "createdAt",
            s.id AS "sampleId", s.sample_code AS "sampleCode", s.status AS "sampleStatus",
            tm.code AS "methodCode", tm.name AS "methodName",
            p.id AS "projectId", p.title AS "projectTitle", p.wbs_number AS "wbsNumber",
            (SELECT u.name FROM ipeot.test_results r JOIN ipeot.users u ON u.id = r.analyst_id
             WHERE r.request_id = tr.id ORDER BY r.id DESC LIMIT 1) AS "analystName",
            (s.received_at < now() - interval '5 days' AND tr.status IN ('requested','assigned','testing')) AS urgent,
            (SELECT r.approval_state FROM ipeot.test_results r WHERE r.request_id = tr.id ORDER BY r.id DESC LIMIT 1) AS "approvalState"
     FROM ipeot.test_requests tr
     JOIN ipeot.samples s ON s.id = tr.sample_id
     LEFT JOIN ipeot.test_methods tm ON tm.id = tr.method_id
     LEFT JOIN ipeot.projects p ON p.id = s.project_id
     ${where}
     ORDER BY urgent DESC NULLS LAST, tr.id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  res.json({ data: rows });
});

lims.post("/lims/tests", requirePermission("lims.write"), async (req, res) => {
  const sampleId = idParam(req.body?.sampleId);
  const methodId = req.body?.methodId == null || req.body.methodId === "" ? null : idParam(req.body.methodId);
  const sample = await pool.query(`SELECT id, status FROM ipeot.samples WHERE id = $1`, [sampleId]);
  if (!sample.rows[0]) throw httpError(404, "sample_not_found");
  if (methodId) {
    const method = await pool.query(`SELECT id FROM ipeot.test_methods WHERE id = $1`, [methodId]);
    if (!method.rows[0]) throw httpError(404, "method_not_found");
  }
  const { rows } = await pool.query(
    `INSERT INTO ipeot.test_requests (sample_id, method_id, requested_by, status)
     VALUES ($1, $2, $3, 'assigned')
     RETURNING id, sample_id AS "sampleId", method_id AS "methodId", status, created_at AS "createdAt"`,
    [sampleId, methodId, req.session.user.id],
  );
  await pool.query(`UPDATE ipeot.samples SET status = 'testing' WHERE id = $1 AND status IN ('received','registered','in_lab')`, [sampleId]);
  await recordAudit({ entity: "test_request", entityId: rows[0].id, action: "create", actorId: req.session.user.id, payload: rows[0] });
  res.status(201).json({ data: rows[0] });
});

lims.post("/lims/tests/:id/results", requirePermission("lims.write"), async (req, res) => {
  const requestId = idParam(req.params.id);
  const request = await pool.query(`SELECT id, sample_id FROM ipeot.test_requests WHERE id = $1`, [requestId]);
  if (!request.rows[0]) throw httpError(404, "not_found");
  const instrumentId = req.body?.instrumentId == null || req.body.instrumentId === "" ? null : idParam(req.body.instrumentId);
  const result = req.body?.result && typeof req.body.result === "object" ? req.body.result : { note: String(req.body?.note || "Result recorded") };
  const { rows } = await pool.query(
    `INSERT INTO ipeot.test_results (request_id, analyst_id, instrument_id, result, approval_state)
     VALUES ($1, $2, $3, $4::jsonb, 'pending')
     RETURNING id, request_id AS "requestId", approval_state AS "approvalState", created_at AS "createdAt"`,
    [requestId, req.session.user.id, instrumentId, JSON.stringify(result)],
  );
  await pool.query(`UPDATE ipeot.test_requests SET status = 'completed' WHERE id = $1`, [requestId]);
  res.status(201).json({ data: rows[0] });
});

lims.get("/lims/approvals", requirePermission("lims.read"), async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT r.id, r.approval_state AS "approvalState", r.created_at AS "createdAt", r.result,
            tr.id AS "requestId", s.sample_code AS "sampleCode", tm.name AS "methodName",
            u.name AS "analystName", p.title AS "projectTitle"
     FROM ipeot.test_results r
     JOIN ipeot.test_requests tr ON tr.id = r.request_id
     JOIN ipeot.samples s ON s.id = tr.sample_id
     LEFT JOIN ipeot.test_methods tm ON tm.id = tr.method_id
     LEFT JOIN ipeot.users u ON u.id = r.analyst_id
     LEFT JOIN ipeot.projects p ON p.id = s.project_id
     WHERE r.approval_state = 'pending'
     ORDER BY r.created_at ASC`,
  );
  res.json({ data: rows });
});

lims.post("/lims/approvals/:id/decide", requirePermission("lims.write"), async (req, res) => {
  const id = idParam(req.params.id);
  const decision = req.body?.decision === "return" ? "returned" : req.body?.decision === "approve" ? "approved" : null;
  if (!decision) throw httpError(400, "invalid_decision");
  const current = await pool.query(
    `SELECT r.id, r.request_id, tr.sample_id
     FROM ipeot.test_results r
     JOIN ipeot.test_requests tr ON tr.id = r.request_id
     WHERE r.id = $1 AND r.approval_state = 'pending'`,
    [id],
  );
  if (!current.rows[0]) throw httpError(404, "not_found");
  const { rows } = await pool.query(
    `UPDATE ipeot.test_results
     SET approval_state = $2, approved_by = $3
     WHERE id = $1
     RETURNING id, approval_state AS "approvalState", approved_by AS "approvedBy"`,
    [id, decision, req.session.user.id],
  );
  if (decision === "approved") {
    await pool.query(`UPDATE ipeot.samples SET status = 'released' WHERE id = $1`, [current.rows[0].sample_id]);
  } else {
    await pool.query(`UPDATE ipeot.test_requests SET status = 'testing' WHERE id = $1`, [current.rows[0].request_id]);
    await pool.query(`UPDATE ipeot.samples SET status = 'testing' WHERE id = $1`, [current.rows[0].sample_id]);
  }
  await recordAudit({ entity: "test_result", entityId: id, action: decision, actorId: req.session.user.id, payload: rows[0] });
  res.json({ data: rows[0] });
});

lims.get("/lims/instruments", requirePermission("lims.read"), async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT i.id, i.code, i.name, i.active, l.code AS "labCode", l.name AS "labName",
            (SELECT c.valid_until FROM ipeot.calibrations c WHERE c.instrument_id = i.id ORDER BY c.calibrated_at DESC LIMIT 1) AS "calibrationValidUntil",
            (SELECT t.status FROM ipeot.maintenance_tickets t WHERE t.instrument_id = i.id AND t.status = 'open' ORDER BY t.id DESC LIMIT 1) AS "maintenanceStatus"
     FROM ipeot.instruments i
     LEFT JOIN ipeot.lab_locations l ON l.id = i.lab_location_id
     ORDER BY i.code`,
  );
  res.json({ data: rows });
});

lims.get("/lims/methods", requirePermission("lims.read"), async (_req, res) => {
  const { rows } = await pool.query(`SELECT id, code, name FROM ipeot.test_methods ORDER BY code`);
  res.json({ data: rows });
});

lims.get("/lims/consumables", requirePermission("lims.read"), async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT c.id, c.name, c.sku, c.quantity, c.unit, l.code AS "labCode",
            (c.quantity <= $1) AS "reorderNeeded"
     FROM ipeot.consumables c
     LEFT JOIN ipeot.lab_locations l ON l.id = c.lab_location_id
     ORDER BY c.name`,
    [LOW_STOCK],
  );
  res.json({ data: rows, lowStockThreshold: LOW_STOCK });
});

lims.post("/lims/consumables/:id/reorder", requirePermission("lims.write"), async (req, res) => {
  const id = idParam(req.params.id);
  const quantity = Number(req.body?.quantity);
  const add = Number.isFinite(quantity) && quantity > 0 ? quantity : 25;
  const { rows } = await pool.query(
    `UPDATE ipeot.consumables SET quantity = quantity + $2 WHERE id = $1
     RETURNING id, name, quantity, unit`,
    [id, add],
  );
  if (!rows[0]) throw httpError(404, "not_found");
  await recordAudit({
    entity: "consumable",
    entityId: id,
    action: "reorder",
    actorId: req.session.user.id,
    payload: { added: add, ...rows[0] },
  });
  res.json({ data: rows[0], message: `Purchase indent raised for ${cleanName(rows[0].name)} (+${add})` });
});

lims.get("/lims/workload", requirePermission("lims.read"), async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT COALESCE(u.name, 'Unassigned') AS analyst,
            count(*) FILTER (WHERE tr.status IN ('requested','assigned'))::int AS queued,
            count(*) FILTER (WHERE tr.status = 'testing')::int AS testing,
            count(*) FILTER (WHERE tr.status = 'completed')::int AS completed
     FROM ipeot.test_requests tr
     LEFT JOIN ipeot.test_results r ON r.request_id = tr.id
     LEFT JOIN ipeot.users u ON u.id = COALESCE(r.analyst_id, tr.requested_by)
     GROUP BY COALESCE(u.name, 'Unassigned')
     ORDER BY queued + testing DESC, analyst
     LIMIT 10`,
  );
  res.json({ data: rows });
});

export default lims;

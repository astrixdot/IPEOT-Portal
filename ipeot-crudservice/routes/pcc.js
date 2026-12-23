import { Router } from "express";
import { pool } from "../db.js";
import { sendError } from "../http.js";
import { AT_PCC, POSITION, WITH_DEPARTMENTS, holders, notify } from "../pcc-data.js";
import { startWorkflow } from "./wc.js";
import { moveTo, nextStage, workflowByCode } from "../route-engine.js";
import { instituteInstant, parseWindow } from "../cycle-dates.js";
import { isApprover } from "../authz.js";
import { loadProposalSections } from "../proposal-sections.js";

const router = Router();

function requirePerm(permission) {
  return (req, res, next) => {
    const perms = req.session?.user?.permissions || [];
    const roles = req.session?.user?.roles || [];
    if (roles.some((r) => ["SYS_ADMIN", "PCC_AWP_CELL"].includes(r.code)) || perms.includes(permission) || perms.includes("SYS_ADMIN")) {
      return next();
    }
    return res.status(403).json({ error: "forbidden", permission });
  };
}

function instituteId(user) {
  return user?.instituteId || null;
}

async function withTenant(client, user, fn) {
  const iid = instituteId(user);
  if (iid) await client.query(`SELECT set_config('app.institute_id', $1, true)`, [String(iid)]);
  if (user?.id) await client.query(`SELECT set_config('app.user_id', $1, true)`, [String(user.id)]);
  return fn(client);
}

router.get("/pcc/dashboard", requirePerm("PCC_DASHBOARD"), async (req, res) => {
  const user = req.session.user;
  const client = await pool.connect();
  try {
    const data = await withTenant(client, user, async (c) => {
      const iid = instituteId(user);
      const year = /^\d{4}-\d{2}$/.test(String(req.query.year || "")) ? String(req.query.year) : "all";
      const cycle = await c.query(
        `SELECT c.*, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (c.submission_close_at - now())) / 86400.0))::int AS days_left,
                (SELECT count(*) FROM pragati.awp_cycle_work_centre w WHERE w.cycle_id = c.cycle_id) AS invited,
                (SELECT count(DISTINCT p.work_centre_id) FROM pragati.proposal p JOIN pragati.awp_cycle_work_centre w ON w.cycle_id = c.cycle_id AND w.work_centre_id = p.work_centre_id WHERE p.cycle_id = c.cycle_id AND p.status <> 'DRAFT') AS submitted_wcs
         FROM pragati.awp_cycle c
         WHERE c.institute_id = $1 AND c.status = 'OPEN'
         ORDER BY c.submission_close_at DESC LIMIT 1`,
        [iid],
      );
      const years = await c.query(
        `SELECT fy.fy_label AS year, c.title, c.status
         FROM pragati.awp_cycle c
         JOIN master.financial_year fy ON fy.fy_id = c.fy_id
         WHERE c.institute_id = $1
         ORDER BY fy.start_date DESC`,
        [iid],
      );
      const counts = await c.query(
        `SELECT
           count(*) FILTER (WHERE p.status = 'SUBMITTED' OR wi.status = 'RUNNING')::int AS received,
           count(*) FILTER (WHERE fc.category_code = 'SCHEDULED')::int AS awp,
           count(*) FILTER (WHERE fc.category_code = 'UNSCHEDULED')::int AS unscheduled,
           count(*) FILTER (WHERE fc.category_code = 'SHORT_TERM')::int AS short_term,
           count(DISTINCT p.proposal_id) FILTER (WHERE ${AT_PCC})::int AS inbox
         FROM pragati.proposal p
         LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
         LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
         LEFT JOIN master.financial_year fy ON fy.fy_id = cy.fy_id
         LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
         LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
         LEFT JOIN wf.workflow_task wt ON wt.instance_id = wi.instance_id AND wt.status = 'PENDING'
         WHERE p.institute_id = $1 AND p.status <> 'DRAFT' AND ($2 = 'all' OR fy.fy_label = $2)`,
        [iid, year],
      );
      const liveInbox = await c.query(
        `SELECT count(DISTINCT p.proposal_id)::int AS inbox
         FROM pragati.proposal p
         LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
         LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
         LEFT JOIN wf.workflow_task wt ON wt.instance_id = wi.instance_id AND wt.status = 'PENDING'
         WHERE p.institute_id = $1 AND p.status <> 'DRAFT' AND ${AT_PCC}`,
        [iid],
      );
      const byDept = await c.query(
        `SELECT d.department_code, d.department_name, count(*)::int AS n
         FROM pragati.proposal p
         JOIN master.department d ON d.department_id = p.department_id
         LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
         LEFT JOIN master.financial_year fy ON fy.fy_id = cy.fy_id
         WHERE p.institute_id = $1 AND p.status <> 'DRAFT' AND ($2 = 'all' OR fy.fy_label = $2)
         GROUP BY d.department_id, d.department_code, d.department_name
         ORDER BY n DESC`,
        [iid, year],
      );
      const actionsToday = await c.query(
        `SELECT count(*)::int AS n FROM wf.workflow_event_log e
         WHERE e.institute_id = $1
           AND (e.performed_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date`,
        [iid],
      );
      const actionsTotal = await c.query(
        `SELECT count(*)::int AS n FROM wf.workflow_event_log e WHERE e.institute_id = $1`,
        [iid],
      );
      const flow = await c.query(
        `SELECT
           count(DISTINCT p.proposal_id) FILTER (WHERE ${AT_PCC})::int AS project_center,
           count(*) FILTER (WHERE ${WITH_DEPARTMENTS})::int AS with_departments,
           count(*) FILTER (WHERE p.status = 'APPROVED')::int AS published,
           count(*) FILTER (WHERE p.status = 'RETURNED')::int AS returned,
           (SELECT count(DISTINCT i.proposal_id)::int
            FROM pragati.tac_agenda_item i
            JOIN pragati.tac_meeting m ON m.meeting_id = i.meeting_id
            JOIN pragati.proposal tp ON tp.proposal_id = i.proposal_id
            LEFT JOIN pragati.awp_cycle tcy ON tcy.cycle_id = tp.cycle_id
            LEFT JOIN master.financial_year tfy ON tfy.fy_id = tcy.fy_id
            WHERE m.institute_id = $1 AND m.status <> 'COMPLETED' AND ($2 = 'all' OR tfy.fy_label = $2)) AS tac,
           (SELECT count(*)::int
            FROM proj.project x
            JOIN pragati.proposal xp ON xp.proposal_id = x.proposal_id
            LEFT JOIN pragati.awp_cycle xcy ON xcy.cycle_id = xp.cycle_id
            LEFT JOIN master.financial_year xfy ON xfy.fy_id = xcy.fy_id
            WHERE x.institute_id = $1 AND x.status = 'ONGOING' AND ($2 = 'all' OR xfy.fy_label = $2)) AS in_execution
         FROM pragati.proposal p
         LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
         LEFT JOIN master.financial_year fy ON fy.fy_id = cy.fy_id
         LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
         LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
         WHERE p.institute_id = $1 AND p.status <> 'DRAFT' AND ($2 = 'all' OR fy.fy_label = $2)`,
        [iid, year],
      );
      return {
        year,
        years: years.rows,
        cycle: cycle.rows[0] || null,
        counts: { ...counts.rows[0], inbox: liveInbox.rows[0]?.inbox || 0, actionsToday: actionsToday.rows[0]?.n || 0, actionsTotal: actionsTotal.rows[0]?.n || 0 },
        byDepartment: byDept.rows,
        flow: flow.rows[0],
      };
    });
    res.json(data);
  } catch (err) {
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/pcc/inbox", requirePerm("PCC_PROJECT_CENTER"), async (req, res) => {
  const user = req.session.user;
  const tab = String(req.query.tab || "inbox");
  const client = await pool.connect();
  try {
    const iid = instituteId(user);
    let filter = `p.institute_id = $1 AND p.status <> 'DRAFT'`;
    if (tab === "inbox") filter += ` AND ${AT_PCC}`;
    else if (tab === "forwarded") filter += ` AND ${WITH_DEPARTMENTS}`;
    else if (tab === "returned") filter += ` AND p.status = 'RETURNED'`;

    const { rows } = await client.query(
      `SELECT DISTINCT ON (p.proposal_id)
         p.proposal_id, p.proposal_no, p.status, p.first_submitted_at, p.department_id,
         pv.title, pv.background_reasons, pv.custom_data,
         w.work_centre_name, w.work_centre_code,
         d.department_name, d.department_code, pt.type_name,
         oc.category_name AS original_category, fc.category_name AS final_category,
         ws.stage_code, ws.wc_display_label, u.full_name AS submitter_name
       FROM pragati.proposal p
       LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
       LEFT JOIN master.work_centre w ON w.work_centre_id = p.work_centre_id
       LEFT JOIN master.department d ON d.department_id = p.department_id
       LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
       LEFT JOIN master.project_category oc ON oc.category_id = p.original_category_id
       LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
       LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
       LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
       LEFT JOIN wf.workflow_task wt ON wt.instance_id = wi.instance_id AND wt.status = 'PENDING'
       LEFT JOIN core.user_account u ON u.user_id = p.submitted_by
       WHERE ${filter}
       ORDER BY p.proposal_id, p.first_submitted_at DESC NULLS LAST
       LIMIT 200`,
      [iid],
    );
    const depts = await client.query(
      `SELECT department_id, department_code, department_name FROM master.department
       WHERE institute_id = $1 AND is_active AND department_kind = 'TECHNICAL' ORDER BY department_code`,
      [iid],
    );
    res.json({ items: rows, departments: depts.rows });
  } catch (err) {
    sendError(res, err);
  } finally {
    client.release();
  }
});

/** Starts the workflow for a proposal that was submitted without one (imported data), so the PCC can route or return it. */
async function adopt(c, iid, proposalId, userId) {
  const p = await c.query(
    `SELECT p.proposal_id, p.current_version_id, p.submitted_by, p.workflow_instance_id, p.status, k.category_code, cy.status AS cycle_status
     FROM pragati.proposal p LEFT JOIN master.project_category k ON k.category_id = p.category_id
     LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
     WHERE p.proposal_id = $1 AND p.institute_id = $2 FOR UPDATE OF p`,
    [proposalId, iid],
  );
  const row = p.rows[0];
  if (!row || row.workflow_instance_id || row.status !== "SUBMITTED") return;
  if (row.cycle_status === "CLOSED") throw Object.assign(new Error("Its AWP cycle has closed and the TAC has decided the list."), { status: 409, code: "cycle_closed" });
  await startWorkflow(c, { id: row.submitted_by || userId, instituteId: iid }, {
    proposalId: row.proposal_id,
    versionId: row.current_version_id,
    workflowCode: row.category_code === "SCHEDULED" ? "AWP_SCHEDULED" : "AWP_UNSCHEDULED",
    remarks: "Submitted before the online workflow; now with the PCC",
  });
}

router.post("/pcc/inbox/:id/forward", requirePerm("PCC_PROJECT_CENTER"), async (req, res) => {
  const user = req.session.user;
  const { departmentId, secondaryDepartmentIds, remarks, shortTerm } = req.body || {};
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await withTenant(client, user, async (c) => {
      const iid = instituteId(user);
      await adopt(c, iid, req.params.id, user.id);
      const prop = await c.query(
        `SELECT p.*, wi.instance_id, wi.current_stage_id, wi.workflow_id, s.stage_code, fc.category_code, pv.title
         FROM pragati.proposal p
         JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
         JOIN wf.workflow_stage s ON s.stage_id = wi.current_stage_id
         LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
         LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
         WHERE p.proposal_id = $1 AND p.institute_id = $2 FOR UPDATE OF p, wi`,
        [req.params.id, iid],
      );
      if (!prop.rows[0]) throw Object.assign(new Error("not_found"), { status: 404, code: "not_found" });

      if (prop.rows[0].stage_code !== "PCC_ROUTE" || !["SUBMITTED", "IN_REVIEW"].includes(prop.rows[0].status)) {
        throw Object.assign(new Error("This proposal has already left the PCC."), { status: 409, code: "already_moved" });
      }
      const toDepartment = Number(departmentId || prop.rows[0].department_id);
      if (!toDepartment) throw Object.assign(new Error("Choose the department first."), { status: 400, code: "validation" });

      // The approval matrix decides where it goes next. A request marked short-term follows the short-term route.
      const toShortTerm = Boolean(shortTerm && prop.rows[0].category_code === "UNSCHEDULED");
      const workflowId = toShortTerm ? await workflowByCode(c, iid, "AWP_SHORT_TERM") : prop.rows[0].workflow_id;
      // A stage whose role nobody holds for this department (D1-D7 have an HOD but no I/C) is passed over.
      const next = await nextStage(c, workflowId, "PCC_ROUTE", async (stage) => (await holders(iid, stage.role_code, { departmentId: toDepartment })).length > 0);

      // A request outside the AWP can be marked short-term here. Its original category is kept.
      if (toShortTerm) {
        await c.query(
          `UPDATE pragati.proposal SET category_id = k.category_id, short_term_marked_by = $2, short_term_marked_at = now()
           FROM master.project_category k WHERE k.institute_id = $3 AND k.category_code = 'SHORT_TERM' AND proposal_id = $1`,
          [req.params.id, user.id, iid],
        );
      }

      if (departmentId) {
        await c.query(`UPDATE pragati.proposal SET department_id = $1, updated_at = now(), updated_by = $2 WHERE proposal_id = $3`, [
          departmentId,
          user.id,
          req.params.id,
        ]);
      }
      if (secondaryDepartmentIds?.length) {
        await c.query(
          `UPDATE pragati.proposal_version SET custom_data = COALESCE(custom_data,'{}'::jsonb) || $1::jsonb
           WHERE version_id = $2`,
          [JSON.stringify({ secondaryDepartmentIds }), prop.rows[0].current_version_id],
        );
      }

      await moveTo(c, {
        instituteId: iid, instanceId: prop.rows[0].instance_id, fromStageId: prop.rows[0].current_stage_id, stage: next,
        userId: user.id, actionCode: "FORWARD",
        remarks: [remarks || `Forwarded to ${next.stage_name}`, next.skipped.length ? `(${next.skipped.join(", ")} passed over: no one holds it in this department)` : ""].filter(Boolean).join(" "), workflowId, versionId: prop.rows[0].current_version_id,
      });
      await c.query(`UPDATE pragati.proposal SET status = 'IN_REVIEW', updated_at = now() WHERE proposal_id = $1`, [req.params.id]);
      await notify(iid, await holders(iid, next.role_code, { departmentId: toDepartment }), {
        event: "FORWARDED", subject: `${prop.rows[0].proposal_no} for ${next.stage_name.toLowerCase()}`, body: prop.rows[0].title, entityType: "PROPOSAL", entityId: req.params.id, from: `${user.name} · PCC`, type: "Review",
      });
      return { ok: true, stage: next.stage_name, skipped: next.skipped };
    });
    await client.query("COMMIT");
    res.json(result);
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.post("/pcc/inbox/:id/return", requirePerm("PCC_PROJECT_CENTER"), async (req, res) => {
  const user = req.session.user;
  const remarks = String(req.body?.remarks || "").trim();
  if (!remarks) return res.status(400).json({ error: "remarks_required" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await withTenant(client, user, async (c) => {
      const iid = instituteId(user);
      await adopt(c, iid, req.params.id, user.id);
      const prop = await c.query(
        `SELECT p.*, wi.instance_id, wi.current_stage_id
         FROM pragati.proposal p
         JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
         JOIN wf.workflow_stage s ON s.stage_id = wi.current_stage_id AND s.stage_code = 'PCC_ROUTE'
         WHERE p.proposal_id = $1 AND p.institute_id = $2 AND p.status IN ('SUBMITTED', 'IN_REVIEW') FOR UPDATE OF p, wi`,
        [req.params.id, iid],
      );
      if (!prop.rows[0]) throw Object.assign(new Error("This proposal has already left the PCC."), { status: 409, code: "already_moved" });
      await c.query(
        `UPDATE wf.workflow_task SET status = 'COMPLETED', action_code = 'RETURN', remarks = $2, acted_by = $3, completed_at = now()
         WHERE instance_id = $1 AND status = 'PENDING'`,
        [prop.rows[0].instance_id, remarks, user.id],
      );
      await c.query(
        `INSERT INTO wf.workflow_event_log (institute_id, instance_id, from_stage_id, action_code, performed_by, remarks)
         VALUES ($1,$2,$3,'RETURN',$4,$5)`,
        [iid, prop.rows[0].instance_id, prop.rows[0].current_stage_id, user.id, remarks],
      );
      await c.query(`UPDATE pragati.proposal SET status = 'RETURNED', updated_at = now() WHERE proposal_id = $1`, [req.params.id]);
      const recipients = await c.query(
        `SELECT DISTINCT a.user_id
         FROM core.user_role_assignment a
         JOIN core.role r ON r.role_id = a.role_id
         WHERE a.institute_id = $1 AND r.role_code = 'WC_COORDINATOR' AND a.work_centre_id = $2
           AND a.is_active AND a.revoked_at IS NULL AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)`,
        [iid, prop.rows[0].work_centre_id],
      );
      const recipientIds = [...new Set([...recipients.rows.map((row) => row.user_id), prop.rows[0].submitted_by, prop.rows[0].wc_coordinator_user_id].filter(Boolean))];
      for (const userId of recipientIds) {
        await c.query(
          `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type)
           VALUES ($1,$2,'RETURNED','IN_APP','Proposal returned',$3,'PROPOSAL',$4,'UNREAD','Review')`,
          [iid, userId, remarks, req.params.id],
        );
      }
    });
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/pcc/cycles", requirePerm("PCC_CYCLE_MANAGE"), async (req, res) => {
  const iid = instituteId(req.session.user);
  const cycles = await pool.query(
    `SELECT c.*,
            GREATEST(0, CEIL(EXTRACT(EPOCH FROM (c.submission_close_at - now())) / 86400.0))::int AS days_left,
            (SELECT count(*) FROM pragati.awp_cycle_work_centre w WHERE w.cycle_id = c.cycle_id) AS invited,
            (SELECT count(*) FROM pragati.proposal p WHERE p.cycle_id = c.cycle_id AND p.status <> 'DRAFT') AS proposals,
            (SELECT count(*) FROM pragati.proposal p WHERE p.cycle_id = c.cycle_id AND p.status = 'DRAFT') AS drafts,
            fy.fy_label, fy.start_date AS fy_start, fy.end_date AS fy_end
     FROM pragati.awp_cycle c
     LEFT JOIN master.financial_year fy ON fy.fy_id = c.fy_id
     WHERE c.institute_id = $1
     ORDER BY fy.start_date DESC NULLS LAST, c.cycle_code DESC`,
    [iid],
  );
  const openId = cycles.rows.find((c) => c.status === "OPEN")?.cycle_id;
  let workCentres = [];
  if (openId) {
    const wc = await pool.query(
      `SELECT w.work_centre_id, w.work_centre_code, w.work_centre_name, w.work_centre_type,
              u.full_name AS coordinator_name, u.cpf_no AS coordinator_cpf,
              cwc.link_shared_at, cwc.acknowledged_at, cwc.nil_return,
              (SELECT count(*) FROM pragati.proposal p WHERE p.cycle_id = $1 AND p.work_centre_id = w.work_centre_id AND p.status <> 'DRAFT') AS submitted,
              (SELECT count(*) FROM pragati.proposal p WHERE p.cycle_id = $1 AND p.work_centre_id = w.work_centre_id AND p.status = 'DRAFT') AS drafts,
              (SELECT max(p.last_submitted_at) FROM pragati.proposal p WHERE p.cycle_id = $1 AND p.work_centre_id = w.work_centre_id) AS last_activity
       FROM pragati.awp_cycle_work_centre cwc
       JOIN master.work_centre w ON w.work_centre_id = cwc.work_centre_id
       LEFT JOIN core.user_account u ON u.user_id = cwc.coordinator_user_id
       WHERE cwc.cycle_id = $1
       ORDER BY w.work_centre_name`,
      [openId],
    );
    workCentres = wc.rows;
  }
  res.json({ cycles: cycles.rows, workCentres });
});

router.post("/pcc/cycles", requirePerm("PCC_CYCLE_MANAGE"), async (req, res) => {
  const user = req.session.user;
  const { title, cycleCode, openAt, closeAt, fyLabel } = req.body || {};
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const iid = instituteId(user);
    const window = parseWindow(openAt, closeAt);
    if (!/^\d{4}-\d{2}$/.test(fyLabel || "") || !title || window.error) throw Object.assign(new Error(window.error || "Title, financial year, open date and close date are required."), { status: 400, code: "validation" });
    const running = await client.query(`SELECT title FROM pragati.awp_cycle WHERE institute_id = $1 AND status = 'OPEN' LIMIT 1`, [iid]);
    if (running.rows[0]) throw Object.assign(new Error(`Close ${running.rows[0].title} before opening another cycle.`), { status: 409, code: "cycle_open" });
    const twin = await client.query(`SELECT 1 FROM pragati.awp_cycle WHERE institute_id = $1 AND cycle_code = $2`, [iid, cycleCode || `AWP-${fyLabel}`]);
    if (twin.rows[0]) throw Object.assign(new Error(`The cycle for ${fyLabel} already exists.`), { status: 409, code: "duplicate" });
    let fy = await client.query(`SELECT fy_id FROM master.financial_year WHERE fy_label = $1`, [fyLabel]);
    if (!fy.rows[0]) {
      fy = await client.query(
        `INSERT INTO master.financial_year (fy_label, start_date, end_date) VALUES ($1,$2,$3) RETURNING fy_id`,
        [fyLabel, `${fyLabel.slice(0, 4)}-04-01`, `${Number(fyLabel.slice(0, 4)) + 1}-03-31`],
      );
    }
    const c = await client.query(
      `INSERT INTO pragati.awp_cycle (
         institute_id, cycle_code, fy_id, title, status, submission_open_at, submission_close_at, opened_by, opened_at, created_by
       ) VALUES ($1,$2,$3,$4,'OPEN',$5::timestamptz,$6::timestamptz,$7,now(),$7)
       RETURNING cycle_id`,
      [iid, cycleCode || `AWP-${fyLabel}`, fy.rows[0].fy_id, title, window.open, window.close, user.id],
    );
    await client.query(
      `INSERT INTO pragati.awp_cycle_window (institute_id, cycle_id, window_type, starts_at, ends_at, created_by)
       VALUES ($1,$2,'SUBMISSION',$3::timestamptz,$4::timestamptz,$5)`,
      [iid, c.rows[0].cycle_id, window.open, window.close, user.id],
    );
    // invite all work centres that have a WC coordinator
    await client.query(
      `INSERT INTO pragati.awp_cycle_work_centre (institute_id, cycle_id, work_centre_id, coordinator_user_id, link_shared_at)
       SELECT $1, $2, a.work_centre_id, a.user_id, now()
       FROM core.user_role_assignment a
       JOIN core.role r ON r.role_id = a.role_id AND r.role_id = core.role_id_for('WC_COORDINATOR', $1)
       WHERE a.institute_id = $1 AND a.is_active AND a.work_centre_id IS NOT NULL
       ON CONFLICT (cycle_id, work_centre_id) DO NOTHING`,
      [iid, c.rows[0].cycle_id],
    );
    await client.query("COMMIT");
    res.status(201).json({ cycleId: c.rows[0].cycle_id });
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

/** A cycle may open again only if no other cycle is open and no later year's cycle exists. */
async function refuseReopen(res, iid, id) {
  const other = await pool.query(`SELECT cycle_code FROM pragati.awp_cycle WHERE institute_id = $1 AND status = 'OPEN' AND cycle_id <> $2 LIMIT 1`, [iid, id]);
  if (other.rows[0]) return res.status(409).json({ error: "another_open", message: `${other.rows[0].cycle_code} is still open. Close it before opening this cycle again.` });
  const newer = await pool.query(
    `SELECT n.cycle_code FROM pragati.awp_cycle c JOIN master.financial_year f ON f.fy_id = c.fy_id
     JOIN pragati.awp_cycle n ON n.institute_id = c.institute_id JOIN master.financial_year nf ON nf.fy_id = n.fy_id AND nf.start_date > f.start_date
     WHERE c.cycle_id = $1 AND c.institute_id = $2 LIMIT 1`,
    [id, iid],
  );
  if (newer.rows[0]) return res.status(409).json({ error: "newer_cycle", message: `${newer.rows[0].cycle_code} has come after this cycle, so it cannot open again. Enter dates that have passed.` });
  return null;
}

router.put("/pcc/cycles/:id", requirePerm("PCC_CYCLE_MANAGE"), async (req, res) => {
  const iid = instituteId(req.session.user);
  const { title } = req.body || {};
  const window = parseWindow(req.body?.openAt, req.body?.closeAt);
  if (!title || window.error) return res.status(400).json({ error: "validation", message: window.error || "Title, open date and close date are required" });
  if (window.reopen && (await refuseReopen(res, iid, req.params.id))) return;
  const updated = await pool.query(
    `UPDATE pragati.awp_cycle
     SET title = $3, submission_open_at = $4::timestamptz, submission_close_at = $5::timestamptz,
         status = CASE WHEN $6 THEN 'OPEN' ELSE status END,
         closed_at = CASE WHEN $6 THEN NULL ELSE closed_at END,
         updated_at = now(), updated_by = $7
     WHERE cycle_id = $1 AND institute_id = $2
     RETURNING cycle_id, status`,
    [req.params.id, iid, title, window.open, window.close, window.reopen, req.session.user.id],
  );
  if (!updated.rows[0]) return res.status(404).json({ error: "not_found", message: "Cycle not found" });
  await pool.query(
    `UPDATE pragati.awp_cycle_window SET starts_at = $2::timestamptz, ends_at = $3::timestamptz
     WHERE cycle_id = $1 AND window_type = 'SUBMISSION'`,
    [req.params.id, window.open, window.close],
  );
  res.json({ ok: true, status: updated.rows[0].status });
});

router.post("/pcc/cycles/:id/extend", requirePerm("PCC_CYCLE_MANAGE"), async (req, res) => {
  const iid = instituteId(req.session.user);
  const closeAt = instituteInstant(req.body?.closeAt);
  if (!closeAt) return res.status(400).json({ error: "validation", message: "Choose a new close date" });
  const reason = req.body?.reason || "Extended by PCC";
  const reopen = Date.parse(closeAt) > Date.now();
  if (reopen && (await refuseReopen(res, iid, req.params.id))) return;
  const updated = await pool.query(
    `UPDATE pragati.awp_cycle
     SET submission_close_at = $3::timestamptz,
         status = CASE WHEN $4 THEN 'OPEN' ELSE status END,
         closed_at = CASE WHEN $4 THEN NULL ELSE closed_at END,
         updated_at = now(), updated_by = $5
     WHERE cycle_id = $1 AND institute_id = $2
     RETURNING status`,
    [req.params.id, iid, closeAt, reopen, req.session.user.id],
  );
  if (!updated.rows[0]) return res.status(404).json({ error: "not_found", message: "Cycle not found" });
  await pool.query(
    `UPDATE pragati.awp_cycle_window SET ends_at = $2::timestamptz, extension_reason = $3
     WHERE cycle_id = $1 AND window_type = 'SUBMISSION'`,
    [req.params.id, closeAt, reason],
  );
  res.json({ ok: true, status: updated.rows[0].status });
});

router.post("/pcc/cycles/:id/close", requirePerm("PCC_CYCLE_MANAGE"), async (req, res) => {
  await pool.query(
    `UPDATE pragati.awp_cycle SET status = 'CLOSED', closed_at = now(), updated_at = now(), updated_by = $2
     WHERE cycle_id = $1 AND institute_id = $3`,
    [req.params.id, req.session.user.id, instituteId(req.session.user)],
  );
  res.json({ ok: true });
});

router.get("/pcc/work-centres", requirePerm("PCC_WORK_CENTRES"), async (req, res) => {
  const iid = instituteId(req.session.user);
  const { rows } = await pool.query(
    `SELECT w.work_centre_id, w.work_centre_code, w.work_centre_name, w.work_centre_type, w.region, w.is_active,
            u.full_name AS coordinator_name, u.cpf_no AS coordinator_cpf, u.designation,
            a.valid_from AS coordinator_since,
            (SELECT count(*) FROM core.user_role_assignment x WHERE x.work_centre_id = w.work_centre_id AND x.is_active) AS users,
            (SELECT count(*) FROM core.user_role_assignment x
               JOIN core.role r ON r.role_id = x.role_id
                 AND r.role_id IN (core.role_id_for('L3_PROPOSER', $1), core.role_id_for('WC_L2', $1))
             WHERE x.institute_id = $1 AND x.work_centre_id = w.work_centre_id AND x.is_active) AS unscheduled_submitters,
            (SELECT h.status FROM core.coordinator_handover h WHERE h.work_centre_id = w.work_centre_id ORDER BY h.created_at DESC LIMIT 1) AS handover_status
     FROM master.work_centre w
     LEFT JOIN LATERAL (
       SELECT a.user_id, a.valid_from FROM core.user_role_assignment a
       JOIN core.role r ON r.role_id = a.role_id AND r.role_id = core.role_id_for('WC_COORDINATOR', $1)
       WHERE a.work_centre_id = w.work_centre_id AND a.is_active AND a.institute_id = $1
       ORDER BY a.valid_from DESC LIMIT 1
     ) a ON true
     LEFT JOIN core.user_account u ON u.user_id = a.user_id
     WHERE w.is_active
     ORDER BY w.work_centre_name`,
    [iid],
  );
  const handovers = await pool.query(
    `SELECT h.*, wo.full_name AS outgoing_name, wi.full_name AS incoming_name, w.work_centre_name
     FROM core.coordinator_handover h
     JOIN master.work_centre w ON w.work_centre_id = h.work_centre_id
     LEFT JOIN core.user_account wo ON wo.user_id = h.outgoing_user_id
     LEFT JOIN core.user_account wi ON wi.user_id = h.incoming_user_id
     WHERE h.institute_id = $1 AND h.status IN ('PCC_UPDATE','PENDING_EFFECTIVE')
     ORDER BY h.created_at DESC`,
    [iid],
  );
  res.json({ items: rows, pendingHandovers: handovers.rows });
});

router.post("/pcc/work-centres/handover/:id/update-master", requirePerm("PCC_WORK_CENTRES"), async (req, res) => {
  const user = req.session.user;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const h = await client.query(`SELECT * FROM core.coordinator_handover WHERE handover_id = $1 FOR UPDATE`, [req.params.id]);
    if (!h.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "not_found" });
    }
    const row = h.rows[0];
    if (String(row.institute_id) !== String(instituteId(user))) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "not_found" });
    }
    if (row.status !== "PCC_UPDATE" && row.status !== "PENDING_EFFECTIVE") {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "handover_not_ready", detail: "Incoming acceptance and L-1 approval are required before the master is updated." });
    }
    await client.query(
      `UPDATE core.coordinator_handover SET status = 'PENDING_EFFECTIVE', updated_at = now(), updated_by = $2 WHERE handover_id = $1`,
      [req.params.id, user.id],
    );
    await client.query(`SELECT core.apply_handover($1, $2)`, [req.params.id, user.id]);
    const after = await client.query(`SELECT status FROM core.coordinator_handover WHERE handover_id = $1`, [req.params.id]);
    await client.query("COMMIT");
    res.json({ ok: true, status: after.rows[0]?.status || "PENDING_EFFECTIVE" });
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/pcc/proposals/:id", requirePerm("PCC_MIS_READ"), async (req, res) => {
  const iid = instituteId(req.session.user);
  const { rows } = await pool.query(
    `SELECT p.*, pv.*, w.work_centre_name, d.department_name, pt.type_name,
            oc.category_name AS original_category_name, fc.category_name AS final_category_name,
            ws.wc_display_label, ws.wc_progress_step, ws.stage_name, ${POSITION} AS position
     FROM pragati.proposal p
     LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
     LEFT JOIN master.work_centre w ON w.work_centre_id = p.work_centre_id
     LEFT JOIN master.department d ON d.department_id = p.department_id
     LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
     LEFT JOIN master.project_category oc ON oc.category_id = p.original_category_id
     LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
     LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
     LEFT JOIN LATERAL (
       SELECT m.meeting_id FROM pragati.tac_agenda_item i JOIN pragati.tac_meeting m ON m.meeting_id = i.meeting_id
       WHERE i.proposal_id = p.proposal_id AND m.status <> 'COMPLETED' LIMIT 1) tac ON true
     WHERE p.proposal_id = $1 AND p.institute_id = $2`,
    [req.params.id, iid],
  );
  if (!rows[0]) return res.status(404).json({ error: "not_found" });
  const events = await pool.query(
    `SELECT e.*, u.full_name AS performed_by_name, fs.stage_name AS from_stage, ts.stage_name AS to_stage
     FROM wf.workflow_event_log e
     LEFT JOIN core.user_account u ON u.user_id = e.performed_by
     LEFT JOIN wf.workflow_stage fs ON fs.stage_id = e.from_stage_id
     LEFT JOIN wf.workflow_stage ts ON ts.stage_id = e.to_stage_id
     WHERE e.instance_id = $1 ORDER BY e.performed_at`,
    [rows[0].workflow_instance_id],
  );
  const sections = await loadProposalSections(pool, rows[0].version_id);
  // Documents the work centre attached, opened through /wc/files/:id (same institute only).
  const files = await pool.query(
    `SELECT d.document_id::int AS id, v.file_name AS name, v.mime_type AS mime, v.size_bytes::int AS size, v.uploaded_at AS "uploadedAt", ed.purpose
       FROM doc.entity_document ed
       JOIN doc.document d ON d.document_id = ed.document_id AND NOT d.is_deleted
       JOIN doc.document_version v ON v.version_id = d.current_version_id
      WHERE ed.institute_id = $2 AND ed.entity_type = 'PROPOSAL' AND ed.entity_id = $1
      ORDER BY v.uploaded_at`,
    [req.params.id, iid],
  );
  // The approval route this proposal is on, as the matrix has it now.
  const route = await pool.query(
    `SELECT s.stage_code AS code, s.stage_name AS name, s.stage_id = wi.current_stage_id AS here
       FROM wf.workflow_instance wi JOIN wf.workflow_stage s ON s.workflow_id = wi.workflow_id AND s.is_active
      WHERE wi.instance_id = $1 ORDER BY s.seq_no, s.stage_id`,
    [rows[0].workflow_instance_id],
  );
  res.json({ proposal: rows[0], sections, events: events.rows, files: files.rows, route: route.rows });
});

router.get("/pcc/actions", requirePerm("PCC_ACTIONS_READ"), async (req, res) => {
  const iid = instituteId(req.session.user);
  const { rows } = await pool.query(
    `SELECT e.event_id, e.action_code, e.performed_at, e.remarks,
            u.full_name AS performed_by_name,
            p.proposal_id, p.proposal_no, pv.title, w.work_centre_name,
            fs.stage_name AS from_stage, ts.stage_name AS to_stage
     FROM wf.workflow_event_log e
     LEFT JOIN core.user_account u ON u.user_id = e.performed_by
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = e.instance_id
     LEFT JOIN pragati.proposal p ON p.proposal_id = wi.entity_id AND wi.entity_type = 'PROPOSAL'
     LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
     LEFT JOIN master.work_centre w ON w.work_centre_id = p.work_centre_id
     LEFT JOIN wf.workflow_stage fs ON fs.stage_id = e.from_stage_id
     LEFT JOIN wf.workflow_stage ts ON ts.stage_id = e.to_stage_id
     WHERE e.institute_id = $1
     ORDER BY e.performed_at DESC
     LIMIT 200`,
    [iid],
  );
  res.json({ items: rows });
});

router.get("/pcc/mis", requirePerm("PCC_MIS_READ"), async (req, res) => {
  const iid = instituteId(req.session.user);
  const { rows } = await pool.query(
    `SELECT p.proposal_id, p.proposal_no, p.status, p.first_submitted_at,
            pv.title, w.work_centre_name, d.department_name, pt.type_name,
            fc.category_name, fy.fy_label, ${POSITION} AS position
     FROM pragati.proposal p
     LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
     LEFT JOIN master.work_centre w ON w.work_centre_id = p.work_centre_id
     LEFT JOIN master.department d ON d.department_id = p.department_id
     LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
     LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
     LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
     LEFT JOIN master.financial_year fy ON fy.fy_id = cy.fy_id
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
     LEFT JOIN LATERAL (
       SELECT m.meeting_id FROM pragati.tac_agenda_item i JOIN pragati.tac_meeting m ON m.meeting_id = i.meeting_id
       WHERE i.proposal_id = p.proposal_id AND m.status <> 'COMPLETED' LIMIT 1) tac ON true
     WHERE p.institute_id = $1 AND p.status <> 'DRAFT'
     ORDER BY p.first_submitted_at DESC NULLS LAST, p.proposal_id DESC`,
    [iid],
  );
  const byStage = await pool.query(
    `SELECT ${POSITION} AS stage, count(*)::int AS n
     FROM pragati.proposal p
     LEFT JOIN pragati.awp_cycle cy ON cy.cycle_id = p.cycle_id
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
     LEFT JOIN LATERAL (
       SELECT m.meeting_id FROM pragati.tac_agenda_item i JOIN pragati.tac_meeting m ON m.meeting_id = i.meeting_id
       WHERE i.proposal_id = p.proposal_id AND m.status <> 'COMPLETED' LIMIT 1) tac ON true
     WHERE p.institute_id = $1 AND p.status <> 'DRAFT'
     GROUP BY 1 ORDER BY n DESC`,
    [iid],
  );
  res.json({ projects: rows, byStage: byStage.rows });
});

// A master data approver (I/C PCC, Head TSG) reads their own notices even without NOTIF_READ.
router.get("/pcc/notifications", (req, res, next) => (isApprover(req.session?.user) ? next() : requirePerm("NOTIF_READ")(req, res, next)), async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM notif.notification WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [req.session.user.id],
  );
  res.json({ notifications: rows });
});

router.get("/pcc/audit", requirePerm("PCC_AUDIT_READ"), async (req, res) => {
  const iid = instituteId(req.session.user);
  const { rows } = await pool.query(
    `SELECT a.*, u.full_name AS actor_name
     FROM audit.audit_log a
     LEFT JOIN core.user_account u ON u.user_id = a.actor_user_id
     WHERE a.institute_id = $1 OR a.institute_id IS NULL
     ORDER BY a.occurred_at DESC
     LIMIT 200`,
    [iid],
  );
  // also include workflow events as audit-like stream
  const events = await pool.query(
    `SELECT e.performed_at AS occurred_at, u.full_name AS actor_name, e.action_code AS action,
            'wf' AS schema_name, 'proposal' AS entity_type, p.proposal_no AS entity_id, e.remarks AS details
     FROM wf.workflow_event_log e
     LEFT JOIN core.user_account u ON u.user_id = e.performed_by
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = e.instance_id
     LEFT JOIN pragati.proposal p ON p.proposal_id = wi.entity_id
     WHERE e.institute_id = $1
     ORDER BY e.performed_at DESC LIMIT 200`,
    [iid],
  );
  res.json({ audit: rows, workflow: events.rows });
});

export default router;

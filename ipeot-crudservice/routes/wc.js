import { Router } from "express";
import { pool } from "../db.js";
import { sendError } from "../http.js";
import { loadForm, loadProposalSections, recordProposalSubmission, saveProposalSections } from "../proposal-sections.js";

const router = Router();

function requirePerm(permission) {
  return (req, res, next) => {
    const perms = req.session?.user?.permissions || [];
    const roles = req.session?.user?.roles || [];
    if (roles.some((r) => r.code === "SYS_ADMIN") || perms.includes(permission) || perms.includes("SYS_ADMIN")) {
      return next();
    }
    return res.status(403).json({ error: "forbidden", permission });
  };
}

function wcId(user) {
  const fromRole = user?.roles?.find((r) => r.code === "WC_COORDINATOR" && r.workCentreId)?.workCentreId;
  return fromRole || user?.workCentreId || null;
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

router.get("/wc/dashboard", requirePerm("DASHBOARD_WC"), async (req, res) => {
  const user = req.session.user;
  const workCentreId = wcId(user);
  if (!workCentreId) return res.status(400).json({ error: "no_work_centre" });

  const client = await pool.connect();
  try {
    const data = await withTenant(client, user, async (c) => {
      const cycle = await c.query(
        `SELECT c.cycle_id, c.cycle_code, c.title, c.status, c.submission_open_at, c.submission_close_at,
                GREATEST(0, CEIL(EXTRACT(EPOCH FROM (c.submission_close_at - now())) / 86400.0))::int AS days_left,
                w.work_centre_name, w.work_centre_type
         FROM pragati.awp_cycle c
         JOIN pragati.awp_cycle_work_centre cwc ON cwc.cycle_id = c.cycle_id AND cwc.work_centre_id = $1
         JOIN master.work_centre w ON w.work_centre_id = cwc.work_centre_id
         WHERE c.status = 'OPEN'
         ORDER BY c.submission_close_at DESC
         LIMIT 1`,
        [workCentreId],
      );

      const counts = await c.query(
        `SELECT
           count(*) FILTER (WHERE p.status IN ('SUBMITTED','IN_REVIEW','APPROVED') AND oc.category_code = 'SCHEDULED')::int AS submitted,
           count(*) FILTER (WHERE p.status = 'DRAFT')::int AS draft,
           count(*) FILTER (WHERE p.status = 'RETURNED')::int AS returned,
           count(*) FILTER (WHERE fc.category_code = 'SCHEDULED')::int AS scheduled,
           count(*) FILTER (WHERE fc.category_code = 'UNSCHEDULED')::int AS unscheduled,
           count(*) FILTER (WHERE fc.category_code = 'SHORT_TERM')::int AS short_term
         FROM pragati.proposal p
         LEFT JOIN master.project_category oc ON oc.category_id = p.original_category_id
         LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
         WHERE p.work_centre_id = $1`,
        [workCentreId],
      );

      const actions = await c.query(
        `SELECT count(*)::int AS n FROM pragati.proposal_clarification c
         JOIN pragati.proposal p ON p.proposal_id = c.proposal_id
         WHERE p.work_centre_id = $1 AND c.status = 'OPEN'`,
        [workCentreId],
      );

      const history = await c.query(
        `SELECT count(*)::int AS n FROM proj.project WHERE work_centre_id = $1 AND status = 'COMPLETED'
           AND completed_on >= (CURRENT_DATE - INTERVAL '3 years')`,
        [workCentreId],
      );

      const recentUnsched = await c.query(
        `SELECT p.proposal_id, p.proposal_no, p.first_submitted_at, pv.title,
                u.full_name AS submitter_name, u.designation, u.org_unit_name,
                d.department_name, pt.type_name
         FROM pragati.proposal p
         JOIN master.project_category c ON c.category_id = p.original_category_id AND c.category_code = 'UNSCHEDULED'
         LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
         LEFT JOIN core.user_account u ON u.user_id = p.submitted_by
         LEFT JOIN master.department d ON d.department_id = p.department_id
         LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
         WHERE p.work_centre_id = $1 AND p.submitted_by <> $2 AND p.status <> 'DRAFT'
         ORDER BY p.first_submitted_at DESC NULLS LAST
         LIMIT 10`,
        [workCentreId, user.id],
      );

      const projects = await c.query(
        `SELECT * FROM rpt.v_wc_proposals WHERE work_centre_id = $1
         ORDER BY COALESCE(last_submitted_at, first_submitted_at) DESC NULLS LAST
         LIMIT 50`,
        [workCentreId],
      );

      const latest = await c.query(
        `SELECT notification_id, subject, body, notification_type, created_at, due_at, status, entity_id
         FROM notif.notification
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 5`,
        [user.id],
      );

      return {
        cycle: cycle.rows[0] || null,
        counts: {
          ...counts.rows[0],
          actionNeeded: actions.rows[0]?.n || 0,
          completed3y: history.rows[0]?.n || 0,
        },
        recentUnscheduled: recentUnsched.rows,
        projects: projects.rows,
        latestFromIpeot: latest.rows,
        coordinator: {
          name: user.name,
          designation: user.designation,
          workCentreId,
        },
      };
    });
    res.json(data);
  } catch (err) {
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/wc/masters", requirePerm("PROPOSAL_READ"), async (req, res) => {
  const user = req.session.user;
  const client = await pool.connect();
  try {
    const data = await withTenant(client, user, async (c) => {
      const iid = instituteId(user);
      const [depts, types, cats, installations] = await Promise.all([
        c.query(
          `SELECT department_id, department_code, department_name FROM master.department
           WHERE institute_id = $1 AND is_active AND department_kind = 'TECHNICAL' ORDER BY department_code`,
          [iid],
        ),
        c.query(
          `SELECT project_type_id, department_id, type_code, type_name FROM master.project_type
           WHERE institute_id = $1 AND is_active ORDER BY type_name`,
          [iid],
        ),
        c.query(
          `SELECT category_id, category_code, category_name, selectable_at_submission
           FROM master.project_category WHERE institute_id = $1 AND is_active ORDER BY category_id`,
          [iid],
        ),
        c.query(
          `SELECT installation_id, installation_code, installation_name FROM master.installation
           WHERE work_centre_id = $1 AND is_active ORDER BY installation_code`,
          [wcId(user)],
        ),
      ]);
      return {
        departments: depts.rows,
        projectTypes: types.rows,
        categories: cats.rows,
        installations: installations.rows,
      };
    });
    res.json(data);
  } catch (err) {
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/wc/submission", requirePerm("PROPOSAL_SUBMIT_SCHEDULED"), async (req, res) => {
  const user = req.session.user;
  const workCentreId = wcId(user);
  const client = await pool.connect();
  try {
    const data = await withTenant(client, user, async (c) => {
      const sub = await c.query(
        `SELECT s.*, c.title AS cycle_title, c.submission_close_at, c.cycle_code,
                GREATEST(0, CEIL(EXTRACT(EPOCH FROM (c.submission_close_at - now())) / 86400.0))::int AS days_left
         FROM pragati.awp_submission s
         JOIN pragati.awp_cycle c ON c.cycle_id = s.cycle_id
         WHERE s.work_centre_id = $1 AND c.status = 'OPEN'
         ORDER BY s.submission_id DESC LIMIT 1`,
        [workCentreId],
      );
      if (!sub.rows[0]) return { submission: null, projects: [] };
      const projects = await c.query(
        `SELECT p.proposal_id, p.proposal_no, p.status, p.department_id, p.project_type_id, p.category_id,
                pv.version_id, pv.title, pv.background_reasons, pv.scope_of_work, pv.expected_deliverables,
                pv.envisaged_benefit, pv.installation_text,
                d.department_name, pt.type_name,
                (SELECT jsonb_build_object('name', o.name, 'designation', o.designation, 'cpfNo', o.cpf_no, 'mobileNo', o.mobile_no)
                 FROM pragati.proposal_officer o WHERE o.proposal_id = p.proposal_id AND o.is_primary LIMIT 1) AS coordinator
         FROM pragati.proposal p
         LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
         LEFT JOIN master.department d ON d.department_id = p.department_id
         LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
         WHERE p.submission_id = $1
         ORDER BY p.proposal_id`,
        [sub.rows[0].submission_id],
      );
      return { submission: sub.rows[0], projects: projects.rows };
    });
    res.json(data);
  } catch (err) {
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.post("/wc/submission/projects", requirePerm("PROPOSAL_SUBMIT_SCHEDULED"), async (req, res) => {
  const user = req.session.user;
  const workCentreId = wcId(user);
  const body = req.body || {};
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await withTenant(client, user, async (c) => {
      const iid = instituteId(user);
      const subQ = await c.query(
        `SELECT s.submission_id, s.cycle_id FROM pragati.awp_submission s
         JOIN pragati.awp_cycle cy ON cy.cycle_id = s.cycle_id
         WHERE s.work_centre_id = $1 AND cy.status = 'OPEN' LIMIT 1`,
        [workCentreId],
      );
      const sub = subQ.rows[0];
      if (!sub) throw Object.assign(new Error("No open AWP submission"), { status: 400, code: "no_submission" });

      const cat = await c.query(
        `SELECT category_id FROM master.project_category WHERE institute_id = $1 AND category_code = 'SCHEDULED'`,
        [iid],
      );
      const role = await c.query(`SELECT role_id FROM core.role WHERE role_code = 'WC_COORDINATOR' AND institute_id IS NULL`);

      const prop = await c.query(
        `INSERT INTO pragati.proposal (
           institute_id, cycle_id, category_id, original_category_id, department_id, project_type_id,
           work_centre_id, submitted_by, submitted_role_id, wc_coordinator_user_id, status,
           submission_id, created_by
         ) VALUES ($1,$2,$3,$3,$4,$5,$6,$7,$8,$7,'DRAFT',$9,$7)
         RETURNING proposal_id`,
        [
          iid,
          sub.cycle_id,
          cat.rows[0].category_id,
          body.departmentId,
          body.projectTypeId,
          workCentreId,
          user.id,
          role.rows[0].role_id,
          sub.submission_id,
        ],
      );

      const ver = await c.query(
        `INSERT INTO pragati.proposal_version (
           institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
           expected_deliverables, envisaged_benefit, installation_text, created_by
         ) VALUES ($1,$2,1,$3,$4,$5,$6,$7,$8,$9)
         RETURNING version_id`,
        [
          iid,
          prop.rows[0].proposal_id,
          body.title,
          body.backgroundReasons || null,
          body.scopeOfWork || null,
          body.expectedDeliverables || null,
          body.envisagedBenefit || null,
          body.installationText || null,
          user.id,
        ],
      );
      await c.query(`UPDATE pragati.proposal SET current_version_id = $1 WHERE proposal_id = $2`, [
        ver.rows[0].version_id,
        prop.rows[0].proposal_id,
      ]);
      await saveProposalSections(c, {
        instituteId: iid,
        proposalId: prop.rows[0].proposal_id,
        versionId: ver.rows[0].version_id,
        userId: user.id,
        categoryCode: "SCHEDULED",
        values: body,
        equipment: body.equipment,
      });

      if (body.coordinator) {
        await c.query(
          `INSERT INTO pragati.proposal_officer (
             institute_id, proposal_id, cpf_no, officer_level, is_primary, name, designation, mobile_no, user_id
           ) VALUES ($1,$2,$3,'PROJECT_COORDINATOR', true, $4, $5, $6, $7)`,
          [
            iid,
            prop.rows[0].proposal_id,
            body.coordinator.cpfNo || user.cpf,
            body.coordinator.name || user.name,
            body.coordinator.designation || user.designation,
            body.coordinator.mobileNo || null,
            user.id,
          ],
        );
      }

      await c.query(
        `UPDATE pragati.awp_submission SET total_projects = (
           SELECT count(*) FROM pragati.proposal WHERE submission_id = $1
         ), updated_at = now() WHERE submission_id = $1`,
        [sub.submission_id],
      );

      await c.query(`SELECT core.record_audit($1,$2,'CREATE','pravah','proposal',$3,$4::jsonb)`, [
        iid,
        user.id,
        String(prop.rows[0].proposal_id),
        JSON.stringify({ title: body.title }),
      ]);

      return { proposalId: prop.rows[0].proposal_id, versionId: ver.rows[0].version_id };
    });
    await client.query("COMMIT");
    res.status(201).json(result);
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.post("/wc/submission/submit", requirePerm("PROPOSAL_SUBMIT_SCHEDULED"), async (req, res) => {
  const user = req.session.user;
  const workCentreId = wcId(user);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await withTenant(client, user, async (c) => {
      const iid = instituteId(user);
      const subQ = await c.query(
        `SELECT s.submission_id, s.cycle_id, cy.submission_close_at
         FROM pragati.awp_submission s
         JOIN pragati.awp_cycle cy ON cy.cycle_id = s.cycle_id
         WHERE s.work_centre_id = $1 AND cy.status = 'OPEN' LIMIT 1`,
        [workCentreId],
      );
      const sub = subQ.rows[0];
      if (!sub) throw Object.assign(new Error("No open submission"), { status: 400 });
      if (new Date(sub.submission_close_at) < new Date()) {
        throw Object.assign(new Error("AWP window closed"), { status: 400, code: "window_closed" });
      }

      const drafts = await c.query(
        `SELECT proposal_id, current_version_id FROM pragati.proposal
         WHERE submission_id = $1 AND status = 'DRAFT'`,
        [sub.submission_id],
      );
      if (drafts.rows.length === 0) {
        throw Object.assign(new Error("No draft projects to submit"), { status: 400 });
      }

      const wf = await c.query(
        `SELECT w.workflow_id, s.stage_id, s.approver_role_id
         FROM wf.workflow_definition w
         JOIN wf.workflow_stage s ON s.workflow_id = w.workflow_id AND s.stage_code = 'PCC_ROUTE'
         WHERE w.institute_id = $1 AND w.workflow_code = 'AWP_SCHEDULED' AND w.status = 'ACTIVE'
         LIMIT 1`,
        [iid],
      );

      const period = "26-27";
      for (const row of drafts.rows) {
        const seq = await c.query(`SELECT core.next_number($1, 'AWP', $2, 4) AS n`, [iid, period]);
        const proposalNo = `IPEOT/AWP/${period}/${seq.rows[0].n}`;
        await c.query(
          `UPDATE pragati.proposal SET status = 'SUBMITTED', proposal_no = $1,
             first_submitted_at = COALESCE(first_submitted_at, now()), last_submitted_at = now(), updated_at = now()
           WHERE proposal_id = $2`,
          [proposalNo, row.proposal_id],
        );
        await c.query(
          `UPDATE pragati.proposal_version SET is_submitted = true, submitted_at = now() WHERE version_id = $1`,
          [row.current_version_id],
        );
        await recordProposalSubmission(c, {
          instituteId: iid,
          proposalId: row.proposal_id,
          versionId: row.current_version_id,
          userId: user.id,
          finalStatus: "SUBMITTED",
        });

        const inst = await c.query(
          `INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, started_by)
           VALUES ($1,$2,'PROPOSAL',$3,$4,'RUNNING',$5) RETURNING instance_id`,
          [iid, wf.rows[0].workflow_id, row.proposal_id, wf.rows[0].stage_id, user.id],
        );
        await c.query(`UPDATE pragati.proposal SET workflow_instance_id = $1 WHERE proposal_id = $2`, [
          inst.rows[0].instance_id,
          row.proposal_id,
        ]);
        await c.query(
          `INSERT INTO wf.workflow_task (institute_id, instance_id, stage_id, assigned_role_id, status, entity_version_id)
           VALUES ($1,$2,$3,$4,'PENDING',$5)`,
          [iid, inst.rows[0].instance_id, wf.rows[0].stage_id, wf.rows[0].approver_role_id, row.current_version_id],
        );
        await c.query(
          `INSERT INTO wf.workflow_event_log (institute_id, instance_id, to_stage_id, action_code, performed_by, remarks)
           VALUES ($1,$2,$3,'SUBMIT',$4,'AWP batch submission')`,
          [iid, inst.rows[0].instance_id, wf.rows[0].stage_id, user.id],
        );
      }

      const endorsement = req.body?.endorsementText || "Endorsed by work centre coordinator for submission to IPEOT PCC.";
      await c.query(
        `UPDATE pragati.awp_submission SET
           status = 'SUBMITTED', endorsement_confirmed = true, endorsement_text = $2,
           endorsed_at = now(), submitted_by = $3, submitted_at = now(),
           total_projects = (SELECT count(*) FROM pragati.proposal WHERE submission_id = $1 AND status <> 'DRAFT'),
           updated_at = now()
         WHERE submission_id = $1`,
        [sub.submission_id, endorsement, user.id],
      );

      return { submitted: drafts.rows.length, submissionId: sub.submission_id };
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

router.get("/wc/unscheduled", requirePerm("PROPOSAL_SUBMIT_UNSCHEDULED"), async (req, res) => {
  const user = req.session.user;
  const workCentreId = wcId(user);
  const client = await pool.connect();
  try {
    const { rows } = await client.query(
      `SELECT p.proposal_id, p.proposal_no, p.status, p.first_submitted_at, pv.title,
              d.department_name, pt.type_name, u.full_name AS submitter_name
       FROM pragati.proposal p
       JOIN master.project_category c ON c.category_id = p.original_category_id AND c.category_code = 'UNSCHEDULED'
       LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
       LEFT JOIN master.department d ON d.department_id = p.department_id
       LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
       LEFT JOIN core.user_account u ON u.user_id = p.submitted_by
       WHERE p.work_centre_id = $1
       ORDER BY COALESCE(p.first_submitted_at, p.created_at) DESC`,
      [workCentreId],
    );
    res.json({ items: rows });
  } catch (err) {
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.post("/wc/unscheduled", requirePerm("PROPOSAL_SUBMIT_UNSCHEDULED"), async (req, res) => {
  const user = req.session.user;
  const workCentreId = wcId(user);
  const body = req.body || {};
  const submit = Boolean(body.submit);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await withTenant(client, user, async (c) => {
      const iid = instituteId(user);
      const cat = await c.query(
        `SELECT category_id FROM master.project_category WHERE institute_id = $1 AND category_code = 'UNSCHEDULED'`,
        [iid],
      );
      const roleCode = user.roles?.find((r) => ["WC_COORDINATOR", "L3_PROPOSER", "WC_L2"].includes(r.code))?.code || "WC_COORDINATOR";
      const role = await c.query(`SELECT role_id FROM core.role WHERE role_code = $1 AND institute_id IS NULL`, [roleCode]);

      const prop = await c.query(
        `INSERT INTO pragati.proposal (
           institute_id, category_id, original_category_id, department_id, project_type_id,
           work_centre_id, submitted_by, submitted_role_id, wc_coordinator_user_id, status, created_by
         ) VALUES ($1,$2,$2,$3,$4,$5,$6,$7,$8,$9,$6)
         RETURNING proposal_id`,
        [
          iid,
          cat.rows[0].category_id,
          body.departmentId,
          body.projectTypeId,
          workCentreId,
          user.id,
          role.rows[0].role_id,
          user.id,
          submit ? "SUBMITTED" : "DRAFT",
        ],
      );

      const ver = await c.query(
        `INSERT INTO pragati.proposal_version (
           institute_id, proposal_id, version_no, title, background_reasons, urgency_justification,
           scope_of_work, expected_deliverables, envisaged_benefit, required_by_date,
           samples_to_send, sample_description, installation_text, is_submitted, submitted_at, created_by
         ) VALUES ($1,$2,1,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,CASE WHEN $13 THEN now() ELSE NULL END,$14)
         RETURNING version_id`,
        [
          iid,
          prop.rows[0].proposal_id,
          body.title,
          body.backgroundReasons || null,
          body.urgencyJustification || null,
          body.scopeOfWork || null,
          body.expectedDeliverables || null,
          body.envisagedBenefit || null,
          body.requiredByDate || null,
          body.samplesToSend ?? null,
          body.sampleDescription || null,
          body.installationText || null,
          submit,
          user.id,
        ],
      );
      await c.query(`UPDATE pragati.proposal SET current_version_id = $1 WHERE proposal_id = $2`, [
        ver.rows[0].version_id,
        prop.rows[0].proposal_id,
      ]);
      await saveProposalSections(c, {
        instituteId: iid,
        proposalId: prop.rows[0].proposal_id,
        versionId: ver.rows[0].version_id,
        userId: user.id,
        categoryCode: "UNSCHEDULED",
        values: body,
        equipment: body.equipment,
      });

      await c.query(
        `INSERT INTO pragati.proposal_officer (
           institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
         ) VALUES ($1,$2,$3,$4,'PROJECT_COORDINATOR', true, $5, $6, $7)`,
        [
          iid,
          prop.rows[0].proposal_id,
          user.id,
          body.coordinator?.cpfNo || user.cpf,
          body.coordinator?.name || user.name,
          body.coordinator?.designation || user.designation,
          body.coordinator?.mobileNo || null,
        ],
      );

      let proposalNo = null;
      if (submit) {
        const seq = await c.query(`SELECT core.next_number($1, 'UNS', '26-27', 4) AS n`, [iid]);
        proposalNo = `IPEOT/UNS/26-27/${seq.rows[0].n}`;
        await c.query(
          `UPDATE pragati.proposal SET proposal_no = $1, first_submitted_at = now(), last_submitted_at = now()
           WHERE proposal_id = $2`,
          [proposalNo, prop.rows[0].proposal_id],
        );
        await recordProposalSubmission(c, {
          instituteId: iid,
          proposalId: prop.rows[0].proposal_id,
          versionId: ver.rows[0].version_id,
          userId: user.id,
          finalStatus: "SUBMITTED",
        });

        const wf = await c.query(
          `SELECT w.workflow_id, s.stage_id, s.approver_role_id
           FROM wf.workflow_definition w
           JOIN wf.workflow_stage s ON s.workflow_id = w.workflow_id AND s.stage_code = 'PCC_ROUTE'
           WHERE w.institute_id = $1 AND w.workflow_code = 'AWP_UNSCHEDULED' LIMIT 1`,
          [iid],
        );
        const inst = await c.query(
          `INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, started_by)
           VALUES ($1,$2,'PROPOSAL',$3,$4,'RUNNING',$5) RETURNING instance_id`,
          [iid, wf.rows[0].workflow_id, prop.rows[0].proposal_id, wf.rows[0].stage_id, user.id],
        );
        await c.query(`UPDATE pragati.proposal SET workflow_instance_id = $1 WHERE proposal_id = $2`, [
          inst.rows[0].instance_id,
          prop.rows[0].proposal_id,
        ]);
        await c.query(
          `INSERT INTO wf.workflow_task (institute_id, instance_id, stage_id, assigned_role_id, status)
           VALUES ($1,$2,$3,$4,'PENDING')`,
          [iid, inst.rows[0].instance_id, wf.rows[0].stage_id, wf.rows[0].approver_role_id],
        );

        // Notify WC coordinator if submitter is not the coordinator
        const coord = await c.query(
          `SELECT u.user_id FROM core.user_role_assignment a
           JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'WC_COORDINATOR'
           JOIN core.user_account u ON u.user_id = a.user_id
           WHERE a.work_centre_id = $1 AND a.is_active LIMIT 1`,
          [workCentreId],
        );
        if (coord.rows[0] && coord.rows[0].user_id !== user.id) {
          await c.query(
            `INSERT INTO notif.notification (
               institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id,
               status, notification_type
             ) VALUES ($1,$2,'ASSET_SUBMISSION','IN_APP',$3,$4,'PROPOSAL',$5,'UNREAD','Asset submission')`,
            [
              iid,
              coord.rows[0].user_id,
              `New unscheduled submission`,
              `${proposalNo} submitted by ${user.name}.`,
              prop.rows[0].proposal_id,
            ],
          );
        }
      }

      return { proposalId: prop.rows[0].proposal_id, proposalNo, status: submit ? "SUBMITTED" : "DRAFT" };
    });
    await client.query("COMMIT");
    res.status(201).json(result);
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/wc/notifications", requirePerm("NOTIF_READ"), async (req, res) => {
  const user = req.session.user;
  const client = await pool.connect();
  try {
    const notes = await client.query(
      `SELECT n.*, p.proposal_no, pv.title AS proposal_title, ws.wc_progress_step, ws.wc_display_label
       FROM notif.notification n
       LEFT JOIN pragati.proposal p ON p.proposal_id = n.entity_id AND n.entity_type = 'PROPOSAL'
       LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
       LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
       LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 100`,
      [user.id],
    );
    const actions = await client.query(
      `SELECT c.*, p.proposal_no, pv.title
       FROM pragati.proposal_clarification c
       JOIN pragati.proposal p ON p.proposal_id = c.proposal_id
       LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
       WHERE p.work_centre_id = $1 AND c.status = 'OPEN'
       ORDER BY c.due_at NULLS LAST, c.raised_at DESC`,
      [wcId(user)],
    );
    res.json({ notifications: notes.rows, actions: actions.rows });
  } catch (err) {
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.post("/wc/notifications/:id/read", requirePerm("NOTIF_READ"), async (req, res) => {
  await pool.query(
    `UPDATE notif.notification SET status = 'READ', read_at = now()
     WHERE notification_id = $1 AND user_id = $2`,
    [req.params.id, req.session.user.id],
  );
  res.json({ ok: true });
});

router.post("/wc/notifications/read-all", requirePerm("NOTIF_READ"), async (req, res) => {
  await pool.query(
    `UPDATE notif.notification SET status = 'READ', read_at = now()
     WHERE user_id = $1 AND status = 'UNREAD'`,
    [req.session.user.id],
  );
  res.json({ ok: true });
});

router.post("/wc/actions/:id/reply", requirePerm("WC_ACTION_ASSIGN"), async (req, res) => {
  const { response, assignToUserId, extensionTill, markActioned } = req.body || {};
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const q = await client.query(
      `SELECT c.* FROM pragati.proposal_clarification c
       JOIN pragati.proposal p ON p.proposal_id = c.proposal_id
       WHERE c.clarification_id = $1 AND p.work_centre_id = $2`,
      [req.params.id, wcId(req.session.user)],
    );
    if (!q.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "not_found" });
    }
    await client.query(
      `UPDATE pragati.proposal_clarification SET
         response = COALESCE($2, response),
         responded_at = CASE WHEN $2 IS NOT NULL THEN now() ELSE responded_at END,
         assigned_to_user_id = COALESCE($3, assigned_to_user_id),
         extension_requested_till = COALESCE($4::date, extension_requested_till),
         extension_status = CASE WHEN $4 IS NOT NULL THEN 'REQUESTED' ELSE extension_status END,
         status = CASE WHEN $5 THEN 'ACTIONED' ELSE status END,
         actioned_at = CASE WHEN $5 THEN now() ELSE actioned_at END
       WHERE clarification_id = $1`,
      [req.params.id, response || null, assignToUserId || null, extensionTill || null, Boolean(markActioned)],
    );
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/wc/history", requirePerm("HISTORY_READ"), async (req, res) => {
  const workCentreId = wcId(req.session.user);
  const { rows } = await pool.query(
    `SELECT p.project_id, p.accession_no, p.title, p.completed_on, p.status,
            d.department_name, pt.type_name, c.category_name,
            (SELECT avg(rating) FROM proj.project_feedback f WHERE f.project_id = p.project_id) AS avg_rating,
            (SELECT count(*) FROM proj.project_feedback f WHERE f.project_id = p.project_id) AS feedback_count
     FROM proj.project p
     LEFT JOIN master.department d ON d.department_id = p.department_id
     LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
     LEFT JOIN master.project_category c ON c.category_id = p.category_id
     WHERE p.work_centre_id = $1 AND p.completed_on >= (CURRENT_DATE - INTERVAL '3 years')
     ORDER BY p.completed_on DESC NULLS LAST`,
    [workCentreId],
  );
  const avg = rows.length ? rows.reduce((s, r) => s + Number(r.avg_rating || 0), 0) / rows.filter((r) => r.avg_rating).length : null;
  res.json({ items: rows, averageFeedback: avg || null, awaitingFeedback: rows.filter((r) => !r.feedback_count).length });
});

router.get("/wc/access", requirePerm("WC_USER_AUTHORIZE"), async (req, res) => {
  const user = req.session.user;
  const workCentreId = wcId(user);
  const iid = instituteId(user);
  const [users, requests, roles] = await Promise.all([
    pool.query(
      `SELECT u.user_id, u.cpf_no, u.full_name, u.email, u.designation, u.org_unit_name, u.last_login_at, u.is_active,
              a.assignment_id, r.role_code, r.role_name, a.valid_from, a.valid_to, a.scope_installation_ids, a.is_active AS assignment_active
       FROM core.user_role_assignment a
       JOIN core.user_account u ON u.user_id = a.user_id
       JOIN core.role r ON r.role_id = a.role_id
       WHERE a.institute_id = $1 AND a.work_centre_id = $2 AND a.revoked_at IS NULL
       ORDER BY u.full_name, r.role_code`,
      [iid, workCentreId],
    ),
    pool.query(
      `SELECT ar.*, u.full_name, u.cpf_no, u.designation, u.org_unit_name, r.role_code, r.role_name
       FROM core.access_request ar
       JOIN core.user_account u ON u.user_id = ar.user_id
       JOIN core.role r ON r.role_id = ar.requested_role_id
       WHERE ar.institute_id = $1 AND ar.work_centre_id = $2
       ORDER BY CASE WHEN ar.status = 'PENDING' THEN 0 ELSE 1 END, ar.requested_at DESC`,
      [iid, workCentreId],
    ),
    pool.query(
      `SELECT t.role_id, t.role_code, t.role_name
       FROM core.role_grant_rule g
       JOIN core.role grantor ON grantor.role_id = g.grantor_role_id AND grantor.role_code = 'WC_COORDINATOR'
       JOIN core.role t ON t.role_id = g.grantable_role_id
       WHERE g.institute_id = $1 AND g.is_active`,
      [iid],
    ),
  ]);
  res.json({ users: users.rows, requests: requests.rows, grantableRoles: roles.rows });
});

router.post("/wc/access/grant", requirePerm("WC_USER_AUTHORIZE"), async (req, res) => {
  const user = req.session.user;
  const { cpfNo, roleCode, validFrom, validTo, installationIds } = req.body || {};
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const iid = instituteId(user);
    const workCentreId = wcId(user);
    let target = await client.query(`SELECT user_id, full_name FROM core.user_account WHERE cpf_no = $1`, [cpfNo]);
    if (!target.rows[0]) {
      // Fetch-from-SAP stub: create placeholder user
      target = await client.query(
        `INSERT INTO core.user_account (cpf_no, full_name, email, work_centre_id, home_institute_id, org_unit_name, designation, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING user_id, full_name`,
        [
          cpfNo,
          req.body.name || `Officer ${cpfNo}`,
          req.body.email || `${cpfNo}@ongc.co.in`,
          workCentreId,
          iid,
          req.body.orgUnitName || null,
          req.body.designation || null,
          "$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi",
        ],
      );
      await client.query(
        `INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
         VALUES ($1,$2,true,'ACTIVE') ON CONFLICT DO NOTHING`,
        [target.rows[0].user_id, iid],
      );
    }
    const role = await client.query(`SELECT role_id FROM core.role WHERE role_code = $1 AND institute_id IS NULL`, [roleCode]);
    if (!role.rows[0]) throw Object.assign(new Error("Unknown role"), { status: 400 });

    const asg = await client.query(
      `INSERT INTO core.user_role_assignment (
         institute_id, user_id, role_id, work_centre_id, valid_from, valid_to,
         granted_by_user_id, is_active, scope_installation_ids
       ) VALUES ($1,$2,$3,$4,COALESCE($5::date, CURRENT_DATE),$6::date,$7,true,$8)
       RETURNING assignment_id`,
      [iid, target.rows[0].user_id, role.rows[0].role_id, workCentreId, validFrom || null, validTo || null, user.id, installationIds || []],
    );

    await client.query(
      `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, status, notification_type)
       VALUES ($1,$2,'ACCESS_GRANTED','IN_APP','Portal access granted',$3,'UNREAD','Update')`,
      [iid, target.rows[0].user_id, `You have been granted ${roleCode} access for your work centre.`],
    );
    await client.query(`SELECT core.record_audit($1,$2,'GRANT','core','user_role_assignment',$3,$4::jsonb)`, [
      iid,
      user.id,
      String(asg.rows[0].assignment_id),
      JSON.stringify({ cpfNo, roleCode }),
    ]);
    await client.query("COMMIT");
    res.status(201).json({ assignmentId: asg.rows[0].assignment_id, userId: target.rows[0].user_id });
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.post("/wc/access/requests/:id/decide", requirePerm("WC_USER_AUTHORIZE"), async (req, res) => {
  const user = req.session.user;
  const decide = String(req.body?.decision || "").toUpperCase();
  if (!["APPROVED", "REJECTED"].includes(decide)) return res.status(400).json({ error: "invalid_decision" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const ar = await client.query(
      `SELECT * FROM core.access_request WHERE access_request_id = $1 AND work_centre_id = $2 AND status = 'PENDING'`,
      [req.params.id, wcId(user)],
    );
    if (!ar.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "not_found" });
    }
    await client.query(
      `UPDATE core.access_request SET status = $2, decided_by = $3, decided_at = now(), decision_remarks = $4
       WHERE access_request_id = $1`,
      [req.params.id, decide, user.id, req.body?.remarks || null],
    );
    if (decide === "APPROVED") {
      await client.query(
        `INSERT INTO core.user_role_assignment (
           institute_id, user_id, role_id, work_centre_id, valid_from, granted_by_user_id, granted_via_request_id, is_active
         ) VALUES ($1,$2,$3,$4,CURRENT_DATE,$5,$6,true)`,
        [ar.rows[0].institute_id, ar.rows[0].user_id, ar.rows[0].requested_role_id, ar.rows[0].work_centre_id, user.id, ar.rows[0].access_request_id],
      );
    }
    await client.query("COMMIT");
    res.json({ ok: true, status: decide });
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.post("/wc/access/:assignmentId/revoke", requirePerm("WC_USER_AUTHORIZE"), async (req, res) => {
  const user = req.session.user;
  await pool.query(
    `UPDATE core.user_role_assignment SET
       is_active = false, revoked_at = now(), revoked_by = $2, revoke_reason = $3, updated_at = now()
     WHERE assignment_id = $1 AND work_centre_id = $4`,
    [req.params.assignmentId, user.id, req.body?.reason || "Revoked by coordinator", wcId(user)],
  );
  res.json({ ok: true });
});

router.get("/wc/handover", requirePerm("HANDOVER_INITIATE"), async (req, res) => {
  const user = req.session.user;
  const workCentreId = wcId(user);
  const [current, history, open, handovers] = await Promise.all([
    pool.query(
      `SELECT a.valid_from, u.full_name, u.cpf_no, u.designation
       FROM core.user_role_assignment a
       JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'WC_COORDINATOR'
       JOIN core.user_account u ON u.user_id = a.user_id
       WHERE a.work_centre_id = $1 AND a.is_active AND a.revoked_at IS NULL
       ORDER BY a.valid_from DESC LIMIT 1`,
      [workCentreId],
    ),
    pool.query(
      `SELECT u.full_name, u.cpf_no, a.valid_from, a.valid_to, a.is_active
       FROM core.user_role_assignment a
       JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'WC_COORDINATOR'
       JOIN core.user_account u ON u.user_id = a.user_id
       WHERE a.work_centre_id = $1
       ORDER BY a.valid_from DESC`,
      [workCentreId],
    ),
    pool.query(
      `SELECT
         (SELECT count(*) FROM pragati.proposal p JOIN pragati.awp_submission s ON s.submission_id = p.submission_id
          JOIN pragati.awp_cycle c ON c.cycle_id = s.cycle_id WHERE s.work_centre_id = $1 AND c.status = 'OPEN' AND p.status = 'SUBMITTED') AS submitted,
         (SELECT count(*) FROM pragati.proposal p JOIN pragati.awp_submission s ON s.submission_id = p.submission_id
          JOIN pragati.awp_cycle c ON c.cycle_id = s.cycle_id WHERE s.work_centre_id = $1 AND c.status = 'OPEN' AND p.status = 'DRAFT') AS drafts,
         (SELECT count(*) FROM pragati.proposal_clarification c JOIN pragati.proposal p ON p.proposal_id = c.proposal_id
          WHERE p.work_centre_id = $1 AND c.status = 'OPEN') AS open_actions,
         (SELECT count(*) FROM core.user_role_assignment a WHERE a.work_centre_id = $1 AND a.is_active) AS users_administered`,
      [workCentreId],
    ),
    pool.query(
      `SELECT * FROM core.coordinator_handover WHERE work_centre_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [workCentreId],
    ),
  ]);
  res.json({
    current: current.rows[0] || null,
    history: history.rows,
    inventory: open.rows[0],
    handovers: handovers.rows,
  });
});

router.post("/wc/handover", requirePerm("HANDOVER_INITIATE"), async (req, res) => {
  const user = req.session.user;
  const body = req.body || {};
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const iid = instituteId(user);
    const workCentreId = wcId(user);
    let incoming = await client.query(`SELECT user_id FROM core.user_account WHERE cpf_no = $1`, [body.incomingCpf]);
    if (!incoming.rows[0]) {
      incoming = await client.query(
        `INSERT INTO core.user_account (cpf_no, full_name, work_centre_id, home_institute_id, designation, password_hash)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING user_id`,
        [
          body.incomingCpf,
          body.incomingName || `Coordinator ${body.incomingCpf}`,
          workCentreId,
          iid,
          body.incomingDesignation || null,
          "$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi",
        ],
      );
    }
    const h = await client.query(
      `INSERT INTO core.coordinator_handover (
         institute_id, work_centre_id, outgoing_user_id, incoming_user_id, reason,
         relieving_date, effective_from, handover_type, temporary_end_date, handover_note, status, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9::date,$10,$11,$3)
       RETURNING handover_id`,
      [
        iid,
        workCentreId,
        user.id,
        incoming.rows[0].user_id,
        body.reason,
        body.relievingDate,
        body.effectiveFrom,
        body.handoverType || "PERMANENT",
        body.temporaryEndDate || null,
        body.handoverNote || null,
        body.saveAsDraft ? "DRAFT" : "INITIATED",
      ],
    );

    if (!body.saveAsDraft) {
      const wf = await client.query(
        `SELECT w.workflow_id, s.stage_id FROM wf.workflow_definition w
         JOIN wf.workflow_stage s ON s.workflow_id = w.workflow_id AND s.stage_code = 'INCOMING_ACCEPT'
         WHERE w.institute_id = $1 AND w.workflow_code = 'WC_HANDOVER' LIMIT 1`,
        [iid],
      );
      if (wf.rows[0]) {
        const inst = await client.query(
          `INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, started_by)
           VALUES ($1,$2,'HANDOVER',$3,$4,'RUNNING',$5) RETURNING instance_id`,
          [iid, wf.rows[0].workflow_id, h.rows[0].handover_id, wf.rows[0].stage_id, user.id],
        );
        await client.query(`UPDATE core.coordinator_handover SET workflow_instance_id = $1 WHERE handover_id = $2`, [
          inst.rows[0].instance_id,
          h.rows[0].handover_id,
        ]);
        await client.query(
          `INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type)
           VALUES ($1,$2,'HANDOVER_REQUESTED','IN_APP','Coordinator handover request',$3,'HANDOVER',$4,'UNREAD','Update')`,
          [iid, incoming.rows[0].user_id, `${user.name} has initiated handover of coordinator charge to you.`, h.rows[0].handover_id],
        );
      }
    }
    await client.query("COMMIT");
    res.status(201).json({ handoverId: h.rows[0].handover_id });
  } catch (err) {
    await client.query("ROLLBACK");
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/wc/form", requirePerm("PROPOSAL_READ"), async (req, res) => {
  const category = String(req.query.category || "").toUpperCase() || null;
  const client = await pool.connect();
  try {
    const form = await loadForm(client, instituteId(req.session.user), category);
    res.json(form);
  } catch (err) {
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.get("/wc/proposals/:id", requirePerm("PROPOSAL_READ"), async (req, res) => {
  const workCentreId = wcId(req.session.user);
  const { rows } = await pool.query(
    `SELECT p.*, oc.category_name AS original_category_name, fc.category_name AS final_category_name,
            d.department_name, pt.type_name, pv.*,
            ws.wc_display_label, ws.wc_progress_step, ws.stage_name
     FROM pragati.proposal p
     LEFT JOIN master.project_category oc ON oc.category_id = p.original_category_id
     LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
     LEFT JOIN master.department d ON d.department_id = p.department_id
     LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
     LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
     LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
     LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id
     WHERE p.proposal_id = $1 AND p.work_centre_id = $2`,
    [req.params.id, workCentreId],
  );
  if (!rows[0]) return res.status(404).json({ error: "not_found" });
  const events = await pool.query(
    `SELECT e.action_code, e.performed_at, e.remarks, u.full_name AS performed_by_name,
            fs.stage_name AS from_stage, ts.stage_name AS to_stage
     FROM wf.workflow_event_log e
     LEFT JOIN core.user_account u ON u.user_id = e.performed_by
     LEFT JOIN wf.workflow_stage fs ON fs.stage_id = e.from_stage_id
     LEFT JOIN wf.workflow_stage ts ON ts.stage_id = e.to_stage_id
     WHERE e.instance_id = $1 ORDER BY e.performed_at`,
    [rows[0].workflow_instance_id],
  );
  const sections = await loadProposalSections(pool, rows[0].version_id);
  res.json({ proposal: rows[0], sections, events: events.rows });
});

export default router;

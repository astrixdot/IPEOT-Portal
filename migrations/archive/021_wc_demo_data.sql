-- Demo data for the Mehsana Asset work centre, matching the sample content of the
-- AWP Cell Coordinator wireframes. Safe to re-run: rows are keyed on proposal no.,
-- accession no., CPF and notification subject.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.user_by_cpf(p_cpf text, p_name text, p_desig text, p_unit text, p_wc bigint, p_iid bigint)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v bigint;
BEGIN
  SELECT user_id INTO v FROM core.user_account WHERE cpf_no = p_cpf;
  IF v IS NULL THEN
    INSERT INTO core.user_account (cpf_no, full_name, email, designation, org_unit_name, work_centre_id, home_institute_id, password_hash)
    VALUES (p_cpf, p_name, lower(replace(p_name, ' ', '.')) || '@ongc.co.in', p_desig, p_unit, p_wc, p_iid,
            '$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi')
    RETURNING user_id INTO v;
    INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
    VALUES (v, p_iid, true, 'ACTIVE') ON CONFLICT DO NOTHING;
  END IF;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.grant_role(p_user bigint, p_role text, p_wc bigint, p_iid bigint, p_from date, p_to date,
                                              p_active boolean, p_scope text, p_perms text[], p_revoked boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_role bigint;
BEGIN
  SELECT role_id INTO v_role FROM core.role WHERE role_code = p_role AND institute_id IS NULL;
  IF EXISTS (SELECT 1 FROM core.user_role_assignment WHERE user_id = p_user AND role_id = v_role AND work_centre_id = p_wc AND valid_from = p_from) THEN
    RETURN;
  END IF;
  INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, work_centre_id, valid_from, valid_to, is_active,
                                         scope_label, permission_codes, revoked_at, revoke_reason)
  VALUES (p_iid, p_user, v_role, p_wc, p_from, p_to, p_active, p_scope, p_perms,
          CASE WHEN p_revoked THEN now() - interval '67 days' END,
          CASE WHEN p_revoked THEN 'Transferred out' END);
END $$;

CREATE OR REPLACE FUNCTION pg_temp.mk_prop(
  p_iid bigint, p_wc bigint, p_no text, p_orig text, p_final text, p_type text, p_title text,
  p_bg text, p_scope text, p_benefit text, p_inst text, p_submitter bigint, p_status text,
  p_stage text, p_submitted timestamptz, p_urgency text DEFAULT NULL, p_coord bigint DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v_prop bigint; v_ver bigint; v_inst bigint; v_wf bigint; v_stage bigint; v_dept bigint; v_type bigint;
  v_role bigint; v_u record;
BEGIN
  SELECT proposal_id INTO v_prop FROM pragati.proposal WHERE proposal_no = p_no;
  IF v_prop IS NOT NULL THEN RETURN v_prop; END IF;

  SELECT project_type_id, department_id INTO v_type, v_dept FROM master.project_type WHERE institute_id = p_iid AND type_name = p_type AND is_active;
  SELECT role_id INTO v_role FROM core.role WHERE institute_id IS NULL
    AND role_code = CASE WHEN p_submitter = p_coord THEN 'WC_COORDINATOR' ELSE 'L3_PROPOSER' END;

  INSERT INTO pragati.proposal (institute_id, proposal_no, acknowledgement_no, category_id, original_category_id, department_id, project_type_id,
                                work_centre_id, submitted_by, submitted_role_id, wc_coordinator_user_id, status,
                                first_submitted_at, last_submitted_at, created_by, created_at, short_term_marked_at)
  VALUES (p_iid, p_no, replace(replace(p_no, '/AWP/', '/ACK/'), '/UNS/', '/ACK/'),
          (SELECT category_id FROM master.project_category WHERE institute_id = p_iid AND category_code = p_final),
          (SELECT category_id FROM master.project_category WHERE institute_id = p_iid AND category_code = p_orig),
          v_dept, v_type, p_wc, p_submitter, v_role, p_coord, p_status, p_submitted, p_submitted, p_submitter, p_submitted,
          CASE WHEN p_final = 'SHORT_TERM' THEN p_submitted + interval '1 day' END)
  RETURNING proposal_id INTO v_prop;

  INSERT INTO pragati.proposal_version (institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
                                        expected_deliverables, envisaged_benefit, installation_text, urgency_justification,
                                        is_submitted, submitted_at, created_by, created_at)
  VALUES (p_iid, v_prop, 1, p_title, p_bg, p_scope, NULL, p_benefit, p_inst, p_urgency, true, p_submitted, p_submitter, p_submitted)
  RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;

  SELECT full_name, designation, cpf_no INTO v_u FROM core.user_account WHERE user_id = p_submitter;
  INSERT INTO pragati.proposal_officer (institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no)
  VALUES (p_iid, v_prop, p_submitter, v_u.cpf_no, 'PROJECT_COORDINATOR', true, v_u.full_name, v_u.designation, '98250' || right(v_u.cpf_no, 5));

  IF p_stage IS NOT NULL THEN
    SELECT w.workflow_id, s.stage_id INTO v_wf, v_stage
    FROM wf.workflow_definition w JOIN wf.workflow_stage s ON s.workflow_id = w.workflow_id
    WHERE w.institute_id = p_iid AND s.stage_code = p_stage
      AND w.workflow_code = CASE WHEN p_orig = 'SCHEDULED' THEN 'AWP_SCHEDULED' ELSE 'AWP_UNSCHEDULED' END;
    INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, started_by, started_at)
    VALUES (p_iid, v_wf, 'PROPOSAL', v_prop, v_stage, 'RUNNING', p_submitter, p_submitted)
    RETURNING instance_id INTO v_inst;
    UPDATE pragati.proposal SET workflow_instance_id = v_inst WHERE proposal_id = v_prop;
    INSERT INTO wf.workflow_event_log (institute_id, instance_id, to_stage_id, action_code, performed_by, performed_at, remarks)
    VALUES (p_iid, v_inst, v_stage, 'SUBMIT', p_submitter, p_submitted, 'Submitted to IPEOT PCC');
  END IF;
  INSERT INTO pragati.proposal_submission (institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status)
  VALUES (p_iid, v_prop, v_ver, p_submitted, p_submitter, 'SUBMITTED');
  RETURN v_prop;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.mk_project(
  p_iid bigint, p_wc bigint, p_acc text, p_title text, p_inst text, p_type text, p_cat text, p_done date,
  p_status text, p_proposal bigint, p_ci text, p_ci_section text, p_wbs text, p_stage text,
  p_start date, p_end date, p_due date)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v bigint; v_type bigint; v_dept bigint;
BEGIN
  SELECT project_id INTO v FROM proj.project WHERE accession_no = p_acc OR (p_proposal IS NOT NULL AND proposal_id = p_proposal) LIMIT 1;
  SELECT project_type_id, department_id INTO v_type, v_dept FROM master.project_type WHERE institute_id = p_iid AND type_name = p_type AND is_active;
  IF v IS NULL THEN
    INSERT INTO proj.project (institute_id, work_centre_id, department_id, category_id, project_type_id, accession_no, title, completed_on, status)
    VALUES (p_iid, p_wc, v_dept, (SELECT category_id FROM master.project_category WHERE institute_id = p_iid AND category_code = p_cat),
            v_type, p_acc, p_title, p_done, p_status)
    RETURNING project_id INTO v;
  END IF;
  UPDATE proj.project SET installation_text = p_inst, proposal_id = COALESCE(p_proposal, proposal_id),
         chief_investigator_name = p_ci, ci_section = p_ci_section, wbs_element = p_wbs, stage_label = p_stage,
         planned_start = p_start, planned_end = p_end, report_due_on = p_due,
         department_id = COALESCE(v_dept, department_id), project_type_id = COALESCE(v_type, project_type_id)
  WHERE project_id = v;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.mk_report(p_iid bigint, p_project bigint, p_acc text, p_title text, p_published timestamptz, p_reco text, p_by bigint)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_doc bigint; v_ver bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM proj.report_publication WHERE project_id = p_project) THEN RETURN; END IF;
  INSERT INTO doc.document (institute_id, document_kind, title, created_by) VALUES (p_iid, 'FINAL_REPORT', 'Final technical report · ' || p_title, p_by)
  RETURNING document_id INTO v_doc;
  INSERT INTO doc.document_version (institute_id, document_id, version_no, file_name, mime_type, size_bytes, storage_provider, storage_key, av_scan_status, uploaded_by, uploaded_at)
  VALUES (p_iid, v_doc, 1, replace(p_acc, '/', '_') || '.pdf', 'application/pdf', 4404019, 'GENERATED', 'report:' || p_project, 'CLEAN', p_by, p_published)
  RETURNING version_id INTO v_ver;
  UPDATE doc.document SET current_version_id = v_ver WHERE document_id = v_doc;
  INSERT INTO proj.report_publication (project_id, document_id, published_at, title, accession_no, approval_path, is_signed, key_recommendations)
  VALUES (p_project, v_doc, p_published, 'Final technical report', p_acc, 'Approved I/C → HOD → HOI · digitally signed', true, p_reco);
END $$;

CREATE OR REPLACE FUNCTION pg_temp.milestones(p_project bigint, p_rows jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE r jsonb; i int := 0;
BEGIN
  IF EXISTS (SELECT 1 FROM proj.project_milestone WHERE project_id = p_project) THEN RETURN; END IF;
  FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    i := i + 1;
    INSERT INTO proj.project_milestone (project_id, seq, milestone_name, planned_start, planned_end, actual_start, actual_end)
    VALUES (p_project, i, r->>0, (r->>1)::date, (r->>2)::date, NULLIF(r->>3, '')::date, NULLIF(r->>4, '')::date);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.feedback(p_project bigint, p_by bigint, p_rating numeric, p_comments text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM proj.project_feedback WHERE project_id = p_project) THEN RETURN; END IF;
  INSERT INTO proj.project_feedback (project_id, rating, comments, given_by, given_at, usefulness, timeliness, clarity, responsiveness, implementation_status)
  VALUES (p_project, p_rating, p_comments, p_by, now() - interval '30 days', p_rating::int, p_rating::int, p_rating::int, p_rating::int, 'Yes — fully');
END $$;

CREATE OR REPLACE FUNCTION pg_temp.notify(p_iid bigint, p_user bigint, p_type text, p_event text, p_subject text, p_body text,
                                          p_from text, p_entity bigint, p_created timestamptz, p_due timestamptz, p_unread boolean)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM notif.notification WHERE user_id = p_user AND subject = p_subject) THEN
    UPDATE notif.notification SET from_label = p_from WHERE user_id = p_user AND subject = p_subject AND from_label IS NULL;
    RETURN;
  END IF;
  INSERT INTO notif.notification (institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status,
                                  read_at, created_at, notification_type, due_at, from_label)
  VALUES (p_iid, p_user, p_event, 'IN_APP', p_subject, p_body, CASE WHEN p_entity IS NOT NULL THEN 'PROPOSAL' END, p_entity,
          CASE WHEN p_unread THEN 'UNREAD' ELSE 'READ' END, CASE WHEN p_unread THEN NULL ELSE p_created + interval '2 hours' END,
          p_created, p_type, p_due, p_from);
END $$;

CREATE OR REPLACE FUNCTION pg_temp.clarify(p_iid bigint, p_prop bigint, p_to bigint, p_type text, p_question text, p_raised timestamptz, p_due timestamptz)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM pragati.proposal_clarification WHERE proposal_id = p_prop AND question = p_question) THEN RETURN; END IF;
  INSERT INTO pragati.proposal_clarification (institute_id, proposal_id, version_id, raised_by, raised_to, raised_at, question, due_at, status, request_type)
  SELECT p_iid, p_prop, current_version_id, (SELECT user_id FROM core.user_account WHERE cpf_no = '100002'), p_to, p_raised, p_question, p_due, 'OPEN', p_type
  FROM pragati.proposal WHERE proposal_id = p_prop;
END $$;

DO $$
DECLARE
  v_iid bigint; v_wc bigint; v_coord bigint; v_pcc bigint;
  u_anita bigint; u_manoj bigint; u_pradeep bigint; u_kiran bigint; u_meera bigint; u_nitin bigint; u_vikram bigint;
  u_am bigint; u_prev bigint; u_amit bigint;
  p34 bigint; p35 bigint; p22 bigint; p44 bigint; p58 bigint; p17 bigint; p09 bigint; p04 bigint; p36 bigint; p_ret bigint;
  j bigint;
BEGIN
  SELECT institute_id INTO v_iid FROM core.institute WHERE institute_code = 'IPEOT';
  SELECT work_centre_id INTO v_wc FROM master.work_centre WHERE work_centre_code = 'MEH';
  IF v_iid IS NULL OR v_wc IS NULL THEN RETURN; END IF;
  SELECT user_id INTO v_coord FROM core.user_account WHERE cpf_no = '100010';
  SELECT user_id INTO v_pcc FROM core.user_account WHERE cpf_no = '100002';
  SELECT user_id INTO u_anita FROM core.user_account WHERE cpf_no = '100011';
  SELECT user_id INTO u_vikram FROM core.user_account WHERE cpf_no = '100012';
  SELECT user_id INTO u_am FROM core.user_account WHERE cpf_no = '100013';

  UPDATE core.user_account SET designation = 'ED – Asset Manager', org_unit_name = 'Mehsana Asset' WHERE user_id = u_am;
  UPDATE core.user_account SET org_unit_name = 'Chemistry Lab, CTF' WHERE user_id = u_anita;

  u_manoj   := pg_temp.user_by_cpf('100015', 'Manoj Verma', 'DGM (P)', 'Surface Team, GGS-III', v_wc, v_iid);
  u_pradeep := pg_temp.user_by_cpf('100016', 'Pradeep Joshi', 'DGM (P)', 'I/C GGS-IV', v_wc, v_iid);
  u_kiran   := pg_temp.user_by_cpf('100017', 'Kiran Rao', 'GGM (P)', 'Surface Manager', v_wc, v_iid);
  u_meera   := pg_temp.user_by_cpf('100018', 'Meera Iyer', 'CGM (P)', 'Subsurface Manager', v_wc, v_iid);
  u_nitin   := pg_temp.user_by_cpf('100019', 'Nitin Kulkarni', 'SE (P)', 'GGS-II (transferred out)', v_wc, v_iid);
  u_prev    := pg_temp.user_by_cpf('100020', 'Harish Bhatt', 'CE (P)', 'Surface Team', v_wc, v_iid);
  u_amit    := pg_temp.user_by_cpf('100021', 'Amit Trivedi', 'CE (P)', 'Corrosion Section', v_wc, v_iid);

  UPDATE core.user_account SET last_login_at = now() - interval '1 day' WHERE user_id = u_am AND last_login_at IS NULL;
  UPDATE core.user_account SET last_login_at = now() - interval '3 hours' WHERE user_id IN (u_kiran, u_pradeep) AND last_login_at IS NULL;
  UPDATE core.user_account SET last_login_at = now() - interval '14 days' WHERE user_id = u_meera AND last_login_at IS NULL;
  UPDATE core.user_account SET last_login_at = now() - interval '12 days' WHERE user_id = u_anita AND last_login_at IS NULL;
  UPDATE core.user_account SET last_login_at = now() - interval '28 days' WHERE user_id = u_vikram AND last_login_at IS NULL;
  UPDATE core.user_account SET last_login_at = now() - interval '67 days' WHERE user_id = u_nitin AND last_login_at IS NULL;

  UPDATE core.user_role_assignment a SET scope_label = 'Whole work centre', permission_codes = ARRAY['VIEW_REPORTS']
  FROM core.role r WHERE r.role_id = a.role_id AND a.user_id = u_am AND a.scope_label IS NULL;
  UPDATE core.user_role_assignment a SET scope_label = 'Chemistry Lab', permission_codes = ARRAY['SUBMIT_UNSCHEDULED','REPLY_REVIEWS','VIEW_REPORTS']
  FROM core.role r WHERE r.role_id = a.role_id AND r.role_code = 'L3_PROPOSER' AND a.user_id = u_anita AND a.scope_label IS NULL;
  UPDATE core.user_role_assignment a SET scope_label = 'Well Services', permission_codes = ARRAY['VIEW_REPORTS'], valid_to = make_date(extract(year FROM current_date)::int, 12, 31)
  FROM core.role r WHERE r.role_id = a.role_id AND r.role_code = 'WC_VIEWER' AND a.user_id = u_vikram AND a.scope_label IS NULL;

  PERFORM pg_temp.grant_role(u_kiran, 'L3_PROPOSER', v_wc, v_iid, DATE '2025-04-01', NULL, true, 'Surface installations', ARRAY['SUBMIT_UNSCHEDULED','REPLY_REVIEWS','VIEW_REPORTS'], false);
  PERFORM pg_temp.grant_role(u_meera, 'WC_VIEWER', v_wc, v_iid, DATE '2025-04-01', NULL, true, 'Subsurface', ARRAY['VIEW_REPORTS'], false);
  PERFORM pg_temp.grant_role(u_pradeep, 'L3_PROPOSER', v_wc, v_iid, DATE '2025-06-01', NULL, true, 'GGS-IV', ARRAY['SUBMIT_UNSCHEDULED','REPLY_REVIEWS','VIEW_REPORTS'], false);
  PERFORM pg_temp.grant_role(u_manoj, 'L3_PROPOSER', v_wc, v_iid, DATE '2025-06-01', NULL, true, 'GGS-III', ARRAY['SUBMIT_UNSCHEDULED','REPLY_REVIEWS','VIEW_REPORTS'], false);
  PERFORM pg_temp.grant_role(u_nitin, 'L3_PROPOSER', v_wc, v_iid, DATE '2024-07-01', NULL, false, 'GGS-II', ARRAY['SUBMIT_UNSCHEDULED'], true);
  PERFORM pg_temp.grant_role(u_amit, 'WC_VIEWER', v_wc, v_iid, DATE '2025-04-01', NULL, true, 'Corrosion Section', ARRAY['REPLY_REVIEWS','VIEW_REPORTS'], false);
  PERFORM pg_temp.grant_role(u_prev, 'WC_COORDINATOR', v_wc, v_iid, DATE '2021-06-15', DATE '2024-03-31', false, 'Whole work centre', '{}', false);

  -- Proposals ---------------------------------------------------------------
  SELECT proposal_id INTO p36 FROM pragati.proposal WHERE proposal_no = 'IPEOT/UNS/26-27/0036';
  UPDATE pragati.proposal SET project_type_id = t.project_type_id, department_id = t.department_id
  FROM master.project_type t WHERE pragati.proposal.proposal_id = p36 AND t.institute_id = v_iid AND t.type_name = 'Scale Mitigation (SM)';
  UPDATE pragati.proposal SET first_submitted_at = date_trunc('day', now()) + interval '6 hours 10 minutes', last_submitted_at = date_trunc('day', now()) + interval '6 hours 10 minutes'
  WHERE proposal_id = p36 AND first_submitted_at < now() - interval '3 days';

  p35 := pg_temp.mk_prop(v_iid, v_wc, 'IPEOT/UNS/26-27/0035', 'UNSCHEDULED', 'UNSCHEDULED', 'Adequacy check of after coolers / heat exchangers',
    'Heat exchanger adequacy check, GGS-III',
    'Outlet temperature of after coolers at GGS-III rising above design in summer; compressor trips on high discharge temperature.',
    'Adequacy check of 3 after coolers and 2 shell-and-tube exchangers against present and forecast throughput; recommendations for revamp.',
    'Avoid compressor trips and gas flaring during peak season.', 'GGS-III · after coolers AC-1 to AC-3',
    u_manoj, 'SUBMITTED', 'PCC_ROUTE', date_trunc('day', now()) - interval '1 day' + interval '10 hours 35 minutes',
    'Peak summer load expected from April; revamp needs to be planned before that.', v_coord);

  p34 := pg_temp.mk_prop(v_iid, v_wc, 'IPEOT/UNS/26-27/0034', 'UNSCHEDULED', 'SHORT_TERM', 'Failure Analysis / Root Cause Analysis (RCA)',
    'Recurring tubing pitting in gas-lift wells, GGS-IV',
    'Four tubing failures in 3 months in gas-lift wells; pitting near injection depth; production loss.',
    'Failure analysis of 2 tubing samples, water and gas analysis, root cause and immediate mitigation.',
    'Avoid further tubing failures and workover cost.', 'GGS-IV · 2⅞" N-80 tubing',
    u_pradeep, 'APPROVED', 'APPROVED', now() - interval '18 days',
    'Failures are recurring and affect production now; corrective action is needed before the next workover campaign.', v_coord);

  p22 := pg_temp.mk_prop(v_iid, v_wc, 'IPEOT/UNS/26-27/0022', 'UNSCHEDULED', 'UNSCHEDULED', 'Adequacy check of flare system',
    'Flare system adequacy check, GGS-II',
    'Additional wells hooked up to GGS-II; flare header back-pressure during upsets not verified.',
    'Flare network hydraulics, radiation and dispersion checks; recommendations for knock-out drum and tip.',
    'Safe relief capacity for the expanded station.', 'GGS-II · flare header and KOD',
    v_coord, 'APPROVED', 'APPROVED', now() - interval '95 days', 'Station expansion commissioned this quarter.', v_coord);

  p44 := pg_temp.mk_prop(v_iid, v_wc, 'IPEOT/AWP/26-27/0044', 'SCHEDULED', 'SCHEDULED', 'Crude characterization and PPD dose optimization',
    'Crude characterisation and PPD dose',
    'Gelling in trunk lines during winter; pour point depressant dose not optimised for blended crude.',
    'Crude characterisation of GGS-I and GGS-II streams, PPD screening and dose optimisation.',
    'Lower chemical cost and fewer line blockages in winter.', 'GGS-I and GGS-II crude streams',
    v_coord, 'APPROVED', 'APPROVED', now() - interval '240 days', NULL, v_coord);

  p58 := pg_temp.mk_prop(v_iid, v_wc, 'IPEOT/AWP/26-27/0058', 'SCHEDULED', 'SCHEDULED', 'Corrosivity Assessment (CA)',
    'Corrosion inhibitor efficiency, MOL trunk line',
    'Repeated internal corrosion on MOL segments despite continuous inhibitor dosing; inhibitor performance at current water cut not verified.',
    'Inhibitor efficiency tests on field fluids, corrosivity modelling of 4 segments, dosage optimisation; deliverable — report with dosage and monitoring plan.',
    'Reduced leak frequency and optimised chemical cost.', 'MOL, CTF Mehsana · 12" CS line, 18 km',
    v_coord, 'APPROVED', 'APPROVED', TIMESTAMPTZ '2025-11-08 10:00+05:30', NULL, v_coord);

  p17 := pg_temp.mk_prop(v_iid, v_wc, 'IPEOT/UNS/26-27/0017', 'UNSCHEDULED', 'SHORT_TERM', 'Electrical Submersible Pump (ESP) design & optimization',
    'ESP cable failure, Santhal field',
    'Three ESP cable failures in Santhal wells within 60 days of installation.',
    'Failure analysis of cable samples and review of installation practice.',
    'Longer ESP run life.', 'Santhal GGS · ESP wells',
    v_coord, 'APPROVED', 'APPROVED', TIMESTAMPTZ '2026-07-20 11:00+05:30', 'Production loss from repeated ESP pulls.', v_coord);

  p09 := pg_temp.mk_prop(v_iid, v_wc, 'IPEOT/UNS/26-27/0009', 'UNSCHEDULED', 'UNSCHEDULED', 'Failure Analysis / Root Cause Analysis (RCA)',
    'Heater-treater tube leak',
    'Fire tube of heater-treater HT-2 at CTF leaked twice this year.',
    'Failure analysis of the leaked tube section and operating data review.',
    'Avoid unplanned shutdown of the treater.', 'CTF · heater-treater HT-2',
    u_anita, 'RETURNED', 'IC_REVIEW', now() - interval '40 days', 'Second leak in six months.', v_coord);

  p04 := pg_temp.mk_prop(v_iid, v_wc, 'IPEOT/UNS/26-27/0004', 'UNSCHEDULED', 'UNSCHEDULED', 'Suitable work over brine',
    'Workover brine compatibility',
    'Formation damage suspected after workover with field brine.',
    'Brine compatibility tests with formation water and core.',
    'Lower skin after workover.', 'North Kadi wells',
    v_coord, 'REJECTED', NULL, now() - interval '180 days', NULL, v_coord);
  UPDATE pragati.proposal SET final_outcome_remarks = 'Covered by an ongoing institute-level study; not taken up separately.', decided_at = now() - interval '160 days'
  WHERE proposal_id = p04 AND final_outcome_remarks IS NULL;

  SELECT proposal_id INTO p_ret FROM pragati.proposal WHERE proposal_no = 'IPEOT/AWP/26-27/0004';

  -- Projects in execution and completed --------------------------------------
  j := pg_temp.mk_project(v_iid, v_wc, NULL, 'Recurring tubing pitting in gas-lift wells, GGS-IV', 'GGS-IV · 2⅞" N-80 tubing',
    'Failure Analysis / Root Cause Analysis (RCA)', 'SHORT_TERM', NULL, 'ONGOING', p34, 'Dr. S. Nair', 'Scale Mgmt. & Composite', 'I.IPEOT.26.0034',
    'Execution · samples received', current_date - 17, current_date + 10, current_date + 10);
  PERFORM pg_temp.milestones(j, jsonb_build_array(
    jsonb_build_array('Sample receipt (LIMS)', current_date - 17, current_date - 15, current_date - 17, current_date - 14),
    jsonb_build_array('Visual, SEM-EDS & metallography', current_date - 15, current_date - 8, current_date - 14, current_date - 8),
    jsonb_build_array('Water & gas analysis', current_date - 13, current_date - 8, current_date - 12, current_date - 7),
    jsonb_build_array('Root cause & mitigation', current_date - 8, current_date + 3, current_date - 7, ''),
    jsonb_build_array('Report approval (I/C → HOD)', current_date + 3, current_date + 10, '', '')));

  j := pg_temp.mk_project(v_iid, v_wc, NULL, 'Flare system adequacy check, GGS-II', 'GGS-II · flare header and KOD',
    'Adequacy check of flare system', 'UNSCHEDULED', NULL, 'ONGOING', p22, 'Dr. R. Menon', 'Process', 'I.IPEOT.26.0022',
    'Execution · 60%', current_date - 80, current_date + 40, current_date + 40);
  PERFORM pg_temp.milestones(j, jsonb_build_array(
    jsonb_build_array('Kick-off & data collection', current_date - 80, current_date - 60, current_date - 80, current_date - 58),
    jsonb_build_array('Site visit', current_date - 58, current_date - 50, current_date - 55, current_date - 50),
    jsonb_build_array('Network hydraulics & radiation', current_date - 50, current_date - 10, current_date - 48, ''),
    jsonb_build_array('Draft report', current_date - 5, current_date + 20, '', ''),
    jsonb_build_array('Report approval (I/C → HOD → HOI)', current_date + 20, current_date + 40, '', '')));

  j := pg_temp.mk_project(v_iid, v_wc, NULL, 'Crude characterisation and PPD dose', 'GGS-I and GGS-II crude streams',
    'Crude characterization and PPD dose optimization', 'SCHEDULED', NULL, 'ONGOING', p44, 'Dr. P. Kulkarni', 'Process Lab', 'I.IPEOT.26.0044',
    'Data requested from WC', current_date - 120, current_date + 60, current_date + 60);
  PERFORM pg_temp.milestones(j, jsonb_build_array(
    jsonb_build_array('Kick-off & data collection', current_date - 120, current_date - 90, current_date - 118, current_date - 85),
    jsonb_build_array('Sample collection', current_date - 90, current_date - 4, current_date - 80, ''),
    jsonb_build_array('Laboratory testing', current_date - 30, current_date + 30, '', ''),
    jsonb_build_array('Draft report', current_date + 30, current_date + 50, '', ''),
    jsonb_build_array('Report approval (I/C → HOD → HOI)', current_date + 50, current_date + 60, '', '')));

  j := pg_temp.mk_project(v_iid, v_wc, 'IPEOT/ACC/2026/0418', 'Corrosion inhibitor efficiency, MOL trunk line', 'MOL, CTF Mehsana',
    'Corrosivity Assessment (CA)', 'SCHEDULED', DATE '2026-11-25', 'COMPLETED', p58, 'Dr. A. Rao', 'Corrosion Management', 'I.IPEOT.26.0058',
    'Report published · feedback due', DATE '2026-04-01', DATE '2026-11-30', DATE '2026-11-30');
  PERFORM pg_temp.milestones(j, jsonb_build_array(
    jsonb_build_array('Kick-off & data collection', '2026-04-01', '2026-05-15', '2026-04-01', '2026-05-24'),
    jsonb_build_array('Site visit & sample collection', '2026-05-01', '2026-05-31', '2026-05-06', '2026-06-05'),
    jsonb_build_array('Laboratory testing', '2026-06-01', '2026-08-31', '2026-06-06', '2026-09-06'),
    jsonb_build_array('Analysis & modelling', '2026-08-01', '2026-09-15', '2026-09-01', '2026-10-10'),
    jsonb_build_array('Draft report', '2026-09-15', '2026-10-15', '2026-10-06', '2026-10-31'),
    jsonb_build_array('Report approval (I/C → HOD → HOI)', '2026-10-15', '2026-11-15', '2026-11-01', '2026-11-24'),
    jsonb_build_array('Publication & closure', '2026-11-15', '2026-11-30', '2026-11-24', '2026-11-25')));
  PERFORM pg_temp.mk_report(v_iid, j, 'IPEOT/ACC/2026/0418', 'Corrosion inhibitor efficiency, MOL trunk line', TIMESTAMPTZ '2026-11-25 15:00+05:30',
    '1. Replace current inhibitor on 3 lines with the qualified alternative; 2. Raise dosage on high water-cut segments; 3. Quarterly coupon and ER probe monitoring.', v_pcc);

  j := pg_temp.mk_project(v_iid, v_wc, 'IPEOT/ACC/2026/0371', 'ESP cable failure, Santhal field', 'Santhal GGS',
    'Electrical Submersible Pump (ESP) design & optimization', 'SHORT_TERM', DATE '2026-09-12', 'COMPLETED', p17, 'Dr. V. Shetty', 'Artificial Lift', 'I.IPEOT.26.0017',
    'Report published', DATE '2026-07-25', DATE '2026-09-10', DATE '2026-09-10');
  PERFORM pg_temp.mk_report(v_iid, j, 'IPEOT/ACC/2026/0371', 'ESP cable failure, Santhal field', TIMESTAMPTZ '2026-09-12 12:00+05:30',
    '1. Use lead-sheathed cable in high-H₂S wells; 2. Revise banding practice; 3. Insulation resistance check before each run.', v_pcc);
  PERFORM pg_temp.feedback(j, v_coord, 4, 'Recommendations adopted in the next ESP campaign.');

  j := pg_temp.mk_project(v_iid, v_wc, 'IPEOT/ACC/2026/0302', 'Gas compositional analysis up to C12', 'GGS-III',
    'Gas compositional analysis up to C12 of natural gas sample', 'UNSCHEDULED', DATE '2026-06-30', 'COMPLETED', NULL, 'Dr. M. Pillai', 'Process Lab', 'I.IPEOT.26.0302',
    'Report published', DATE '2026-05-10', DATE '2026-06-30', DATE '2026-06-30');
  PERFORM pg_temp.mk_report(v_iid, j, 'IPEOT/ACC/2026/0302', 'Gas compositional analysis up to C12', TIMESTAMPTZ '2026-06-30 12:00+05:30',
    'Composition and dew point data for the GGS-III export gas; use updated data in the DPD design.', v_pcc);
  PERFORM pg_temp.feedback(j, v_coord, 5, 'Data used directly in the DPD design basis.');

  j := pg_temp.mk_project(v_iid, v_wc, 'IPEOT/ACC/2025/0177', 'Corrosivity assessment, GGS-II trunk lines', 'GGS-II',
    'Corrosivity Assessment (CA)', 'SCHEDULED', DATE '2025-12-18', 'COMPLETED', NULL, 'Dr. A. Rao', 'Corrosion Management', 'I.IPEOT.25.0177',
    'Report published', DATE '2025-05-01', DATE '2025-12-15', DATE '2025-12-15');
  UPDATE proj.project SET completed_on = DATE '2025-12-18' WHERE project_id = j;
  PERFORM pg_temp.mk_report(v_iid, j, 'IPEOT/ACC/2025/0177', 'Corrosivity assessment, GGS-II trunk lines', TIMESTAMPTZ '2025-12-18 12:00+05:30',
    'Line-wise risk ranking with inhibitor dosage per segment; replace two 8" segments within 2 years.', v_pcc);
  PERFORM pg_temp.feedback(j, v_coord, 4, 'Useful risk ranking.');

  j := pg_temp.mk_project(v_iid, v_wc, 'IPEOT/ACC/2025/0140', 'Sand control for unconsolidated producers', 'Becharaji field',
    'Sand control', 'SCHEDULED', DATE '2025-10-02', 'COMPLETED', NULL, 'Dr. K. Bose', 'Production', 'I.IPEOT.25.0140',
    'Report published', DATE '2025-04-15', DATE '2025-09-30', DATE '2025-09-30');
  PERFORM pg_temp.mk_report(v_iid, j, 'IPEOT/ACC/2025/0140', 'Sand control for unconsolidated producers', TIMESTAMPTZ '2025-10-02 12:00+05:30',
    'Resin consolidation for 6 wells; gravel pack for 2 high-rate producers.', v_pcc);

  j := pg_temp.mk_project(v_iid, v_wc, 'IPEOT/ACC/2025/0098', 'HAZOP study, GGS-I revamp', 'GGS-I',
    'HAZOP study – Onshore & Offshore', 'UNSCHEDULED', DATE '2025-07-21', 'COMPLETED', NULL, 'Dr. N. Gupta', 'RRE', 'I.IPEOT.25.0098',
    'Report published', DATE '2025-06-01', DATE '2025-07-20', DATE '2025-07-20');
  PERFORM pg_temp.mk_report(v_iid, j, 'IPEOT/ACC/2025/0098', 'HAZOP study, GGS-I revamp', TIMESTAMPTZ '2025-07-21 12:00+05:30',
    '42 recommendations; 6 high-priority items before commissioning.', v_pcc);
  PERFORM pg_temp.feedback(j, v_coord, 5, 'Thorough study.');

  j := pg_temp.mk_project(v_iid, v_wc, 'IPEOT/ACC/2024/0218', 'CO₂ pitting of N-80 tubing in gas-lift wells', 'Kalol field',
    'Failure Analysis / Root Cause Analysis (RCA)', 'UNSCHEDULED', DATE '2024-11-14', 'COMPLETED', NULL, 'Dr. S. Nair', 'Scale Mgmt. & Composite', 'I.IPEOT.24.0218',
    'Report published', DATE '2024-09-15', DATE '2024-11-10', DATE '2024-11-10');
  PERFORM pg_temp.mk_report(v_iid, j, 'IPEOT/ACC/2024/0218', 'CO₂ pitting of N-80 tubing in gas-lift wells', TIMESTAMPTZ '2024-11-14 12:00+05:30',
    'Switch to 13Cr tubing in high-CO₂ wells; batch inhibition for the rest.', v_pcc);
  PERFORM pg_temp.feedback(j, v_coord, 4, 'Adopted for Kalol wells.');

  j := pg_temp.mk_project(v_iid, v_wc, 'IPEOT/ACC/2024/0162', 'Artificial lift mode selection, marginal wells', 'North Kadi',
    'Artificial Lift Mode Selection (LMS)', 'SCHEDULED', DATE '2024-08-27', 'COMPLETED', NULL, 'Dr. V. Shetty', 'Artificial Lift', 'I.IPEOT.24.0162',
    'Report published', DATE '2024-04-15', DATE '2024-08-25', DATE '2024-08-25');
  PERFORM pg_temp.mk_report(v_iid, j, 'IPEOT/ACC/2024/0162', 'Artificial lift mode selection, marginal wells', TIMESTAMPTZ '2024-08-27 12:00+05:30',
    'SRP for 18 wells, PCP for 5 viscous wells, intermittent gas lift for the rest.', v_pcc);

  -- Earlier completed projects that predate the report store get a report too.
  FOR j IN SELECT project_id FROM proj.project p WHERE p.work_centre_id = v_wc AND p.status = 'COMPLETED'
           AND NOT EXISTS (SELECT 1 FROM proj.report_publication r WHERE r.project_id = p.project_id) LOOP
    PERFORM pg_temp.mk_report(v_iid, j, (SELECT accession_no FROM proj.project WHERE project_id = j),
                              (SELECT title FROM proj.project WHERE project_id = j),
                              (SELECT completed_on FROM proj.project WHERE project_id = j)::timestamptz, NULL, v_pcc);
  END LOOP;
  UPDATE proj.project SET installation_text = 'MEH producers', ci_section = 'Corrosion Management', chief_investigator_name = 'Dr. A. Rao'
  WHERE accession_no = 'IPEOT/ACC/2024/0091' AND installation_text IS NULL;
  UPDATE proj.project SET installation_text = 'CTF injection water', ci_section = 'Scale Mgmt. & Composite', chief_investigator_name = 'Dr. S. Nair'
  WHERE accession_no = 'IPEOT/ACC/2023/0210' AND installation_text IS NULL;

  -- IPEOT reviews and follow-ups on work centre proposals ----------------------
  IF p_ret IS NOT NULL THEN
    PERFORM pg_temp.clarify(v_iid, p_ret, v_coord, 'MODIFY_SCOPE',
      'Please add the latest intelligent pigging / UT thickness data for the trunk lines and confirm the operating pressure and temperature range. Limit the scope to lines with water cut above 60%. The proposal will be reviewed again on resubmission.',
      now() - interval '6 hours', now() + interval '3 days');
  END IF;
  PERFORM pg_temp.clarify(v_iid, p44, v_coord, 'SAMPLE',
    'Please send 2 × 5 L crude samples from GGS-I with sampling date, temperature and pour point record. Sample IDs will be generated by IPEOT LIMS on receipt.',
    now() - interval '1 day', now() - interval '3 days' + interval '7 days');
  PERFORM pg_temp.clarify(v_iid, p09, v_coord, 'DATA',
    'Please attach the failure history and operating data for the last 2 years.',
    now() - interval '17 days', now() + interval '2 days');

  -- Notifications for the coordinator --------------------------------------------
  PERFORM pg_temp.notify(v_iid, v_coord, 'Asset submission', 'ASSET_SUBMISSION', 'New unscheduled submission',
    'IPEOT/UNS/26-27/0036 submitted by Anita Shah (Chemistry Lab).', 'PRAGATI (system)', p36, now() - interval '2 hours', NULL, true);
  PERFORM pg_temp.notify(v_iid, v_coord, 'Asset submission', 'ASSET_SUBMISSION', 'New unscheduled proposal: Heat exchanger adequacy check, GGS-III',
    'Manoj Verma, DGM (P), Surface Team, GGS-III, submitted “Heat exchanger adequacy check, GGS-III” (Dept-II · Adequacy check of after coolers / heat exchangers) directly to IPEOT using the unscheduled-submission access you granted. It is now listed on your dashboard. IPEOT will decide its final category after review.',
    'PRAGATI (system)', p35, date_trunc('day', now()) - interval '1 day' + interval '10 hours 35 minutes', NULL, true);
  IF p_ret IS NOT NULL THEN
    PERFORM pg_temp.notify(v_iid, v_coord, 'Review', 'WC_ACTION_DUE', 'Modification of scope requested',
      'Please add the latest intelligent pigging / UT thickness data for the trunk lines and confirm the operating pressure and temperature range. Limit the scope to lines with water cut above 60%. The proposal will be reviewed again on resubmission.',
      'I/C Corrosion Management, Dept-III', p_ret, now() - interval '6 hours', now() + interval '3 days', true);
  END IF;
  PERFORM pg_temp.notify(v_iid, v_coord, 'Follow-up', 'WC_ACTION_DUE', 'Crude samples needed for PPD dose optimisation',
    'Please send 2 × 5 L crude samples from GGS-I with sampling date, temperature and pour point record. Sample IDs will be generated by IPEOT LIMS on receipt.',
    'Chief Investigator, Dept-II', p44, now() - interval '1 day', now() + interval '4 days', true);
  PERFORM pg_temp.notify(v_iid, v_coord, 'Reminder', 'AWP_REMINDER', 'AWP 2027-28 window closes soon — drafts not submitted',
    'Proposals of Mehsana Asset are saved as draft. Please complete and submit before the AWP 2027-28 window closes.',
    'IPEOT PCC (AWP Cell)', NULL, now() - interval '5 days', TIMESTAMPTZ '2026-12-15 17:30+05:30', true);
  PERFORM pg_temp.notify(v_iid, v_coord, 'Review', 'WC_ACTION_DUE', 'Clarification on heater-treater failure history',
    'Please attach the failure history and operating data for the last 2 years.',
    'I/C Scale Mgmt. & Composite, Dept-III', p09, now() - interval '17 days', now() + interval '2 days', false);
  PERFORM pg_temp.notify(v_iid, v_coord, 'Update', 'REPORT_PUBLISHED', 'Final report published — feedback requested',
    'The final report (accession IPEOT/ACC/2026/0418) is available in Project History. Please rate the report and share your comments.',
    'IPEOT PCC', p58, TIMESTAMPTZ '2026-11-25 15:30+05:30', NULL, false);
  PERFORM pg_temp.notify(v_iid, v_coord, 'Follow-up', 'SITE_VISIT', 'Site visit scheduled, GGS-II flare system',
    'IPEOT team will visit GGS-II. Please arrange a gate pass and the flare system P&IDs.',
    'Chief Investigator, Dept-II', p22, now() - interval '19 days', now() + interval '5 days', false);

  UPDATE notif.notification SET from_label = 'IPEOT PCC (AWP Cell)' WHERE user_id = v_coord AND from_label IS NULL AND notification_type = 'Update';
  UPDATE notif.notification SET from_label = 'I/C Corrosion Management, Dept-III' WHERE user_id = v_coord AND from_label IS NULL AND notification_type = 'Review';
END $$;

COMMIT;

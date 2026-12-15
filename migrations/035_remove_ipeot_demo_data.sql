-- Remove IPEOT demo and phase-0 smoke rows so the real master data can be loaded.
-- Digital & Technology (institute DNT) is not read or written here.
-- The removed demo rows are not restored by the down script.

BEGIN;

DO $guard$
DECLARE
  v_dnt_proposals int;
  v_dnt_members int;
  v_dnt_meetings int;
  v_ipeot bigint;
BEGIN
  SELECT count(*) INTO v_dnt_proposals
  FROM pragati.proposal p
  JOIN core.institute i ON i.institute_id = p.institute_id
  WHERE i.institute_code = 'DNT';
  SELECT count(*) INTO v_dnt_members
  FROM core.user_institute_membership m
  JOIN core.institute i ON i.institute_id = m.institute_id
  WHERE i.institute_code = 'DNT';
  SELECT count(*) INTO v_dnt_meetings
  FROM pragati.tac_meeting m
  JOIN core.institute i ON i.institute_id = m.institute_id
  WHERE i.institute_code = 'DNT';

  SELECT institute_id INTO v_ipeot FROM core.institute WHERE institute_code = 'IPEOT';

  IF EXISTS (
    SELECT 1
    FROM pragati.awp_cycle c
    WHERE c.institute_id = v_ipeot
      AND c.cycle_code IN ('AWP-2024-25', 'AWP-2025-26', 'AWP-2026-27')
  ) THEN
    RAISE EXCEPTION '035 removes the IPEOT demo rows only; the real AWP cycles are already loaded';
  END IF;

  CREATE TEMP TABLE demo_user ON COMMIT DROP AS
  SELECT u.user_id
  FROM core.user_account u
  WHERE u.cpf_no ~ '^1000(0[0-9]|1[0-9]|2[0-1])$'
     OR u.full_name = 'Phase 0 Smoke';

  IF EXISTS (
    SELECT 1
    FROM demo_user d
    JOIN core.user_institute_membership m ON m.user_id = d.user_id
    JOIN core.institute i ON i.institute_id = m.institute_id
    WHERE i.institute_code = 'DNT'
  ) THEN
    RAISE EXCEPTION 'refusing to remove a demo user who also belongs to DNT';
  END IF;

  CREATE TEMP TABLE ipeot_proposal ON COMMIT DROP AS
  SELECT proposal_id FROM pragati.proposal WHERE institute_id = v_ipeot;

  CREATE TEMP TABLE ipeot_project ON COMMIT DROP AS
  SELECT project_id FROM proj.project WHERE institute_id = v_ipeot;

  DELETE FROM proj.project_feedback f
  WHERE f.project_id IN (SELECT project_id FROM ipeot_project);
  DELETE FROM proj.project_milestone m
  WHERE m.project_id IN (SELECT project_id FROM ipeot_project);
  DELETE FROM proj.report_publication r
  WHERE r.project_id IN (SELECT project_id FROM ipeot_project);

  DELETE FROM pragati.awp_item i
  WHERE i.institute_id = v_ipeot
     OR i.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);

  DELETE FROM pragati.tac_decision d
  USING pragati.tac_agenda_item a
  WHERE d.agenda_item_id = a.agenda_item_id
    AND a.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM pragati.tac_agenda_item a
  WHERE a.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);

  DELETE FROM pragati.proposal_section_snapshot s
  WHERE s.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM pragati.proposal_section s
  WHERE s.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM pragati.proposal_submission s
  WHERE s.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM pragati.proposal_officer o
  WHERE o.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM pragati.proposal_clarification c
  WHERE c.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM pragati.proposal_schedule s
  WHERE s.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM pragati.proposal_team_member t
  WHERE t.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM pragati.submission_import_row r
  WHERE r.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);

  UPDATE pragati.proposal
  SET current_version_id = NULL, follow_up_of_proposal_id = NULL
  WHERE institute_id = v_ipeot;
  DELETE FROM pragati.proposal_version v
  WHERE v.proposal_id IN (SELECT proposal_id FROM ipeot_proposal);
  DELETE FROM proj.project p
  WHERE p.institute_id = v_ipeot;
  DELETE FROM pragati.proposal p
  WHERE p.institute_id = v_ipeot;

  DELETE FROM pragati.awp_publication pub
  USING pragati.awp_consolidation a
  WHERE pub.awp_id = a.awp_id AND a.institute_id = v_ipeot;
  DELETE FROM pragati.awp_consolidation WHERE institute_id = v_ipeot;
  DELETE FROM pragati.awp_submission WHERE institute_id = v_ipeot;
  DELETE FROM pragati.awp_cycle_work_centre WHERE institute_id = v_ipeot;
  DELETE FROM pragati.awp_cycle_window WHERE institute_id = v_ipeot;
  DELETE FROM pragati.awp_cycle WHERE institute_id = v_ipeot;

  DELETE FROM notif.notification_action a
  WHERE a.assigned_to_user_id IN (SELECT user_id FROM demo_user)
     OR a.performed_by IN (SELECT user_id FROM demo_user);
  DELETE FROM notif.notification n
  WHERE n.user_id IN (SELECT user_id FROM demo_user);
  DELETE FROM notif.user_preference p
  WHERE p.user_id IN (SELECT user_id FROM demo_user);

  UPDATE wf.workflow_task SET assigned_user_id = NULL
  WHERE assigned_user_id IN (SELECT user_id FROM demo_user);

  DELETE FROM core.coordinator_handover h
  WHERE h.institute_id = v_ipeot
    AND (h.reason ILIKE '%smoke%' OR h.outgoing_user_id IN (SELECT user_id FROM demo_user));

  DELETE FROM core.access_request r
  WHERE r.user_id IN (SELECT user_id FROM demo_user)
     OR r.requested_by IN (SELECT user_id FROM demo_user)
     OR r.decided_by IN (SELECT user_id FROM demo_user);
  DELETE FROM core.assignment_permission_override o
  WHERE o.granted_by IN (SELECT user_id FROM demo_user);

  UPDATE core.user_role_assignment
  SET granted_by_user_id = NULL
  WHERE granted_by_user_id IN (SELECT user_id FROM demo_user);
  UPDATE core.user_role_assignment
  SET revoked_by = NULL
  WHERE revoked_by IN (SELECT user_id FROM demo_user);
  DELETE FROM core.user_role_assignment a
  WHERE a.user_id IN (SELECT user_id FROM demo_user);
  DELETE FROM core.user_institute_membership m
  WHERE m.user_id IN (SELECT user_id FROM demo_user);
  DELETE FROM core.user_account u
  WHERE u.user_id IN (SELECT user_id FROM demo_user);

  DELETE FROM master.installation n
  WHERE (
      n.work_centre_id IN (
        SELECT w.work_centre_id FROM master.work_centre w
        WHERE w.work_centre_code LIKE 'SMK%' OR w.work_centre_name ILIKE 'Phase 0 smoke%'
      )
      OR n.installation_code IN ('GGS-III', 'GGS-IV', 'CTF')
    )
    AND NOT EXISTS (
      SELECT 1 FROM pragati.proposal p WHERE p.installation_id = n.installation_id
    );
  DELETE FROM master.work_centre w
  WHERE (w.work_centre_code LIKE 'SMK%' OR w.work_centre_name ILIKE 'Phase 0 smoke%' OR w.work_centre_code = 'IPS')
    AND NOT EXISTS (SELECT 1 FROM core.user_account u WHERE u.work_centre_id = w.work_centre_id)
    AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.work_centre_id = w.work_centre_id)
    AND NOT EXISTS (SELECT 1 FROM proj.project p WHERE p.work_centre_id = w.work_centre_id)
    AND NOT EXISTS (SELECT 1 FROM core.coordinator_handover h WHERE h.work_centre_id = w.work_centre_id);

  DELETE FROM wf.workflow_event_log e
  USING wf.workflow_instance w
  WHERE e.institute_id = w.institute_id
    AND e.instance_id = w.instance_id
    AND w.institute_id = v_ipeot
    AND w.entity_type IN ('HANDOVER', 'PROPOSAL')
    AND NOT EXISTS (
      SELECT 1 FROM pragati.proposal p
      WHERE p.institute_id = w.institute_id AND p.workflow_instance_id = w.instance_id
    );
  UPDATE wf.workflow_instance w
  SET parent_instance_id = NULL
  WHERE w.institute_id = v_ipeot
    AND w.entity_type IN ('HANDOVER', 'PROPOSAL')
    AND NOT EXISTS (
      SELECT 1 FROM pragati.proposal p
      WHERE p.institute_id = w.institute_id AND p.workflow_instance_id = w.instance_id
    );
  DELETE FROM wf.workflow_instance w
  WHERE w.institute_id = v_ipeot
    AND w.entity_type IN ('HANDOVER', 'PROPOSAL')
    AND NOT EXISTS (
      SELECT 1 FROM pragati.proposal p
      WHERE p.institute_id = w.institute_id AND p.workflow_instance_id = w.instance_id
    );

  UPDATE core.number_series
  SET last_value = 0
  WHERE institute_id = v_ipeot;

  IF (SELECT count(*) FROM pragati.proposal p JOIN core.institute i ON i.institute_id = p.institute_id WHERE i.institute_code = 'DNT')
     IS DISTINCT FROM v_dnt_proposals
     OR (SELECT count(*) FROM core.user_institute_membership m JOIN core.institute i ON i.institute_id = m.institute_id WHERE i.institute_code = 'DNT')
     IS DISTINCT FROM v_dnt_members
     OR (SELECT count(*) FROM pragati.tac_meeting m JOIN core.institute i ON i.institute_id = m.institute_id WHERE i.institute_code = 'DNT')
     IS DISTINCT FROM v_dnt_meetings
  THEN
    RAISE EXCEPTION 'DNT rows changed while removing IPEOT demo data';
  END IF;
END
$guard$;

COMMIT;

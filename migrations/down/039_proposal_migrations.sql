-- Reverse 039. Apply after down/040.
-- Removes the numbered IPEOT packs loaded from the slide decks (proposal_no is set).
-- Book lines and TAC lines have no proposal number and stay for their own down scripts.
-- DNT proposals are not numbered in this file and are not deleted.

BEGIN;

DO $down$
DECLARE
  v_ipeot bigint;
  v_dnt int;
BEGIN
  SELECT institute_id INTO v_ipeot FROM core.institute WHERE institute_code = 'IPEOT';
  SELECT count(*) INTO v_dnt
  FROM pragati.proposal p
  JOIN core.institute i ON i.institute_id = p.institute_id
  WHERE i.institute_code = 'DNT';

  CREATE TEMP TABLE gone ON COMMIT DROP AS
  SELECT p.proposal_id
  FROM pragati.proposal p
  WHERE p.institute_id = v_ipeot
    AND p.proposal_no IS NOT NULL;

  DELETE FROM proj.project_feedback f
  USING proj.project j
  WHERE f.project_id = j.project_id AND j.proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM proj.project_milestone m
  USING proj.project j
  WHERE m.project_id = j.project_id AND j.proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM proj.report_publication r
  USING proj.project j
  WHERE r.project_id = j.project_id AND j.proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM proj.project j
  WHERE j.proposal_id IN (SELECT proposal_id FROM gone);

  DELETE FROM pragati.awp_item i WHERE i.proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.tac_decision d
  USING pragati.tac_agenda_item a
  WHERE d.agenda_item_id = a.agenda_item_id
    AND a.proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.tac_agenda_item a
  WHERE a.proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.submission_import_row r
  WHERE r.proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.plan_milestone m
  USING pragati.initiative_plan p
  WHERE m.plan_id = p.plan_id AND p.proposal_id IN (SELECT proposal_id FROM gone);
  UPDATE pragati.initiative_plan
  SET change_request_id = NULL, superseded_by_plan_id = NULL
  WHERE proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.schedule_change_request
  WHERE proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.initiative_plan WHERE proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.initiative_review WHERE proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.initiative_workstream WHERE proposal_id IN (SELECT proposal_id FROM gone);

  UPDATE pragati.proposal SET follow_up_of_proposal_id = NULL
  WHERE follow_up_of_proposal_id IN (SELECT proposal_id FROM gone);
  UPDATE pragati.proposal SET current_version_id = NULL
  WHERE proposal_id IN (SELECT proposal_id FROM gone);
  DELETE FROM pragati.proposal WHERE proposal_id IN (SELECT proposal_id FROM gone);

  DELETE FROM pragati.awp_submission WHERE institute_id = v_ipeot;

  DELETE FROM pragati.awp_cycle c
  WHERE c.institute_id = v_ipeot
    AND c.cycle_code = 'AWP-2026-27'
    AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.cycle_id = c.cycle_id)
    AND NOT EXISTS (SELECT 1 FROM pragati.tac_meeting m WHERE m.cycle_id = c.cycle_id)
    AND NOT EXISTS (SELECT 1 FROM pragati.awp_consolidation a WHERE a.cycle_id = c.cycle_id);

  IF (SELECT count(*) FROM pragati.proposal p JOIN core.institute i ON i.institute_id = p.institute_id WHERE i.institute_code = 'DNT')
     IS DISTINCT FROM v_dnt THEN
    RAISE EXCEPTION '039 down changed the DNT proposal count';
  END IF;
END
$down$;

COMMIT;

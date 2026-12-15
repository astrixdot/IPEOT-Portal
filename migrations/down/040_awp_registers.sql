-- Reverse 040. Apply after down/042 and before down/039.
-- Removes the workbook lines (no proposal number, source file is an AWP workbook)
-- and the IPEOT study records those lines created. Numbered slide-deck proposals stay.
-- Closed cycles AWP-2024-25 and AWP-2025-26 go once nothing still points at them.
-- DNT proposals and DNT projects are not in this institute.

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
  JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
  WHERE p.institute_id = v_ipeot
    AND p.proposal_no IS NULL
    AND v.custom_data->>'source_file' IN (
      'AWP 2024-25.xlsx', 'AWP 2025-26.xlsx', 'AWP 2026-27.xlsb.xlsx'
    );

  DELETE FROM proj.project_feedback f
  USING proj.project j
  WHERE f.project_id = j.project_id
    AND j.institute_id = v_ipeot;
  DELETE FROM proj.project_milestone m
  USING proj.project j
  WHERE m.project_id = j.project_id
    AND j.institute_id = v_ipeot;
  DELETE FROM proj.report_publication r
  USING proj.project j
  WHERE r.project_id = j.project_id
    AND j.institute_id = v_ipeot;
  DELETE FROM proj.project j
  WHERE j.institute_id = v_ipeot;

  DELETE FROM pragati.awp_publication pub
  USING pragati.awp_consolidation a
  WHERE pub.awp_id = a.awp_id
    AND a.institute_id = v_ipeot
    AND a.remarks IN ('AWP 2024-25.xlsx', 'AWP 2025-26.xlsx', 'AWP 2026-27.xlsb.xlsx');
  DELETE FROM pragati.awp_item i
  USING pragati.awp_consolidation a
  WHERE i.awp_id = a.awp_id
    AND a.institute_id = v_ipeot
    AND a.remarks IN ('AWP 2024-25.xlsx', 'AWP 2025-26.xlsx', 'AWP 2026-27.xlsb.xlsx');
  DELETE FROM pragati.awp_consolidation a
  WHERE a.institute_id = v_ipeot
    AND a.remarks IN ('AWP 2024-25.xlsx', 'AWP 2025-26.xlsx', 'AWP 2026-27.xlsb.xlsx');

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

  DELETE FROM pragati.awp_cycle c
  WHERE c.institute_id = v_ipeot
    AND c.cycle_code IN ('AWP-2024-25', 'AWP-2025-26')
    AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.cycle_id = c.cycle_id)
    AND NOT EXISTS (SELECT 1 FROM pragati.tac_meeting m WHERE m.cycle_id = c.cycle_id)
    AND NOT EXISTS (SELECT 1 FROM pragati.awp_consolidation a WHERE a.cycle_id = c.cycle_id);

  DELETE FROM master.financial_year fy
  WHERE fy.fy_label IN ('2024-25', '2025-26')
    AND NOT EXISTS (SELECT 1 FROM pragati.awp_cycle c WHERE c.fy_id = fy.fy_id);

  IF (SELECT count(*) FROM pragati.proposal p JOIN core.institute i ON i.institute_id = p.institute_id WHERE i.institute_code = 'DNT')
     IS DISTINCT FROM v_dnt THEN
    RAISE EXCEPTION '040 down changed the DNT proposal count';
  END IF;
END
$down$;

COMMIT;

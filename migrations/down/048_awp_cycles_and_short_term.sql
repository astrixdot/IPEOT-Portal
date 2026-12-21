-- Undoes 048 where nothing has been recorded against what it added.
-- The AWP 2026-27 dates stay as set; edit them in AWP Cycles if needed.
BEGIN;
DELETE FROM pragati.awp_cycle_work_centre w USING pragati.awp_cycle c
WHERE c.cycle_id = w.cycle_id AND c.cycle_code = 'AWP-2027-28'
  AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.cycle_id = c.cycle_id);
DELETE FROM pragati.awp_cycle_window w USING pragati.awp_cycle c
WHERE c.cycle_id = w.cycle_id AND c.cycle_code = 'AWP-2027-28'
  AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.cycle_id = c.cycle_id);
DELETE FROM pragati.awp_cycle c WHERE c.cycle_code = 'AWP-2027-28'
  AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.cycle_id = c.cycle_id)
  AND NOT EXISTS (SELECT 1 FROM pragati.awp_submission s WHERE s.cycle_id = c.cycle_id);
DELETE FROM wf.workflow_stage s USING wf.workflow_definition d
WHERE d.workflow_id = s.workflow_id AND d.workflow_code = 'AWP_SHORT_TERM'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_instance i WHERE i.workflow_id = d.workflow_id);
DELETE FROM wf.workflow_definition d WHERE d.workflow_code = 'AWP_SHORT_TERM'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_instance i WHERE i.workflow_id = d.workflow_id);
COMMIT;

BEGIN;

DELETE FROM wf.workflow_transition t
USING wf.workflow_definition w
WHERE t.workflow_id = w.workflow_id
  AND w.workflow_code IN ('AWP_SCHEDULED', 'AWP_UNSCHEDULED', 'WC_HANDOVER')
  AND (
    (t.action_code = 'SUBMIT' AND t.from_stage_id IS NULL)
    OR t.action_code IN ('RESUBMIT', 'FORWARD_HOD', 'RETURN', 'INITIATE')
  );

ALTER TABLE wf.workflow_definition DROP CONSTRAINT IF EXISTS workflow_definition_routing_mode_check;
ALTER TABLE wf.workflow_definition DROP COLUMN IF EXISTS routing_mode;

COMMIT;

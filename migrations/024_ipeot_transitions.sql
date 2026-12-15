-- Phase 0. Record the IPEOT moves the services make today.
-- routing_mode CODE keeps those workflows on the existing hard-coded path.
-- The Phase 3 engine may act only when routing_mode = 'TRANSITION'.
-- Unused stages are left in place and get no transition rows.
-- As-built IPEOT chain in the services is PCC_ROUTE then HOD_ENDORSE.
-- The design document's PCC_ROUTE > HOD_ENDORSE > IC_REVIEW > AUTHORISATION
-- chain is not what the code does, and it is not changed in this phase.
-- RETURN stays on the current stage: to_stage_id = from_stage_id, remarks required.

BEGIN;

ALTER TABLE wf.workflow_definition ADD COLUMN IF NOT EXISTS routing_mode text;

UPDATE wf.workflow_definition SET routing_mode = 'CODE' WHERE routing_mode IS NULL;

ALTER TABLE wf.workflow_definition ALTER COLUMN routing_mode SET DEFAULT 'CODE';
ALTER TABLE wf.workflow_definition ALTER COLUMN routing_mode SET NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_definition_routing_mode_check') THEN
    ALTER TABLE wf.workflow_definition
      ADD CONSTRAINT workflow_definition_routing_mode_check
      CHECK (routing_mode IN ('CODE', 'TRANSITION'));
  END IF;
END $$;

INSERT INTO wf.workflow_transition (
  transition_id, institute_id, workflow_id, from_stage_id, action_code, to_stage_id, remarks_mandatory
)
SELECT nextval('core.id_seq'), w.institute_id, w.workflow_id, NULL, 'SUBMIT', dest.stage_id, false
FROM wf.workflow_definition w
JOIN wf.workflow_stage dest ON dest.workflow_id = w.workflow_id AND dest.stage_code = 'PCC_ROUTE'
WHERE w.workflow_code IN ('AWP_SCHEDULED', 'AWP_UNSCHEDULED')
  AND NOT EXISTS (
    SELECT 1 FROM wf.workflow_transition t
    WHERE t.workflow_id = w.workflow_id AND t.action_code = 'SUBMIT' AND t.from_stage_id IS NULL
  );

INSERT INTO wf.workflow_transition (
  transition_id, institute_id, workflow_id, from_stage_id, action_code, to_stage_id, remarks_mandatory
)
SELECT nextval('core.id_seq'), w.institute_id, w.workflow_id, src.stage_id, 'RESUBMIT', src.stage_id, false
FROM wf.workflow_definition w
JOIN wf.workflow_stage src ON src.workflow_id = w.workflow_id AND src.stage_code = 'PCC_ROUTE'
WHERE w.workflow_code IN ('AWP_SCHEDULED', 'AWP_UNSCHEDULED')
  AND NOT EXISTS (
    SELECT 1 FROM wf.workflow_transition t
    WHERE t.workflow_id = w.workflow_id AND t.action_code = 'RESUBMIT' AND t.from_stage_id = src.stage_id
  );

INSERT INTO wf.workflow_transition (
  transition_id, institute_id, workflow_id, from_stage_id, action_code, to_stage_id, remarks_mandatory
)
SELECT nextval('core.id_seq'), w.institute_id, w.workflow_id, src.stage_id, 'FORWARD_HOD', dest.stage_id, false
FROM wf.workflow_definition w
JOIN wf.workflow_stage src ON src.workflow_id = w.workflow_id AND src.stage_code = 'PCC_ROUTE'
JOIN wf.workflow_stage dest ON dest.workflow_id = w.workflow_id AND dest.stage_code = 'HOD_ENDORSE'
WHERE w.workflow_code IN ('AWP_SCHEDULED', 'AWP_UNSCHEDULED')
  AND NOT EXISTS (
    SELECT 1 FROM wf.workflow_transition t
    WHERE t.workflow_id = w.workflow_id AND t.action_code = 'FORWARD_HOD' AND t.from_stage_id = src.stage_id
  );

INSERT INTO wf.workflow_transition (
  transition_id, institute_id, workflow_id, from_stage_id, action_code, to_stage_id, remarks_mandatory
)
SELECT nextval('core.id_seq'), w.institute_id, w.workflow_id, src.stage_id, 'RETURN', src.stage_id, true
FROM wf.workflow_definition w
JOIN wf.workflow_stage src ON src.workflow_id = w.workflow_id AND src.stage_code = 'PCC_ROUTE'
WHERE w.workflow_code IN ('AWP_SCHEDULED', 'AWP_UNSCHEDULED')
  AND NOT EXISTS (
    SELECT 1 FROM wf.workflow_transition t
    WHERE t.workflow_id = w.workflow_id AND t.action_code = 'RETURN' AND t.from_stage_id = src.stage_id
  );

INSERT INTO wf.workflow_transition (
  transition_id, institute_id, workflow_id, from_stage_id, action_code, to_stage_id, remarks_mandatory
)
SELECT nextval('core.id_seq'), w.institute_id, w.workflow_id, NULL, 'INITIATE', dest.stage_id, false
FROM wf.workflow_definition w
JOIN wf.workflow_stage dest ON dest.workflow_id = w.workflow_id AND dest.stage_code = 'INCOMING_ACCEPT'
WHERE w.workflow_code = 'WC_HANDOVER'
  AND NOT EXISTS (
    SELECT 1 FROM wf.workflow_transition t
    WHERE t.workflow_id = w.workflow_id AND t.action_code = 'INITIATE' AND t.from_stage_id IS NULL
  );

COMMIT;

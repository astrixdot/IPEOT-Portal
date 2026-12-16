-- D&T Phase 2 review fixes, and the action receipt the transition engine uses.
-- OPEN is the entry action onto the first stage. It is not a user button.
-- DECIDE and UNFREEZE are system actions. The service fires DECIDE when a DGC
-- agenda is frozen, and UNFREEZE when that meeting is cancelled.
-- PROCEED and PASS are fired by the engine. A user cannot call them.
-- Stored department_kind values: SUPPORT, TECHNICAL, VERTICAL.
-- No existing assignment gives a shared role to an institute that has its own
-- row of the same code. This migration does not change assignments.

BEGIN;

ALTER TABLE pragati.proposal
  DROP CONSTRAINT IF EXISTS p3_proposal_priority_check;
ALTER TABLE pragati.proposal
  ADD CONSTRAINT p3_proposal_priority_check
  CHECK (priority IS NULL OR priority IN ('HIGH', 'MEDIUM', 'LOW'));

ALTER TABLE master.department
  DROP CONSTRAINT IF EXISTS p3_department_kind_check;
ALTER TABLE master.department
  ADD CONSTRAINT p3_department_kind_check
  CHECK (department_kind IN ('SUPPORT', 'TECHNICAL', 'VERTICAL'));

ALTER TABLE pragati.initiative_plan
  DROP CONSTRAINT IF EXISTS p1_initiative_plan_status_check;
ALTER TABLE pragati.initiative_plan
  DROP CONSTRAINT IF EXISTS p3_initiative_plan_status_check;
ALTER TABLE pragati.initiative_plan
  ADD CONSTRAINT p3_initiative_plan_status_check
  CHECK (status IN ('DRAFT', 'INDICATIVE', 'AGREED', 'SUPERSEDED'));

-- An assignment counts when it belongs to the current institute and the role
-- is that institute's row or a shared row. A later trigger stops a new
-- assignment of the shared row once the institute has its own role.
CREATE OR REPLACE FUNCTION core.user_has_role(p_role_code text, p_department_id bigint DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE a.user_id = NULLIF(pg_catalog.current_setting('app.user_id', true), '')::bigint
      AND a.institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint
      AND (r.institute_id = a.institute_id OR r.institute_id IS NULL)
      AND r.role_code = p_role_code
      AND a.is_active
      AND a.revoked_at IS NULL
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
      AND (p_department_id IS NULL OR a.department_id = p_department_id)
  );
$fn$;

REVOKE ALL ON FUNCTION core.user_has_role(text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.user_has_role(text, bigint) FROM digi_user;
GRANT EXECUTE ON FUNCTION core.user_has_role(text, bigint) TO pragati_app;

CREATE OR REPLACE FUNCTION core.refuse_shared_role_when_institute_has_own()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $fn$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM core.role shared
    JOIN core.role own
      ON own.role_code = shared.role_code
     AND own.institute_id = NEW.institute_id
    WHERE shared.role_id = NEW.role_id
      AND shared.institute_id IS NULL
  ) THEN
    RAISE EXCEPTION 'shared role is refused because this institute has its own role with the same code'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION core.refuse_shared_role_when_institute_has_own() FROM PUBLIC;
REVOKE ALL ON FUNCTION core.refuse_shared_role_when_institute_has_own() FROM digi_user;

DROP TRIGGER IF EXISTS p3_user_role_assignment_own_role ON core.user_role_assignment;
CREATE TRIGGER p3_user_role_assignment_own_role
  BEFORE INSERT OR UPDATE OF role_id, institute_id
  ON core.user_role_assignment
  FOR EACH ROW
  EXECUTE FUNCTION core.refuse_shared_role_when_institute_has_own();

DELETE FROM core.role_permission rp
USING core.role r, core.permission p, core.institute i
WHERE rp.role_id = r.role_id
  AND rp.permission_id = p.permission_id
  AND r.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND r.role_code = 'WC_COORDINATOR'
  AND p.permission_code = 'CHANGE_REQUEST_DECIDE';

UPDATE master.form_field f
SET field_type = 'select',
    options = '["HIGH","MEDIUM","LOW"]'::jsonb
FROM core.institute i
WHERE f.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND f.field_key = 'priority'
  AND (f.field_type IS DISTINCT FROM 'select' OR f.options IS DISTINCT FROM '["HIGH","MEDIUM","LOW"]'::jsonb);

INSERT INTO master.committee (institute_id, committee_code, committee_name, is_active)
SELECT i.institute_id, 'DGC', 'Digital Governing Council', true
FROM core.institute i
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, committee_code) DO UPDATE
  SET committee_name = EXCLUDED.committee_name,
      is_active = true
  WHERE master.committee.committee_name IS DISTINCT FROM EXCLUDED.committee_name
     OR master.committee.is_active IS DISTINCT FROM true;

INSERT INTO wf.workflow_definition (
  institute_id, workflow_code, workflow_name, entity_type, version_no, status, routing_mode
)
SELECT i.institute_id, v.code, v.name, 'INITIATIVE_REVIEW', 1, 'ACTIVE', 'TRANSITION'
FROM core.institute i
JOIN (VALUES
  ('DNT_CIS_DETAILED', 'CIS detailed review'),
  ('DNT_CISO_DETAILED', 'CISO detailed review')
) AS v(code, name) ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, workflow_code, version_no) DO UPDATE
  SET workflow_name = EXCLUDED.workflow_name,
      status = 'ACTIVE',
      routing_mode = 'TRANSITION'
  WHERE wf.workflow_definition.workflow_name IS DISTINCT FROM EXCLUDED.workflow_name
     OR wf.workflow_definition.status IS DISTINCT FROM 'ACTIVE'
     OR wf.workflow_definition.routing_mode IS DISTINCT FROM 'TRANSITION';

INSERT INTO wf.workflow_stage (
  institute_id, workflow_id, stage_code, stage_name, seq_no, stage_type, assignee_rule, approver_role_id
)
SELECT w.institute_id, w.workflow_id, v.stage_code, v.stage_name, v.seq_no, v.stage_type, v.assignee_rule, r.role_id
FROM (VALUES
  ('DNT_INITIATIVE', 'EXECUTION_HOLD', 'Execution on hold', 16, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_INITIATIVE', 'UAT_HOLD', 'User acceptance on hold', 17, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_CIS_DETAILED', 'REVIEW', 'CIS detailed review', 1, 'HUMAN', 'ROLE', 'CIS_OFFICIAL'),
  ('DNT_CISO_DETAILED', 'REVIEW', 'CISO detailed review', 1, 'HUMAN', 'ROLE', 'CISO_OFFICIAL')
) AS v(workflow_code, stage_code, stage_name, seq_no, stage_type, assignee_rule, role_code)
JOIN core.institute i ON i.institute_code = 'DNT'
JOIN wf.workflow_definition w ON w.institute_id = i.institute_id AND w.workflow_code = v.workflow_code
LEFT JOIN core.role r ON r.institute_id = i.institute_id AND r.role_code = v.role_code
ON CONFLICT (workflow_id, stage_code) DO UPDATE
  SET stage_name = EXCLUDED.stage_name,
      seq_no = EXCLUDED.seq_no,
      stage_type = EXCLUDED.stage_type,
      assignee_rule = EXCLUDED.assignee_rule,
      approver_role_id = EXCLUDED.approver_role_id
  WHERE wf.workflow_stage.stage_name IS DISTINCT FROM EXCLUDED.stage_name
     OR wf.workflow_stage.seq_no IS DISTINCT FROM EXCLUDED.seq_no
     OR wf.workflow_stage.stage_type IS DISTINCT FROM EXCLUDED.stage_type
     OR wf.workflow_stage.assignee_rule IS DISTINCT FROM EXCLUDED.assignee_rule
     OR wf.workflow_stage.approver_role_id IS DISTINCT FROM EXCLUDED.approver_role_id;

INSERT INTO wf.workflow_transition (
  institute_id, workflow_id, from_stage_id, action_code, to_stage_id, terminal_outcome,
  remarks_mandatory, creates_new_version, notify_event_code
)
SELECT w.institute_id, w.workflow_id, src.stage_id, v.action_code, dest.stage_id, v.outcome,
       v.remarks, false, v.notify_code
FROM (VALUES
  ('DNT_INITIATIVE', 'DGC_DECIDE', 'UNFREEZE', 'AWAITING_DGC', NULL, false, NULL),
  ('DNT_INITIATIVE', 'EXECUTION', 'ON_HOLD', 'EXECUTION_HOLD', NULL, true, NULL),
  ('DNT_INITIATIVE', 'EXECUTION_HOLD', 'RESUME', 'EXECUTION', NULL, true, NULL),
  ('DNT_INITIATIVE', 'UAT', 'ON_HOLD', 'UAT_HOLD', NULL, true, NULL),
  ('DNT_INITIATIVE', 'UAT_HOLD', 'RESUME', 'UAT', NULL, true, NULL),
  ('DNT_INITIATIVE', 'EXECUTION', 'REQUEST_CIS_DETAILED', 'EXECUTION', NULL, false, 'DNT_REVIEW_REQUESTED'),
  ('DNT_INITIATIVE', 'EXECUTION', 'REQUEST_CISO_DETAILED', 'EXECUTION', NULL, false, 'DNT_REVIEW_REQUESTED'),
  ('DNT_INITIATIVE', 'UAT', 'REQUEST_CIS_DETAILED', 'UAT', NULL, false, 'DNT_REVIEW_REQUESTED'),
  ('DNT_INITIATIVE', 'UAT', 'REQUEST_CISO_DETAILED', 'UAT', NULL, false, 'DNT_REVIEW_REQUESTED'),
  ('DNT_CIS_DETAILED', NULL, 'OPEN', 'REVIEW', NULL, false, NULL),
  ('DNT_CIS_DETAILED', 'REVIEW', 'CLEAR', NULL, 'CLEARED', false, 'DNT_REVIEW_COMPLETED'),
  ('DNT_CIS_DETAILED', 'REVIEW', 'CLEAR_WITH_CONDITIONS', NULL, 'CLEARED_WITH_CONDITIONS', false, 'DNT_REVIEW_COMPLETED'),
  ('DNT_CIS_DETAILED', 'REVIEW', 'BLOCK', NULL, 'BLOCKED', true, 'DNT_REVIEW_COMPLETED'),
  ('DNT_CISO_DETAILED', NULL, 'OPEN', 'REVIEW', NULL, false, NULL),
  ('DNT_CISO_DETAILED', 'REVIEW', 'CLEAR', NULL, 'CLEARED', false, 'DNT_REVIEW_COMPLETED'),
  ('DNT_CISO_DETAILED', 'REVIEW', 'CLEAR_WITH_CONDITIONS', NULL, 'CLEARED_WITH_CONDITIONS', false, 'DNT_REVIEW_COMPLETED'),
  ('DNT_CISO_DETAILED', 'REVIEW', 'BLOCK', NULL, 'BLOCKED', true, 'DNT_REVIEW_COMPLETED')
) AS v(workflow_code, from_code, action_code, to_code, outcome, remarks, notify_code)
JOIN core.institute i ON i.institute_code = 'DNT'
JOIN wf.workflow_definition w ON w.institute_id = i.institute_id AND w.workflow_code = v.workflow_code
LEFT JOIN wf.workflow_stage src ON src.workflow_id = w.workflow_id AND src.stage_code = v.from_code
LEFT JOIN wf.workflow_stage dest ON dest.workflow_id = w.workflow_id AND dest.stage_code = v.to_code
WHERE (v.from_code IS NULL OR src.stage_id IS NOT NULL)
  AND (v.to_code IS NULL OR dest.stage_id IS NOT NULL)
ON CONFLICT (workflow_id, from_stage_id, action_code) DO UPDATE
  SET to_stage_id = EXCLUDED.to_stage_id,
      terminal_outcome = EXCLUDED.terminal_outcome,
      remarks_mandatory = EXCLUDED.remarks_mandatory,
      notify_event_code = EXCLUDED.notify_event_code
  WHERE wf.workflow_transition.to_stage_id IS DISTINCT FROM EXCLUDED.to_stage_id
     OR wf.workflow_transition.terminal_outcome IS DISTINCT FROM EXCLUDED.terminal_outcome
     OR wf.workflow_transition.remarks_mandatory IS DISTINCT FROM EXCLUDED.remarks_mandatory
     OR wf.workflow_transition.notify_event_code IS DISTINCT FROM EXCLUDED.notify_event_code;

CREATE TABLE IF NOT EXISTS wf.action_receipt (
  institute_id bigint NOT NULL,
  idempotency_key text NOT NULL,
  instance_id bigint,
  action_code text NOT NULL,
  actor_user_id bigint NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT action_receipt_pkey PRIMARY KEY (institute_id, idempotency_key)
);

ALTER TABLE wf.action_receipt ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p0_tenant_all ON wf.action_receipt;
CREATE POLICY p0_tenant_all ON wf.action_receipt
  FOR ALL
  USING (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint)
  WITH CHECK (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint);

GRANT SELECT, INSERT, UPDATE, DELETE ON wf.action_receipt TO pragati_app;

COMMIT;

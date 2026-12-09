-- Phase 3 review.
-- Baseline agreement is the D&T work-centre coordinator (PLAN_AGREE).
-- Hold, resume and deployment completion use DNT_EXECUTION_CONTROL, held by
-- the vertical head only.
-- The tolerance job is DNT_JOB_RUN, held by the D&T coordinator.
-- A clarification save adds a new indicative revision. It does not edit the
-- frozen indicative row.
-- wf.action_receipt (created in 031) columns:
--   institute_id bigint NOT NULL
--   idempotency_key text NOT NULL
--   instance_id bigint
--   action_code text NOT NULL
--   actor_user_id bigint NOT NULL
--   response jsonb NOT NULL
--   created_at timestamptz NOT NULL DEFAULT now()
-- Primary key (institute_id, idempotency_key) is the tenant unique key.
-- Policy p0_tenant_all limits rows to app.institute_id.
-- Receipts are kept for 90 days. The daily job deletes older rows.

BEGIN;

INSERT INTO core.permission (permission_code, module_code, description)
SELECT v.code, 'M7_DNT', v.description
FROM (VALUES
  ('DNT_EXECUTION_CONTROL', 'Hold, resume, or complete deployment for the vertical head'),
  ('DNT_JOB_RUN', 'Run the D&T tolerance job')
) AS v(code, description)
ON CONFLICT (permission_code) DO UPDATE
  SET module_code = EXCLUDED.module_code,
      description = EXCLUDED.description
  WHERE core.permission.module_code IS DISTINCT FROM EXCLUDED.module_code
     OR core.permission.description IS DISTINCT FROM EXCLUDED.description;

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.institute i
JOIN (VALUES
  ('VERTICAL_HEAD', 'DNT_EXECUTION_CONTROL'),
  ('VERTICAL_MEMBER', 'DNT_PORTFOLIO_READ'),
  ('DNT_COORDINATOR', 'DNT_JOB_RUN')
) AS v(role_code, permission_code) ON true
JOIN core.role r ON r.institute_id = i.institute_id AND r.role_code = v.role_code
JOIN core.permission p ON p.permission_code = v.permission_code
WHERE i.institute_code = 'DNT'
ON CONFLICT ON CONSTRAINT role_permission_pkey DO NOTHING;

UPDATE wf.workflow_stage st
SET approver_role_id = coordinator.role_id
FROM wf.workflow_definition w
JOIN core.institute i ON i.institute_id = w.institute_id AND i.institute_code = 'DNT'
JOIN core.role coordinator ON coordinator.institute_id = i.institute_id AND coordinator.role_code = 'WC_COORDINATOR'
WHERE st.workflow_id = w.workflow_id
  AND w.workflow_code = 'DNT_INITIATIVE'
  AND st.stage_code = 'BASELINE'
  AND st.approver_role_id IS DISTINCT FROM coordinator.role_id;

ALTER TABLE pragati.initiative_plan
  ADD COLUMN IF NOT EXISTS revision_no integer NOT NULL DEFAULT 1;

ALTER TABLE pragati.initiative_plan
  DROP CONSTRAINT IF EXISTS p1_initiative_plan_baseline_key;
ALTER TABLE pragati.initiative_plan
  DROP CONSTRAINT IF EXISTS p3_initiative_plan_revision_key;
ALTER TABLE pragati.initiative_plan
  ADD CONSTRAINT p3_initiative_plan_revision_key UNIQUE (proposal_id, baseline_no, revision_no);

COMMENT ON TABLE wf.action_receipt IS
  'One receipt per institute and idempotency key. Retain 90 days; wf.purge_action_receipts deletes older rows.';

CREATE OR REPLACE FUNCTION wf.purge_action_receipts(p_keep interval DEFAULT '90 days')
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  removed integer;
BEGIN
  DELETE FROM wf.action_receipt WHERE created_at < pg_catalog.now() - p_keep;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$fn$;

REVOKE ALL ON FUNCTION wf.purge_action_receipts(interval) FROM PUBLIC;
REVOKE ALL ON FUNCTION wf.purge_action_receipts(interval) FROM digi_user;
GRANT EXECUTE ON FUNCTION wf.purge_action_receipts(interval) TO pragati_app;

COMMIT;

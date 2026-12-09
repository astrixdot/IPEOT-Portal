-- Reverses 032. Extra indicative revisions are removed so the original
-- baseline unique key can be restored. A withdrawn number is left as it is.

BEGIN;

DROP FUNCTION IF EXISTS wf.purge_action_receipts(interval);
COMMENT ON TABLE wf.action_receipt IS NULL;

DELETE FROM pragati.plan_milestone m
USING pragati.initiative_plan p
WHERE m.plan_id = p.plan_id
  AND p.revision_no > 1;

DELETE FROM pragati.initiative_plan WHERE revision_no > 1;

ALTER TABLE pragati.initiative_plan DROP CONSTRAINT IF EXISTS p3_initiative_plan_revision_key;
ALTER TABLE pragati.initiative_plan DROP COLUMN IF EXISTS revision_no;
ALTER TABLE pragati.initiative_plan
  ADD CONSTRAINT p1_initiative_plan_baseline_key UNIQUE (proposal_id, baseline_no);

UPDATE wf.workflow_stage st
SET approver_role_id = head.role_id
FROM wf.workflow_definition w
JOIN core.institute i ON i.institute_id = w.institute_id AND i.institute_code = 'DNT'
JOIN core.role head ON head.institute_id = i.institute_id AND head.role_code = 'VERTICAL_HEAD'
WHERE st.workflow_id = w.workflow_id
  AND w.workflow_code = 'DNT_INITIATIVE'
  AND st.stage_code = 'BASELINE';

DELETE FROM core.role_permission rp
USING core.role r, core.permission p, core.institute i
WHERE rp.role_id = r.role_id
  AND rp.permission_id = p.permission_id
  AND r.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND (
    (r.role_code = 'VERTICAL_HEAD' AND p.permission_code = 'DNT_EXECUTION_CONTROL')
    OR (r.role_code = 'VERTICAL_MEMBER' AND p.permission_code = 'DNT_PORTFOLIO_READ')
    OR (r.role_code = 'DNT_COORDINATOR' AND p.permission_code = 'DNT_JOB_RUN')
  );

DELETE FROM core.permission
WHERE permission_code IN ('DNT_EXECUTION_CONTROL', 'DNT_JOB_RUN')
  AND NOT EXISTS (
    SELECT 1 FROM core.role_permission rp
    JOIN core.permission p ON p.permission_id = rp.permission_id
    WHERE p.permission_code = core.permission.permission_code
  );

COMMIT;

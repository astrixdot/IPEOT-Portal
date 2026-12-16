-- Reverse 030. Removes the D&T seed and the lookup helper.
-- Leaves the Phase 1 view grant and the assignment index in place.
BEGIN;

DELETE FROM wf.approval_matrix m
USING core.institute i
WHERE i.institute_id = m.institute_id AND i.institute_code = 'DNT';

DELETE FROM wf.workflow_transition t
USING core.institute i
WHERE i.institute_id = t.institute_id AND i.institute_code = 'DNT';

DELETE FROM wf.workflow_stage s
USING core.institute i
WHERE i.institute_id = s.institute_id AND i.institute_code = 'DNT';

DELETE FROM wf.workflow_definition w
USING core.institute i
WHERE i.institute_id = w.institute_id AND i.institute_code = 'DNT';

DELETE FROM notif.notification_template t
USING core.institute i
WHERE i.institute_id = t.institute_id AND i.institute_code = 'DNT';

DELETE FROM master.form_field f
USING core.institute i
WHERE i.institute_id = f.institute_id AND i.institute_code = 'DNT';

DELETE FROM master.form_section s
USING core.institute i
WHERE i.institute_id = s.institute_id AND i.institute_code = 'DNT';

DELETE FROM master.form_page p
USING core.institute i
WHERE i.institute_id = p.institute_id AND i.institute_code = 'DNT';

DELETE FROM master.category_submitter_role c
USING core.institute i
WHERE i.institute_id = c.institute_id AND i.institute_code = 'DNT';

DELETE FROM master.project_category c
USING core.institute i
WHERE i.institute_id = c.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.sequencer s
USING core.institute i
WHERE i.institute_id = s.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.user_role_assignment a
USING core.role r, core.institute i
WHERE r.role_id = a.role_id AND i.institute_id = r.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.role_permission rp
USING core.role r, core.institute i
WHERE r.role_id = rp.role_id AND i.institute_id = r.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.role_grant_rule g
USING core.institute i
WHERE i.institute_id = g.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.role r
USING core.institute i
WHERE i.institute_id = r.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.permission
WHERE permission_code IN (
  'DNT_SUBMIT', 'DNT_REWORK', 'DNT_SCRUTINY', 'DNT_ASSIGN_VERTICAL', 'CD_APPROVE',
  'REVIEW_REQUEST', 'CIS_REVIEW', 'CISO_REVIEW', 'RESTRICTED_DOC_READ',
  'DGC_MEETING_MANAGE', 'DGC_DECIDE', 'DGC_CLARIFY', 'PLAN_EDIT', 'PLAN_AGREE',
  'CHANGE_REQUEST_RAISE', 'CHANGE_REQUEST_DECIDE', 'DNT_PORTFOLIO_READ'
);

DELETE FROM doc.allowed_file_type f
USING core.institute i
WHERE i.institute_id = f.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.institute_config c
USING core.institute i
WHERE i.institute_id = c.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.institute_module m
USING core.institute i
WHERE i.institute_id = m.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.module WHERE module_code = 'M7_DNT';

DELETE FROM master.department d
USING core.institute i
WHERE i.institute_id = d.institute_id AND i.institute_code = 'DNT';

DELETE FROM core.institute WHERE institute_code = 'DNT';

DROP INDEX IF EXISTS p2_approval_matrix_category;
DROP INDEX IF EXISTS p2_role_grant_rule_natural;
DROP INDEX IF EXISTS p2_notification_template_natural;
DROP INDEX IF EXISTS p2_workflow_transition_natural;
DROP INDEX IF EXISTS p2_workflow_stage_natural;

DROP FUNCTION IF EXISTS core.role_id_for(text, bigint);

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

COMMIT;

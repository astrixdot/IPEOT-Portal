-- Reverse 027. Run migrations/down/028_row_level_security.sql first when 028 is applied.
-- Restores the sign-in function from 026, including EXECUTE for digi_user.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'pragati' AND c.relname = 'proposal' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'run migrations/down/028_row_level_security.sql before reversing 027';
  END IF;
END $$;

DROP FUNCTION IF EXISTS core.sign_in_audit();
DROP FUNCTION IF EXISTS core.set_role_permission(bigint, bigint, boolean);

CREATE OR REPLACE FUNCTION core.session_principal(p_user_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_home bigint;
  v_hint bigint;
  v_chosen bigint;
  v_count int;
BEGIN
  SELECT u.home_institute_id INTO v_home
  FROM core.user_account u
  WHERE u.user_id = p_user_id AND u.is_active;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  BEGIN
    v_hint := NULLIF(current_setting('app.institute_id', true), '')::bigint;
  EXCEPTION WHEN OTHERS THEN
    v_hint := NULL;
  END;

  SELECT count(*)::int INTO v_count
  FROM core.user_institute_membership m
  WHERE m.user_id = p_user_id AND m.status = 'ACTIVE';

  IF v_hint IS NOT NULL AND EXISTS (
    SELECT 1 FROM core.user_institute_membership m
    WHERE m.user_id = p_user_id AND m.institute_id = v_hint AND m.status = 'ACTIVE'
  ) THEN
    v_chosen := v_hint;
  ELSIF v_count = 1 THEN
    SELECT m.institute_id INTO v_chosen
    FROM core.user_institute_membership m
    WHERE m.user_id = p_user_id AND m.status = 'ACTIVE';
  ELSIF v_count = 0 THEN
    v_chosen := v_home;
  ELSE
    v_chosen := NULL;
  END IF;

  RETURN (
    WITH roles AS (
      SELECT r.role_id, r.role_code AS code, r.role_name AS name,
             COALESCE(r.role_scope, 'INSTITUTE') AS scope,
             a.department_id, a.work_centre_id,
             a.is_delegation AS delegated,
             a.delegated_from_assignment_id AS delegated_from,
             a.assignment_id, a.institute_id
      FROM core.user_role_assignment a
      JOIN core.role r ON r.role_id = a.role_id
      WHERE a.user_id = p_user_id
        AND a.is_active
        AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND a.revoked_at IS NULL
        AND (v_chosen IS NULL OR a.institute_id = v_chosen)
    ),
    perms AS (
      SELECT DISTINCT p.permission_code
      FROM roles ro
      JOIN core.role_permission rp ON rp.role_id = ro.role_id
      JOIN core.permission p ON p.permission_id = rp.permission_id
      UNION
      SELECT p.permission_code
      FROM roles ro
      JOIN core.assignment_permission_override o ON o.assignment_id = ro.assignment_id AND o.is_granted
      JOIN core.permission p ON p.permission_id = o.permission_id
    )
    SELECT jsonb_build_object(
      'id', u.user_id,
      'cpf', u.cpf_no,
      'name', u.full_name,
      'email', u.email,
      'departmentId', NULL,
      'workCentreId', u.work_centre_id,
      'instituteId', v_chosen,
      'instituteCode', (SELECT i.institute_code FROM core.institute i WHERE i.institute_id = v_chosen),
      'instituteName', (SELECT i.institute_name FROM core.institute i WHERE i.institute_id = v_chosen),
      'mustChooseInstitute', v_chosen IS NULL AND v_count > 1,
      'memberships', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'instituteId', m.institute_id,
          'instituteCode', m.institute_code,
          'instituteName', m.institute_name,
          'isDefault', m.is_default
        ) ORDER BY m.is_default DESC, m.institute_code)
        FROM core.user_memberships(p_user_id) m
      ), '[]'::jsonb),
      'designation', u.designation,
      'orgUnitName', u.org_unit_name,
      'persona', (
        SELECT pe.persona_code FROM roles ro
        JOIN core.role r ON r.role_id = ro.role_id
        JOIN core.persona pe ON pe.persona_id = r.persona_id
        LIMIT 1
      ),
      'roles', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'code', code, 'name', name, 'scope', scope,
          'departmentId', department_id, 'workCentreId', work_centre_id,
          'delegated', delegated, 'delegatedFrom', delegated_from
        ) ORDER BY code)
        FROM roles
      ), '[]'::jsonb),
      'permissions', COALESCE((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM perms), '[]'::jsonb)
    )
    FROM core.user_account u
    WHERE u.user_id = p_user_id AND u.is_active
  );
END;
$fn$;

REVOKE ALL ON FUNCTION core.session_principal(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.user_memberships(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.session_principal(bigint) TO pragati_app, digi_user;
GRANT EXECUTE ON FUNCTION core.user_memberships(bigint) TO pragati_app, digi_user;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE core.role_permission TO pragati_app;
GRANT SELECT ON TABLE audit.phase0_constraint_report TO pragati_app;

ALTER TABLE proj.report_publication DROP CONSTRAINT IF EXISTS p0_proj_report_publication_document_fkey;
ALTER TABLE proj.report_publication DROP CONSTRAINT IF EXISTS p0_proj_report_publication_project_fkey;
ALTER TABLE proj.project_feedback DROP CONSTRAINT IF EXISTS p0_proj_project_feedback_project_fkey;
ALTER TABLE proj.project_milestone DROP CONSTRAINT IF EXISTS p0_proj_project_milestone_project_fkey;

ALTER TABLE proj.project_milestone
  ADD CONSTRAINT project_milestone_project_id_fkey
  FOREIGN KEY (project_id) REFERENCES proj.project (project_id) ON DELETE CASCADE;
ALTER TABLE proj.project_feedback
  ADD CONSTRAINT project_feedback_project_id_fkey
  FOREIGN KEY (project_id) REFERENCES proj.project (project_id) ON DELETE CASCADE;
ALTER TABLE proj.report_publication
  ADD CONSTRAINT report_publication_project_id_fkey
  FOREIGN KEY (project_id) REFERENCES proj.project (project_id) ON DELETE CASCADE;
ALTER TABLE proj.report_publication
  ADD CONSTRAINT report_publication_document_id_fkey
  FOREIGN KEY (document_id) REFERENCES doc.document (document_id);

ALTER TABLE proj.project DROP CONSTRAINT IF EXISTS p0_proj_project_inst_pk;

ALTER TABLE proj.project_milestone DROP COLUMN IF EXISTS institute_id;
ALTER TABLE proj.project_feedback DROP COLUMN IF EXISTS institute_id;
ALTER TABLE proj.report_publication DROP COLUMN IF EXISTS institute_id;

ALTER TABLE integ.sync_run DROP CONSTRAINT IF EXISTS sync_run_institute_id_fkey;
ALTER TABLE integ.sync_run DROP COLUMN IF EXISTS institute_id;

COMMIT;

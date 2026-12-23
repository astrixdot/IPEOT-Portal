-- Reverse 050. Restores the previous session_principal and removes the handover apply functions.
-- L-2 permission rows added by 050 are removed only when they were absent before this change
-- is not knowable after the fact, so the down script leaves WC_L2 permissions in place.

BEGIN;

DROP FUNCTION IF EXISTS core.apply_due_handovers();
DROP FUNCTION IF EXISTS core.return_temporary_handover(bigint);
DROP FUNCTION IF EXISTS core.apply_handover(bigint, bigint);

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
    v_hint := NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint;
  EXCEPTION WHEN OTHERS THEN
    v_hint := NULL;
  END;

  SELECT pg_catalog.count(*)::int INTO v_count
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
    SELECT pg_catalog.jsonb_build_object(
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
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'instituteId', m.institute_id,
          'instituteCode', i.institute_code,
          'instituteName', i.institute_name,
          'isDefault', m.is_default
        ) ORDER BY m.is_default DESC, i.institute_code)
        FROM core.user_institute_membership m
        JOIN core.institute i ON i.institute_id = m.institute_id
        WHERE m.user_id = p_user_id
          AND m.status = 'ACTIVE'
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
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'code', roles.code, 'name', roles.name, 'scope', roles.scope,
          'departmentId', roles.department_id, 'workCentreId', roles.work_centre_id,
          'delegated', roles.delegated, 'delegatedFrom', roles.delegated_from
        ) ORDER BY roles.code)
        FROM roles
      ), '[]'::jsonb),
      'permissions', COALESCE((SELECT pg_catalog.jsonb_agg(permission_code ORDER BY permission_code) FROM perms), '[]'::jsonb)
    )
    FROM core.user_account u
    WHERE u.user_id = p_user_id AND u.is_active
  );
END;
$fn$;

REVOKE ALL ON FUNCTION core.session_principal(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.session_principal(bigint) TO pragati_app;

COMMIT;

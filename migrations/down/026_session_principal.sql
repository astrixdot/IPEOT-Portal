BEGIN;

DROP FUNCTION IF EXISTS core.user_memberships(bigint);

-- Restore the pre-Phase-0 principal: institute is always home_institute_id.
CREATE OR REPLACE FUNCTION core.session_principal(p_user_id bigint) RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $$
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
    'instituteId', u.home_institute_id,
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
  WHERE u.user_id = p_user_id AND u.is_active;
$$;

COMMIT;

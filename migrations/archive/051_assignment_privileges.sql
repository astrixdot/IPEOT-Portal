-- 051: an administrator can take a single privilege away from one role assignment.
-- A row in core.assignment_permission_override with is_granted = false now removes
-- that permission from that assignment only. The same permission from another role
-- the person holds still counts. Rows with is_granted = true add a permission, as before.
-- Safe to run more than once.

BEGIN;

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
             a.assignment_id, a.institute_id,
             a.permission_codes, a.scope_installation_ids
      FROM core.user_role_assignment a
      JOIN core.role r ON r.role_id = a.role_id
      WHERE a.user_id = p_user_id
        AND a.is_active
        AND (a.valid_from IS NULL OR a.valid_from <= CURRENT_DATE)
        AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND a.revoked_at IS NULL
        AND (v_chosen IS NULL OR a.institute_id = v_chosen)
    ),
    perms AS (
      SELECT DISTINCT p.permission_code
      FROM roles ro
      JOIN core.role_permission rp ON rp.role_id = ro.role_id
      JOIN core.permission p ON p.permission_id = rp.permission_id
      WHERE (ro.code NOT IN ('L3_PROPOSER', 'WC_L2', 'WC_VIEWER')
         OR COALESCE(pg_catalog.cardinality(ro.permission_codes), 0) = 0
         OR (
           (p.permission_code <> 'PROPOSAL_SUBMIT_UNSCHEDULED' OR 'SUBMIT_UNSCHEDULED' = ANY (ro.permission_codes))
           AND (p.permission_code <> 'HISTORY_READ' OR 'VIEW_REPORTS' = ANY (ro.permission_codes))
           AND (p.permission_code <> 'FEEDBACK_SUBMIT' OR 'GIVE_FEEDBACK' = ANY (ro.permission_codes))
         )
        )
        AND NOT EXISTS (
          SELECT 1 FROM core.assignment_permission_override deny
          WHERE deny.assignment_id = ro.assignment_id
            AND deny.permission_id = p.permission_id
            AND NOT deny.is_granted
        )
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
          'delegated', roles.delegated, 'delegatedFrom', roles.delegated_from,
          'installationIds', COALESCE(roles.scope_installation_ids, '{}'::bigint[]),
          'permissionCodes', COALESCE(roles.permission_codes, '{}'::text[])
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
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pragati_app') THEN
    GRANT EXECUTE ON FUNCTION core.session_principal(bigint) TO pragati_app;
  END IF;
END
$$;

COMMIT;

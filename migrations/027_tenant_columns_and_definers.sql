-- Phase 0 review, before row-level security.
-- Project children take institute_id from proj.project.
-- integ.sync_run.institute_id stays nullable and is copied from the external system.
-- core.role_permission stays global: SELECT only, changes through core.set_role_permission.
-- audit.phase0_constraint_report stays owner-only.
-- Sign-in functions are executable only by pragati_app.

BEGIN;

-- Project children -----------------------------------------------------------

ALTER TABLE proj.project_milestone ADD COLUMN IF NOT EXISTS institute_id bigint;
ALTER TABLE proj.project_feedback ADD COLUMN IF NOT EXISTS institute_id bigint;
ALTER TABLE proj.report_publication ADD COLUMN IF NOT EXISTS institute_id bigint;

UPDATE proj.project_milestone m
SET institute_id = p.institute_id
FROM proj.project p
WHERE p.project_id = m.project_id
  AND m.institute_id IS DISTINCT FROM p.institute_id;

UPDATE proj.project_feedback f
SET institute_id = p.institute_id
FROM proj.project p
WHERE p.project_id = f.project_id
  AND f.institute_id IS DISTINCT FROM p.institute_id;

UPDATE proj.report_publication r
SET institute_id = p.institute_id
FROM proj.project p
WHERE p.project_id = r.project_id
  AND r.institute_id IS DISTINCT FROM p.institute_id;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM proj.project_milestone WHERE institute_id IS NULL)
     OR EXISTS (SELECT 1 FROM proj.project_feedback WHERE institute_id IS NULL)
     OR EXISTS (SELECT 1 FROM proj.report_publication WHERE institute_id IS NULL) THEN
    RAISE EXCEPTION 'project child row has no parent project';
  END IF;
END $$;

ALTER TABLE proj.project_milestone ALTER COLUMN institute_id SET NOT NULL;
ALTER TABLE proj.project_feedback ALTER COLUMN institute_id SET NOT NULL;
ALTER TABLE proj.report_publication ALTER COLUMN institute_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_proj_project_inst_pk') THEN
    ALTER TABLE proj.project
      ADD CONSTRAINT p0_proj_project_inst_pk UNIQUE (institute_id, project_id);
  END IF;
END $$;

ALTER TABLE proj.project_milestone DROP CONSTRAINT IF EXISTS project_milestone_project_id_fkey;
ALTER TABLE proj.project_milestone DROP CONSTRAINT IF EXISTS p0_proj_project_milestone_project_fkey;
ALTER TABLE proj.project_milestone
  ADD CONSTRAINT p0_proj_project_milestone_project_fkey
  FOREIGN KEY (institute_id, project_id)
  REFERENCES proj.project (institute_id, project_id)
  ON DELETE CASCADE
  NOT VALID;
ALTER TABLE proj.project_milestone VALIDATE CONSTRAINT p0_proj_project_milestone_project_fkey;

ALTER TABLE proj.project_feedback DROP CONSTRAINT IF EXISTS project_feedback_project_id_fkey;
ALTER TABLE proj.project_feedback DROP CONSTRAINT IF EXISTS p0_proj_project_feedback_project_fkey;
ALTER TABLE proj.project_feedback
  ADD CONSTRAINT p0_proj_project_feedback_project_fkey
  FOREIGN KEY (institute_id, project_id)
  REFERENCES proj.project (institute_id, project_id)
  ON DELETE CASCADE
  NOT VALID;
ALTER TABLE proj.project_feedback VALIDATE CONSTRAINT p0_proj_project_feedback_project_fkey;

ALTER TABLE proj.report_publication DROP CONSTRAINT IF EXISTS report_publication_project_id_fkey;
ALTER TABLE proj.report_publication DROP CONSTRAINT IF EXISTS p0_proj_report_publication_project_fkey;
ALTER TABLE proj.report_publication
  ADD CONSTRAINT p0_proj_report_publication_project_fkey
  FOREIGN KEY (institute_id, project_id)
  REFERENCES proj.project (institute_id, project_id)
  ON DELETE CASCADE
  NOT VALID;
ALTER TABLE proj.report_publication VALIDATE CONSTRAINT p0_proj_report_publication_project_fkey;

ALTER TABLE proj.report_publication DROP CONSTRAINT IF EXISTS report_publication_document_id_fkey;
ALTER TABLE proj.report_publication DROP CONSTRAINT IF EXISTS p0_proj_report_publication_document_fkey;
ALTER TABLE proj.report_publication
  ADD CONSTRAINT p0_proj_report_publication_document_fkey
  FOREIGN KEY (institute_id, document_id)
  REFERENCES doc.document (institute_id, document_id)
  NOT VALID;
ALTER TABLE proj.report_publication VALIDATE CONSTRAINT p0_proj_report_publication_document_fkey;

-- Sync runs ------------------------------------------------------------------

ALTER TABLE integ.sync_run ADD COLUMN IF NOT EXISTS institute_id bigint;

UPDATE integ.sync_run s
SET institute_id = e.institute_id
FROM integ.external_system e
WHERE s.system_id = e.system_id
  AND s.institute_id IS DISTINCT FROM e.institute_id;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sync_run_institute_id_fkey') THEN
    ALTER TABLE integ.sync_run
      ADD CONSTRAINT sync_run_institute_id_fkey
      FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id);
  END IF;
END $$;

-- role_permission is global. The phase-0 report is owner-only. ---------------

REVOKE INSERT, UPDATE, DELETE ON TABLE core.role_permission FROM pragati_app;
GRANT SELECT ON TABLE core.role_permission TO pragati_app;
REVOKE ALL ON TABLE audit.phase0_constraint_report FROM pragati_app;

-- Checked with search_path = pg_catalog, pg_temp:
-- core.user_memberships reads only core.user_institute_membership and
-- core.institute, only for the user argument, and returns institute_id,
-- institute_code, institute_name, and is_default.
-- core.session_principal schema-qualifies every table and every function it
-- calls. The membership list is inlined so the owner does not need EXECUTE
-- on core.user_memberships. authservice calls session_principal only after
-- the password or LDAP bind has succeeded.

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
REVOKE ALL ON FUNCTION core.user_memberships(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.session_principal(bigint) FROM digi_user;
REVOKE ALL ON FUNCTION core.user_memberships(bigint) FROM digi_user;
GRANT EXECUTE ON FUNCTION core.session_principal(bigint) TO pragati_app;
GRANT EXECUTE ON FUNCTION core.user_memberships(bigint) TO pragati_app;

CREATE OR REPLACE FUNCTION core.set_role_permission(p_role_id bigint, p_permission_id bigint, p_grant boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_institute bigint;
  v_caller bigint;
  v_admin boolean;
BEGIN
  IF p_grant IS NULL THEN
    RAISE EXCEPTION 'grant_required' USING ERRCODE = '22023';
  END IF;
  v_caller := NULLIF(pg_catalog.current_setting('app.user_id', true), '')::bigint;
  SELECT r.institute_id INTO v_institute
  FROM core.role r
  WHERE r.role_id = p_role_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'role_not_found' USING ERRCODE = '23503';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM core.permission p WHERE p.permission_id = p_permission_id) THEN
    RAISE EXCEPTION 'permission_not_found' USING ERRCODE = '23503';
  END IF;
  SELECT EXISTS (
    SELECT 1
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE a.user_id = v_caller
      AND r.role_code = 'SYS_ADMIN'
      AND a.is_active
      AND a.revoked_at IS NULL
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
  ) INTO v_admin;
  IF v_institute IS NULL THEN
    IF NOT v_admin THEN
      RAISE EXCEPTION 'shared_role_requires_sys_admin' USING ERRCODE = '42501';
    END IF;
  ELSIF v_institute IS DISTINCT FROM NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint THEN
    RAISE EXCEPTION 'role_outside_institute' USING ERRCODE = '42501';
  END IF;
  IF p_grant THEN
    INSERT INTO core.role_permission (role_id, permission_id)
    VALUES (p_role_id, p_permission_id)
    ON CONFLICT (role_id, permission_id) DO NOTHING;
  ELSE
    DELETE FROM core.role_permission
    WHERE role_id = p_role_id AND permission_id = p_permission_id;
  END IF;
END;
$fn$;

REVOKE ALL ON FUNCTION core.set_role_permission(bigint, bigint, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.set_role_permission(bigint, bigint, boolean) FROM digi_user;
GRANT EXECUTE ON FUNCTION core.set_role_permission(bigint, bigint, boolean) TO pragati_app;

-- NULL institute_id on audit.audit_log is a sign-in event, not shared data.
-- Institutes cannot select those rows. A SYS_ADMIN session can.

CREATE OR REPLACE FUNCTION core.sign_in_audit()
RETURNS SETOF audit.audit_log
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE a.user_id = NULLIF(pg_catalog.current_setting('app.user_id', true), '')::bigint
      AND r.role_code = 'SYS_ADMIN'
      AND a.is_active
      AND a.revoked_at IS NULL
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
  ) THEN
    RAISE EXCEPTION 'sys_admin_required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT l.*
  FROM audit.audit_log l
  WHERE l.institute_id IS NULL
  ORDER BY l.audit_id;
END;
$fn$;

REVOKE ALL ON FUNCTION core.sign_in_audit() FROM PUBLIC;
REVOKE ALL ON FUNCTION core.sign_in_audit() FROM digi_user;
GRANT EXECUTE ON FUNCTION core.sign_in_audit() TO pragati_app;

COMMIT;

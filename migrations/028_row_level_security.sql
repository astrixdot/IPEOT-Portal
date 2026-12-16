-- Phase 0 row-level security.
-- ENABLE only. Do not FORCE, so the table owner (digi_user) still bypasses
-- the policies and can run migrations.
-- A NULL institute_id is shared data on the listed tables: readable, and not
-- changeable by an institute. audit.audit_log is the exception: a NULL row
-- there is a sign-in event and is not visible to an institute.
-- core.role_permission and audit.phase0_constraint_report stay without policies.

BEGIN;

DO $rls$
DECLARE
  r record;
  v_expr text := 'NULLIF(pg_catalog.current_setting(''app.institute_id'', true), '''')::bigint';
BEGIN
  FOR r IN
    SELECT n.nspname AS schema_name, c.relname AS table_name, a.attnotnull AS not_null
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'institute_id' AND NOT a.attisdropped
    WHERE c.relkind = 'r'
      AND n.nspname IN ('core', 'master', 'pragati', 'wf', 'doc', 'notif', 'audit', 'integ', 'rpt', 'proj')
    ORDER BY 1, 2
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', r.schema_name, r.table_name);

    IF r.schema_name = 'audit' AND r.table_name = 'audit_log' THEN
      EXECUTE 'DROP POLICY IF EXISTS p0_audit_select ON audit.audit_log';
      EXECUTE 'DROP POLICY IF EXISTS p0_audit_insert ON audit.audit_log';
      EXECUTE format(
        'CREATE POLICY p0_audit_select ON audit.audit_log FOR SELECT USING (institute_id = %s)',
        v_expr
      );
      EXECUTE format(
        'CREATE POLICY p0_audit_insert ON audit.audit_log FOR INSERT WITH CHECK (institute_id IS NULL OR institute_id = %s)',
        v_expr
      );

    ELSIF (r.schema_name, r.table_name) IN (
      ('core', 'role'),
      ('core', 'role_grant_rule'),
      ('master', 'lookup_value'),
      ('notif', 'notification_template'),
      ('integ', 'sync_run')
    ) THEN
      IF r.not_null THEN
        RAISE EXCEPTION 'shared table %.% has institute_id NOT NULL', r.schema_name, r.table_name;
      END IF;
      EXECUTE format('DROP POLICY IF EXISTS p0_shared_select ON %I.%I', r.schema_name, r.table_name);
      EXECUTE format('DROP POLICY IF EXISTS p0_shared_insert ON %I.%I', r.schema_name, r.table_name);
      EXECUTE format('DROP POLICY IF EXISTS p0_shared_update ON %I.%I', r.schema_name, r.table_name);
      EXECUTE format('DROP POLICY IF EXISTS p0_shared_delete ON %I.%I', r.schema_name, r.table_name);
      EXECUTE format(
        'CREATE POLICY p0_shared_select ON %I.%I FOR SELECT USING (institute_id IS NULL OR institute_id = %s)',
        r.schema_name, r.table_name, v_expr
      );
      EXECUTE format(
        'CREATE POLICY p0_shared_insert ON %I.%I FOR INSERT WITH CHECK (institute_id = %s)',
        r.schema_name, r.table_name, v_expr
      );
      EXECUTE format(
        'CREATE POLICY p0_shared_update ON %I.%I FOR UPDATE USING (institute_id = %s) WITH CHECK (institute_id = %s)',
        r.schema_name, r.table_name, v_expr, v_expr
      );
      EXECUTE format(
        'CREATE POLICY p0_shared_delete ON %I.%I FOR DELETE USING (institute_id = %s)',
        r.schema_name, r.table_name, v_expr
      );

    ELSE
      IF NOT r.not_null THEN
        RAISE EXCEPTION 'unexpected nullable institute_id on %.%', r.schema_name, r.table_name;
      END IF;
      EXECUTE format('DROP POLICY IF EXISTS p0_tenant_all ON %I.%I', r.schema_name, r.table_name);
      EXECUTE format(
        'CREATE POLICY p0_tenant_all ON %I.%I FOR ALL USING (institute_id = %s) WITH CHECK (institute_id = %s)',
        r.schema_name, r.table_name, v_expr, v_expr
      );
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relforcerowsecurity
      AND n.nspname IN ('core', 'master', 'pragati', 'wf', 'doc', 'notif', 'audit', 'integ', 'rpt', 'proj')
  ) THEN
    RAISE EXCEPTION 'row level security must not be forced';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'core' AND c.relname = 'role_permission' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'core.role_permission must not have row level security';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'audit' AND c.relname = 'phase0_constraint_report' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'audit.phase0_constraint_report must not have row level security';
  END IF;
END
$rls$;

COMMIT;

-- Reverse 028. Drops the Phase 0 policies and disables row-level security.
-- Does not change the application role. To point the services back at
-- digi_user, set PRAGATI_APP_USER and PRAGATI_APP_PASSWORD in env/ipeot.env
-- and recreate ipeot-authservice and ipeot-crudservice.

BEGIN;

DO $rls$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE policyname IN (
      'p0_tenant_all',
      'p0_shared_select', 'p0_shared_insert', 'p0_shared_update', 'p0_shared_delete',
      'p0_audit_select', 'p0_audit_insert'
    )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;

  FOR r IN
    SELECT n.nspname AS schema_name, c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r'
      AND c.relrowsecurity
      AND n.nspname IN ('core', 'master', 'pragati', 'wf', 'doc', 'notif', 'audit', 'integ', 'rpt', 'proj')
  LOOP
    EXECUTE format('ALTER TABLE %I.%I DISABLE ROW LEVEL SECURITY', r.schema_name, r.table_name);
  END LOOP;
END
$rls$;

COMMIT;

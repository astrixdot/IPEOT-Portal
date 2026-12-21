-- Shared integer id, on the same pattern as adb.adb_id_seq.
-- core.sequencer and core.number_series stay the document-number sequencer
-- (IPEOT/AWP/yy-yy/nnnn, IPEOT/UNS/..., IPEOT/ACK/...).
-- This sequence only supplies the integer primary key when a row is inserted
-- without an id. Existing ids are left unchanged. The next new id is 100000.

BEGIN;

CREATE SEQUENCE IF NOT EXISTS core.id_seq
  AS integer
  START WITH 100000
  INCREMENT BY 1
  MINVALUE 100000
  MAXVALUE 99999999
  CACHE 1;

DO $switch$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT n.nspname AS schema_name, c.relname AS table_name, a.attname AS column_name
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE a.attidentity <> ''
      AND NOT a.attisdropped
      AND c.relkind = 'r'
      AND n.nspname IN ('core', 'master', 'pragati', 'wf', 'doc', 'notif', 'audit', 'integ', 'rpt', 'proj')
    ORDER BY n.nspname, c.relname, a.attnum
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I ALTER COLUMN %I DROP IDENTITY IF EXISTS',
      r.schema_name, r.table_name, r.column_name
    );
    EXECUTE format(
      'ALTER TABLE %I.%I ALTER COLUMN %I SET DEFAULT nextval(%L)',
      r.schema_name, r.table_name, r.column_name, 'core.id_seq'
    );
  END LOOP;
END
$switch$;

COMMIT;

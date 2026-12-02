-- Drop legacy ipeot schema (superseded by Pravah Design v7: core/master/pravah/wf/…).
-- CASCADE removes all tables, types, functions, and sequences in the schema.

DROP SCHEMA IF EXISTS ipeot CASCADE;

-- Reverses 046. Laboratories, tests, template files and the change requests are lost.
BEGIN;
DROP TABLE IF EXISTS master.change_request;
DROP TABLE IF EXISTS master.change_rule;
DROP TABLE IF EXISTS master.template_file_version;
DROP TABLE IF EXISTS master.template_file;
DROP TABLE IF EXISTS master.lab_test;
DROP TABLE IF EXISTS master.laboratory;
-- Sardar's Department In-charge (PCC) assignment is left in place: it is a real role he holds.
COMMIT;

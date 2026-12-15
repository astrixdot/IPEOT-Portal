BEGIN;

ALTER TABLE master.form_field_column DROP CONSTRAINT IF EXISTS form_field_column_field_id_fkey;
ALTER TABLE master.form_field_column
  ADD CONSTRAINT form_field_column_field_id_fkey
  FOREIGN KEY (field_id) REFERENCES master.form_field (field_id) ON DELETE CASCADE;
ALTER TABLE master.form_field_column DROP CONSTRAINT IF EXISTS form_field_column_institute_field_column_key;
ALTER TABLE master.form_field_column
  ADD CONSTRAINT form_field_column_field_id_column_key_key UNIQUE (field_id, column_key);
ALTER TABLE master.form_field_column DROP CONSTRAINT IF EXISTS form_field_column_institute_id_fkey;
ALTER TABLE master.form_field_column DROP CONSTRAINT IF EXISTS p0_master_form_field_column_inst_pk;
ALTER TABLE master.form_field_column DROP COLUMN IF EXISTS institute_id;

ALTER TABLE master.form_field DROP CONSTRAINT IF EXISTS form_field_section_id_fkey;
ALTER TABLE master.form_field
  ADD CONSTRAINT form_field_section_id_fkey
  FOREIGN KEY (section_id) REFERENCES master.form_section (section_id) ON DELETE CASCADE;
ALTER TABLE master.form_field DROP CONSTRAINT IF EXISTS form_field_institute_field_key_key;
ALTER TABLE master.form_field ADD CONSTRAINT form_field_field_key_key UNIQUE (field_key);
ALTER TABLE master.form_field DROP CONSTRAINT IF EXISTS form_field_institute_id_fkey;
ALTER TABLE master.form_field DROP CONSTRAINT IF EXISTS p0_master_form_field_inst_pk;
ALTER TABLE master.form_field DROP COLUMN IF EXISTS institute_id;

ALTER TABLE master.form_section DROP CONSTRAINT IF EXISTS form_section_page_id_fkey;
ALTER TABLE master.form_section
  ADD CONSTRAINT form_section_page_id_fkey
  FOREIGN KEY (page_id) REFERENCES master.form_page (page_id) ON DELETE CASCADE;
ALTER TABLE master.form_section DROP CONSTRAINT IF EXISTS form_section_institute_id_fkey;
ALTER TABLE master.form_section DROP CONSTRAINT IF EXISTS p0_master_form_section_inst_pk;
ALTER TABLE master.form_page DROP CONSTRAINT IF EXISTS p0_master_form_page_inst_pk;
ALTER TABLE master.form_section DROP COLUMN IF EXISTS institute_id;

COMMIT;

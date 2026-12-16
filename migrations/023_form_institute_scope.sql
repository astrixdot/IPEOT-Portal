-- Phase 0. Give the form catalogue an institute scope.
-- field_key becomes unique per institute. Section and column gain institute_id
-- so they can take row-level security and composite foreign keys later.
-- Does not enable row-level security.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM master.form_section s
    LEFT JOIN master.form_page p ON p.page_id = s.page_id
    WHERE p.page_id IS NULL
  ) THEN
    RAISE EXCEPTION 'form_section has rows whose page is missing';
  END IF;
END $$;

ALTER TABLE master.form_section ADD COLUMN IF NOT EXISTS institute_id bigint;

UPDATE master.form_section s
SET institute_id = p.institute_id
FROM master.form_page p
WHERE p.page_id = s.page_id
  AND s.institute_id IS NULL;

ALTER TABLE master.form_section ALTER COLUMN institute_id SET NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'form_section_institute_id_fkey') THEN
    ALTER TABLE master.form_section
      ADD CONSTRAINT form_section_institute_id_fkey
      FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_form_page_inst_pk') THEN
    ALTER TABLE master.form_page ADD CONSTRAINT p0_master_form_page_inst_pk UNIQUE (institute_id, page_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_form_section_inst_pk') THEN
    ALTER TABLE master.form_section ADD CONSTRAINT p0_master_form_section_inst_pk UNIQUE (institute_id, section_id);
  END IF;
END $$;

ALTER TABLE master.form_section DROP CONSTRAINT IF EXISTS form_section_page_id_fkey;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'form_section_page_id_fkey') THEN
    ALTER TABLE master.form_section
      ADD CONSTRAINT form_section_page_id_fkey
      FOREIGN KEY (institute_id, page_id)
      REFERENCES master.form_page (institute_id, page_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;

ALTER TABLE master.form_field ADD COLUMN IF NOT EXISTS institute_id bigint;

UPDATE master.form_field f
SET institute_id = s.institute_id
FROM master.form_section s
WHERE s.section_id = f.section_id
  AND f.institute_id IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM master.form_field WHERE institute_id IS NULL) THEN
    RAISE EXCEPTION 'form_field has rows whose section is missing';
  END IF;
END $$;

ALTER TABLE master.form_field ALTER COLUMN institute_id SET NOT NULL;

ALTER TABLE master.form_field DROP CONSTRAINT IF EXISTS form_field_field_key_key;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'form_field_institute_field_key_key') THEN
    ALTER TABLE master.form_field
      ADD CONSTRAINT form_field_institute_field_key_key UNIQUE (institute_id, field_key);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'form_field_institute_id_fkey') THEN
    ALTER TABLE master.form_field
      ADD CONSTRAINT form_field_institute_id_fkey
      FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_form_field_inst_pk') THEN
    ALTER TABLE master.form_field ADD CONSTRAINT p0_master_form_field_inst_pk UNIQUE (institute_id, field_id);
  END IF;
END $$;

ALTER TABLE master.form_field DROP CONSTRAINT IF EXISTS form_field_section_id_fkey;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'form_field_section_id_fkey') THEN
    ALTER TABLE master.form_field
      ADD CONSTRAINT form_field_section_id_fkey
      FOREIGN KEY (institute_id, section_id)
      REFERENCES master.form_section (institute_id, section_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;

ALTER TABLE master.form_field_column ADD COLUMN IF NOT EXISTS institute_id bigint;

UPDATE master.form_field_column c
SET institute_id = f.institute_id
FROM master.form_field f
WHERE f.field_id = c.field_id
  AND c.institute_id IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM master.form_field_column WHERE institute_id IS NULL) THEN
    RAISE EXCEPTION 'form_field_column has rows whose field is missing';
  END IF;
END $$;

ALTER TABLE master.form_field_column ALTER COLUMN institute_id SET NOT NULL;

ALTER TABLE master.form_field_column DROP CONSTRAINT IF EXISTS form_field_column_field_id_column_key_key;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'form_field_column_institute_field_column_key') THEN
    ALTER TABLE master.form_field_column
      ADD CONSTRAINT form_field_column_institute_field_column_key
      UNIQUE (institute_id, field_id, column_key);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'form_field_column_institute_id_fkey') THEN
    ALTER TABLE master.form_field_column
      ADD CONSTRAINT form_field_column_institute_id_fkey
      FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_form_field_column_inst_pk') THEN
    ALTER TABLE master.form_field_column
      ADD CONSTRAINT p0_master_form_field_column_inst_pk UNIQUE (institute_id, column_id);
  END IF;
END $$;

ALTER TABLE master.form_field_column DROP CONSTRAINT IF EXISTS form_field_column_field_id_fkey;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'form_field_column_field_id_fkey') THEN
    ALTER TABLE master.form_field_column
      ADD CONSTRAINT form_field_column_field_id_fkey
      FOREIGN KEY (institute_id, field_id)
      REFERENCES master.form_field (institute_id, field_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;

ALTER TABLE master.form_section VALIDATE CONSTRAINT form_section_page_id_fkey;
ALTER TABLE master.form_field VALIDATE CONSTRAINT form_field_section_id_fkey;
ALTER TABLE master.form_field_column VALIDATE CONSTRAINT form_field_column_field_id_fkey;

COMMIT;

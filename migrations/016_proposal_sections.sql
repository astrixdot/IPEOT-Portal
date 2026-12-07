-- Proposal body stored the way ADB stores one: a form catalogue
-- (page → section → field → table column) and one jsonb answer row per section.
-- Standard columns on pragati.proposal_version stay as a mirror for the existing screens.
-- Live schema name is pragati (the design document called this pravah).

BEGIN;

CREATE TABLE IF NOT EXISTS master.form_page (
  page_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  page_key text NOT NULL,
  name text NOT NULL,
  required boolean NOT NULL DEFAULT false,
  position int NOT NULL,
  applies_to text[] NOT NULL DEFAULT ARRAY['SCHEDULED','UNSCHEDULED','SHORT_TERM'],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, page_key)
);

CREATE TABLE IF NOT EXISTS master.form_section (
  section_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_id bigint NOT NULL REFERENCES master.form_page (page_id) ON DELETE CASCADE,
  prefix text NOT NULL,
  name text NOT NULL,
  roles jsonb NOT NULL DEFAULT '{"rw":["proposer"]}'::jsonb,
  position int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id, prefix)
);

CREATE TABLE IF NOT EXISTS master.form_field (
  field_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  section_id bigint NOT NULL REFERENCES master.form_section (section_id) ON DELETE CASCADE,
  field_key text NOT NULL UNIQUE,
  name text NOT NULL,
  label text NOT NULL,
  field_type text NOT NULL,
  placeholder text,
  required boolean NOT NULL DEFAULT false,
  default_value text,
  options jsonb,
  position int NOT NULL,
  version_column text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS master.form_field_column (
  column_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  field_id bigint NOT NULL REFERENCES master.form_field (field_id) ON DELETE CASCADE,
  column_key varchar(50) NOT NULL,
  name varchar(255) NOT NULL,
  label varchar(255) NOT NULL,
  column_type varchar(50) NOT NULL,
  placeholder text,
  required boolean NOT NULL DEFAULT false,
  default_value text,
  options jsonb,
  position int NOT NULL DEFAULT 1,
  formula text,
  width int NOT NULL DEFAULT 150,
  alignment varchar(20) NOT NULL DEFAULT 'left',
  validation_rules jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (field_id, column_key)
);

CREATE INDEX IF NOT EXISTS form_field_column_field_idx ON master.form_field_column (field_id);

CREATE TABLE IF NOT EXISTS pragati.proposal_section (
  ps_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id) ON DELETE CASCADE,
  version_id bigint NOT NULL REFERENCES pragati.proposal_version (version_id) ON DELETE CASCADE,
  section_id bigint NOT NULL REFERENCES master.form_section (section_id),
  data jsonb NOT NULL DEFAULT '{"contents":[]}'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  user_id bigint REFERENCES core.user_account (user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (version_id, section_id)
);

CREATE INDEX IF NOT EXISTS proposal_section_proposal_idx ON pragati.proposal_section (proposal_id);

CREATE TABLE IF NOT EXISTS pragati.proposal_section_snapshot (
  snapshot_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id) ON DELETE CASCADE,
  version_id bigint NOT NULL REFERENCES pragati.proposal_version (version_id) ON DELETE CASCADE,
  source_ps_id bigint NOT NULL,
  section_id bigint NOT NULL,
  version_no int NOT NULL,
  data jsonb NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  user_id bigint,
  snapped_at timestamptz NOT NULL DEFAULT now()
);

-- Per-proposal submit event. Distinct from pragati.awp_submission, which is the work-centre pack.
CREATE TABLE IF NOT EXISTS pragati.proposal_submission (
  submission_event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id) ON DELETE CASCADE,
  version_id bigint REFERENCES pragati.proposal_version (version_id),
  submitted_at timestamptz,
  submitted_by bigint REFERENCES core.user_account (user_id),
  evaluation_deadline timestamptz,
  evaluation_completed_at timestamptz,
  voting_status text,
  final_status text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- IPEOT study form. Same shape as ADB pages / sections / fields, with this portal's questions.
INSERT INTO master.form_page (institute_id, page_key, name, required, position, applies_to)
SELECT i.institute_id, v.page_key, v.name, v.required, v.position, v.applies_to
FROM core.institute i
CROSS JOIN (VALUES
  ('proposal', 'Proposal', true, 1, ARRAY['SCHEDULED','UNSCHEDULED','SHORT_TERM']::text[]),
  ('study', 'Study', true, 2, ARRAY['SCHEDULED','UNSCHEDULED','SHORT_TERM']::text[]),
  ('urgency', 'Urgency and samples', true, 3, ARRAY['UNSCHEDULED','SHORT_TERM']::text[]),
  ('equipment', 'Equipment', false, 4, ARRAY['SCHEDULED','UNSCHEDULED','SHORT_TERM']::text[])
) AS v(page_key, name, required, position, applies_to)
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM master.form_page p WHERE p.institute_id = i.institute_id AND p.page_key = v.page_key
  );

INSERT INTO master.form_section (page_id, prefix, name, position)
SELECT p.page_id, v.prefix, v.name, v.position
FROM master.form_page p
JOIN core.institute i ON i.institute_id = p.institute_id AND i.institute_code = 'IPEOT'
JOIN (VALUES
  ('proposal', '1a', 'Proposal title', 1),
  ('proposal', '1b', 'Background and reasons', 2),
  ('proposal', '1c', 'Installation', 3),
  ('study', '2a', 'Scope of work', 1),
  ('study', '2b', 'Expected deliverables', 2),
  ('study', '2c', 'Envisaged benefit', 3),
  ('urgency', '3a', 'Urgency justification', 1),
  ('urgency', '3b', 'Required by', 2),
  ('urgency', '3c', 'Samples to send', 3),
  ('urgency', '3d', 'Sample description', 4),
  ('equipment', '4a', 'Equipment', 1)
) AS v(page_key, prefix, name, position) ON v.page_key = p.page_key
WHERE NOT EXISTS (
  SELECT 1 FROM master.form_section s WHERE s.page_id = p.page_id AND s.prefix = v.prefix
);

INSERT INTO master.form_field (
  section_id, field_key, name, label, field_type, required, position, version_column, placeholder
)
SELECT s.section_id, v.field_key, v.name, v.label, v.field_type, v.required, 1, v.version_column, v.placeholder
FROM master.form_section s
JOIN master.form_page p ON p.page_id = s.page_id
JOIN core.institute i ON i.institute_id = p.institute_id AND i.institute_code = 'IPEOT'
JOIN (VALUES
  ('1a', 'field-title', 'title', 'Project title', 'text', true, 'title', NULL),
  ('1b', 'field-background', 'backgroundReasons', 'Background and reasons', 'richtext', true, 'background_reasons', NULL),
  ('1c', 'field-installation', 'installationText', 'Installation', 'text', false, 'installation_text', 'GGS, CTF, or platform'),
  ('2a', 'field-scope', 'scopeOfWork', 'Scope of work', 'richtext', true, 'scope_of_work', NULL),
  ('2b', 'field-deliverables', 'expectedDeliverables', 'Expected deliverables', 'richtext', false, 'expected_deliverables', NULL),
  ('2c', 'field-benefit', 'envisagedBenefit', 'Envisaged benefit', 'richtext', false, 'envisaged_benefit', NULL),
  ('3a', 'field-urgency', 'urgencyJustification', 'Urgency justification', 'richtext', true, 'urgency_justification', NULL),
  ('3b', 'field-required-by', 'requiredByDate', 'Required by', 'date', false, 'required_by_date', NULL),
  ('3c', 'field-samples', 'samplesToSend', 'Samples to send', 'boolean', false, 'samples_to_send', NULL),
  ('3d', 'field-sample-description', 'sampleDescription', 'Sample description', 'text', false, 'sample_description', NULL),
  ('4a', 'field-equipment', 'equipment', 'Equipment', 'table', false, NULL, NULL)
) AS v(prefix, field_key, name, label, field_type, required, version_column, placeholder)
  ON v.prefix = s.prefix
WHERE NOT EXISTS (SELECT 1 FROM master.form_field f WHERE f.field_key = v.field_key);

INSERT INTO master.form_field_column (field_id, column_key, name, label, column_type, position, width, alignment)
SELECT f.field_id, v.column_key, v.name, v.label, v.column_type, v.position, v.width, v.alignment
FROM master.form_field f
JOIN (VALUES
  ('field-equipment', 'col-1', 'equipment_name', 'Equipment', 'text', 1, 180, 'left'),
  ('field-equipment', 'col-2', 'make', 'Make', 'text', 2, 120, 'left'),
  ('field-equipment', 'col-3', 'model', 'Model', 'text', 3, 120, 'left'),
  ('field-equipment', 'col-4', 'tag_no', 'Tag no.', 'text', 4, 100, 'left'),
  ('field-equipment', 'col-5', 'details', 'Details', 'text', 5, 220, 'left')
) AS v(field_key, column_key, name, label, column_type, position, width, alignment)
  ON v.field_key = f.field_key
WHERE NOT EXISTS (
  SELECT 1 FROM master.form_field_column c WHERE c.field_id = f.field_id AND c.column_key = v.column_key
);

-- One answer row per section, contents shaped like ADB proposal_section.data.
INSERT INTO pragati.proposal_section (institute_id, proposal_id, version_id, section_id, data, user_id)
SELECT v.institute_id, v.proposal_id, v.version_id, s.section_id,
  jsonb_build_object(
    'contents',
    jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object(
        'id', f.field_id,
        'name', f.name,
        'type', f.field_type,
        'label', f.label,
        'required', f.required,
        'placeholder', f.placeholder,
        'value', CASE f.version_column
          WHEN 'title' THEN to_jsonb(v.title)
          WHEN 'background_reasons' THEN to_jsonb(v.background_reasons)
          WHEN 'installation_text' THEN to_jsonb(v.installation_text)
          WHEN 'scope_of_work' THEN to_jsonb(v.scope_of_work)
          WHEN 'expected_deliverables' THEN to_jsonb(v.expected_deliverables)
          WHEN 'envisaged_benefit' THEN to_jsonb(v.envisaged_benefit)
          WHEN 'urgency_justification' THEN to_jsonb(v.urgency_justification)
          WHEN 'required_by_date' THEN to_jsonb(v.required_by_date)
          WHEN 'samples_to_send' THEN to_jsonb(v.samples_to_send)
          WHEN 'sample_description' THEN to_jsonb(v.sample_description)
          ELSE 'null'::jsonb
        END
      ))
    )
  ),
  v.created_by
FROM pragati.proposal_version v
JOIN pragati.proposal p ON p.proposal_id = v.proposal_id
JOIN master.project_category cat ON cat.category_id = p.category_id
JOIN master.form_field f ON f.field_type <> 'table'
JOIN master.form_section s ON s.section_id = f.section_id
JOIN master.form_page pg ON pg.page_id = s.page_id
  AND pg.institute_id = p.institute_id
  AND cat.category_code = ANY (pg.applies_to)
WHERE NOT EXISTS (
  SELECT 1 FROM pragati.proposal_section ps
  WHERE ps.version_id = v.version_id AND ps.section_id = s.section_id
);

INSERT INTO pragati.proposal_section (institute_id, proposal_id, version_id, section_id, data, user_id)
SELECT v.institute_id, v.proposal_id, v.version_id, s.section_id,
  jsonb_build_object(
    'contents',
    jsonb_build_array(
      jsonb_build_object(
        'id', f.field_id,
        'name', f.name,
        'type', 'table',
        'label', f.label,
        'required', f.required,
        'value', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'equipment_name', e.equipment_name,
            'make', e.make,
            'model', e.model,
            'tag_no', e.tag_no,
            'details', e.details
          ) ORDER BY e.equipment_row_id)
          FROM pragati.proposal_equipment e WHERE e.version_id = v.version_id
        ), '[]'::jsonb),
        'metadata', jsonb_build_object(
          'columns', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'key', c.name,
              'name', c.name,
              'type', c.column_type,
              'label', c.label,
              'width', c.width,
              'position', c.position,
              'required', c.required,
              'alignment', c.alignment,
              'formula', c.formula,
              'options', c.options,
              'placeholder', c.placeholder,
              'default_value', c.default_value,
              'validation_rules', c.validation_rules,
              'notes', c.notes
            ) ORDER BY c.position)
            FROM master.form_field_column c WHERE c.field_id = f.field_id
          ), '[]'::jsonb)
        )
      )
    )
  ),
  v.created_by
FROM pragati.proposal_version v
JOIN pragati.proposal p ON p.proposal_id = v.proposal_id
JOIN master.form_field f ON f.field_key = 'field-equipment'
JOIN master.form_section s ON s.section_id = f.section_id
JOIN master.form_page pg ON pg.page_id = s.page_id AND pg.institute_id = p.institute_id
WHERE NOT EXISTS (
  SELECT 1 FROM pragati.proposal_section ps
  WHERE ps.version_id = v.version_id AND ps.section_id = s.section_id
);

COMMIT;

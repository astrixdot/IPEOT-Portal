-- Real IPEOT master data from somya-dev commit 21697d9 (027_proposal_form_fields.sql).
-- Numbered from 036 so it does not replace the D&T migrations 022-034.
-- Loaded after 035 has removed the IPEOT demo rows. DNT is not updated.

-- Slide headings from the B&S and Ahmedabad SST AWP decks.
-- master.proposal_form_field is the flat field list. These headings are the
-- same on every project slide, so they are not tied to one job type.
-- The answers themselves stay on pragati.proposal_version.

BEGIN;

INSERT INTO master.proposal_form_field (
  institute_id, project_type_id, field_key, field_label, data_type, is_required, display_order
)
SELECT i.institute_id, NULL, v.field_key, v.field_label, v.data_type, v.is_required, v.display_order
FROM core.institute i
JOIN (VALUES
  ('project_title',            'Project Title',                                      'text', true,  1),
  ('background_reasons',       'Background/ Reasons for sponsoring / Challenges',    'text', true,  2),
  ('scope_and_deliverables',   'Scope of work & expected deliverables',              'text', true,  3),
  ('envisaged_benefit',        'Envisaged Benefit',                                  'text', true,  4),
  ('project_coordinator',      'Project Coordinator',                                'text', true,  5),
  ('project_no',               'Project No.',                                        'text', false, 6)
) AS v(field_key, field_label, data_type, is_required, display_order)
  ON true
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM master.proposal_form_field f
    WHERE f.institute_id = i.institute_id
      AND f.project_type_id IS NULL
      AND f.field_key = v.field_key
  );

COMMIT;

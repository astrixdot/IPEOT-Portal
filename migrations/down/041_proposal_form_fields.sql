-- Reverse 041. Removes the six IPEOT slide headings. DNT fields are not stored here.

BEGIN;

DELETE FROM master.proposal_form_field f
USING core.institute i
WHERE f.institute_id = i.institute_id
  AND i.institute_code = 'IPEOT'
  AND f.project_type_id IS NULL
  AND f.field_key IN (
    'project_title',
    'background_reasons',
    'scope_and_deliverables',
    'envisaged_benefit',
    'project_coordinator',
    'project_no'
  );

COMMIT;

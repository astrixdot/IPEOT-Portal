-- PCC master-data wireframe designations for the 14 named officers.
-- The organogram load stored a higher grade for several heads of department.
-- Only a designation that differs from the wireframe is changed. Names and roles stay.

BEGIN;

UPDATE core.user_account AS u
SET designation = v.designation, updated_at = now()
FROM (VALUES
  ('83815', 'GM (P)'),
  ('83845', 'GM (P)'),
  ('83154', 'GM (P)'),
  ('82150', 'GM (P)'),
  ('81577', 'GM (P)'),
  ('70307', 'GM (P)'),
  ('125668', 'EE (P)')
) AS v(cpf_no, designation)
WHERE u.cpf_no = v.cpf_no
  AND u.designation IS DISTINCT FROM v.designation;

COMMIT;

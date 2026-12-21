-- Restores the organogram designations replaced by 045.

BEGIN;

UPDATE core.user_account AS u
SET designation = v.designation, updated_at = now()
FROM (VALUES
  ('83815', 'CGM (P)'),
  ('83845', 'CGM (P)'),
  ('83154', 'CGM (P)'),
  ('82150', 'CGM (P)'),
  ('81577', 'CGM (Civil)'),
  ('70307', 'CGM (P)'),
  ('125668', 'SE (P)')
) AS v(cpf_no, designation)
WHERE u.cpf_no = v.cpf_no
  AND u.designation IS DISTINCT FROM v.designation;

COMMIT;

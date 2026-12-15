-- Reverse 038. Gurmeet Singh Makkar (70108) and C.H. Sardar (94428) stay,
-- because 036 also loads them. Apply before down/036.

BEGIN;

DO $down$
BEGIN
  CREATE TEMP TABLE seed_user ON COMMIT DROP AS
  SELECT u.user_id, u.cpf_no
  FROM core.user_account u
  WHERE u.cpf_no IN ('70108', '94428', '104769', '133540');

  IF EXISTS (
    SELECT 1 FROM seed_user s
    JOIN core.user_institute_membership m ON m.user_id = s.user_id
    JOIN core.institute i ON i.institute_id = m.institute_id
    WHERE i.institute_code = 'DNT'
  ) THEN
    RAISE EXCEPTION '038 down refused: a PCC CPF also belongs to DNT';
  END IF;

  DELETE FROM core.user_role_assignment a
  USING seed_user s, core.institute i, core.role r
  WHERE a.user_id = s.user_id
    AND a.institute_id = i.institute_id
    AND i.institute_code = 'IPEOT'
    AND a.role_id = r.role_id
    AND r.role_code = 'PCC_AWP_CELL'
    AND r.institute_id IS NULL;

  DELETE FROM core.user_institute_membership m
  USING seed_user s, core.institute i
  WHERE m.user_id = s.user_id
    AND m.institute_id = i.institute_id
    AND i.institute_code = 'IPEOT'
    AND s.cpf_no IN ('104769', '133540');

  DELETE FROM core.user_account u
  USING seed_user s
  WHERE u.user_id = s.user_id
    AND s.cpf_no IN ('104769', '133540')
    AND NOT EXISTS (SELECT 1 FROM core.user_institute_membership m WHERE m.user_id = u.user_id)
    AND NOT EXISTS (SELECT 1 FROM core.user_role_assignment a WHERE a.user_id = u.user_id);
END
$down$;

COMMIT;

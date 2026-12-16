-- Removes the IPEOT test users created by 043. Does not restore anything else.
-- Refuses if one of those CPFs also belongs to DNT.

BEGIN;

DO $down$
BEGIN
  CREATE TEMP TABLE demo_user ON COMMIT DROP AS
  SELECT u.user_id
  FROM core.user_account u
  WHERE u.cpf_no ~ '^1000(0[0-9]|1[0-9]|2[0-1])$';

  IF EXISTS (
    SELECT 1 FROM demo_user d
    JOIN core.user_institute_membership m ON m.user_id = d.user_id
    JOIN core.institute i ON i.institute_id = m.institute_id
    WHERE i.institute_code = 'DNT'
  ) THEN
    RAISE EXCEPTION '043 down refused: a demo CPF also belongs to DNT';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pragati.proposal p
    WHERE p.submitted_by IN (SELECT user_id FROM demo_user)
       OR p.wc_coordinator_user_id IN (SELECT user_id FROM demo_user)
       OR p.created_by IN (SELECT user_id FROM demo_user)
  ) THEN
    RAISE EXCEPTION '043 down refused: a demo user is still named on a proposal';
  END IF;

  UPDATE core.user_role_assignment SET granted_by_user_id = NULL
  WHERE granted_by_user_id IN (SELECT user_id FROM demo_user);
  UPDATE core.user_role_assignment SET revoked_by = NULL
  WHERE revoked_by IN (SELECT user_id FROM demo_user);

  DELETE FROM core.user_role_assignment WHERE user_id IN (SELECT user_id FROM demo_user);
  DELETE FROM core.user_institute_membership WHERE user_id IN (SELECT user_id FROM demo_user);
  DELETE FROM core.user_account WHERE user_id IN (SELECT user_id FROM demo_user);
END
$down$;

COMMIT;

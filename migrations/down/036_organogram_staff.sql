-- Reverse 036. Apply after down/037. Does not restore the IPEOT demo users.
-- Digital & Technology memberships are left in place.

BEGIN;

DO $down$
DECLARE
  v_ipeot bigint;
BEGIN
  SELECT institute_id INTO v_ipeot FROM core.institute WHERE institute_code = 'IPEOT';

  CREATE TEMP TABLE seed_user ON COMMIT DROP AS
  SELECT u.user_id
  FROM core.user_account u
  WHERE u.cpf_no IN (
    '73569','133660','83245','64806','96031','96172','125370',
    '83815','105438','91988','125813','95649','83845','96004','78248',
    '83154','105016','127077','82150','96022','104786','81577','122413',
    '106020','70307','82361','70108','94428','83170'
  );

  IF EXISTS (
    SELECT 1 FROM seed_user s
    JOIN core.user_institute_membership m ON m.user_id = s.user_id
    JOIN core.institute i ON i.institute_id = m.institute_id
    WHERE i.institute_code = 'DNT'
  ) THEN
    RAISE EXCEPTION '036 down refused: an organogram CPF also belongs to DNT';
  END IF;

  UPDATE master.department d
  SET department_name = 'Dept-II: Surface Facilities, Process Engg. and Risk & Reliability Engg.',
      updated_at = now()
  WHERE d.institute_id = v_ipeot AND d.department_code = 'D2';

  UPDATE master.department d
  SET section_name = '—', updated_at = now()
  WHERE d.institute_id = v_ipeot AND d.department_code IN ('D7', 'TSG');

  DELETE FROM master.project_type pt
  USING master.department d
  WHERE pt.department_id = d.department_id
    AND d.institute_id = v_ipeot
    AND pt.type_code = 'D2-16'
    AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.project_type_id = pt.project_type_id)
    AND NOT EXISTS (SELECT 1 FROM proj.project j WHERE j.project_type_id = pt.project_type_id);

  DELETE FROM core.user_role_assignment a
  WHERE a.institute_id = v_ipeot AND a.user_id IN (SELECT user_id FROM seed_user);

  DELETE FROM core.user_institute_membership m
  WHERE m.institute_id = v_ipeot AND m.user_id IN (SELECT user_id FROM seed_user);

  UPDATE core.user_role_assignment SET granted_by_user_id = NULL
  WHERE granted_by_user_id IN (SELECT user_id FROM seed_user);
  UPDATE core.user_role_assignment SET revoked_by = NULL
  WHERE revoked_by IN (SELECT user_id FROM seed_user);

  DELETE FROM core.user_account u
  WHERE u.user_id IN (SELECT user_id FROM seed_user)
    AND NOT EXISTS (SELECT 1 FROM core.user_institute_membership m WHERE m.user_id = u.user_id)
    AND NOT EXISTS (SELECT 1 FROM core.user_role_assignment a WHERE a.user_id = u.user_id);
END
$down$;

COMMIT;

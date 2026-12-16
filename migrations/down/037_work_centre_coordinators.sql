-- Reverse 037. Apply after down/039 and before down/036.
-- Puts the placeholder codes MEH and AHM back and removes the centres this file added.
-- A centre that is still referenced is left in place.

BEGIN;

DO $down$
BEGIN
  CREATE TEMP TABLE seed_user ON COMMIT DROP AS
  SELECT u.user_id
  FROM core.user_account u
  WHERE u.cpf_no IN (
    '81575','105442','138236','106001','70328','105893','105025','82312','125668',
    '137117','125103','95810','132407','123345','106109','83094','135450','83122',
    '93187','93158','82051','123410','67854','76257','106026','70235','95811',
    '123546','121851'
  );

  IF EXISTS (
    SELECT 1 FROM seed_user s
    JOIN core.user_institute_membership m ON m.user_id = s.user_id
    JOIN core.institute i ON i.institute_id = m.institute_id
    WHERE i.institute_code = 'DNT'
  ) THEN
    RAISE EXCEPTION '037 down refused: a coordinator CPF also belongs to DNT';
  END IF;

  DELETE FROM core.user_role_assignment a
  USING seed_user s, core.institute i, core.role r
  WHERE a.user_id = s.user_id
    AND a.institute_id = i.institute_id
    AND i.institute_code = 'IPEOT'
    AND a.role_id = r.role_id
    AND r.role_code = 'WC_COORDINATOR'
    AND r.institute_id IS NULL;

  DELETE FROM core.user_institute_membership m
  USING seed_user s, core.institute i
  WHERE m.user_id = s.user_id
    AND m.institute_id = i.institute_id
    AND i.institute_code = 'IPEOT';

  UPDATE core.user_role_assignment SET granted_by_user_id = NULL
  WHERE granted_by_user_id IN (SELECT user_id FROM seed_user);
  UPDATE core.user_role_assignment SET revoked_by = NULL
  WHERE revoked_by IN (SELECT user_id FROM seed_user);
  UPDATE proj.project SET chief_investigator_user_id = NULL
  WHERE chief_investigator_user_id IN (SELECT user_id FROM seed_user);
  UPDATE pragati.awp_item SET ci_user_id = NULL
  WHERE ci_user_id IN (SELECT user_id FROM seed_user);

  DELETE FROM core.user_account u
  WHERE u.user_id IN (SELECT user_id FROM seed_user)
    AND NOT EXISTS (SELECT 1 FROM core.user_institute_membership m WHERE m.user_id = u.user_id)
    AND NOT EXISTS (SELECT 1 FROM core.user_role_assignment a WHERE a.user_id = u.user_id);

  CREATE TEMP TABLE added_centre ON COMMIT DROP AS
  SELECT w.work_centre_id
  FROM master.work_centre w
  WHERE w.work_centre_code IN (
    'PZ','AA','AN','SB','BS','DP','CA','CY','KK','CB','CM','CC','CD','CJ','CK','CM-MUM','CV',
    'BP','CH','BL','DD','DL','KA','GV','PG','HZ','ID','IE','IB','IT','IO','IP','GO','IR','JD',
    'JV','DV','JS','JC','JF','JK','JM','JP','JB','KG','MB','MU','NH','NC','ND','NJ','NK','NM',
    'NV','OB','DR','ER','LG','LS','WL','IM','OV','RJ','PC','PJ','PK','PB','RO','RN','SW','SI',
    'PS','AG','UR','BD','BW','WO','WN','EP','CW','WSS','WSM','MRS','AIMS','PIP','IMR'
  );

  DELETE FROM master.installation n
  WHERE n.work_centre_id IN (SELECT work_centre_id FROM added_centre)
    AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.installation_id = n.installation_id);

  DELETE FROM master.work_centre w
  WHERE w.work_centre_id IN (SELECT work_centre_id FROM added_centre)
    AND NOT EXISTS (SELECT 1 FROM core.user_account u WHERE u.work_centre_id = w.work_centre_id)
    AND NOT EXISTS (SELECT 1 FROM pragati.proposal p WHERE p.work_centre_id = w.work_centre_id)
    AND NOT EXISTS (SELECT 1 FROM proj.project p WHERE p.work_centre_id = w.work_centre_id)
    AND NOT EXISTS (SELECT 1 FROM core.user_role_assignment a WHERE a.work_centre_id = w.work_centre_id);

  UPDATE master.work_centre
  SET work_centre_code = 'MEH', work_centre_name = 'Mehsana Asset', updated_at = now()
  WHERE work_centre_code = 'MH';
  UPDATE master.work_centre
  SET work_centre_code = 'AHM', work_centre_name = 'Ahmedabad Asset', updated_at = now()
  WHERE work_centre_code = 'AM';
END
$down$;

COMMIT;

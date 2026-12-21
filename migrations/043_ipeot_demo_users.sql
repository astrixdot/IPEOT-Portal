-- IPEOT test users from the earlier demo seed (011 and 021).
-- Accounts and roles only. The demo proposals, smoke rows, and AWP-2027-28 cycle stay out.
-- Mehsana is MH in the real work-centre list, so the old MEH assignments point there.
-- DNT memberships are not created or changed.

BEGIN;

DO $load$
DECLARE
  v_ipeot bigint;
  v_wc bigint;
  v_dnt int;
BEGIN
  SELECT institute_id INTO v_ipeot FROM core.institute WHERE institute_code = 'IPEOT';
  SELECT work_centre_id INTO v_wc FROM master.work_centre WHERE work_centre_code = 'MH';
  IF v_ipeot IS NULL OR v_wc IS NULL THEN
    RAISE EXCEPTION 'IPEOT or Mehsana (MH) is missing';
  END IF;

  SELECT count(*) INTO v_dnt
  FROM pragati.proposal p
  JOIN core.institute i ON i.institute_id = p.institute_id
  WHERE i.institute_code = 'DNT';

  IF EXISTS (
    SELECT 1
    FROM core.user_account u
    JOIN core.user_institute_membership m ON m.user_id = u.user_id
    JOIN core.institute i ON i.institute_id = m.institute_id
    WHERE i.institute_code = 'DNT'
      AND u.cpf_no ~ '^1000(0[0-9]|1[0-9]|2[0-1])$'
  ) THEN
    RAISE EXCEPTION 'refusing to recreate a demo CPF that already belongs to DNT';
  END IF;

  INSERT INTO core.user_account (
    cpf_no, sso_principal, full_name, email, mobile_no, designation,
    work_centre_id, home_institute_id, org_unit_name, password_hash, is_active
  )
  SELECT v.cpf, v.cpf, v.name, v.email, v.mobile, v.desig,
         CASE WHEN v.on_wc THEN v_wc END, v_ipeot, v.org,
         '$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi', true
  FROM (VALUES
    ('100001', 'Portal Admin',    'admin@ipeot.local',           '9999900001', 'GM (IT)',         false, 'IPEOT HQ'),
    ('100002', 'PCC Officer',     'pcc@ipeot.local',             '9999900002', 'Manager (PCC)',   false, 'PCC Cell'),
    ('100010', 'Rakesh Mehta',    'rakesh.mehta@ongc.co.in',     '9999900010', 'CE (P)',          true,  'Surface Team'),
    ('100011', 'Anita Shah',      'anita.shah@ongc.co.in',       '9999900011', 'CE (Chem)',       true,  'Chemistry Lab, CTF'),
    ('100012', 'Vikram Patel',    'vikram.patel@ongc.co.in',     '9999900012', 'EE (P)',          true,  'Well Services'),
    ('100013', 'Suresh Desai',    'suresh.desai@ongc.co.in',     '9999900013', 'ED – Asset Manager', true, 'Mehsana Asset'),
    ('100014', 'Incoming Coord',  'incoming.coord@ongc.co.in',   '9999900014', 'SE (P)',          true,  'Surface Team'),
    ('100015', 'Manoj Verma',     'manoj.verma@ongc.co.in',      NULL,         'DGM (P)',         true,  'Surface Team, GGS-III'),
    ('100016', 'Pradeep Joshi',   'pradeep.joshi@ongc.co.in',    NULL,         'DGM (P)',         true,  'I/C GGS-IV'),
    ('100017', 'Kiran Rao',       'kiran.rao@ongc.co.in',        NULL,         'GGM (P)',         true,  'Surface Manager'),
    ('100018', 'Meera Iyer',      'meera.iyer@ongc.co.in',       NULL,         'CGM (P)',         true,  'Subsurface Manager'),
    ('100019', 'Nitin Kulkarni',  'nitin.kulkarni@ongc.co.in',   NULL,         'SE (P)',          true,  'GGS-II (transferred out)'),
    ('100020', 'Harish Bhatt',    'harish.bhatt@ongc.co.in',     NULL,         'CE (P)',          true,  'Surface Team'),
    ('100021', 'Amit Trivedi',    'amit.trivedi@ongc.co.in',     NULL,         'CE (P)',          true,  'Corrosion Section')
  ) AS v(cpf, name, email, mobile, desig, on_wc, org)
  WHERE NOT EXISTS (SELECT 1 FROM core.user_account u WHERE u.cpf_no = v.cpf);

  INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
  SELECT u.user_id, v_ipeot, true, 'ACTIVE'
  FROM core.user_account u
  WHERE u.cpf_no ~ '^1000(0[0-9]|1[0-9]|2[0-1])$'
    AND NOT EXISTS (
      SELECT 1 FROM core.user_institute_membership m
      WHERE m.user_id = u.user_id AND m.institute_id = v_ipeot
    );

  INSERT INTO core.user_role_assignment (
    institute_id, user_id, role_id, work_centre_id, valid_from, valid_to,
    is_active, permission_codes, scope_label, revoked_at, revoke_reason
  )
  SELECT v_ipeot, u.user_id, r.role_id,
         CASE WHEN v.wc THEN v_wc END,
         v.valid_from, v.valid_to, v.active, v.perms, v.scope_label,
         CASE WHEN v.revoked THEN now() - interval '67 days' END,
         CASE WHEN v.revoked THEN 'Transferred out' END
  FROM (VALUES
    ('100001', 'SYS_ADMIN',      false, DATE '2024-04-01', NULL::date,          true,  '{}'::text[], NULL::text, false),
    ('100002', 'PCC_AWP_CELL',   false, DATE '2024-04-01', NULL,                 true,  '{}', NULL, false),
    ('100010', 'WC_COORDINATOR', true,  DATE '2024-04-01', NULL,                 true,  '{}', 'Whole work centre', false),
    ('100011', 'L3_PROPOSER',    true,  DATE '2024-04-01', NULL,                 true,  ARRAY['SUBMIT_UNSCHEDULED','REPLY_REVIEWS','VIEW_REPORTS'], 'Chemistry Lab', false),
    ('100012', 'WC_VIEWER',      true,  DATE '2024-04-01', make_date(extract(year FROM current_date)::int, 12, 31), true, ARRAY['VIEW_REPORTS'], 'Well Services', false),
    ('100013', 'WC_L1',          true,  DATE '2024-04-01', NULL,                 true,  ARRAY['VIEW_REPORTS'], 'Whole work centre', false),
    ('100015', 'L3_PROPOSER',    true,  DATE '2025-06-01', NULL,                 true,  ARRAY['SUBMIT_UNSCHEDULED','REPLY_REVIEWS','VIEW_REPORTS'], 'GGS-III', false),
    ('100016', 'L3_PROPOSER',    true,  DATE '2025-06-01', NULL,                 true,  ARRAY['SUBMIT_UNSCHEDULED','REPLY_REVIEWS','VIEW_REPORTS'], 'GGS-IV', false),
    ('100017', 'L3_PROPOSER',    true,  DATE '2025-04-01', NULL,                 true,  ARRAY['SUBMIT_UNSCHEDULED','REPLY_REVIEWS','VIEW_REPORTS'], 'Surface installations', false),
    ('100018', 'WC_VIEWER',      true,  DATE '2025-04-01', NULL,                 true,  ARRAY['VIEW_REPORTS'], 'Subsurface', false),
    ('100019', 'L3_PROPOSER',    true,  DATE '2024-07-01', NULL,                 false, ARRAY['SUBMIT_UNSCHEDULED'], 'GGS-II', true),
    ('100020', 'WC_COORDINATOR', true,  DATE '2021-06-15', DATE '2024-03-31',    false, '{}', 'Whole work centre', false),
    ('100021', 'WC_VIEWER',      true,  DATE '2025-04-01', NULL,                 true,  ARRAY['REPLY_REVIEWS','VIEW_REPORTS'], 'Corrosion Section', false)
  ) AS v(cpf, role_code, wc, valid_from, valid_to, active, perms, scope_label, revoked)
  JOIN core.user_account u ON u.cpf_no = v.cpf
  JOIN core.role r ON r.role_code = v.role_code AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'))
  WHERE NOT EXISTS (
    SELECT 1 FROM core.user_role_assignment a
    WHERE a.user_id = u.user_id
      AND a.role_id = r.role_id
      AND a.institute_id = v_ipeot
      AND a.valid_from = v.valid_from
  );

  IF (SELECT count(*) FROM pragati.proposal p JOIN core.institute i ON i.institute_id = p.institute_id WHERE i.institute_code = 'DNT')
     IS DISTINCT FROM v_dnt THEN
    RAISE EXCEPTION 'DNT proposals changed while creating IPEOT demo users';
  END IF;
END
$load$;

COMMIT;

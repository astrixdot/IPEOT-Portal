-- Real IPEOT master data from somya-dev commit 21697d9 (024_pcc_group.sql).
-- Numbered from 036 so it does not replace the D&T migrations 022-034.
-- Loaded after 035 has removed the IPEOT demo rows. DNT is not updated.

-- PCC group from 04_PCC Group.docx.
-- Gurmeet Singh Makkar (70108) and C.H. Sardar (94428) are already on the
-- organogram. This fills their PCC contact details and adds the two officers
-- who appear only here. All four are the PCC AWP cell.

BEGIN;

INSERT INTO core.user_account (
  cpf_no, full_name, designation, mobile_no, email, org_unit_name, home_institute_id
)
SELECT v.cpf_no, v.full_name, v.designation, v.mobile_no, v.email, 'PCC', i.institute_id
FROM (VALUES
  ('70108',  'Gurmeet Singh Makkar', 'CGM (P)', '9410396279', 'gurmitsingh_makkar@ongc.co.in'),
  ('94428',  'C.H. Sardar',          'GM (E)',      '9427504379', 'SARDAR_CHANDRAKANT@ongc.co.in'),
  ('104769', 'Tamsilur Rahman',      'CE (P)',      '9428333198', 'Rahman_Tamsilur@ongc.co.in'),
  ('133540', 'Mithlesh K Meena',     'SE (Elec)',   '7042092226', 'Meena_Mithlesh@ongc.co.in')
) AS v(cpf_no, full_name, designation, mobile_no, email)
CROSS JOIN core.institute i
WHERE i.institute_code = 'IPEOT'
ON CONFLICT (cpf_no) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  designation = EXCLUDED.designation,
  mobile_no = EXCLUDED.mobile_no,
  email = EXCLUDED.email,
  org_unit_name = EXCLUDED.org_unit_name,
  home_institute_id = EXCLUDED.home_institute_id,
  updated_at = now();

INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
WHERE u.cpf_no IN ('70108', '94428', '104769', '133540')
ON CONFLICT (user_id, institute_id) DO NOTHING;

INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id)
SELECT i.institute_id, u.user_id, r.role_id, d.department_id
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN master.department d ON d.institute_id = i.institute_id AND d.department_code = 'PCC'
JOIN core.role r ON r.role_code = 'PCC_AWP_CELL' AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'))
WHERE u.cpf_no IN ('70108', '94428', '104769', '133540')
  AND NOT EXISTS (
    SELECT 1
    FROM core.user_role_assignment a
    WHERE a.user_id = u.user_id
      AND a.role_id = r.role_id
      AND a.department_id = d.department_id
      AND a.is_active
  );

COMMIT;

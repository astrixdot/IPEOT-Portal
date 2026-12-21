-- Two sign-ins for trying the master data approvals on a development database.
-- Password Ipeot@123, like the other demo users. Do not run this on a shared server:
-- the real approvers are C.H. Sardar and G.S. Makkar (migrations 046 and 049).
BEGIN;
INSERT INTO core.user_account (cpf_no, sso_principal, full_name, designation, home_institute_id, org_unit_name, password_hash, is_active)
SELECT v.cpf, v.cpf, v.name, v.desig, i.institute_id, 'PCC', '$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi', true
FROM (VALUES ('100022', 'Demo PCC In-charge', 'GM (E)'), ('100023', 'Demo L-II', 'CGM (P)')) AS v(cpf, name, desig)
JOIN core.institute i ON i.institute_code = 'IPEOT'
ON CONFLICT (cpf_no) DO NOTHING;
INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u JOIN core.institute i ON i.institute_code = 'IPEOT'
WHERE u.cpf_no IN ('100022', '100023')
ON CONFLICT (user_id, institute_id) DO NOTHING;
-- 100022 acts as the I/C PCC (Department In-charge of PCC); 100023 as Head TSG, L-II (Head of Department of TSG).
INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id)
SELECT i.institute_id, u.user_id, r.role_id, d.department_id
FROM (VALUES ('100022', 'DEPT_IC', 'PCC'), ('100023', 'DEPT_HOD', 'TSG')) AS v(cpf, role_code, dept)
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN core.user_account u ON u.cpf_no = v.cpf
JOIN core.role r ON r.role_code = v.role_code AND (r.institute_id IS NULL OR r.institute_id = i.institute_id)
JOIN master.department d ON d.institute_id = i.institute_id AND d.department_code = v.dept
WHERE NOT EXISTS (SELECT 1 FROM core.user_role_assignment a WHERE a.user_id = u.user_id AND a.role_id = r.role_id AND a.department_id = d.department_id);
COMMIT;

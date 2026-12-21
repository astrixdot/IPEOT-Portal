-- Pragati Phase 1 seed: IPEOT institute + WC coordinator persona demo data
BEGIN;

-- Modules
INSERT INTO core.module (module_code, module_name, phase_no, description) VALUES
  ('M1_AUTH', 'Identity & Access', 1, NULL),
  ('M2_AWP', 'AWP Cycle & Proposals', 1, NULL),
  ('M3_WF', 'Workflow', 1, NULL),
  ('M4_NOTIF', 'Notifications', 1, NULL),
  ('M5_DOC', 'Documents', 1, NULL),
  ('M6_MIS', 'MIS / Reports', 1, NULL)
ON CONFLICT (module_code) DO NOTHING;

-- Personas (7 from sheet)
INSERT INTO core.persona (persona_code, persona_name, description)
SELECT v.code, v.name, v.descr
FROM (VALUES
  ('WC_COORDINATOR', 'Work Centre Coordinator', 'Submits scheduled AWP; manages WC access and handover'),
  ('PROPOSAL_INITIATOR', 'Proposal Initiator', 'L-2 / L-3 unscheduled submitters'),
  ('PCC_CELL', 'PCC / AWP Cell', 'Routes and consolidates AWP'),
  ('DEPT_IC', 'Department In-charge', 'Review, schedule, mark short-term, allot CI'),
  ('DEPT_HOD', 'Head of Department', 'Endorse / authorise'),
  ('APPROVING_AUTHORITY', 'Approving Authority', 'HOI / TAC / Director'),
  ('MANAGEMENT_READONLY', 'Management / Read-only', 'Viewers and L-1')
) AS v(code, name, descr)
WHERE NOT EXISTS (SELECT 1 FROM core.persona p WHERE p.persona_code = v.code);

-- Permissions
INSERT INTO core.permission (permission_code, module_code, description)
SELECT v.code, v.mod, v.descr
FROM (VALUES
  ('PROPOSAL_SUBMIT_SCHEDULED', 'M2_AWP', 'Submit scheduled AWP proposals'),
  ('PROPOSAL_SUBMIT_UNSCHEDULED', 'M2_AWP', 'Submit unscheduled requests'),
  ('PROPOSAL_READ', 'M2_AWP', 'View proposals for work centre'),
  ('PROPOSAL_REWORK', 'M2_AWP', 'Rework returned proposals'),
  ('PROPOSAL_VET_REJECTION', 'M2_AWP', 'Vet I/C rejection'),
  ('WC_USER_AUTHORIZE', 'M1_AUTH', 'Authorise WC officers'),
  ('WC_VIEWER_GRANT', 'M1_AUTH', 'Grant viewer access'),
  ('WC_ACTION_ASSIGN', 'M4_NOTIF', 'Assign IPEOT action to officer'),
  ('WC_ACTION_EXTENSION_REQUEST', 'M4_NOTIF', 'Request more time on action'),
  ('HANDOVER_INITIATE', 'M1_AUTH', 'Initiate coordinator handover'),
  ('HANDOVER_APPROVE', 'M1_AUTH', 'Approve coordinator handover'),
  ('NOTIF_READ', 'M4_NOTIF', 'Read notifications'),
  ('HISTORY_READ', 'M6_MIS', 'View project history'),
  ('DASHBOARD_WC', 'M6_MIS', 'WC coordinator dashboard'),
  ('SYS_ADMIN', 'M1_AUTH', 'System administration')
) AS v(code, mod, descr)
WHERE NOT EXISTS (SELECT 1 FROM core.permission p WHERE p.permission_code = v.code);

-- Institute
INSERT INTO core.institute (institute_code, institute_name, short_name, location, status, go_live_date)
SELECT 'IPEOT', 'Institute of Petroleum Engineering and Oil Technology', 'IPEOT', 'Panvel', 'ACTIVE', CURRENT_DATE
WHERE NOT EXISTS (SELECT 1 FROM core.institute WHERE institute_code = 'IPEOT');

-- Roles (system)
INSERT INTO core.role (institute_id, role_code, role_name, persona_id, role_scope, description, is_system)
SELECT NULL, v.code, v.name, p.persona_id, v.scope, v.descr, true
FROM (VALUES
  ('SYS_ADMIN', 'System Administrator', 'MANAGEMENT_READONLY', 'INSTITUTE', 'Full admin'),
  ('WC_COORDINATOR', 'Work Centre Coordinator', 'WC_COORDINATOR', 'WORK_CENTRE', 'AWP coordinator for a work centre'),
  ('L3_PROPOSER', 'L-3 Proposal Initiator', 'PROPOSAL_INITIATOR', 'WORK_CENTRE', 'Unscheduled submitter'),
  ('WC_L2', 'L-2 Proposal Initiator', 'PROPOSAL_INITIATOR', 'WORK_CENTRE', 'Unscheduled submitter'),
  ('WC_VIEWER', 'Work Centre Viewer', 'MANAGEMENT_READONLY', 'WORK_CENTRE', 'Status and reports only'),
  ('WC_L1', 'Asset Manager / L-1', 'MANAGEMENT_READONLY', 'WORK_CENTRE', 'Handover approver'),
  ('PCC_AWP_CELL', 'PCC AWP Cell', 'PCC_CELL', 'INSTITUTE', 'PCC coordinator'),
  ('DEPT_IC', 'Department In-charge', 'DEPT_IC', 'DEPARTMENT', 'I/C'),
  ('DEPT_HOD', 'Head of Department', 'DEPT_HOD', 'DEPARTMENT', 'HOD'),
  ('HOI', 'Head of Institute', 'APPROVING_AUTHORITY', 'INSTITUTE', 'HOI'),
  ('TAC_MEMBER', 'TAC Member', 'APPROVING_AUTHORITY', 'INSTITUTE', 'TAC'),
  ('DIRECTOR', 'Director', 'APPROVING_AUTHORITY', 'INSTITUTE', 'Director')
) AS v(code, name, persona, scope, descr)
JOIN core.persona p ON p.persona_code = v.persona
WHERE NOT EXISTS (SELECT 1 FROM core.role r WHERE r.role_code = v.code AND r.institute_id IS NULL);

-- Role permissions for WC_COORDINATOR
INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
CROSS JOIN core.permission p
WHERE r.role_code = 'WC_COORDINATOR' AND r.institute_id IS NULL
  AND p.permission_code IN (
    'PROPOSAL_SUBMIT_SCHEDULED','PROPOSAL_SUBMIT_UNSCHEDULED','PROPOSAL_READ','PROPOSAL_REWORK','PROPOSAL_VET_REJECTION',
    'WC_USER_AUTHORIZE','WC_VIEWER_GRANT','WC_ACTION_ASSIGN','WC_ACTION_EXTENSION_REQUEST',
    'HANDOVER_INITIATE','NOTIF_READ','HISTORY_READ','DASHBOARD_WC'
  )
ON CONFLICT DO NOTHING;

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
CROSS JOIN core.permission p
WHERE r.role_code = 'L3_PROPOSER' AND r.institute_id IS NULL
  AND p.permission_code IN ('PROPOSAL_SUBMIT_UNSCHEDULED','PROPOSAL_READ','NOTIF_READ')
ON CONFLICT DO NOTHING;

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
CROSS JOIN core.permission p
WHERE r.role_code = 'WC_VIEWER' AND r.institute_id IS NULL
  AND p.permission_code IN ('PROPOSAL_READ','HISTORY_READ','NOTIF_READ')
ON CONFLICT DO NOTHING;

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
CROSS JOIN core.permission p
WHERE r.role_code = 'WC_L1' AND r.institute_id IS NULL
  AND p.permission_code IN ('HANDOVER_APPROVE','PROPOSAL_READ','HISTORY_READ','NOTIF_READ')
ON CONFLICT DO NOTHING;

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
CROSS JOIN core.permission p
WHERE r.role_code = 'SYS_ADMIN' AND r.institute_id IS NULL
ON CONFLICT DO NOTHING;

-- Grant rules
INSERT INTO core.role_grant_rule (institute_id, grantor_role_id, grantable_role_id, scope_rule)
SELECT i.institute_id, g.role_id, t.role_id, 'SAME_WORK_CENTRE'
FROM core.institute i
CROSS JOIN core.role g
CROSS JOIN core.role t
WHERE i.institute_code = 'IPEOT'
  AND g.role_code = 'WC_COORDINATOR' AND g.institute_id IS NULL
  AND t.role_code IN ('L3_PROPOSER','WC_L2','WC_VIEWER') AND t.institute_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM core.role_grant_rule x
    WHERE x.institute_id = i.institute_id AND x.grantor_role_id = g.role_id AND x.grantable_role_id = t.role_id
  );

-- FY
INSERT INTO master.financial_year (fy_label, start_date, end_date)
SELECT '2026-27', '2026-04-01', '2027-03-31'
WHERE NOT EXISTS (SELECT 1 FROM master.financial_year WHERE fy_label = '2026-27');
INSERT INTO master.financial_year (fy_label, start_date, end_date)
SELECT '2027-28', '2027-04-01', '2028-03-31'
WHERE NOT EXISTS (SELECT 1 FROM master.financial_year WHERE fy_label = '2027-28');

-- Work centres
INSERT INTO master.work_centre (work_centre_code, work_centre_name, work_centre_type, region)
SELECT v.code, v.name, v.typ, v.region
FROM (VALUES
  ('MEH', 'Mehsana Asset', 'ASSET', 'Western'),
  ('AHM', 'Ahmedabad Asset', 'ASSET', 'Western'),
  ('IPS', 'IPEOT Services', 'SERVICES', 'Western')
) AS v(code, name, typ, region)
WHERE NOT EXISTS (SELECT 1 FROM master.work_centre w WHERE w.work_centre_code = v.code);

INSERT INTO master.installation (work_centre_id, installation_code, installation_name, installation_type)
SELECT w.work_centre_id, v.code, v.name, v.typ
FROM (VALUES
  ('MEH', 'GGS-III', 'GGS-III', 'GGS'),
  ('MEH', 'GGS-IV', 'GGS-IV', 'GGS'),
  ('MEH', 'CTF', 'Central Tank Farm', 'CTF')
) AS v(wc, code, name, typ)
JOIN master.work_centre w ON w.work_centre_code = v.wc
WHERE NOT EXISTS (
  SELECT 1 FROM master.installation i WHERE i.work_centre_id = w.work_centre_id AND i.installation_code = v.code
);

-- Departments
INSERT INTO master.department (institute_id, department_code, department_name, department_kind)
SELECT i.institute_id, v.code, v.name, v.kind
FROM core.institute i
CROSS JOIN (VALUES
  ('D1', 'Department-I (Reservoir)', 'TECHNICAL'),
  ('D2', 'Department-II (Drilling)', 'TECHNICAL'),
  ('D3', 'Department-III (Production / Corrosion)', 'TECHNICAL'),
  ('D4', 'Department-IV (Process)', 'TECHNICAL'),
  ('D5', 'Department-V (Environment)', 'TECHNICAL'),
  ('D6', 'Department-VI (Materials)', 'TECHNICAL'),
  ('D7', 'Department-VII (Analytics)', 'TECHNICAL'),
  ('PCC', 'PCC Support Cell', 'SUPPORT')
) AS v(code, name, kind)
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM master.department d WHERE d.institute_id = i.institute_id AND d.department_code = v.code);

-- Categories
INSERT INTO master.project_category (institute_id, category_code, category_name, requires_awp_cycle, selectable_at_submission)
SELECT i.institute_id, v.code, v.name, v.req, v.sel
FROM core.institute i
CROSS JOIN (VALUES
  ('SCHEDULED', 'Scheduled (AWP)', true, true),
  ('UNSCHEDULED', 'Unscheduled', false, true),
  ('SHORT_TERM', 'Short-term', false, false)
) AS v(code, name, req, sel)
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM master.project_category c WHERE c.institute_id = i.institute_id AND c.category_code = v.code);

-- Project types (sample for D3)
INSERT INTO master.project_type (institute_id, department_id, type_code, type_name)
SELECT i.institute_id, d.department_id, v.code, v.name
FROM core.institute i
JOIN master.department d ON d.institute_id = i.institute_id AND d.department_code = 'D3'
CROSS JOIN (VALUES
  ('SM', 'Scale Mitigation (SM)'),
  ('CA', 'Corrosivity Assessment (CA)'),
  ('HE', 'Heat Exchanger Adequacy (HE)'),
  ('IN', 'Inhibitor Evaluation (IN)')
) AS v(code, name)
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM master.project_type t
    WHERE t.institute_id = i.institute_id AND t.department_id = d.department_id AND t.type_code = v.code
  );

-- Category submitter roles
INSERT INTO master.category_submitter_role (institute_id, category_id, role_id)
SELECT i.institute_id, c.category_id, r.role_id
FROM core.institute i
JOIN master.project_category c ON c.institute_id = i.institute_id
JOIN core.role r ON r.institute_id IS NULL
WHERE i.institute_code = 'IPEOT'
  AND (
    (c.category_code = 'SCHEDULED' AND r.role_code = 'WC_COORDINATOR')
    OR (c.category_code = 'UNSCHEDULED' AND r.role_code IN ('WC_COORDINATOR','L3_PROPOSER','WC_L2'))
  )
ON CONFLICT DO NOTHING;

-- Users
INSERT INTO core.user_account (
  cpf_no, sso_principal, full_name, email, mobile_no, designation, work_centre_id,
  home_institute_id, org_unit_name, password_hash, is_active
)
SELECT v.cpf, v.cpf, v.name, v.email, v.mobile, v.desig, w.work_centre_id, i.institute_id, v.org, '$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi', true
FROM core.institute i
CROSS JOIN (VALUES
  ('100001', 'Portal Admin', 'admin@ipeot.local', '9999900001', 'GM (IT)', NULL, 'IPEOT HQ'),
  ('100002', 'PCC Officer', 'pcc@ipeot.local', '9999900002', 'Manager (PCC)', NULL, 'PCC Cell'),
  ('100010', 'Rakesh Mehta', 'rakesh.mehta@ongc.co.in', '9999900010', 'CE (P)', 'MEH', 'Surface Team'),
  ('100011', 'Anita Shah', 'anita.shah@ongc.co.in', '9999900011', 'CE (Chem)', 'MEH', 'Chemistry Lab'),
  ('100012', 'Vikram Patel', 'vikram.patel@ongc.co.in', '9999900012', 'EE (P)', 'MEH', 'Well Services'),
  ('100013', 'Suresh Desai', 'suresh.desai@ongc.co.in', '9999900013', 'DGM (P)', 'MEH', 'Asset Manager'),
  ('100014', 'Incoming Coord', 'incoming.coord@ongc.co.in', '9999900014', 'SE (P)', 'MEH', 'Surface Team')
) AS v(cpf, name, email, mobile, desig, wc, org)
LEFT JOIN master.work_centre w ON w.work_centre_code = v.wc
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM core.user_account u WHERE u.cpf_no = v.cpf);

-- Memberships
INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u
CROSS JOIN core.institute i
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM core.user_institute_membership m
    WHERE m.user_id = u.user_id AND m.institute_id = i.institute_id
  );

-- Role assignments
INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, work_centre_id, valid_from, is_active, granted_by_user_id)
SELECT i.institute_id, u.user_id, r.role_id, w.work_centre_id, DATE '2024-04-01', true, admin_user.user_id
FROM core.institute i
JOIN core.user_account admin_user ON admin_user.cpf_no = '100001'
CROSS JOIN (VALUES
  ('100001', 'SYS_ADMIN', NULL::text),
  ('100002', 'PCC_AWP_CELL', NULL::text),
  ('100010', 'WC_COORDINATOR', 'MEH'),
  ('100011', 'L3_PROPOSER', 'MEH'),
  ('100012', 'WC_VIEWER', 'MEH'),
  ('100013', 'WC_L1', 'MEH')
) AS v(cpf, role_code, wc)
JOIN core.user_account u ON u.cpf_no = v.cpf
JOIN core.role r ON r.role_code = v.role_code AND r.institute_id IS NULL
LEFT JOIN master.work_centre w ON w.work_centre_code = v.wc
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM core.user_role_assignment a
    WHERE a.user_id = u.user_id AND a.role_id = r.role_id AND a.institute_id = i.institute_id AND a.is_active
  );

-- Pending access requests
INSERT INTO core.access_request (institute_id, user_id, work_centre_id, requested_role_id, requested_by, justification, status)
SELECT i.institute_id, u.user_id, w.work_centre_id, r.role_id, u.user_id, 'Need unscheduled submission rights for Chemistry Lab', 'PENDING'
FROM core.institute i
JOIN core.user_account u ON u.cpf_no = '100011'
JOIN master.work_centre w ON w.work_centre_code = 'MEH'
JOIN core.role r ON r.role_code = 'L3_PROPOSER' AND r.institute_id IS NULL
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM core.access_request ar WHERE ar.user_id = u.user_id AND ar.status = 'PENDING');

INSERT INTO core.access_request (institute_id, user_id, work_centre_id, requested_role_id, requested_by, justification, status)
SELECT i.institute_id, u.user_id, w.work_centre_id, r.role_id, u.user_id, 'Viewer access for Well Services section', 'PENDING'
FROM core.institute i
JOIN core.user_account u ON u.cpf_no = '100012'
JOIN master.work_centre w ON w.work_centre_code = 'MEH'
JOIN core.role r ON r.role_code = 'WC_VIEWER' AND r.institute_id IS NULL
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM core.access_request ar
    WHERE ar.user_id = u.user_id AND ar.requested_role_id = r.role_id AND ar.status = 'PENDING'
  );

-- AWP cycle 2027-28 open window
INSERT INTO pragati.awp_cycle (
  institute_id, cycle_code, fy_id, title, instructions, status,
  submission_open_at, submission_close_at, opened_by, opened_at
)
SELECT i.institute_id, 'AWP-2027-28', fy.fy_id,
  'IPEOT AWP 2027-28',
  'Scheduled projects are submitted by the work centre coordinator during the open window.',
  'OPEN',
  '2026-11-01 00:00:00+05:30',
  '2026-12-15 17:30:00+05:30',
  pcc.user_id,
  '2026-11-01 09:00:00+05:30'
FROM core.institute i
JOIN master.financial_year fy ON fy.fy_label = '2027-28'
JOIN core.user_account pcc ON pcc.cpf_no = '100002'
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM pragati.awp_cycle c WHERE c.institute_id = i.institute_id AND c.cycle_code = 'AWP-2027-28');

INSERT INTO pragati.awp_cycle_window (institute_id, cycle_id, window_type, starts_at, ends_at, created_by)
SELECT c.institute_id, c.cycle_id, 'SUBMISSION', c.submission_open_at, c.submission_close_at, c.opened_by
FROM pragati.awp_cycle c
WHERE c.cycle_code = 'AWP-2027-28'
  AND NOT EXISTS (SELECT 1 FROM pragati.awp_cycle_window w WHERE w.cycle_id = c.cycle_id AND w.window_type = 'SUBMISSION');

INSERT INTO pragati.awp_cycle_work_centre (institute_id, cycle_id, work_centre_id, coordinator_user_id, link_shared_at, acknowledged_at)
SELECT c.institute_id, c.cycle_id, w.work_centre_id, u.user_id, c.opened_at, c.opened_at + interval '2 days'
FROM pragati.awp_cycle c
JOIN master.work_centre w ON w.work_centre_code = 'MEH'
JOIN core.user_account u ON u.cpf_no = '100010'
WHERE c.cycle_code = 'AWP-2027-28'
ON CONFLICT (cycle_id, work_centre_id) DO NOTHING;

-- Draft AWP submission batch
INSERT INTO pragati.awp_submission (
  institute_id, cycle_id, work_centre_id, cover_details, total_projects, status, submitted_by
)
SELECT c.institute_id, c.cycle_id, w.work_centre_id,
  jsonb_build_object(
    'proposedBy', 'Mehsana Asset',
    'workCentreType', 'Asset',
    'coordinatorName', 'Rakesh Mehta',
    'coordinatorCpf', '100010'
  ),
  0, 'DRAFT', u.user_id
FROM pragati.awp_cycle c
JOIN master.work_centre w ON w.work_centre_code = 'MEH'
JOIN core.user_account u ON u.cpf_no = '100010'
WHERE c.cycle_code = 'AWP-2027-28'
ON CONFLICT (cycle_id, work_centre_id) DO NOTHING;

-- Workflow AWP_UNSCHEDULED
INSERT INTO wf.workflow_definition (institute_id, workflow_code, workflow_name, entity_type, version_no, status, effective_from)
SELECT i.institute_id, 'AWP_UNSCHEDULED', 'Unscheduled proposal approval', 'PROPOSAL', 1, 'ACTIVE', CURRENT_DATE
FROM core.institute i
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_definition w WHERE w.institute_id = i.institute_id AND w.workflow_code = 'AWP_UNSCHEDULED');

INSERT INTO wf.workflow_definition (institute_id, workflow_code, workflow_name, entity_type, version_no, status, effective_from)
SELECT i.institute_id, 'AWP_SCHEDULED', 'Scheduled AWP proposal approval', 'PROPOSAL', 1, 'ACTIVE', CURRENT_DATE
FROM core.institute i
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_definition w WHERE w.institute_id = i.institute_id AND w.workflow_code = 'AWP_SCHEDULED');

INSERT INTO wf.workflow_definition (institute_id, workflow_code, workflow_name, entity_type, version_no, status, effective_from)
SELECT i.institute_id, 'WC_HANDOVER', 'Coordinator handover', 'HANDOVER', 1, 'ACTIVE', CURRENT_DATE
FROM core.institute i
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_definition w WHERE w.institute_id = i.institute_id AND w.workflow_code = 'WC_HANDOVER');

-- Stages for unscheduled
INSERT INTO wf.workflow_stage (
  institute_id, workflow_id, stage_code, stage_name, seq_no, assignee_rule, approver_role_id,
  wc_display_label, wc_progress_step
)
SELECT wd.institute_id, wd.workflow_id, v.code, v.name, v.seq, v.rule, r.role_id, v.label, v.step
FROM wf.workflow_definition wd
CROSS JOIN (VALUES
  ('SUBMITTED', 'Submitted', 1, 'SYSTEM', NULL, 'Submitted', 1),
  ('PCC_ROUTE', 'PCC routing', 2, 'ROLE', 'PCC_AWP_CELL', 'Received by PCC', 2),
  ('HOD_ENDORSE', 'HOD endorsement', 3, 'ROLE', 'DEPT_HOD', 'With HOD', 3),
  ('IC_REVIEW', 'I/C review', 4, 'ROLE', 'DEPT_IC', 'With I/C', 3),
  ('AUTHORISATION', 'Authorisation', 5, 'ROLE', 'DEPT_HOD', 'Authorisation', 4),
  ('APPROVED', 'Approved', 6, 'SYSTEM', NULL, 'Execution', 5)
) AS v(code, name, seq, rule, role_code, label, step)
LEFT JOIN core.role r ON r.role_code = v.role_code AND r.institute_id IS NULL
WHERE wd.workflow_code = 'AWP_UNSCHEDULED'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_stage s WHERE s.workflow_id = wd.workflow_id AND s.stage_code = v.code);

INSERT INTO wf.workflow_stage (
  institute_id, workflow_id, stage_code, stage_name, seq_no, assignee_rule, approver_role_id,
  wc_display_label, wc_progress_step
)
SELECT wd.institute_id, wd.workflow_id, v.code, v.name, v.seq, v.rule, r.role_id, v.label, v.step
FROM wf.workflow_definition wd
CROSS JOIN (VALUES
  ('SUBMITTED', 'Submitted', 1, 'SYSTEM', NULL, 'Submitted', 1),
  ('PCC_ROUTE', 'PCC routing', 2, 'ROLE', 'PCC_AWP_CELL', 'Received by PCC', 2),
  ('HOD_ENDORSE', 'HOD endorsement', 3, 'ROLE', 'DEPT_HOD', 'With HOD', 3),
  ('IC_REVIEW', 'I/C review', 4, 'ROLE', 'DEPT_IC', 'With I/C', 3),
  ('AUTHORISATION', 'Authorisation', 5, 'ROLE', 'DEPT_HOD', 'Authorisation', 4),
  ('APPROVED', 'Approved', 6, 'SYSTEM', NULL, 'Execution', 5)
) AS v(code, name, seq, rule, role_code, label, step)
LEFT JOIN core.role r ON r.role_code = v.role_code AND r.institute_id IS NULL
WHERE wd.workflow_code = 'AWP_SCHEDULED'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_stage s WHERE s.workflow_id = wd.workflow_id AND s.stage_code = v.code);

INSERT INTO wf.workflow_stage (
  institute_id, workflow_id, stage_code, stage_name, seq_no, assignee_rule, approver_role_id, wc_display_label, wc_progress_step
)
SELECT wd.institute_id, wd.workflow_id, v.code, v.name, v.seq, v.rule, r.role_id, v.label, v.step
FROM wf.workflow_definition wd
CROSS JOIN (VALUES
  ('INITIATE', 'Initiate handover', 1, 'ROLE', 'WC_COORDINATOR', 'Initiated', 1),
  ('INCOMING_ACCEPT', 'Incoming accepts', 2, 'USER', NULL, 'Incoming accept', 2),
  ('L1_APPROVE', 'L-1 approves', 3, 'ROLE', 'WC_L1', 'L-1 approval', 3),
  ('PCC_UPDATE', 'PCC updates master', 4, 'ROLE', 'PCC_AWP_CELL', 'PCC update', 4),
  ('EFFECTIVE', 'Charge transferred', 5, 'SYSTEM', NULL, 'Effective', 5)
) AS v(code, name, seq, rule, role_code, label, step)
LEFT JOIN core.role r ON r.role_code = v.role_code AND r.institute_id IS NULL
WHERE wd.workflow_code = 'WC_HANDOVER'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_stage s WHERE s.workflow_id = wd.workflow_id AND s.stage_code = v.code);

-- Approval matrix
INSERT INTO wf.approval_matrix (institute_id, category_id, workflow_id, match_priority, is_active)
SELECT i.institute_id, c.category_id, w.workflow_id, 100, true
FROM core.institute i
JOIN master.project_category c ON c.institute_id = i.institute_id
JOIN wf.workflow_definition w ON w.institute_id = i.institute_id
  AND w.workflow_code = CASE c.category_code
    WHEN 'SCHEDULED' THEN 'AWP_SCHEDULED'
    WHEN 'UNSCHEDULED' THEN 'AWP_UNSCHEDULED'
    ELSE 'AWP_UNSCHEDULED'
  END
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM wf.approval_matrix m
    WHERE m.institute_id = i.institute_id AND m.category_id = c.category_id AND m.workflow_id = w.workflow_id
  );

-- Sample proposals helper via DO block
DO $$
DECLARE
  v_inst bigint;
  v_wc bigint;
  v_coord bigint;
  v_l3 bigint;
  v_cycle bigint;
  v_sub bigint;
  v_cat_s bigint;
  v_cat_u bigint;
  v_dept bigint;
  v_type bigint;
  v_role bigint;
  v_wf bigint;
  v_stage bigint;
  v_inst_id bigint;
  v_prop bigint;
  v_ver bigint;
  v_i int;
  titles text[] := ARRAY[
    'Corrosivity assessment of GGS-II trunk lines',
    'Scale mitigation study — produced water reinjection, CTF',
    'Heat exchanger adequacy check, GGS-III',
    'Inhibitor performance evaluation, MEH wells'
  ];
BEGIN
  SELECT institute_id INTO v_inst FROM core.institute WHERE institute_code = 'IPEOT';
  SELECT work_centre_id INTO v_wc FROM master.work_centre WHERE work_centre_code = 'MEH';
  SELECT user_id INTO v_coord FROM core.user_account WHERE cpf_no = '100010';
  SELECT user_id INTO v_l3 FROM core.user_account WHERE cpf_no = '100011';
  SELECT cycle_id INTO v_cycle FROM pragati.awp_cycle WHERE institute_id = v_inst AND cycle_code = 'AWP-2027-28';
  SELECT submission_id INTO v_sub FROM pragati.awp_submission WHERE cycle_id = v_cycle AND work_centre_id = v_wc;
  SELECT category_id INTO v_cat_s FROM master.project_category WHERE institute_id = v_inst AND category_code = 'SCHEDULED';
  SELECT category_id INTO v_cat_u FROM master.project_category WHERE institute_id = v_inst AND category_code = 'UNSCHEDULED';
  SELECT department_id INTO v_dept FROM master.department WHERE institute_id = v_inst AND department_code = 'D3';
  SELECT project_type_id INTO v_type FROM master.project_type WHERE institute_id = v_inst AND department_id = v_dept LIMIT 1;
  SELECT role_id INTO v_role FROM core.role WHERE role_code = 'WC_COORDINATOR' AND institute_id IS NULL;
  SELECT workflow_id INTO v_wf FROM wf.workflow_definition WHERE institute_id = v_inst AND workflow_code = 'AWP_SCHEDULED';
  SELECT stage_id INTO v_stage FROM wf.workflow_stage WHERE workflow_id = v_wf AND stage_code = 'PCC_ROUTE';

  IF (SELECT count(*) FROM pragati.proposal WHERE institute_id = v_inst AND work_centre_id = v_wc) = 0 THEN
    FOR v_i IN 1..4 LOOP
      INSERT INTO pragati.proposal (
        institute_id, proposal_no, cycle_id, category_id, original_category_id, department_id, project_type_id,
        work_centre_id, submitted_by, submitted_role_id, wc_coordinator_user_id, status,
        first_submitted_at, last_submitted_at, submission_id, created_by
      ) VALUES (
        v_inst,
        'IPEOT/AWP/26-27/' || lpad(v_i::text, 4, '0'),
        v_cycle, v_cat_s, v_cat_s, v_dept, v_type, v_wc,
        v_coord, v_role, v_coord,
        CASE WHEN v_i <= 2 THEN 'SUBMITTED' WHEN v_i = 3 THEN 'DRAFT' ELSE 'RETURNED' END,
        CASE WHEN v_i <> 3 THEN now() - (v_i || ' days')::interval ELSE NULL END,
        CASE WHEN v_i <> 3 THEN now() - (v_i || ' days')::interval ELSE NULL END,
        v_sub, v_coord
      ) RETURNING proposal_id INTO v_prop;

      INSERT INTO pragati.proposal_version (
        institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
        expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, installation_text
      ) VALUES (
        v_inst, v_prop, 1, titles[v_i],
        'Field challenges observed during FY 2025-26 operations.',
        'Study scope covering sampling, lab analysis and recommendations.',
        'Technical report with actionable recommendations.',
        'Reduced unplanned shutdowns and optimised chemical consumption.',
        v_i <> 3, CASE WHEN v_i <> 3 THEN now() ELSE NULL END, v_coord, 'GGS-III / CTF'
      ) RETURNING version_id INTO v_ver;

      UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;

      INSERT INTO pragati.proposal_officer (institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no)
      VALUES (v_inst, v_prop, v_coord, '100010', 'PROJECT_COORDINATOR', true, 'Rakesh Mehta', 'CE (P)', '9999900010');

      IF v_i <> 3 THEN
        INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, started_by)
        VALUES (v_inst, v_wf, 'PROPOSAL', v_prop, v_stage, 'RUNNING', v_coord)
        RETURNING instance_id INTO v_inst_id;
        UPDATE pragati.proposal SET workflow_instance_id = v_inst_id WHERE proposal_id = v_prop;
        INSERT INTO wf.workflow_task (institute_id, instance_id, stage_id, assigned_role_id, status)
        SELECT v_inst, v_inst_id, v_stage, role_id, 'PENDING' FROM core.role WHERE role_code = 'PCC_AWP_CELL' AND institute_id IS NULL;
      END IF;
    END LOOP;

    -- Unscheduled by L3
    INSERT INTO pragati.proposal (
      institute_id, proposal_no, category_id, original_category_id, department_id, project_type_id,
      work_centre_id, submitted_by, submitted_role_id, wc_coordinator_user_id, status,
      first_submitted_at, last_submitted_at, created_by
    ) VALUES (
      v_inst, 'IPEOT/UNS/26-27/0036', v_cat_u, v_cat_u, v_dept, v_type, v_wc,
      v_l3, (SELECT role_id FROM core.role WHERE role_code = 'L3_PROPOSER' AND institute_id IS NULL),
      v_coord, 'SUBMITTED', now() - interval '2 hours', now() - interval '2 hours', v_l3
    ) RETURNING proposal_id INTO v_prop;

    INSERT INTO pragati.proposal_version (
      institute_id, proposal_id, version_no, title, background_reasons, urgency_justification,
      scope_of_work, envisaged_benefit, required_by_date, samples_to_send, sample_description,
      is_submitted, submitted_at, created_by
    ) VALUES (
      v_inst, v_prop, 1,
      'Scaling in produced water re-injection line, CTF',
      'Severe scaling observed in reinjection header.',
      'Cannot wait for next AWP — production impact within weeks.',
      'Diagnose scale composition and recommend mitigation.',
      'Restore injection capacity.',
      CURRENT_DATE + 30, true, 'Yes — 2 tubing pieces',
      true, now() - interval '2 hours', v_l3
    ) RETURNING version_id INTO v_ver;
    UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;

    SELECT workflow_id INTO v_wf FROM wf.workflow_definition WHERE institute_id = v_inst AND workflow_code = 'AWP_UNSCHEDULED';
    SELECT stage_id INTO v_stage FROM wf.workflow_stage WHERE workflow_id = v_wf AND stage_code = 'PCC_ROUTE';
    INSERT INTO wf.workflow_instance (institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, started_by)
    VALUES (v_inst, v_wf, 'PROPOSAL', v_prop, v_stage, 'RUNNING', v_l3) RETURNING instance_id INTO v_inst_id;
    UPDATE pragati.proposal SET workflow_instance_id = v_inst_id WHERE proposal_id = v_prop;

    UPDATE pragati.awp_submission SET total_projects = (
      SELECT count(*) FROM pragati.proposal WHERE submission_id = v_sub AND status <> 'DRAFT'
    ) WHERE submission_id = v_sub;
  END IF;
END $$;

-- Clarification / action item
INSERT INTO pragati.proposal_clarification (
  institute_id, proposal_id, version_id, raised_by, raised_to, question, due_at, status,
  request_type, from_role_id
)
SELECT p.institute_id, p.proposal_id, p.current_version_id, pcc.user_id, coord.user_id,
  'Please attach latest corrosion coupon data for the last 6 months and confirm sample availability.',
  now() + interval '5 days', 'OPEN', 'DATA',
  (SELECT role_id FROM core.role WHERE role_code = 'DEPT_IC' AND institute_id IS NULL)
FROM pragati.proposal p
JOIN core.user_account pcc ON pcc.cpf_no = '100002'
JOIN core.user_account coord ON coord.cpf_no = '100010'
WHERE p.proposal_no = 'IPEOT/AWP/26-27/0001'
  AND NOT EXISTS (SELECT 1 FROM pragati.proposal_clarification c WHERE c.proposal_id = p.proposal_id);

-- Notifications for WC coordinator
INSERT INTO notif.notification (
  institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id,
  status, notification_type, due_at
)
SELECT i.institute_id, u.user_id, v.event, 'IN_APP', v.subj, v.body, v.etype, p.proposal_id, 'UNREAD', v.ntype,
  CASE WHEN v.due_days IS NULL THEN NULL ELSE now() + (v.due_days || ' days')::interval END
FROM core.institute i
JOIN core.user_account u ON u.cpf_no = '100010'
CROSS JOIN (VALUES
  ('WC_ACTION_DUE', 'Review: coupon data required', 'I/C has requested corrosion coupon data for IPEOT/AWP/26-27/0001. Reply by due date.', 'PROPOSAL', 'IPEOT/AWP/26-27/0001', 'Review', 5),
  ('ASSET_SUBMISSION', 'New unscheduled submission', 'IPEOT/UNS/26-27/0036 submitted by Anita Shah (Chemistry Lab).', 'PROPOSAL', 'IPEOT/UNS/26-27/0036', 'Asset submission', NULL),
  ('UPDATE', 'Proposal received by PCC', 'IPEOT/AWP/26-27/0001 routed to Dept-III.', 'PROPOSAL', 'IPEOT/AWP/26-27/0001', 'Update', NULL)
) AS v(event, subj, body, etype, pno, ntype, due_days)
LEFT JOIN pragati.proposal p ON p.proposal_no = v.pno
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM notif.notification n WHERE n.user_id = u.user_id AND n.subject = v.subj);

INSERT INTO notif.user_preference (user_id, institute_id, email_enabled, sms_enabled, daily_digest_enabled, digest_time)
SELECT u.user_id, i.institute_id, true, false, true, '09:00'
FROM core.user_account u
CROSS JOIN core.institute i
WHERE i.institute_code = 'IPEOT' AND u.cpf_no = '100010'
ON CONFLICT DO NOTHING;

-- Completed history (WC-05)
INSERT INTO proj.project (institute_id, work_centre_id, department_id, category_id, project_type_id, accession_no, title, completed_on, status)
SELECT i.institute_id, w.work_centre_id, d.department_id, c.category_id, t.project_type_id,
  v.acc, v.title, v.completed::date, 'COMPLETED'
FROM core.institute i
JOIN master.work_centre w ON w.work_centre_code = 'MEH'
JOIN master.department d ON d.institute_id = i.institute_id AND d.department_code = 'D3'
JOIN master.project_category c ON c.institute_id = i.institute_id AND c.category_code = 'SCHEDULED'
JOIN master.project_type t ON t.institute_id = i.institute_id AND t.department_id = d.department_id AND t.type_code = 'CA'
CROSS JOIN (VALUES
  ('IPEOT/ACC/2025/0177', 'Corrosivity assessment, GGS-II trunk lines', '2025-08-12'),
  ('IPEOT/ACC/2024/0091', 'Inhibitor screening for MEH producers', '2024-11-03'),
  ('IPEOT/ACC/2023/0210', 'Scale tendency study — CTF injection water', '2023-06-20')
) AS v(acc, title, completed)
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (SELECT 1 FROM proj.project p WHERE p.accession_no = v.acc);

INSERT INTO proj.project_feedback (project_id, rating, comments, given_by)
SELECT p.project_id, 4.5, 'Useful recommendations implemented.', u.user_id
FROM proj.project p
JOIN core.user_account u ON u.cpf_no = '100010'
WHERE p.accession_no = 'IPEOT/ACC/2025/0177'
  AND NOT EXISTS (SELECT 1 FROM proj.project_feedback f WHERE f.project_id = p.project_id);

INSERT INTO core.institute_module (institute_id, module_code, is_enabled, enabled_from)
SELECT i.institute_id, m.module_code, true, CURRENT_DATE
FROM core.institute i
CROSS JOIN core.module m
WHERE i.institute_code = 'IPEOT'
ON CONFLICT DO NOTHING;

INSERT INTO doc.allowed_file_type (institute_id, file_ext, mime_type, max_size_mb)
SELECT i.institute_id, v.ext, v.mime, 50
FROM core.institute i
CROSS JOIN (VALUES
  ('pdf', 'application/pdf'),
  ('docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  ('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  ('pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
  ('png', 'image/png'),
  ('jpg', 'image/jpeg')
) AS v(ext, mime)
WHERE i.institute_code = 'IPEOT'
ON CONFLICT DO NOTHING;

COMMIT;

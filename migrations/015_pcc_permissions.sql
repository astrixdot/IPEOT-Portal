-- PCC coordinator permissions + role grants for PRAGATI wireframe (W-02…W-13)

INSERT INTO core.permission (permission_code, module_code, description)
SELECT v.code, v.mod, v.descr
FROM (VALUES
  ('PCC_DASHBOARD', 'M2_AWP', 'PCC dashboard'),
  ('PCC_PROJECT_CENTER', 'M2_AWP', 'Project Center inbox — forward / return'),
  ('PCC_ACTIONS_READ', 'M2_AWP', 'Actions taken register'),
  ('PCC_CYCLE_MANAGE', 'M2_AWP', 'Open / extend / close AWP cycles'),
  ('PCC_TAC_MANAGE', 'M2_AWP', 'TAC agenda and decisions'),
  ('PCC_MIS_READ', 'M6_MIS', 'MIS and project register'),
  ('PCC_WORK_CENTRES', 'M1_AUTH', 'Work centre coordinator master'),
  ('PCC_DELEGATE', 'M1_AUTH', 'Delegate PCC role'),
  ('PCC_AUDIT_READ', 'M6_MIS', 'Read audit trail'),
  ('PCC_KNOWLEDGE_READ', 'M6_MIS', 'Knowledge search (stub)'),
  ('PCC_REPORTS_READ', 'M6_MIS', 'Reports & closure (Phase 2 ready)')
) AS v(code, mod, descr)
WHERE NOT EXISTS (SELECT 1 FROM core.permission p WHERE p.permission_code = v.code);

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
CROSS JOIN core.permission p
WHERE r.role_code = 'PCC_AWP_CELL' AND r.institute_id IS NULL
  AND p.permission_code LIKE 'PCC_%'
ON CONFLICT DO NOTHING;

-- Also allow PCC to read notifications
INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
CROSS JOIN core.permission p
WHERE r.role_code = 'PCC_AWP_CELL' AND r.institute_id IS NULL
  AND p.permission_code IN ('NOTIF_READ', 'PROPOSAL_READ', 'HISTORY_READ')
ON CONFLICT DO NOTHING;

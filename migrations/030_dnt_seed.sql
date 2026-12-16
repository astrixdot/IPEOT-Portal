-- D&T Phase 2 seed. Re-runnable: every insert conflicts on a natural key,
-- and a second run does not rewrite a row whose values already match.
-- No people are loaded here. Demo users live in scripts/dnt-demo-users.sql.
-- IPEOT workflows stay routing_mode CODE. These four are TRANSITION.
-- D&T has no initiator role. The WC IT coordinator (WC_COORDINATOR) is the
-- only category submitter. core.current_period_key supplies the DI and ACK
-- period, because an initiative has no AWP cycle. The submit service issues
-- the number; this migration only registers the series.

BEGIN;

-- Phase 1 close-out for databases that already applied the earlier 029.
-- A fresh 029 now does the same. Both statements are safe to repeat.
REVOKE INSERT, UPDATE, DELETE ON TABLE rpt.v_dgc_portfolio FROM pragati_app;

CREATE INDEX IF NOT EXISTS p1_user_role_assignment_active_user_role
  ON core.user_role_assignment (user_id, role_id)
  WHERE is_active AND revoked_at IS NULL;

-- Prefer the role owned by the caller's institute, and fall back to the
-- shared row (institute_id NULL) only when this institute has no row of its own.
CREATE OR REPLACE FUNCTION core.role_id_for(p_role_code text, p_institute_id bigint)
RETURNS bigint
LANGUAGE sql
STABLE
SET search_path = pg_catalog, pg_temp
AS $fn$
  SELECT r.role_id
  FROM core.role r
  WHERE r.role_code = p_role_code
    AND (r.institute_id = p_institute_id OR r.institute_id IS NULL)
  ORDER BY r.institute_id NULLS LAST
  LIMIT 1;
$fn$;

REVOKE ALL ON FUNCTION core.role_id_for(text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.role_id_for(text, bigint) FROM digi_user;
GRANT EXECUTE ON FUNCTION core.role_id_for(text, bigint) TO pragati_app;

-- Confidentiality checks a role of this institute only, not a shared role
-- and not another institute's row of the same code.
CREATE OR REPLACE FUNCTION core.user_has_role(p_role_code text, p_department_id bigint DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE a.user_id = NULLIF(pg_catalog.current_setting('app.user_id', true), '')::bigint
      AND a.institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint
      AND r.institute_id = a.institute_id
      AND r.role_code = p_role_code
      AND a.is_active
      AND a.revoked_at IS NULL
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
      AND (p_department_id IS NULL OR a.department_id = p_department_id)
  );
$fn$;

REVOKE ALL ON FUNCTION core.user_has_role(text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.user_has_role(text, bigint) FROM digi_user;
GRANT EXECUTE ON FUNCTION core.user_has_role(text, bigint) TO pragati_app;

CREATE UNIQUE INDEX IF NOT EXISTS p2_workflow_stage_natural
  ON wf.workflow_stage (workflow_id, stage_code);

CREATE UNIQUE INDEX IF NOT EXISTS p2_workflow_transition_natural
  ON wf.workflow_transition (workflow_id, from_stage_id, action_code) NULLS NOT DISTINCT;

CREATE UNIQUE INDEX IF NOT EXISTS p2_notification_template_natural
  ON notif.notification_template (institute_id, event_code, channel, language_code) NULLS NOT DISTINCT;

CREATE UNIQUE INDEX IF NOT EXISTS p2_role_grant_rule_natural
  ON core.role_grant_rule (institute_id, grantor_role_id, grantable_role_id) NULLS NOT DISTINCT;

CREATE UNIQUE INDEX IF NOT EXISTS p2_approval_matrix_category
  ON wf.approval_matrix (institute_id, category_id)
  WHERE category_id IS NOT NULL;

INSERT INTO core.institute (institute_code, institute_name, short_name, status)
VALUES ('DNT', 'Digital & Technology', 'DNT', 'ACTIVE')
ON CONFLICT (institute_code) DO UPDATE
  SET institute_name = EXCLUDED.institute_name,
      short_name = EXCLUDED.short_name,
      status = EXCLUDED.status
  WHERE core.institute.institute_name IS DISTINCT FROM EXCLUDED.institute_name
     OR core.institute.short_name IS DISTINCT FROM EXCLUDED.short_name
     OR core.institute.status IS DISTINCT FROM EXCLUDED.status;

INSERT INTO core.module (module_code, module_name, phase_no, description)
VALUES ('M7_DNT', 'Digital & Technology', 7, 'Initiative registration, DGC clearance and baseline')
ON CONFLICT (module_code) DO UPDATE
  SET module_name = EXCLUDED.module_name,
      phase_no = EXCLUDED.phase_no,
      description = EXCLUDED.description
  WHERE core.module.module_name IS DISTINCT FROM EXCLUDED.module_name
     OR core.module.phase_no IS DISTINCT FROM EXCLUDED.phase_no
     OR core.module.description IS DISTINCT FROM EXCLUDED.description;

-- D&T does not use the AWP cycle module. Initiatives are year-round.
INSERT INTO core.institute_module (institute_id, module_code, is_enabled)
SELECT i.institute_id, m.module_code, true
FROM core.institute i
JOIN (VALUES ('M1_AUTH'), ('M3_WF'), ('M4_NOTIF'), ('M5_DOC'), ('M6_MIS'), ('M7_DNT')) AS m(module_code)
  ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, module_code) DO UPDATE
  SET is_enabled = true
  WHERE core.institute_module.is_enabled IS DISTINCT FROM true;

INSERT INTO core.institute_config (institute_id, config_key, config_value, description)
SELECT i.institute_id, 'plan.change_tolerance_days', '30'::jsonb,
       'Cumulative delay, in days, that the vertical team and WC IT coordinator can agree'
FROM core.institute i
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, config_key) DO UPDATE
  SET config_value = EXCLUDED.config_value,
      description = EXCLUDED.description
  WHERE core.institute_config.config_value IS DISTINCT FROM EXCLUDED.config_value
     OR core.institute_config.description IS DISTINCT FROM EXCLUDED.description;

INSERT INTO doc.allowed_file_type (institute_id, file_ext, mime_type, max_size_mb, is_active)
SELECT dnt.institute_id, f.file_ext, f.mime_type, f.max_size_mb, f.is_active
FROM core.institute dnt
JOIN core.institute ipeot ON ipeot.institute_code = 'IPEOT'
JOIN doc.allowed_file_type f ON f.institute_id = ipeot.institute_id
WHERE dnt.institute_code = 'DNT'
ON CONFLICT (institute_id, file_ext) DO UPDATE
  SET mime_type = EXCLUDED.mime_type,
      max_size_mb = EXCLUDED.max_size_mb,
      is_active = EXCLUDED.is_active
  WHERE doc.allowed_file_type.mime_type IS DISTINCT FROM EXCLUDED.mime_type
     OR doc.allowed_file_type.max_size_mb IS DISTINCT FROM EXCLUDED.max_size_mb
     OR doc.allowed_file_type.is_active IS DISTINCT FROM EXCLUDED.is_active;

INSERT INTO master.department (
  institute_id, department_code, department_name, department_kind, is_active
)
SELECT i.institute_id, v.code, v.name, v.kind, true
FROM core.institute i
JOIN (VALUES
  ('AM', 'Asset Monetization', 'VERTICAL'),
  ('RM', 'Reservoir Management', 'VERTICAL'),
  ('SF', 'Surface Facility', 'VERTICAL'),
  ('REMS', 'Renewables Energy Management System', 'VERTICAL'),
  ('LOG', 'Logistics', 'VERTICAL'),
  ('ADB', 'Asset Development Board', 'VERTICAL'),
  ('DNT_CELL', 'D&T Coordination Cell', 'SUPPORT'),
  ('CIS', 'Corporate Infocom Services', 'SUPPORT'),
  ('CISO', 'Chief Information Security Office', 'SUPPORT')
) AS v(code, name, kind) ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, department_code) DO UPDATE
  SET department_name = EXCLUDED.department_name,
      department_kind = EXCLUDED.department_kind,
      is_active = true
  WHERE master.department.department_name IS DISTINCT FROM EXCLUDED.department_name
     OR master.department.department_kind IS DISTINCT FROM EXCLUDED.department_kind
     OR master.department.is_active IS DISTINCT FROM true;

INSERT INTO core.permission (permission_code, module_code, description)
SELECT v.code, 'M7_DNT', v.description
FROM (VALUES
  ('DNT_SUBMIT', 'Submit a digital initiative'),
  ('DNT_REWORK', 'Resubmit an initiative returned to the work centre'),
  ('DNT_SCRUTINY', 'Scrutinise an initiative in the D&T cell'),
  ('DNT_ASSIGN_VERTICAL', 'Assign an initiative to a vertical'),
  ('CD_APPROVE', 'Chief Digital approval in principle, and an escalated timeline change'),
  ('REVIEW_REQUEST', 'Request CIS or CISO preliminary input'),
  ('CIS_REVIEW', 'Give CIS preliminary or detailed input'),
  ('CISO_REVIEW', 'Give CISO preliminary or detailed input'),
  ('RESTRICTED_DOC_READ', 'Read a restricted CISO document or review'),
  ('DGC_MEETING_MANAGE', 'Create and maintain DGC meetings'),
  ('DGC_DECIDE', 'Record a DGC decision'),
  ('DGC_CLARIFY', 'Answer a clarification sought by DGC'),
  ('PLAN_EDIT', 'Draft an initiative timeline'),
  ('PLAN_AGREE', 'Agree an initiative timeline as the WC IT coordinator'),
  ('CHANGE_REQUEST_RAISE', 'Raise a timeline change'),
  ('CHANGE_REQUEST_DECIDE', 'Agree a timeline change within tolerance, or decide an escalated one'),
  ('DNT_PORTFOLIO_READ', 'Read the DGC portfolio')
) AS v(code, description)
ON CONFLICT (permission_code) DO UPDATE
  SET module_code = EXCLUDED.module_code,
      description = EXCLUDED.description
  WHERE core.permission.module_code IS DISTINCT FROM EXCLUDED.module_code
     OR core.permission.description IS DISTINCT FROM EXCLUDED.description;

INSERT INTO core.role (
  institute_id, role_code, role_name, persona_id, role_scope, description, is_system, is_active
)
SELECT i.institute_id, v.code, v.name, p.persona_id, v.scope, v.description, true, true
FROM core.institute i
JOIN (VALUES
  ('DNT_COORDINATOR', 'D&T coordinator', 'INSTITUTE', 'PCC_CELL', 'D&T coordination cell'),
  ('CHIEF_DIGITAL', 'Chief Digital', 'INSTITUTE', 'APPROVING_AUTHORITY', 'Head of D&T. Approves in principle'),
  ('VERTICAL_HEAD', 'Vertical head', 'DEPARTMENT', 'DEPT_HOD', 'Head of a D&T vertical'),
  ('VERTICAL_MEMBER', 'Vertical member', 'DEPARTMENT', NULL, 'Member of a D&T vertical'),
  ('CIS_OFFICIAL', 'CIS official', 'DEPARTMENT', NULL, 'Corporate Infocom Services'),
  ('CISO_OFFICIAL', 'CISO official', 'DEPARTMENT', NULL, 'Chief Information Security Office'),
  ('DGC_MEMBER', 'DGC member', 'INSTITUTE', 'APPROVING_AUTHORITY', 'Digital Governing Council'),
  ('WC_COORDINATOR', 'WC IT coordinator', 'WORK_CENTRE', 'WC_COORDINATOR', 'Work centre coordinator for D&T'),
  ('WC_L1', 'Asset manager', 'WORK_CENTRE', 'MANAGEMENT_READONLY', 'Work centre L-1 for D&T'),
  ('WC_VIEWER', 'Work centre viewer', 'WORK_CENTRE', 'MANAGEMENT_READONLY', 'Read-only work centre access for D&T')
) AS v(code, name, scope, persona, description) ON true
LEFT JOIN core.persona p ON p.persona_code = v.persona
WHERE i.institute_code = 'DNT'
ON CONFLICT (role_code, institute_id) DO UPDATE
  SET role_name = EXCLUDED.role_name,
      persona_id = EXCLUDED.persona_id,
      role_scope = EXCLUDED.role_scope,
      description = EXCLUDED.description,
      is_active = true
  WHERE core.role.role_name IS DISTINCT FROM EXCLUDED.role_name
     OR core.role.persona_id IS DISTINCT FROM EXCLUDED.persona_id
     OR core.role.role_scope IS DISTINCT FROM EXCLUDED.role_scope
     OR core.role.description IS DISTINCT FROM EXCLUDED.description
     OR core.role.is_active IS DISTINCT FROM true;

-- The coordinator may grant a viewer in the same work centre, and nothing else.
-- There is no D&T initiator role.
INSERT INTO core.role_grant_rule (institute_id, grantor_role_id, grantable_role_id, scope_rule, is_active)
SELECT i.institute_id, grantor.role_id, grantable.role_id, 'SAME_WORK_CENTRE', true
FROM core.institute i
JOIN core.role grantor
  ON grantor.institute_id = i.institute_id AND grantor.role_code = 'WC_COORDINATOR'
JOIN core.role grantable
  ON grantable.institute_id = i.institute_id AND grantable.role_code = 'WC_VIEWER'
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, grantor_role_id, grantable_role_id) DO UPDATE
  SET scope_rule = EXCLUDED.scope_rule,
      is_active = true
  WHERE core.role_grant_rule.scope_rule IS DISTINCT FROM EXCLUDED.scope_rule
     OR core.role_grant_rule.is_active IS DISTINCT FROM true;

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.institute i
JOIN (VALUES
  ('WC_COORDINATOR', 'DNT_SUBMIT'),
  ('WC_COORDINATOR', 'DNT_REWORK'),
  ('WC_COORDINATOR', 'PLAN_AGREE'),
  ('WC_COORDINATOR', 'CHANGE_REQUEST_DECIDE'),
  ('WC_COORDINATOR', 'DNT_PORTFOLIO_READ'),
  ('WC_L1', 'DNT_PORTFOLIO_READ'),
  ('WC_VIEWER', 'DNT_PORTFOLIO_READ'),
  ('DNT_COORDINATOR', 'DNT_SCRUTINY'),
  ('DNT_COORDINATOR', 'DNT_ASSIGN_VERTICAL'),
  ('DNT_COORDINATOR', 'DGC_MEETING_MANAGE'),
  ('DNT_COORDINATOR', 'DNT_PORTFOLIO_READ'),
  ('CHIEF_DIGITAL', 'CD_APPROVE'),
  ('CHIEF_DIGITAL', 'CHANGE_REQUEST_DECIDE'),
  ('CHIEF_DIGITAL', 'RESTRICTED_DOC_READ'),
  ('CHIEF_DIGITAL', 'DNT_PORTFOLIO_READ'),
  ('VERTICAL_HEAD', 'REVIEW_REQUEST'),
  ('VERTICAL_HEAD', 'DGC_CLARIFY'),
  ('VERTICAL_HEAD', 'PLAN_EDIT'),
  ('VERTICAL_HEAD', 'CHANGE_REQUEST_RAISE'),
  ('VERTICAL_HEAD', 'RESTRICTED_DOC_READ'),
  ('VERTICAL_HEAD', 'DNT_PORTFOLIO_READ'),
  ('VERTICAL_MEMBER', 'REVIEW_REQUEST'),
  ('VERTICAL_MEMBER', 'DGC_CLARIFY'),
  ('VERTICAL_MEMBER', 'PLAN_EDIT'),
  ('VERTICAL_MEMBER', 'CHANGE_REQUEST_RAISE'),
  ('CIS_OFFICIAL', 'CIS_REVIEW'),
  ('CISO_OFFICIAL', 'CISO_REVIEW'),
  ('CISO_OFFICIAL', 'RESTRICTED_DOC_READ'),
  ('DGC_MEMBER', 'DGC_DECIDE'),
  ('DGC_MEMBER', 'RESTRICTED_DOC_READ'),
  ('DGC_MEMBER', 'DNT_PORTFOLIO_READ')
) AS v(role_code, permission_code) ON true
JOIN core.role r ON r.institute_id = i.institute_id AND r.role_code = v.role_code
JOIN core.permission p ON p.permission_code = v.permission_code
WHERE i.institute_code = 'DNT'
ON CONFLICT ON CONSTRAINT role_permission_pkey DO NOTHING;

INSERT INTO master.project_category (
  institute_id, category_code, category_name, requires_awp_cycle, selectable_at_submission, is_active
)
SELECT i.institute_id, v.code, v.name, false, true, true
FROM core.institute i
JOIN (VALUES
  ('NEW_APPLICATION', 'New Application Development'),
  ('WORKFLOW_DIGITALIZATION', 'Workflow Digitalization'),
  ('APP_ENHANCEMENT', 'Application Enhancement'),
  ('APP_MODERNIZATION', 'Application Modernization'),
  ('SYSTEM_INTEGRATION', 'System Integration'),
  ('DATA_ANALYTICS', 'Data & Analytics Solutions'),
  ('EMERGING_TECH', 'Emerging Technologies'),
  ('EXTERNAL_SOLUTIONS', 'Externally Developed Solutions'),
  ('GROUP_LED', 'Group-led Digital Projects'),
  ('INFRA_DEPENDENT', 'Infrastructure-dependent Initiatives')
) AS v(code, name) ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, category_code) DO UPDATE
  SET category_name = EXCLUDED.category_name,
      requires_awp_cycle = false,
      selectable_at_submission = true,
      is_active = true
  WHERE master.project_category.category_name IS DISTINCT FROM EXCLUDED.category_name
     OR master.project_category.requires_awp_cycle IS DISTINCT FROM false
     OR master.project_category.selectable_at_submission IS DISTINCT FROM true
     OR master.project_category.is_active IS DISTINCT FROM true;

INSERT INTO master.category_submitter_role (institute_id, category_id, role_id)
SELECT c.institute_id, c.category_id, r.role_id
FROM master.project_category c
JOIN core.institute i ON i.institute_id = c.institute_id AND i.institute_code = 'DNT'
JOIN core.role r ON r.institute_id = i.institute_id AND r.role_code = 'WC_COORDINATOR'
ON CONFLICT (institute_id, category_id, role_id) DO NOTHING;

INSERT INTO core.sequencer (
  institute_id, series_code, series_name, number_format, pad_width, is_active
)
SELECT i.institute_id, v.code, v.name, '{institute}/{series}/{period}/{n}', 4, true
FROM core.institute i
JOIN (VALUES
  ('DI', 'Digital initiative'),
  ('ACK', 'Submission acknowledgement')
) AS v(code, name) ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, series_code) DO UPDATE
  SET series_name = EXCLUDED.series_name,
      number_format = EXCLUDED.number_format,
      pad_width = EXCLUDED.pad_width,
      is_active = true
  WHERE core.sequencer.series_name IS DISTINCT FROM EXCLUDED.series_name
     OR core.sequencer.number_format IS DISTINCT FROM EXCLUDED.number_format
     OR core.sequencer.pad_width IS DISTINCT FROM EXCLUDED.pad_width
     OR core.sequencer.is_active IS DISTINCT FROM true;

INSERT INTO master.form_page (institute_id, page_key, name, required, "position", applies_to)
SELECT i.institute_id, v.page_key, v.name, true, v.position,
       ARRAY[
         'NEW_APPLICATION', 'WORKFLOW_DIGITALIZATION', 'APP_ENHANCEMENT', 'APP_MODERNIZATION',
         'SYSTEM_INTEGRATION', 'DATA_ANALYTICS', 'EMERGING_TECH', 'EXTERNAL_SOLUTIONS',
         'GROUP_LED', 'INFRA_DEPENDENT'
       ]::text[]
FROM core.institute i
JOIN (VALUES
  ('initiative', 'Initiative', 1),
  ('scope', 'Scope', 2),
  ('plan', 'Plan and owners', 3),
  ('preliminaries', 'Infrastructure, security and documents', 4)
) AS v(page_key, name, position) ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, page_key) DO UPDATE
  SET name = EXCLUDED.name,
      required = EXCLUDED.required,
      "position" = EXCLUDED."position",
      applies_to = EXCLUDED.applies_to
  WHERE master.form_page.name IS DISTINCT FROM EXCLUDED.name
     OR master.form_page.required IS DISTINCT FROM EXCLUDED.required
     OR master.form_page."position" IS DISTINCT FROM EXCLUDED."position"
     OR master.form_page.applies_to IS DISTINCT FROM EXCLUDED.applies_to;

INSERT INTO master.form_section (institute_id, page_id, prefix, name, roles, "position")
SELECT pg.institute_id, pg.page_id, v.prefix, v.name, '{"rw": ["WC_COORDINATOR"]}'::jsonb, v.position
FROM core.institute i
JOIN master.form_page pg ON pg.institute_id = i.institute_id
JOIN (VALUES
  ('initiative', '1a', 'The case', 1),
  ('scope', '2a', 'Scope', 1),
  ('plan', '3a', 'Timeline and priority', 1),
  ('plan', '3b', 'Owners', 2),
  ('preliminaries', '4a', 'Preliminary needs', 1)
) AS v(page_key, prefix, name, position)
  ON v.page_key = pg.page_key
WHERE i.institute_code = 'DNT'
ON CONFLICT (page_id, prefix) DO UPDATE
  SET name = EXCLUDED.name,
      roles = EXCLUDED.roles,
      "position" = EXCLUDED."position",
      institute_id = EXCLUDED.institute_id
  WHERE master.form_section.name IS DISTINCT FROM EXCLUDED.name
     OR master.form_section.roles IS DISTINCT FROM EXCLUDED.roles
     OR master.form_section."position" IS DISTINCT FROM EXCLUDED."position";

INSERT INTO master.form_field (
  institute_id, section_id, field_key, name, label, field_type, required, "position", version_column, options
)
SELECT i.institute_id, s.section_id, v.field_key, v.field_key, v.label, v.field_type, v.required, v.position,
       v.version_column, v.options::jsonb
FROM (VALUES
  ('1a', 'title', 'Title', 'text', true, 1, 'title', NULL),
  ('1a', 'business_problem', 'Business problem', 'richtext', true, 2, 'problem_statement', NULL),
  ('1a', 'proposed_intervention', 'Proposed intervention', 'richtext', true, 3, NULL, NULL),
  ('1a', 'expected_outcomes', 'Expected outcomes', 'richtext', true, 4, 'expected_deliverables', NULL),
  ('2a', 'scope', 'Scope', 'richtext', true, 1, 'scope_of_work', NULL),
  ('2a', 'users_and_departments', 'Users and departments', 'richtext', false, 2, NULL, NULL),
  ('2a', 'existing_systems', 'Existing systems', 'richtext', false, 3, NULL, NULL),
  ('3a', 'indicative_timeline', 'Indicative timeline', 'text', false, 1, NULL, NULL),
  ('3a', 'priority', 'Priority', 'text', false, 2, NULL, NULL),
  ('3a', 'implementation_mode', 'Implementation mode', 'select', true, 3, NULL, '["DNT_INHOUSE","GROUP_LED","EXTERNAL_AGENCY"]'),
  ('3b', 'business_owner', 'Business owner', 'text', true, 1, NULL, NULL),
  ('3b', 'project_owner', 'Project owner', 'text', true, 2, NULL, NULL),
  ('4a', 'preliminary_infrastructure', 'Preliminary infrastructure needs', 'richtext', false, 1, NULL, NULL),
  ('4a', 'preliminary_security', 'Preliminary security needs', 'richtext', false, 2, NULL, NULL),
  ('4a', 'documents', 'Documents', 'text', false, 3, NULL, NULL)
) AS v(prefix, field_key, label, field_type, required, position, version_column, options)
JOIN core.institute i ON i.institute_code = 'DNT'
JOIN master.form_section s ON s.institute_id = i.institute_id AND s.prefix = v.prefix
ON CONFLICT (institute_id, field_key) DO UPDATE
  SET section_id = EXCLUDED.section_id,
      name = EXCLUDED.name,
      label = EXCLUDED.label,
      field_type = EXCLUDED.field_type,
      required = EXCLUDED.required,
      "position" = EXCLUDED."position",
      version_column = EXCLUDED.version_column,
      options = EXCLUDED.options
  WHERE master.form_field.section_id IS DISTINCT FROM EXCLUDED.section_id
     OR master.form_field.label IS DISTINCT FROM EXCLUDED.label
     OR master.form_field.field_type IS DISTINCT FROM EXCLUDED.field_type
     OR master.form_field.required IS DISTINCT FROM EXCLUDED.required
     OR master.form_field."position" IS DISTINCT FROM EXCLUDED."position"
     OR master.form_field.version_column IS DISTINCT FROM EXCLUDED.version_column
     OR master.form_field.options IS DISTINCT FROM EXCLUDED.options;

INSERT INTO wf.workflow_definition (
  institute_id, workflow_code, workflow_name, entity_type, version_no, status, routing_mode
)
SELECT i.institute_id, v.code, v.name, v.entity_type, 1, 'ACTIVE', 'TRANSITION'
FROM core.institute i
JOIN (VALUES
  ('DNT_INITIATIVE', 'Digital initiative', 'PROPOSAL'),
  ('DNT_CIS_PRELIM', 'CIS preliminary review', 'INITIATIVE_REVIEW'),
  ('DNT_CISO_PRELIM', 'CISO preliminary review', 'INITIATIVE_REVIEW'),
  ('DNT_SCHEDULE_CHANGE', 'Initiative timeline change', 'SCHEDULE_CHANGE')
) AS v(code, name, entity_type) ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, workflow_code, version_no) DO UPDATE
  SET workflow_name = EXCLUDED.workflow_name,
      entity_type = EXCLUDED.entity_type,
      status = 'ACTIVE',
      routing_mode = 'TRANSITION'
  WHERE wf.workflow_definition.workflow_name IS DISTINCT FROM EXCLUDED.workflow_name
     OR wf.workflow_definition.entity_type IS DISTINCT FROM EXCLUDED.entity_type
     OR wf.workflow_definition.status IS DISTINCT FROM 'ACTIVE'
     OR wf.workflow_definition.routing_mode IS DISTINCT FROM 'TRANSITION';

INSERT INTO wf.workflow_stage (
  institute_id, workflow_id, stage_code, stage_name, seq_no, stage_type, assignee_rule, approver_role_id
)
SELECT w.institute_id, w.workflow_id, v.stage_code, v.stage_name, v.seq_no, v.stage_type, v.assignee_rule, r.role_id
FROM (VALUES
  ('DNT_INITIATIVE', 'SUBMIT', 'Submit', 1, 'HUMAN', 'ROLE', 'WC_COORDINATOR'),
  ('DNT_INITIATIVE', 'DNT_SCRUTINY', 'D&T scrutiny', 2, 'HUMAN', 'ROLE', 'DNT_COORDINATOR'),
  ('DNT_INITIATIVE', 'WC_REWORK', 'Work centre rework', 3, 'HUMAN', 'ROLE', 'WC_COORDINATOR'),
  ('DNT_INITIATIVE', 'CD_APPROVE', 'Chief Digital approval', 4, 'HUMAN', 'ROLE', 'CHIEF_DIGITAL'),
  ('DNT_INITIATIVE', 'DNT_ASSIGN', 'Assign vertical', 5, 'HUMAN', 'ROLE', 'DNT_COORDINATOR'),
  ('DNT_INITIATIVE', 'VERTICAL_ASSESS', 'Vertical assessment', 6, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_INITIATIVE', 'REVIEW_JOIN', 'Wait for CIS and CISO', 7, 'JOIN', 'SYSTEM', NULL),
  ('DNT_INITIATIVE', 'DGC_GATE', 'DGC gate', 8, 'GATE', 'SYSTEM', NULL),
  ('DNT_INITIATIVE', 'AWAITING_DGC', 'Awaiting DGC', 9, 'HUMAN', 'SYSTEM', NULL),
  ('DNT_INITIATIVE', 'DGC_DECIDE', 'DGC decision', 10, 'COMMITTEE', 'ROLE', 'DGC_MEMBER'),
  ('DNT_INITIATIVE', 'VERTICAL_CLARIFY', 'Vertical clarification', 11, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_INITIATIVE', 'BASELINE', 'Agree the baseline', 12, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_INITIATIVE', 'EXECUTION', 'Execution', 13, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_INITIATIVE', 'UAT', 'User acceptance', 14, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_INITIATIVE', 'DEPLOYMENT', 'Deployment', 15, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_CIS_PRELIM', 'REVIEW', 'CIS review', 1, 'HUMAN', 'ROLE', 'CIS_OFFICIAL'),
  ('DNT_CISO_PRELIM', 'REVIEW', 'CISO review', 1, 'HUMAN', 'ROLE', 'CISO_OFFICIAL'),
  ('DNT_SCHEDULE_CHANGE', 'RAISE', 'Raise change', 1, 'HUMAN', 'ROLE', 'VERTICAL_HEAD'),
  ('DNT_SCHEDULE_CHANGE', 'WC_AGREE', 'WC IT coordinator agrees', 2, 'HUMAN', 'ROLE', 'WC_COORDINATOR'),
  ('DNT_SCHEDULE_CHANGE', 'CD_APPROVE', 'Chief Digital decides', 3, 'HUMAN', 'ROLE', 'CHIEF_DIGITAL')
) AS v(workflow_code, stage_code, stage_name, seq_no, stage_type, assignee_rule, role_code)
JOIN core.institute i ON i.institute_code = 'DNT'
JOIN wf.workflow_definition w ON w.institute_id = i.institute_id AND w.workflow_code = v.workflow_code
LEFT JOIN core.role r ON r.institute_id = i.institute_id AND r.role_code = v.role_code
ON CONFLICT (workflow_id, stage_code) DO UPDATE
  SET stage_name = EXCLUDED.stage_name,
      seq_no = EXCLUDED.seq_no,
      stage_type = EXCLUDED.stage_type,
      assignee_rule = EXCLUDED.assignee_rule,
      approver_role_id = EXCLUDED.approver_role_id
  WHERE wf.workflow_stage.stage_name IS DISTINCT FROM EXCLUDED.stage_name
     OR wf.workflow_stage.seq_no IS DISTINCT FROM EXCLUDED.seq_no
     OR wf.workflow_stage.stage_type IS DISTINCT FROM EXCLUDED.stage_type
     OR wf.workflow_stage.assignee_rule IS DISTINCT FROM EXCLUDED.assignee_rule
     OR wf.workflow_stage.approver_role_id IS DISTINCT FROM EXCLUDED.approver_role_id;

-- OPEN is the entry onto the first stage. The actor's own action then leaves it.
-- Child reviews are separate definitions. Phase 3 starts them as child instances
-- with branch_code CIS_PRELIM or CISO_PRELIM. No transition crosses workflows.
-- DNT_TOLERANCE_EXCEEDED is a template for the same moment as AGREE_ESCALATE.
-- The transition itself notifies DNT_CHANGE_ESCALATED.
INSERT INTO wf.workflow_transition (
  institute_id, workflow_id, from_stage_id, action_code, to_stage_id, terminal_outcome,
  remarks_mandatory, creates_new_version, notify_event_code
)
SELECT w.institute_id, w.workflow_id, src.stage_id, v.action_code, dest.stage_id, v.outcome,
       v.remarks, v.new_version, v.notify_code
FROM (VALUES
  ('DNT_INITIATIVE', NULL, 'OPEN', 'SUBMIT', NULL, false, false, NULL),
  ('DNT_INITIATIVE', 'SUBMIT', 'SUBMIT', 'DNT_SCRUTINY', NULL, false, false, NULL),
  ('DNT_INITIATIVE', 'DNT_SCRUTINY', 'FORWARD', 'CD_APPROVE', NULL, false, false, NULL),
  ('DNT_INITIATIVE', 'DNT_SCRUTINY', 'RETURN', 'WC_REWORK', NULL, true, false, 'DNT_SCRUTINY_RETURN'),
  ('DNT_INITIATIVE', 'DNT_SCRUTINY', 'REJECT', NULL, 'REJECTED', true, false, NULL),
  ('DNT_INITIATIVE', 'WC_REWORK', 'RESUBMIT', 'DNT_SCRUTINY', NULL, false, true, NULL),
  ('DNT_INITIATIVE', 'WC_REWORK', 'WITHDRAW', NULL, 'WITHDRAWN', false, false, NULL),
  ('DNT_INITIATIVE', 'CD_APPROVE', 'APPROVE', 'DNT_ASSIGN', NULL, false, false, 'DNT_CD_DECISION'),
  ('DNT_INITIATIVE', 'CD_APPROVE', 'RETURN', 'DNT_SCRUTINY', NULL, true, false, 'DNT_CD_DECISION'),
  ('DNT_INITIATIVE', 'CD_APPROVE', 'REJECT', NULL, 'REJECTED', true, false, 'DNT_CD_DECISION'),
  ('DNT_INITIATIVE', 'DNT_ASSIGN', 'ASSIGN', 'VERTICAL_ASSESS', NULL, false, false, 'DNT_VERTICAL_ASSIGNED'),
  ('DNT_INITIATIVE', 'VERTICAL_ASSESS', 'REQUEST_CIS', 'VERTICAL_ASSESS', NULL, false, false, 'DNT_REVIEW_REQUESTED'),
  ('DNT_INITIATIVE', 'VERTICAL_ASSESS', 'REQUEST_CISO', 'VERTICAL_ASSESS', NULL, false, false, 'DNT_REVIEW_REQUESTED'),
  ('DNT_INITIATIVE', 'VERTICAL_ASSESS', 'SEND_TO_DGC', 'REVIEW_JOIN', NULL, false, false, NULL),
  ('DNT_INITIATIVE', 'REVIEW_JOIN', 'PROCEED', 'DGC_GATE', NULL, false, false, NULL),
  ('DNT_INITIATIVE', 'DGC_GATE', 'PASS', 'AWAITING_DGC', NULL, false, false, 'DNT_DGC_POOL'),
  ('DNT_INITIATIVE', 'AWAITING_DGC', 'DECIDE', 'DGC_DECIDE', NULL, false, false, NULL),
  ('DNT_INITIATIVE', 'DGC_DECIDE', 'CLEAR', 'BASELINE', NULL, false, false, 'DNT_DGC_DECISION'),
  ('DNT_INITIATIVE', 'DGC_DECIDE', 'CLARIFY', 'VERTICAL_CLARIFY', NULL, true, false, 'DNT_CLARIFICATION_SOUGHT'),
  ('DNT_INITIATIVE', 'DGC_DECIDE', 'POSTPONE', 'AWAITING_DGC', NULL, true, false, 'DNT_DGC_DECISION'),
  ('DNT_INITIATIVE', 'DGC_DECIDE', 'REJECT', NULL, 'REJECTED', true, false, 'DNT_DGC_DECISION'),
  ('DNT_INITIATIVE', 'VERTICAL_CLARIFY', 'RESPOND', 'AWAITING_DGC', NULL, false, false, 'DNT_CLARIFICATION_ANSWERED'),
  ('DNT_INITIATIVE', 'BASELINE', 'AGREE', 'EXECUTION', NULL, false, false, 'DNT_PLAN_AGREED'),
  ('DNT_INITIATIVE', 'EXECUTION', 'TO_UAT', 'UAT', NULL, false, false, NULL),
  ('DNT_INITIATIVE', 'UAT', 'TO_DEPLOYMENT', 'DEPLOYMENT', NULL, false, false, NULL),
  ('DNT_INITIATIVE', 'DEPLOYMENT', 'COMPLETE', NULL, 'DEPLOYED', false, false, NULL),
  ('DNT_CIS_PRELIM', NULL, 'OPEN', 'REVIEW', NULL, false, false, NULL),
  ('DNT_CIS_PRELIM', 'REVIEW', 'COMPLETE', NULL, 'CLEARED', false, false, 'DNT_REVIEW_COMPLETED'),
  ('DNT_CIS_PRELIM', 'REVIEW', 'NOT_REQUIRED', NULL, 'NOT_REQUIRED', false, false, 'DNT_REVIEW_COMPLETED'),
  ('DNT_CISO_PRELIM', NULL, 'OPEN', 'REVIEW', NULL, false, false, NULL),
  ('DNT_CISO_PRELIM', 'REVIEW', 'COMPLETE', NULL, 'CLEARED', false, false, 'DNT_REVIEW_COMPLETED'),
  ('DNT_CISO_PRELIM', 'REVIEW', 'NOT_REQUIRED', NULL, 'NOT_REQUIRED', false, false, 'DNT_REVIEW_COMPLETED'),
  ('DNT_SCHEDULE_CHANGE', NULL, 'OPEN', 'RAISE', NULL, false, false, NULL),
  ('DNT_SCHEDULE_CHANGE', 'RAISE', 'RAISE', 'WC_AGREE', NULL, false, false, 'DNT_CHANGE_RAISED'),
  ('DNT_SCHEDULE_CHANGE', 'WC_AGREE', 'AGREE_WITHIN_TOLERANCE', NULL, 'APPROVED', false, false, 'DNT_CHANGE_DECIDED'),
  ('DNT_SCHEDULE_CHANGE', 'WC_AGREE', 'AGREE_ESCALATE', 'CD_APPROVE', NULL, false, false, 'DNT_CHANGE_ESCALATED'),
  ('DNT_SCHEDULE_CHANGE', 'CD_APPROVE', 'APPROVE', NULL, 'APPROVED', false, false, 'DNT_CHANGE_DECIDED'),
  ('DNT_SCHEDULE_CHANGE', 'CD_APPROVE', 'REJECT', NULL, 'REJECTED', true, false, 'DNT_CHANGE_DECIDED')
) AS v(workflow_code, from_code, action_code, to_code, outcome, remarks, new_version, notify_code)
JOIN core.institute i ON i.institute_code = 'DNT'
JOIN wf.workflow_definition w ON w.institute_id = i.institute_id AND w.workflow_code = v.workflow_code
LEFT JOIN wf.workflow_stage src ON src.workflow_id = w.workflow_id AND src.stage_code = v.from_code
LEFT JOIN wf.workflow_stage dest ON dest.workflow_id = w.workflow_id AND dest.stage_code = v.to_code
WHERE (v.from_code IS NULL OR src.stage_id IS NOT NULL)
  AND (v.to_code IS NULL OR dest.stage_id IS NOT NULL)
ON CONFLICT (workflow_id, from_stage_id, action_code) DO UPDATE
  SET to_stage_id = EXCLUDED.to_stage_id,
      terminal_outcome = EXCLUDED.terminal_outcome,
      remarks_mandatory = EXCLUDED.remarks_mandatory,
      creates_new_version = EXCLUDED.creates_new_version,
      notify_event_code = EXCLUDED.notify_event_code
  WHERE wf.workflow_transition.to_stage_id IS DISTINCT FROM EXCLUDED.to_stage_id
     OR wf.workflow_transition.terminal_outcome IS DISTINCT FROM EXCLUDED.terminal_outcome
     OR wf.workflow_transition.remarks_mandatory IS DISTINCT FROM EXCLUDED.remarks_mandatory
     OR wf.workflow_transition.creates_new_version IS DISTINCT FROM EXCLUDED.creates_new_version
     OR wf.workflow_transition.notify_event_code IS DISTINCT FROM EXCLUDED.notify_event_code;

INSERT INTO wf.approval_matrix (institute_id, category_id, workflow_id, match_priority, is_active)
SELECT c.institute_id, c.category_id, w.workflow_id, 100, true
FROM master.project_category c
JOIN core.institute i ON i.institute_id = c.institute_id AND i.institute_code = 'DNT'
JOIN wf.workflow_definition w
  ON w.institute_id = i.institute_id AND w.workflow_code = 'DNT_INITIATIVE'
ON CONFLICT (institute_id, category_id) WHERE category_id IS NOT NULL DO UPDATE
  SET workflow_id = EXCLUDED.workflow_id,
      match_priority = EXCLUDED.match_priority,
      is_active = true
  WHERE wf.approval_matrix.workflow_id IS DISTINCT FROM EXCLUDED.workflow_id
     OR wf.approval_matrix.match_priority IS DISTINCT FROM EXCLUDED.match_priority
     OR wf.approval_matrix.is_active IS DISTINCT FROM true;

INSERT INTO notif.notification_template (
  institute_id, event_code, channel, language_code, subject_tpl, body_tpl, is_active
)
SELECT i.institute_id, v.event_code, 'IN_APP', 'en', v.subject_tpl, v.body_tpl, true
FROM core.institute i
JOIN (VALUES
  ('DNT_SCRUTINY_RETURN', 'Initiative returned by D&T scrutiny', 'The D&T coordinator returned the initiative for rework.'),
  ('DNT_CD_DECISION', 'Chief Digital decision', 'Chief Digital has decided the initiative.'),
  ('DNT_VERTICAL_ASSIGNED', 'Initiative assigned to a vertical', 'The initiative has been assigned to a vertical.'),
  ('DNT_REVIEW_REQUESTED', 'CIS or CISO review requested', 'A preliminary review has been requested.'),
  ('DNT_REVIEW_COMPLETED', 'Preliminary review completed', 'A CIS or CISO preliminary review has been completed.'),
  ('DNT_DGC_POOL', 'Initiative added to the DGC pool', 'The initiative is awaiting a DGC meeting.'),
  ('DNT_DGC_DECISION', 'DGC decision', 'DGC has recorded a decision.'),
  ('DNT_CLARIFICATION_SOUGHT', 'DGC sought clarification', 'DGC has asked the vertical team for clarification.'),
  ('DNT_CLARIFICATION_ANSWERED', 'Clarification answered', 'The vertical team has answered DGC.'),
  ('DNT_PLAN_AGREED', 'Baseline agreed', 'The indicative plan is now the agreed baseline.'),
  ('DNT_CHANGE_RAISED', 'Timeline change raised', 'A timeline change has been raised.'),
  ('DNT_CHANGE_ESCALATED', 'Timeline change escalated', 'The timeline change has been escalated to Chief Digital.'),
  ('DNT_CHANGE_DECIDED', 'Timeline change decided', 'A decision has been recorded on the timeline change.'),
  ('DNT_TOLERANCE_EXCEEDED', 'Timeline tolerance exceeded', 'The cumulative delay is beyond the days the vertical team and WC IT coordinator can agree.')
) AS v(event_code, subject_tpl, body_tpl) ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, event_code, channel, language_code) DO UPDATE
  SET subject_tpl = EXCLUDED.subject_tpl,
      body_tpl = EXCLUDED.body_tpl,
      is_active = true
  WHERE notif.notification_template.subject_tpl IS DISTINCT FROM EXCLUDED.subject_tpl
     OR notif.notification_template.body_tpl IS DISTINCT FROM EXCLUDED.body_tpl
     OR notif.notification_template.is_active IS DISTINCT FROM true;

COMMIT;

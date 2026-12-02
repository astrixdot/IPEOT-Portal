-- Pragati Phase 1 schema (Database Design v7 / Rev 3)
-- Replaces the earlier ipeot.* design for AWP / WC coordinator flows.
-- Idempotent: safe to re-run. Development password for all seeded users: Ipeot@123

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS master;
CREATE SCHEMA IF NOT EXISTS pragati;
CREATE SCHEMA IF NOT EXISTS wf;
CREATE SCHEMA IF NOT EXISTS doc;
CREATE SCHEMA IF NOT EXISTS notif;
CREATE SCHEMA IF NOT EXISTS audit;
CREATE SCHEMA IF NOT EXISTS integ;
CREATE SCHEMA IF NOT EXISTS rpt;

-- ---------------------------------------------------------------------------
-- core
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS core.module (
  module_code text PRIMARY KEY,
  module_name text NOT NULL,
  phase_no int,
  description text
);

CREATE TABLE IF NOT EXISTS core.persona (
  persona_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  persona_code text NOT NULL UNIQUE,
  persona_name text NOT NULL,
  description text
);

CREATE TABLE IF NOT EXISTS core.permission (
  permission_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  permission_code text NOT NULL UNIQUE,
  module_code text REFERENCES core.module (module_code),
  description text
);

CREATE TABLE IF NOT EXISTS core.institute (
  institute_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_code text NOT NULL UNIQUE,
  institute_name text NOT NULL,
  short_name text,
  location text,
  sap_org_code text,
  website_url text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  fiscal_year_start_month int NOT NULL DEFAULT 4,
  status text NOT NULL DEFAULT 'ACTIVE',
  go_live_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint
);

CREATE TABLE IF NOT EXISTS core.institute_config (
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id) ON DELETE CASCADE,
  config_key text NOT NULL,
  config_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  description text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint,
  PRIMARY KEY (institute_id, config_key)
);

CREATE TABLE IF NOT EXISTS core.institute_module (
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id) ON DELETE CASCADE,
  module_code text NOT NULL REFERENCES core.module (module_code),
  is_enabled boolean NOT NULL DEFAULT true,
  enabled_from date,
  PRIMARY KEY (institute_id, module_code)
);

CREATE TABLE IF NOT EXISTS core.number_series (
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id) ON DELETE CASCADE,
  series_code text NOT NULL,
  period_key text NOT NULL,
  last_value int NOT NULL DEFAULT 0,
  pad_width int NOT NULL DEFAULT 4,
  PRIMARY KEY (institute_id, series_code, period_key)
);

CREATE TABLE IF NOT EXISTS core.role (
  role_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint REFERENCES core.institute (institute_id),
  role_code text NOT NULL,
  role_name text NOT NULL,
  persona_id bigint REFERENCES core.persona (persona_id),
  role_scope text NOT NULL DEFAULT 'INSTITUTE',
  description text,
  is_system boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX IF NOT EXISTS role_code_institute_uidx
  ON core.role (role_code, institute_id);
CREATE UNIQUE INDEX IF NOT EXISTS role_code_system_uidx
  ON core.role (role_code) WHERE institute_id IS NULL;

CREATE TABLE IF NOT EXISTS core.role_permission (
  role_id bigint NOT NULL REFERENCES core.role (role_id) ON DELETE CASCADE,
  permission_id bigint NOT NULL REFERENCES core.permission (permission_id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS core.role_grant_rule (
  rule_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint REFERENCES core.institute (institute_id),
  grantor_role_id bigint NOT NULL REFERENCES core.role (role_id),
  grantable_role_id bigint NOT NULL REFERENCES core.role (role_id),
  scope_rule text NOT NULL DEFAULT 'SAME_WORK_CENTRE',
  is_active boolean NOT NULL DEFAULT true
);

-- master tables needed before user_account
CREATE TABLE IF NOT EXISTS master.financial_year (
  fy_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fy_label text NOT NULL UNIQUE,
  start_date date NOT NULL,
  end_date date NOT NULL
);

CREATE TABLE IF NOT EXISTS master.work_centre (
  work_centre_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  work_centre_code text NOT NULL UNIQUE,
  work_centre_name text NOT NULL,
  work_centre_type text NOT NULL DEFAULT 'ASSET',
  parent_work_centre_id bigint REFERENCES master.work_centre (work_centre_id),
  sap_org_code text,
  region text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint
);

CREATE TABLE IF NOT EXISTS master.installation (
  installation_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  work_centre_id bigint NOT NULL REFERENCES master.work_centre (work_centre_id),
  installation_code text NOT NULL,
  installation_name text NOT NULL,
  installation_type text,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (work_centre_id, installation_code)
);

CREATE TABLE IF NOT EXISTS master.department (
  department_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  department_code text NOT NULL,
  department_name text NOT NULL,
  department_kind text NOT NULL DEFAULT 'TECHNICAL',
  parent_department_id bigint REFERENCES master.department (department_id),
  sap_org_code text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint,
  UNIQUE (institute_id, department_code)
);

CREATE TABLE IF NOT EXISTS core.user_account (
  user_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cpf_no text NOT NULL UNIQUE,
  sso_principal text,
  full_name text NOT NULL,
  email text,
  mobile_no text,
  designation text,
  grade_level text,
  work_centre_id bigint REFERENCES master.work_centre (work_centre_id),
  sap_employee_id text,
  home_institute_id bigint REFERENCES core.institute (institute_id),
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint,
  org_unit_name text,
  -- local-dev only (SSO in production)
  password_hash text
);

CREATE TABLE IF NOT EXISTS core.user_institute_membership (
  user_id bigint NOT NULL REFERENCES core.user_account (user_id) ON DELETE CASCADE,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id) ON DELETE CASCADE,
  is_default boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'ACTIVE',
  joined_on date DEFAULT CURRENT_DATE,
  PRIMARY KEY (user_id, institute_id)
);

CREATE TABLE IF NOT EXISTS core.user_role_assignment (
  assignment_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  user_id bigint NOT NULL REFERENCES core.user_account (user_id),
  role_id bigint NOT NULL REFERENCES core.role (role_id),
  department_id bigint REFERENCES master.department (department_id),
  work_centre_id bigint REFERENCES master.work_centre (work_centre_id),
  valid_from date NOT NULL DEFAULT CURRENT_DATE,
  valid_to date,
  is_delegation boolean NOT NULL DEFAULT false,
  delegated_from_assignment_id bigint REFERENCES core.user_role_assignment (assignment_id),
  delegation_reason text,
  granted_by_user_id bigint REFERENCES core.user_account (user_id),
  granted_via_request_id bigint,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint,
  scope_installation_ids bigint[] DEFAULT '{}',
  revoked_at timestamptz,
  revoked_by bigint REFERENCES core.user_account (user_id),
  revoke_reason text
);

CREATE TABLE IF NOT EXISTS core.access_request (
  access_request_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  user_id bigint NOT NULL REFERENCES core.user_account (user_id),
  work_centre_id bigint REFERENCES master.work_centre (work_centre_id),
  requested_role_id bigint NOT NULL REFERENCES core.role (role_id),
  requested_by bigint REFERENCES core.user_account (user_id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  justification text,
  status text NOT NULL DEFAULT 'PENDING',
  decided_by bigint REFERENCES core.user_account (user_id),
  decided_at timestamptz,
  decision_remarks text
);

CREATE TABLE IF NOT EXISTS core.assignment_permission_override (
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  assignment_id bigint NOT NULL REFERENCES core.user_role_assignment (assignment_id) ON DELETE CASCADE,
  permission_id bigint NOT NULL REFERENCES core.permission (permission_id),
  is_granted boolean NOT NULL DEFAULT true,
  granted_by bigint REFERENCES core.user_account (user_id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (assignment_id, permission_id)
);

CREATE TABLE IF NOT EXISTS core.coordinator_handover (
  handover_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  work_centre_id bigint NOT NULL REFERENCES master.work_centre (work_centre_id),
  outgoing_user_id bigint NOT NULL REFERENCES core.user_account (user_id),
  incoming_user_id bigint REFERENCES core.user_account (user_id),
  reason text NOT NULL,
  relieving_date date,
  effective_from date,
  handover_type text NOT NULL DEFAULT 'PERMANENT',
  temporary_end_date date,
  handover_note text,
  remove_rights_on_effective boolean NOT NULL DEFAULT true,
  retain_viewer_days int NOT NULL DEFAULT 30,
  workflow_instance_id bigint,
  summary_document_id bigint,
  status text NOT NULL DEFAULT 'DRAFT',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint
);

-- ---------------------------------------------------------------------------
-- master (remaining)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS master.holiday (
  holiday_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  holiday_date date NOT NULL,
  description text,
  UNIQUE (institute_id, holiday_date)
);

CREATE TABLE IF NOT EXISTS master.lookup_type (
  lookup_type_code text PRIMARY KEY,
  description text
);

CREATE TABLE IF NOT EXISTS master.lookup_value (
  lookup_value_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint REFERENCES core.institute (institute_id),
  lookup_type_code text NOT NULL REFERENCES master.lookup_type (lookup_type_code),
  value_code text NOT NULL,
  value_label text NOT NULL,
  display_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS master.project_category (
  category_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  category_code text NOT NULL,
  category_name text NOT NULL,
  requires_awp_cycle boolean NOT NULL DEFAULT false,
  selectable_at_submission boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (institute_id, category_code)
);

CREATE TABLE IF NOT EXISTS master.project_type (
  project_type_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  department_id bigint REFERENCES master.department (department_id),
  type_code text NOT NULL,
  type_name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (institute_id, department_id, type_code)
);

CREATE TABLE IF NOT EXISTS master.proposal_form_field (
  form_field_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  project_type_id bigint REFERENCES master.project_type (project_type_id),
  field_key text NOT NULL,
  field_label text NOT NULL,
  data_type text NOT NULL DEFAULT 'text',
  is_required boolean NOT NULL DEFAULT false,
  options_json jsonb,
  validation_json jsonb,
  display_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS master.category_submitter_role (
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  category_id bigint NOT NULL REFERENCES master.project_category (category_id),
  role_id bigint NOT NULL REFERENCES core.role (role_id),
  PRIMARY KEY (institute_id, category_id, role_id)
);

CREATE TABLE IF NOT EXISTS master.committee (
  committee_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  committee_code text NOT NULL,
  committee_name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (institute_id, committee_code)
);

CREATE TABLE IF NOT EXISTS master.committee_member (
  committee_member_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  committee_id bigint NOT NULL REFERENCES master.committee (committee_id),
  user_id bigint NOT NULL REFERENCES core.user_account (user_id),
  member_role text NOT NULL DEFAULT 'MEMBER',
  valid_from date NOT NULL DEFAULT CURRENT_DATE,
  valid_to date
);

-- ---------------------------------------------------------------------------
-- doc
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS doc.allowed_file_type (
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  file_ext text NOT NULL,
  mime_type text NOT NULL,
  max_size_mb int NOT NULL DEFAULT 50,
  is_active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (institute_id, file_ext)
);

CREATE TABLE IF NOT EXISTS doc.document (
  document_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  document_kind text NOT NULL,
  title text,
  current_version_id bigint,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint
);

CREATE TABLE IF NOT EXISTS doc.document_version (
  version_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  document_id bigint NOT NULL REFERENCES doc.document (document_id) ON DELETE CASCADE,
  version_no int NOT NULL DEFAULT 1,
  file_name text NOT NULL,
  mime_type text,
  size_bytes bigint,
  sha256 text,
  storage_provider text NOT NULL DEFAULT 'local',
  storage_key text,
  av_scan_status text NOT NULL DEFAULT 'PENDING',
  uploaded_by bigint,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  change_note text
);

CREATE TABLE IF NOT EXISTS doc.entity_document (
  entity_document_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  entity_type text NOT NULL,
  entity_id bigint NOT NULL,
  document_id bigint NOT NULL REFERENCES doc.document (document_id),
  purpose text,
  linked_at timestamptz NOT NULL DEFAULT now(),
  linked_by bigint
);

-- ---------------------------------------------------------------------------
-- pravah
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pragati.awp_cycle (
  cycle_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  cycle_code text NOT NULL,
  fy_id bigint REFERENCES master.financial_year (fy_id),
  title text NOT NULL,
  instructions text,
  status text NOT NULL DEFAULT 'DRAFT',
  submission_open_at timestamptz,
  submission_close_at timestamptz,
  access_token text,
  opened_by bigint,
  opened_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint,
  template_document_id bigint REFERENCES doc.document (document_id),
  UNIQUE (institute_id, cycle_code)
);

CREATE TABLE IF NOT EXISTS pragati.awp_cycle_window (
  window_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  cycle_id bigint NOT NULL REFERENCES pragati.awp_cycle (cycle_id) ON DELETE CASCADE,
  window_type text NOT NULL DEFAULT 'SUBMISSION',
  department_id bigint REFERENCES master.department (department_id),
  work_centre_id bigint REFERENCES master.work_centre (work_centre_id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  extension_reason text,
  created_by bigint
);

CREATE TABLE IF NOT EXISTS pragati.awp_cycle_work_centre (
  cycle_work_centre_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  cycle_id bigint NOT NULL REFERENCES pragati.awp_cycle (cycle_id) ON DELETE CASCADE,
  work_centre_id bigint NOT NULL REFERENCES master.work_centre (work_centre_id),
  coordinator_user_id bigint REFERENCES core.user_account (user_id),
  link_shared_at timestamptz,
  acknowledged_at timestamptz,
  nil_return boolean NOT NULL DEFAULT false,
  UNIQUE (cycle_id, work_centre_id)
);

CREATE TABLE IF NOT EXISTS pragati.awp_submission (
  submission_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  cycle_id bigint NOT NULL REFERENCES pragati.awp_cycle (cycle_id),
  work_centre_id bigint NOT NULL REFERENCES master.work_centre (work_centre_id),
  cover_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_projects int NOT NULL DEFAULT 0,
  endorsement_confirmed boolean NOT NULL DEFAULT false,
  endorsement_text text,
  endorsed_at timestamptz,
  source_document_id bigint REFERENCES doc.document (document_id),
  submitted_by bigint REFERENCES core.user_account (user_id),
  submitted_at timestamptz,
  status text NOT NULL DEFAULT 'DRAFT',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, work_centre_id)
);

CREATE TABLE IF NOT EXISTS pragati.proposal (
  proposal_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_no text,
  acknowledgement_no text,
  cycle_id bigint REFERENCES pragati.awp_cycle (cycle_id),
  category_id bigint REFERENCES master.project_category (category_id),
  original_category_id bigint REFERENCES master.project_category (category_id),
  department_id bigint REFERENCES master.department (department_id),
  project_type_id bigint REFERENCES master.project_type (project_type_id),
  work_centre_id bigint REFERENCES master.work_centre (work_centre_id),
  installation_id bigint REFERENCES master.installation (installation_id),
  submitted_by bigint REFERENCES core.user_account (user_id),
  submitted_role_id bigint REFERENCES core.role (role_id),
  wc_coordinator_user_id bigint REFERENCES core.user_account (user_id),
  status text NOT NULL DEFAULT 'DRAFT',
  current_version_id bigint,
  workflow_instance_id bigint,
  referred_mid_year boolean NOT NULL DEFAULT false,
  short_term_marked_by bigint,
  short_term_marked_at timestamptz,
  first_submitted_at timestamptz,
  last_submitted_at timestamptz,
  decided_at timestamptz,
  final_outcome_remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint,
  submission_id bigint REFERENCES pragati.awp_submission (submission_id),
  follow_up_of_proposal_id bigint REFERENCES pragati.proposal (proposal_id)
);

CREATE TABLE IF NOT EXISTS pragati.proposal_version (
  version_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id) ON DELETE CASCADE,
  version_no int NOT NULL DEFAULT 1,
  title text NOT NULL,
  problem_statement text,
  scope_of_work text,
  expected_deliverables text,
  custom_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  change_reason text,
  is_submitted boolean NOT NULL DEFAULT false,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  search_vector tsvector,
  background_reasons text,
  envisaged_benefit text,
  urgency_justification text,
  required_by_date date,
  samples_to_send boolean,
  sample_description text,
  installation_text text,
  source_document_id bigint REFERENCES doc.document (document_id),
  source_slide_no int
);

CREATE TABLE IF NOT EXISTS pragati.proposal_equipment (
  equipment_row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  version_id bigint NOT NULL REFERENCES pragati.proposal_version (version_id) ON DELETE CASCADE,
  equipment_name text NOT NULL,
  make text,
  model text,
  tag_no text,
  details text
);

CREATE TABLE IF NOT EXISTS pragati.proposal_officer (
  proposal_officer_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id) ON DELETE CASCADE,
  user_id bigint REFERENCES core.user_account (user_id),
  cpf_no text,
  officer_level text NOT NULL DEFAULT 'PROJECT_COORDINATOR',
  is_primary boolean NOT NULL DEFAULT true,
  name text,
  designation text,
  mobile_no text
);

CREATE TABLE IF NOT EXISTS pragati.proposal_clarification (
  clarification_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id) ON DELETE CASCADE,
  version_id bigint REFERENCES pragati.proposal_version (version_id),
  raised_by bigint REFERENCES core.user_account (user_id),
  raised_to bigint REFERENCES core.user_account (user_id),
  raised_at timestamptz NOT NULL DEFAULT now(),
  question text NOT NULL,
  due_at timestamptz,
  responded_at timestamptz,
  response text,
  status text NOT NULL DEFAULT 'OPEN',
  request_type text NOT NULL DEFAULT 'CLARIFICATION',
  from_role_id bigint REFERENCES core.role (role_id),
  assigned_to_user_id bigint REFERENCES core.user_account (user_id),
  extension_requested_till date,
  extension_status text,
  actioned_at timestamptz
);

CREATE TABLE IF NOT EXISTS pragati.proposal_schedule (
  schedule_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id) ON DELETE CASCADE,
  revision_no int NOT NULL DEFAULT 1,
  classification_value_id bigint REFERENCES master.lookup_value (lookup_value_id),
  fy_id bigint REFERENCES master.financial_year (fy_id),
  planned_quarter text,
  planned_start date,
  planned_end date,
  duration_days int,
  priority_no int,
  is_current boolean NOT NULL DEFAULT true,
  revision_reason text,
  set_by bigint,
  set_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pragati.proposal_team_member (
  team_member_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id) ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES core.user_account (user_id),
  team_role text NOT NULL DEFAULT 'CI',
  allotted_by bigint,
  allotted_at timestamptz NOT NULL DEFAULT now(),
  workload_at_allotment numeric,
  released_at timestamptz,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS pragati.submission_import_row (
  import_row_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  submission_id bigint NOT NULL REFERENCES pragati.awp_submission (submission_id) ON DELETE CASCADE,
  slide_no int NOT NULL,
  parsed_title text,
  parsed_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  fields_found int DEFAULT 0,
  parse_status text NOT NULL DEFAULT 'OK',
  department_id bigint REFERENCES master.department (department_id),
  project_type_id bigint REFERENCES master.project_type (project_type_id),
  proposal_id bigint REFERENCES pragati.proposal (proposal_id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pragati.awp_consolidation (
  awp_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  cycle_id bigint NOT NULL REFERENCES pragati.awp_cycle (cycle_id),
  version_no int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'DRAFT',
  prepared_by bigint,
  approved_by bigint,
  approved_at timestamptz,
  published_by bigint,
  published_at timestamptz,
  pdf_document_id bigint REFERENCES doc.document (document_id),
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pragati.awp_item (
  awp_item_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  awp_id bigint NOT NULL REFERENCES pragati.awp_consolidation (awp_id) ON DELETE CASCADE,
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id),
  version_id bigint REFERENCES pragati.proposal_version (version_id),
  seq_no int NOT NULL DEFAULT 1,
  department_id bigint,
  work_centre_id bigint,
  category_id bigint,
  project_type_id bigint,
  ci_user_id bigint,
  planned_quarter text,
  planned_start date,
  planned_end date,
  approval_remarks text,
  project_id bigint
);

CREATE TABLE IF NOT EXISTS pragati.awp_publication (
  publication_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  awp_id bigint NOT NULL REFERENCES pragati.awp_consolidation (awp_id),
  channel text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  published_at timestamptz,
  published_by bigint,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS pragati.tac_meeting (
  meeting_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  committee_id bigint REFERENCES master.committee (committee_id),
  cycle_id bigint REFERENCES pragati.awp_cycle (cycle_id),
  meeting_no text,
  meeting_date date,
  venue text,
  status text NOT NULL DEFAULT 'PLANNED',
  minutes_document_id bigint REFERENCES doc.document (document_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint
);

CREATE TABLE IF NOT EXISTS pragati.tac_agenda_item (
  agenda_item_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  meeting_id bigint NOT NULL REFERENCES pragati.tac_meeting (meeting_id) ON DELETE CASCADE,
  proposal_id bigint NOT NULL REFERENCES pragati.proposal (proposal_id),
  version_id bigint REFERENCES pragati.proposal_version (version_id),
  seq_no int NOT NULL DEFAULT 1,
  presenter_user_id bigint,
  notes text
);

CREATE TABLE IF NOT EXISTS pragati.tac_decision (
  decision_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  agenda_item_id bigint NOT NULL REFERENCES pragati.tac_agenda_item (agenda_item_id),
  decision text NOT NULL,
  remarks text,
  approved_quarter text,
  workflow_task_id bigint,
  recorded_by bigint,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pragati.tac_meeting_attendee (
  meeting_id bigint NOT NULL REFERENCES pragati.tac_meeting (meeting_id) ON DELETE CASCADE,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  user_id bigint NOT NULL REFERENCES core.user_account (user_id),
  member_role text,
  attended boolean,
  PRIMARY KEY (meeting_id, user_id)
);

-- ---------------------------------------------------------------------------
-- wf
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wf.workflow_definition (
  workflow_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  workflow_code text NOT NULL,
  workflow_name text NOT NULL,
  entity_type text NOT NULL DEFAULT 'PROPOSAL',
  version_no int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'ACTIVE',
  effective_from date,
  effective_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint,
  UNIQUE (institute_id, workflow_code, version_no)
);

CREATE TABLE IF NOT EXISTS wf.workflow_stage (
  stage_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  workflow_id bigint NOT NULL REFERENCES wf.workflow_definition (workflow_id) ON DELETE CASCADE,
  stage_code text NOT NULL,
  stage_name text NOT NULL,
  seq_no int NOT NULL,
  stage_type text NOT NULL DEFAULT 'HUMAN',
  assignee_rule text,
  approver_role_id bigint REFERENCES core.role (role_id),
  tat_hours int,
  tat_calendar text DEFAULT 'WORKING',
  reminder_before_hours int,
  escalation_after_hours int,
  escalate_to_role_id bigint REFERENCES core.role (role_id),
  is_final_authority boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  wc_display_label text,
  wc_progress_step int
);

CREATE TABLE IF NOT EXISTS wf.workflow_transition (
  transition_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  workflow_id bigint NOT NULL REFERENCES wf.workflow_definition (workflow_id) ON DELETE CASCADE,
  from_stage_id bigint REFERENCES wf.workflow_stage (stage_id),
  action_code text NOT NULL,
  to_stage_id bigint REFERENCES wf.workflow_stage (stage_id),
  terminal_outcome text,
  remarks_mandatory boolean NOT NULL DEFAULT false,
  creates_new_version boolean NOT NULL DEFAULT false,
  sets_category_code text,
  notify_event_code text
);

CREATE TABLE IF NOT EXISTS wf.approval_matrix (
  matrix_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  category_id bigint REFERENCES master.project_category (category_id),
  department_id bigint REFERENCES master.department (department_id),
  project_type_id bigint REFERENCES master.project_type (project_type_id),
  condition_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  workflow_id bigint NOT NULL REFERENCES wf.workflow_definition (workflow_id),
  match_priority int NOT NULL DEFAULT 100,
  effective_from date,
  effective_to date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by bigint
);

CREATE TABLE IF NOT EXISTS wf.workflow_instance (
  instance_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  workflow_id bigint NOT NULL REFERENCES wf.workflow_definition (workflow_id),
  entity_type text NOT NULL,
  entity_id bigint NOT NULL,
  current_stage_id bigint REFERENCES wf.workflow_stage (stage_id),
  status text NOT NULL DEFAULT 'RUNNING',
  outcome text,
  started_by bigint,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS wf.workflow_task (
  task_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  instance_id bigint NOT NULL REFERENCES wf.workflow_instance (instance_id) ON DELETE CASCADE,
  stage_id bigint NOT NULL REFERENCES wf.workflow_stage (stage_id),
  visit_no int NOT NULL DEFAULT 1,
  assigned_user_id bigint REFERENCES core.user_account (user_id),
  assigned_role_id bigint REFERENCES core.role (role_id),
  acting_for_user_id bigint,
  status text NOT NULL DEFAULT 'PENDING',
  entity_version_id bigint,
  arrived_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz,
  reminder_sent_at timestamptz,
  escalation_level int NOT NULL DEFAULT 0,
  escalated_to_user_id bigint,
  escalated_at timestamptz,
  action_code text,
  remarks text,
  acted_by bigint,
  completed_at timestamptz,
  elapsed_hours numeric
);

CREATE TABLE IF NOT EXISTS wf.workflow_event_log (
  event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  instance_id bigint NOT NULL REFERENCES wf.workflow_instance (instance_id),
  from_stage_id bigint,
  to_stage_id bigint,
  action_code text NOT NULL,
  performed_by bigint,
  performed_at timestamptz NOT NULL DEFAULT now(),
  remarks text,
  entity_version_id bigint
);

-- ---------------------------------------------------------------------------
-- notif / audit / integ / rpt
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notif.notification_template (
  template_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint REFERENCES core.institute (institute_id),
  event_code text NOT NULL,
  channel text NOT NULL DEFAULT 'IN_APP',
  language_code text NOT NULL DEFAULT 'en',
  subject_tpl text,
  body_tpl text,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS notif.notification (
  notification_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  user_id bigint NOT NULL REFERENCES core.user_account (user_id),
  event_code text,
  channel text NOT NULL DEFAULT 'IN_APP',
  subject text,
  body text,
  entity_type text,
  entity_id bigint,
  status text NOT NULL DEFAULT 'UNREAD',
  scheduled_at timestamptz,
  sent_at timestamptz DEFAULT now(),
  read_at timestamptz,
  retry_count int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  notification_type text,
  due_at timestamptz
);

CREATE TABLE IF NOT EXISTS notif.user_preference (
  user_id bigint NOT NULL REFERENCES core.user_account (user_id),
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  email_enabled boolean NOT NULL DEFAULT true,
  sms_enabled boolean NOT NULL DEFAULT false,
  daily_digest_enabled boolean NOT NULL DEFAULT true,
  digest_time time NOT NULL DEFAULT '09:00',
  PRIMARY KEY (user_id, institute_id)
);

CREATE TABLE IF NOT EXISTS audit.audit_log (
  audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  institute_id bigint,
  actor_user_id bigint,
  action text NOT NULL,
  schema_name text,
  entity_type text,
  entity_id text,
  old_values jsonb,
  new_values jsonb,
  ip_address text,
  request_id text
);

CREATE TABLE IF NOT EXISTS integ.api_client (
  api_client_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  client_name text NOT NULL,
  key_hash text NOT NULL,
  scopes text[] DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz
);

CREATE TABLE IF NOT EXISTS integ.external_system (
  system_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  system_code text NOT NULL,
  system_name text NOT NULL,
  base_url text,
  auth_type text,
  credential_ref text,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (institute_id, system_code)
);

CREATE TABLE IF NOT EXISTS integ.outbox_message (
  message_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  system_id bigint REFERENCES integ.external_system (system_id),
  direction text NOT NULL DEFAULT 'OUT',
  operation text,
  entity_type text,
  entity_id bigint,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'PENDING',
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE TABLE IF NOT EXISTS integ.sync_run (
  sync_run_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  system_id bigint REFERENCES integ.external_system (system_id),
  sync_type text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  records_read int DEFAULT 0,
  records_changed int DEFAULT 0,
  status text NOT NULL DEFAULT 'RUNNING',
  error_text text
);

CREATE TABLE IF NOT EXISTS rpt.export_log (
  export_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  user_id bigint REFERENCES core.user_account (user_id),
  report_code text NOT NULL,
  filters jsonb,
  export_format text,
  requested_at timestamptz NOT NULL DEFAULT now()
);

-- Phase-2-ready stubs for WC-05 history (design §12.7 option 2 light)
CREATE SCHEMA IF NOT EXISTS proj;
CREATE TABLE IF NOT EXISTS proj.project (
  project_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  work_centre_id bigint REFERENCES master.work_centre (work_centre_id),
  department_id bigint REFERENCES master.department (department_id),
  category_id bigint REFERENCES master.project_category (category_id),
  project_type_id bigint REFERENCES master.project_type (project_type_id),
  accession_no text,
  title text NOT NULL,
  completed_on date,
  status text NOT NULL DEFAULT 'COMPLETED'
);

CREATE TABLE IF NOT EXISTS proj.report_publication (
  report_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES proj.project (project_id) ON DELETE CASCADE,
  document_id bigint REFERENCES doc.document (document_id),
  published_at timestamptz,
  title text
);

CREATE TABLE IF NOT EXISTS proj.project_feedback (
  feedback_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES proj.project (project_id) ON DELETE CASCADE,
  rating numeric(2,1),
  comments text,
  given_by bigint REFERENCES core.user_account (user_id),
  given_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE VIEW rpt.v_wc_proposals AS
SELECT
  p.proposal_id,
  p.institute_id,
  p.work_centre_id,
  p.proposal_no,
  p.status,
  p.first_submitted_at,
  p.last_submitted_at,
  oc.category_code AS original_category_code,
  oc.category_name AS original_category_name,
  fc.category_code AS final_category_code,
  fc.category_name AS final_category_name,
  d.department_code,
  d.department_name,
  pt.type_name,
  pv.title,
  ws.wc_display_label,
  ws.wc_progress_step,
  ws.stage_name AS current_stage_name
FROM pragati.proposal p
LEFT JOIN master.project_category oc ON oc.category_id = p.original_category_id
LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
LEFT JOIN master.department d ON d.department_id = p.department_id
LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id;

CREATE OR REPLACE FUNCTION core.next_number(
  p_institute_id bigint,
  p_series_code text,
  p_period_key text,
  p_pad int DEFAULT 4
) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v int;
BEGIN
  INSERT INTO core.number_series (institute_id, series_code, period_key, last_value, pad_width)
  VALUES (p_institute_id, p_series_code, p_period_key, 1, p_pad)
  ON CONFLICT (institute_id, series_code, period_key)
  DO UPDATE SET last_value = core.number_series.last_value + 1
  RETURNING last_value INTO v;
  RETURN lpad(v::text, p_pad, '0');
END;
$$;

CREATE OR REPLACE FUNCTION core.session_principal(p_user_id bigint)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  WITH roles AS (
    SELECT r.role_id, r.role_code AS code, r.role_name AS name,
           COALESCE(r.role_scope, 'INSTITUTE') AS scope,
           a.department_id, a.work_centre_id,
           a.is_delegation AS delegated,
           a.delegated_from_assignment_id AS delegated_from,
           a.assignment_id, a.institute_id
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE a.user_id = p_user_id
      AND a.is_active
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
      AND a.revoked_at IS NULL
  ),
  perms AS (
    SELECT DISTINCT p.permission_code
    FROM roles ro
    JOIN core.role_permission rp ON rp.role_id = ro.role_id
    JOIN core.permission p ON p.permission_id = rp.permission_id
    UNION
    SELECT p.permission_code
    FROM roles ro
    JOIN core.assignment_permission_override o ON o.assignment_id = ro.assignment_id AND o.is_granted
    JOIN core.permission p ON p.permission_id = o.permission_id
  )
  SELECT jsonb_build_object(
    'id', u.user_id,
    'cpf', u.cpf_no,
    'name', u.full_name,
    'email', u.email,
    'departmentId', NULL,
    'workCentreId', u.work_centre_id,
    'instituteId', u.home_institute_id,
    'designation', u.designation,
    'orgUnitName', u.org_unit_name,
    'persona', (
      SELECT pe.persona_code FROM roles ro
      JOIN core.role r ON r.role_id = ro.role_id
      JOIN core.persona pe ON pe.persona_id = r.persona_id
      LIMIT 1
    ),
    'roles', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'code', code, 'name', name, 'scope', scope,
        'departmentId', department_id, 'workCentreId', work_centre_id,
        'delegated', delegated, 'delegatedFrom', delegated_from
      ) ORDER BY code)
      FROM roles
    ), '[]'::jsonb),
    'permissions', COALESCE((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM perms), '[]'::jsonb)
  )
  FROM core.user_account u
  WHERE u.user_id = p_user_id AND u.is_active;
$$;

CREATE OR REPLACE FUNCTION core.record_audit(
  p_institute_id bigint,
  p_actor bigint,
  p_action text,
  p_schema text,
  p_entity text,
  p_entity_id text,
  p_new jsonb DEFAULT NULL
) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO audit.audit_log (institute_id, actor_user_id, action, schema_name, entity_type, entity_id, new_values)
  VALUES (p_institute_id, p_actor, p_action, p_schema, p_entity, p_entity_id, p_new);
$$;

COMMIT;

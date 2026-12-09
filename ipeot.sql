--
-- PostgreSQL database dump
--

\restrict Lw0AYYaKpXAOw8GggL6TxGzxAAkgsXrIAl2FF6iRzChckt4qHLEPY55ATqFCBAd

-- Dumped from database version 15.20
-- Dumped by pg_dump version 15.20

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: audit; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA audit;


ALTER SCHEMA audit OWNER TO digi_user;

--
-- Name: core; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA core;


ALTER SCHEMA core OWNER TO digi_user;

--
-- Name: doc; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA doc;


ALTER SCHEMA doc OWNER TO digi_user;

--
-- Name: integ; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA integ;


ALTER SCHEMA integ OWNER TO digi_user;

--
-- Name: master; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA master;


ALTER SCHEMA master OWNER TO digi_user;

--
-- Name: notif; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA notif;


ALTER SCHEMA notif OWNER TO digi_user;

--
-- Name: pragati; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA pragati;


ALTER SCHEMA pragati OWNER TO digi_user;

--
-- Name: proj; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA proj;


ALTER SCHEMA proj OWNER TO digi_user;

--
-- Name: rpt; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA rpt;


ALTER SCHEMA rpt OWNER TO digi_user;

--
-- Name: wf; Type: SCHEMA; Schema: -; Owner: digi_user
--

CREATE SCHEMA wf;


ALTER SCHEMA wf OWNER TO digi_user;

--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: current_period_key(bigint, date); Type: FUNCTION; Schema: core; Owner: digi_user
--

CREATE FUNCTION core.current_period_key(p_institute_id bigint, p_on date DEFAULT CURRENT_DATE) RETURNS text
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE
  v_key text;
  v_start int;
  v_year int;
BEGIN
  SELECT core.period_key(fy.fy_label)
    INTO v_key
  FROM master.financial_year fy
  WHERE p_on BETWEEN fy.start_date AND fy.end_date
  ORDER BY fy.start_date
  LIMIT 1;
  IF v_key IS NOT NULL THEN
    RETURN v_key;
  END IF;

  SELECT fiscal_year_start_month INTO v_start
  FROM core.institute
  WHERE institute_id = p_institute_id;
  v_start := COALESCE(v_start, 4);
  v_year := EXTRACT(YEAR FROM p_on)::int;
  IF EXTRACT(MONTH FROM p_on)::int < v_start THEN
    v_year := v_year - 1;
  END IF;
  RETURN lpad((v_year % 100)::text, 2, '0') || '-' || lpad(((v_year + 1) % 100)::text, 2, '0');
END;
$$;


ALTER FUNCTION core.current_period_key(p_institute_id bigint, p_on date) OWNER TO digi_user;

--
-- Name: next_document_no(bigint, text, text); Type: FUNCTION; Schema: core; Owner: digi_user
--

CREATE FUNCTION core.next_document_no(p_institute_id bigint, p_series_code text, p_period_key text) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_format text;
  v_pad int;
  v_code text;
  v_n int;
BEGIN
  SELECT s.number_format, s.pad_width, i.institute_code
    INTO v_format, v_pad, v_code
  FROM core.sequencer s
  JOIN core.institute i ON i.institute_id = s.institute_id
  WHERE s.institute_id = p_institute_id
    AND s.series_code = p_series_code
    AND s.is_active
  FOR UPDATE OF s;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active sequencer % for institute %', p_series_code, p_institute_id
      USING ERRCODE = '23503';
  END IF;

  INSERT INTO core.number_series (institute_id, series_code, period_key, last_value, pad_width)
  VALUES (p_institute_id, p_series_code, p_period_key, 1, v_pad)
  ON CONFLICT (institute_id, series_code, period_key)
  DO UPDATE SET last_value = core.number_series.last_value + 1,
                pad_width = EXCLUDED.pad_width
  RETURNING last_value INTO v_n;

  RETURN replace(
    replace(
      replace(
        replace(v_format, '{institute}', v_code),
        '{series}', p_series_code),
      '{period}', p_period_key),
    '{n}', lpad(v_n::text, v_pad, '0'));
END;
$$;


ALTER FUNCTION core.next_document_no(p_institute_id bigint, p_series_code text, p_period_key text) OWNER TO digi_user;

--
-- Name: next_number(bigint, text, text, integer); Type: FUNCTION; Schema: core; Owner: digi_user
--

CREATE FUNCTION core.next_number(p_institute_id bigint, p_series_code text, p_period_key text, p_pad integer DEFAULT 4) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE
  v int;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM core.sequencer s
    WHERE s.institute_id = p_institute_id
      AND s.series_code = p_series_code
      AND s.is_active
  ) THEN
    RAISE EXCEPTION 'No active sequencer % for institute %', p_series_code, p_institute_id
      USING ERRCODE = '23503';
  END IF;

  INSERT INTO core.number_series (institute_id, series_code, period_key, last_value, pad_width)
  VALUES (p_institute_id, p_series_code, p_period_key, 1, p_pad)
  ON CONFLICT (institute_id, series_code, period_key)
  DO UPDATE SET last_value = core.number_series.last_value + 1
  RETURNING last_value INTO v;
  RETURN lpad(v::text, p_pad, '0');
END;
$$;


ALTER FUNCTION core.next_number(p_institute_id bigint, p_series_code text, p_period_key text, p_pad integer) OWNER TO digi_user;

--
-- Name: period_key(text); Type: FUNCTION; Schema: core; Owner: digi_user
--

CREATE FUNCTION core.period_key(p_fy_label text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $_$
  SELECT CASE
    WHEN p_fy_label ~ '^[0-9]{4}-[0-9]{2}$'
      THEN right(split_part(p_fy_label, '-', 1), 2) || '-' || split_part(p_fy_label, '-', 2)
    ELSE p_fy_label
  END;
$_$;


ALTER FUNCTION core.period_key(p_fy_label text) OWNER TO digi_user;

--
-- Name: record_audit(bigint, bigint, text, text, text, text, jsonb); Type: FUNCTION; Schema: core; Owner: digi_user
--

CREATE FUNCTION core.record_audit(p_institute_id bigint, p_actor bigint, p_action text, p_schema text, p_entity text, p_entity_id text, p_new jsonb DEFAULT NULL::jsonb) RETURNS void
    LANGUAGE sql
    AS $$
  INSERT INTO audit.audit_log (institute_id, actor_user_id, action, schema_name, entity_type, entity_id, new_values)
  VALUES (p_institute_id, p_actor, p_action, p_schema, p_entity, p_entity_id, p_new);
$$;


ALTER FUNCTION core.record_audit(p_institute_id bigint, p_actor bigint, p_action text, p_schema text, p_entity text, p_entity_id text, p_new jsonb) OWNER TO digi_user;

--
-- Name: session_principal(bigint); Type: FUNCTION; Schema: core; Owner: digi_user
--

CREATE FUNCTION core.session_principal(p_user_id bigint) RETURNS jsonb
    LANGUAGE sql STABLE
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


ALTER FUNCTION core.session_principal(p_user_id bigint) OWNER TO digi_user;

--
-- Name: id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

CREATE SEQUENCE core.id_seq
    AS integer
    START WITH 100000
    INCREMENT BY 1
    MINVALUE 100000
    MAXVALUE 99999999
    CACHE 1;


ALTER TABLE core.id_seq OWNER TO digi_user;

SET default_table_access_method = heap;

--
-- Name: audit_log; Type: TABLE; Schema: audit; Owner: digi_user
--

CREATE TABLE audit.audit_log (
    audit_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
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


ALTER TABLE audit.audit_log OWNER TO digi_user;

--
-- Name: access_request; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.access_request (
    access_request_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    user_id bigint NOT NULL,
    work_centre_id bigint,
    requested_role_id bigint NOT NULL,
    requested_by bigint,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    justification text,
    status text DEFAULT 'PENDING'::text NOT NULL,
    decided_by bigint,
    decided_at timestamp with time zone,
    decision_remarks text
);


ALTER TABLE core.access_request OWNER TO digi_user;

--
-- Name: assignment_permission_override; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.assignment_permission_override (
    institute_id bigint NOT NULL,
    assignment_id bigint NOT NULL,
    permission_id bigint NOT NULL,
    is_granted boolean DEFAULT true NOT NULL,
    granted_by bigint,
    granted_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE core.assignment_permission_override OWNER TO digi_user;

--
-- Name: coordinator_handover; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.coordinator_handover (
    handover_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    work_centre_id bigint NOT NULL,
    outgoing_user_id bigint NOT NULL,
    incoming_user_id bigint,
    reason text NOT NULL,
    relieving_date date,
    effective_from date,
    handover_type text DEFAULT 'PERMANENT'::text NOT NULL,
    temporary_end_date date,
    handover_note text,
    remove_rights_on_effective boolean DEFAULT true NOT NULL,
    retain_viewer_days integer DEFAULT 30 NOT NULL,
    workflow_instance_id bigint,
    summary_document_id bigint,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint
);


ALTER TABLE core.coordinator_handover OWNER TO digi_user;

--
-- Name: institute; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.institute (
    institute_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_code text NOT NULL,
    institute_name text NOT NULL,
    short_name text,
    location text,
    sap_org_code text,
    website_url text,
    timezone text DEFAULT 'Asia/Kolkata'::text NOT NULL,
    fiscal_year_start_month integer DEFAULT 4 NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    go_live_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint
);


ALTER TABLE core.institute OWNER TO digi_user;

--
-- Name: institute_config; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.institute_config (
    institute_id bigint NOT NULL,
    config_key text NOT NULL,
    config_value jsonb DEFAULT '{}'::jsonb NOT NULL,
    description text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint
);


ALTER TABLE core.institute_config OWNER TO digi_user;

--
-- Name: institute_module; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.institute_module (
    institute_id bigint NOT NULL,
    module_code text NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL,
    enabled_from date
);


ALTER TABLE core.institute_module OWNER TO digi_user;

--
-- Name: module; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.module (
    module_code text NOT NULL,
    module_name text NOT NULL,
    phase_no integer,
    description text
);


ALTER TABLE core.module OWNER TO digi_user;

--
-- Name: number_series; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.number_series (
    institute_id bigint NOT NULL,
    series_code text NOT NULL,
    period_key text NOT NULL,
    last_value integer DEFAULT 0 NOT NULL,
    pad_width integer DEFAULT 4 NOT NULL
);


ALTER TABLE core.number_series OWNER TO digi_user;

--
-- Name: permission; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.permission (
    permission_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    permission_code text NOT NULL,
    module_code text,
    description text
);


ALTER TABLE core.permission OWNER TO digi_user;

--
-- Name: persona; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.persona (
    persona_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    persona_code text NOT NULL,
    persona_name text NOT NULL,
    description text
);


ALTER TABLE core.persona OWNER TO digi_user;

--
-- Name: role; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.role (
    role_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint,
    role_code text NOT NULL,
    role_name text NOT NULL,
    persona_id bigint,
    role_scope text DEFAULT 'INSTITUTE'::text NOT NULL,
    description text,
    is_system boolean DEFAULT true NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE core.role OWNER TO digi_user;

--
-- Name: role_grant_rule; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.role_grant_rule (
    rule_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint,
    grantor_role_id bigint NOT NULL,
    grantable_role_id bigint NOT NULL,
    scope_rule text DEFAULT 'SAME_WORK_CENTRE'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE core.role_grant_rule OWNER TO digi_user;

--
-- Name: role_permission; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.role_permission (
    role_id bigint NOT NULL,
    permission_id bigint NOT NULL
);


ALTER TABLE core.role_permission OWNER TO digi_user;

--
-- Name: sequencer; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.sequencer (
    sequencer_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    series_code text NOT NULL,
    series_name text NOT NULL,
    number_format text NOT NULL,
    pad_width integer DEFAULT 4 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE core.sequencer OWNER TO digi_user;

--
-- Name: user_account; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.user_account (
    user_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    cpf_no text NOT NULL,
    sso_principal text,
    full_name text NOT NULL,
    email text,
    mobile_no text,
    designation text,
    grade_level text,
    work_centre_id bigint,
    sap_employee_id text,
    home_institute_id bigint,
    is_active boolean DEFAULT true NOT NULL,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint,
    org_unit_name text,
    password_hash text
);


ALTER TABLE core.user_account OWNER TO digi_user;

--
-- Name: user_institute_membership; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.user_institute_membership (
    user_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    joined_on date DEFAULT CURRENT_DATE
);


ALTER TABLE core.user_institute_membership OWNER TO digi_user;

--
-- Name: user_role_assignment; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.user_role_assignment (
    assignment_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    user_id bigint NOT NULL,
    role_id bigint NOT NULL,
    department_id bigint,
    work_centre_id bigint,
    valid_from date DEFAULT CURRENT_DATE NOT NULL,
    valid_to date,
    is_delegation boolean DEFAULT false NOT NULL,
    delegated_from_assignment_id bigint,
    delegation_reason text,
    granted_by_user_id bigint,
    granted_via_request_id bigint,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint,
    scope_installation_ids bigint[] DEFAULT '{}'::bigint[],
    revoked_at timestamp with time zone,
    revoked_by bigint,
    revoke_reason text,
    permission_codes text[] DEFAULT '{}'::text[] NOT NULL,
    scope_label text
);


ALTER TABLE core.user_role_assignment OWNER TO digi_user;

--
-- Name: allowed_file_type; Type: TABLE; Schema: doc; Owner: digi_user
--

CREATE TABLE doc.allowed_file_type (
    institute_id bigint NOT NULL,
    file_ext text NOT NULL,
    mime_type text NOT NULL,
    max_size_mb integer DEFAULT 50 NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE doc.allowed_file_type OWNER TO digi_user;

--
-- Name: document; Type: TABLE; Schema: doc; Owner: digi_user
--

CREATE TABLE doc.document (
    document_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    document_kind text NOT NULL,
    title text,
    current_version_id bigint,
    is_deleted boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint
);


ALTER TABLE doc.document OWNER TO digi_user;

--
-- Name: document_version; Type: TABLE; Schema: doc; Owner: digi_user
--

CREATE TABLE doc.document_version (
    version_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    document_id bigint NOT NULL,
    version_no integer DEFAULT 1 NOT NULL,
    file_name text NOT NULL,
    mime_type text,
    size_bytes bigint,
    sha256 text,
    storage_provider text DEFAULT 'local'::text NOT NULL,
    storage_key text,
    av_scan_status text DEFAULT 'PENDING'::text NOT NULL,
    uploaded_by bigint,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
    change_note text
);


ALTER TABLE doc.document_version OWNER TO digi_user;

--
-- Name: entity_document; Type: TABLE; Schema: doc; Owner: digi_user
--

CREATE TABLE doc.entity_document (
    entity_document_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    entity_type text NOT NULL,
    entity_id bigint NOT NULL,
    document_id bigint NOT NULL,
    purpose text,
    linked_at timestamp with time zone DEFAULT now() NOT NULL,
    linked_by bigint
);


ALTER TABLE doc.entity_document OWNER TO digi_user;

--
-- Name: api_client; Type: TABLE; Schema: integ; Owner: digi_user
--

CREATE TABLE integ.api_client (
    api_client_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    client_name text NOT NULL,
    key_hash text NOT NULL,
    scopes text[] DEFAULT '{}'::text[],
    is_active boolean DEFAULT true NOT NULL,
    expires_at timestamp with time zone
);


ALTER TABLE integ.api_client OWNER TO digi_user;

--
-- Name: external_system; Type: TABLE; Schema: integ; Owner: digi_user
--

CREATE TABLE integ.external_system (
    system_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    system_code text NOT NULL,
    system_name text NOT NULL,
    base_url text,
    auth_type text,
    credential_ref text,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE integ.external_system OWNER TO digi_user;

--
-- Name: outbox_message; Type: TABLE; Schema: integ; Owner: digi_user
--

CREATE TABLE integ.outbox_message (
    message_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    system_id bigint,
    direction text DEFAULT 'OUT'::text NOT NULL,
    operation text,
    entity_type text,
    entity_id bigint,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone
);


ALTER TABLE integ.outbox_message OWNER TO digi_user;

--
-- Name: sync_run; Type: TABLE; Schema: integ; Owner: digi_user
--

CREATE TABLE integ.sync_run (
    sync_run_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    system_id bigint,
    sync_type text,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    records_read integer DEFAULT 0,
    records_changed integer DEFAULT 0,
    status text DEFAULT 'RUNNING'::text NOT NULL,
    error_text text
);


ALTER TABLE integ.sync_run OWNER TO digi_user;

--
-- Name: category_submitter_role; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.category_submitter_role (
    institute_id bigint NOT NULL,
    category_id bigint NOT NULL,
    role_id bigint NOT NULL
);


ALTER TABLE master.category_submitter_role OWNER TO digi_user;

--
-- Name: committee; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.committee (
    committee_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    committee_code text NOT NULL,
    committee_name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.committee OWNER TO digi_user;

--
-- Name: committee_member; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.committee_member (
    committee_member_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    committee_id bigint NOT NULL,
    user_id bigint NOT NULL,
    member_role text DEFAULT 'MEMBER'::text NOT NULL,
    valid_from date DEFAULT CURRENT_DATE NOT NULL,
    valid_to date
);


ALTER TABLE master.committee_member OWNER TO digi_user;

--
-- Name: department; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.department (
    department_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    department_code text NOT NULL,
    department_name text NOT NULL,
    department_kind text DEFAULT 'TECHNICAL'::text NOT NULL,
    parent_department_id bigint,
    sap_org_code text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint,
    section_name text
);


ALTER TABLE master.department OWNER TO digi_user;

--
-- Name: financial_year; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.financial_year (
    fy_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    fy_label text NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL
);


ALTER TABLE master.financial_year OWNER TO digi_user;

--
-- Name: form_field; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.form_field (
    field_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    section_id bigint NOT NULL,
    field_key text NOT NULL,
    name text NOT NULL,
    label text NOT NULL,
    field_type text NOT NULL,
    placeholder text,
    required boolean DEFAULT false NOT NULL,
    default_value text,
    options jsonb,
    "position" integer NOT NULL,
    version_column text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE master.form_field OWNER TO digi_user;

--
-- Name: form_field_column; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.form_field_column (
    column_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    field_id bigint NOT NULL,
    column_key character varying(50) NOT NULL,
    name character varying(255) NOT NULL,
    label character varying(255) NOT NULL,
    column_type character varying(50) NOT NULL,
    placeholder text,
    required boolean DEFAULT false NOT NULL,
    default_value text,
    options jsonb,
    "position" integer DEFAULT 1 NOT NULL,
    formula text,
    width integer DEFAULT 150 NOT NULL,
    alignment character varying(20) DEFAULT 'left'::character varying NOT NULL,
    validation_rules jsonb,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE master.form_field_column OWNER TO digi_user;

--
-- Name: form_page; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.form_page (
    page_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    page_key text NOT NULL,
    name text NOT NULL,
    required boolean DEFAULT false NOT NULL,
    "position" integer NOT NULL,
    applies_to text[] DEFAULT ARRAY['SCHEDULED'::text, 'UNSCHEDULED'::text, 'SHORT_TERM'::text] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE master.form_page OWNER TO digi_user;

--
-- Name: form_section; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.form_section (
    section_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    page_id bigint NOT NULL,
    prefix text NOT NULL,
    name text NOT NULL,
    roles jsonb DEFAULT '{"rw": ["proposer"]}'::jsonb NOT NULL,
    "position" integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE master.form_section OWNER TO digi_user;

--
-- Name: holiday; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.holiday (
    holiday_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    holiday_date date NOT NULL,
    description text
);


ALTER TABLE master.holiday OWNER TO digi_user;

--
-- Name: installation; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.installation (
    installation_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    work_centre_id bigint NOT NULL,
    installation_code text NOT NULL,
    installation_name text NOT NULL,
    installation_type text,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.installation OWNER TO digi_user;

--
-- Name: lookup_type; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.lookup_type (
    lookup_type_code text NOT NULL,
    description text
);


ALTER TABLE master.lookup_type OWNER TO digi_user;

--
-- Name: lookup_value; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.lookup_value (
    lookup_value_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint,
    lookup_type_code text NOT NULL,
    value_code text NOT NULL,
    value_label text NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.lookup_value OWNER TO digi_user;

--
-- Name: project_category; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.project_category (
    category_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    category_code text NOT NULL,
    category_name text NOT NULL,
    requires_awp_cycle boolean DEFAULT false NOT NULL,
    selectable_at_submission boolean DEFAULT true NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.project_category OWNER TO digi_user;

--
-- Name: project_type; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.project_type (
    project_type_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    department_id bigint,
    type_code text NOT NULL,
    type_name text NOT NULL,
    description text,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.project_type OWNER TO digi_user;

--
-- Name: proposal_form_field; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.proposal_form_field (
    form_field_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    project_type_id bigint,
    field_key text NOT NULL,
    field_label text NOT NULL,
    data_type text DEFAULT 'text'::text NOT NULL,
    is_required boolean DEFAULT false NOT NULL,
    options_json jsonb,
    validation_json jsonb,
    display_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.proposal_form_field OWNER TO digi_user;

--
-- Name: work_centre; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.work_centre (
    work_centre_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    work_centre_code text NOT NULL,
    work_centre_name text NOT NULL,
    work_centre_type text DEFAULT 'ASSET'::text NOT NULL,
    parent_work_centre_id bigint,
    sap_org_code text,
    region text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint
);


ALTER TABLE master.work_centre OWNER TO digi_user;

--
-- Name: notification; Type: TABLE; Schema: notif; Owner: digi_user
--

CREATE TABLE notif.notification (
    notification_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    user_id bigint NOT NULL,
    event_code text,
    channel text DEFAULT 'IN_APP'::text NOT NULL,
    subject text,
    body text,
    entity_type text,
    entity_id bigint,
    status text DEFAULT 'UNREAD'::text NOT NULL,
    scheduled_at timestamp with time zone,
    sent_at timestamp with time zone DEFAULT now(),
    read_at timestamp with time zone,
    retry_count integer DEFAULT 0 NOT NULL,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    notification_type text,
    due_at timestamp with time zone,
    from_label text,
    actioned_at timestamp with time zone
);


ALTER TABLE notif.notification OWNER TO digi_user;

--
-- Name: notification_action; Type: TABLE; Schema: notif; Owner: digi_user
--

CREATE TABLE notif.notification_action (
    action_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    notification_id bigint NOT NULL,
    action_code text NOT NULL,
    response_text text,
    document_id bigint,
    assigned_to_user_id bigint,
    extension_till date,
    performed_by bigint,
    performed_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE notif.notification_action OWNER TO digi_user;

--
-- Name: notification_template; Type: TABLE; Schema: notif; Owner: digi_user
--

CREATE TABLE notif.notification_template (
    template_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint,
    event_code text NOT NULL,
    channel text DEFAULT 'IN_APP'::text NOT NULL,
    language_code text DEFAULT 'en'::text NOT NULL,
    subject_tpl text,
    body_tpl text,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE notif.notification_template OWNER TO digi_user;

--
-- Name: user_preference; Type: TABLE; Schema: notif; Owner: digi_user
--

CREATE TABLE notif.user_preference (
    user_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    email_enabled boolean DEFAULT true NOT NULL,
    sms_enabled boolean DEFAULT false NOT NULL,
    daily_digest_enabled boolean DEFAULT true NOT NULL,
    digest_time time without time zone DEFAULT '09:00:00'::time without time zone NOT NULL
);


ALTER TABLE notif.user_preference OWNER TO digi_user;

--
-- Name: awp_consolidation; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_consolidation (
    awp_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    cycle_id bigint NOT NULL,
    version_no integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    prepared_by bigint,
    approved_by bigint,
    approved_at timestamp with time zone,
    published_by bigint,
    published_at timestamp with time zone,
    pdf_document_id bigint,
    remarks text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE pragati.awp_consolidation OWNER TO digi_user;

--
-- Name: awp_cycle; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_cycle (
    cycle_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    cycle_code text NOT NULL,
    fy_id bigint,
    title text NOT NULL,
    instructions text,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    submission_open_at timestamp with time zone,
    submission_close_at timestamp with time zone,
    access_token text,
    opened_by bigint,
    opened_at timestamp with time zone,
    closed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint,
    template_document_id bigint
);


ALTER TABLE pragati.awp_cycle OWNER TO digi_user;

--
-- Name: awp_cycle_window; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_cycle_window (
    window_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    cycle_id bigint NOT NULL,
    window_type text DEFAULT 'SUBMISSION'::text NOT NULL,
    department_id bigint,
    work_centre_id bigint,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    extension_reason text,
    created_by bigint
);


ALTER TABLE pragati.awp_cycle_window OWNER TO digi_user;

--
-- Name: awp_cycle_work_centre; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_cycle_work_centre (
    cycle_work_centre_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    cycle_id bigint NOT NULL,
    work_centre_id bigint NOT NULL,
    coordinator_user_id bigint,
    link_shared_at timestamp with time zone,
    acknowledged_at timestamp with time zone,
    nil_return boolean DEFAULT false NOT NULL
);


ALTER TABLE pragati.awp_cycle_work_centre OWNER TO digi_user;

--
-- Name: awp_item; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_item (
    awp_item_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    awp_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    version_id bigint,
    seq_no integer DEFAULT 1 NOT NULL,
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


ALTER TABLE pragati.awp_item OWNER TO digi_user;

--
-- Name: awp_publication; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_publication (
    publication_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    awp_id bigint NOT NULL,
    channel text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    published_at timestamp with time zone,
    published_by bigint,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL
);


ALTER TABLE pragati.awp_publication OWNER TO digi_user;

--
-- Name: awp_submission; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_submission (
    submission_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    cycle_id bigint NOT NULL,
    work_centre_id bigint NOT NULL,
    cover_details jsonb DEFAULT '{}'::jsonb NOT NULL,
    total_projects integer DEFAULT 0 NOT NULL,
    endorsement_confirmed boolean DEFAULT false NOT NULL,
    endorsement_text text,
    endorsed_at timestamp with time zone,
    source_document_id bigint,
    submitted_by bigint,
    submitted_at timestamp with time zone,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE pragati.awp_submission OWNER TO digi_user;

--
-- Name: proposal; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal (
    proposal_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_no text,
    acknowledgement_no text,
    cycle_id bigint,
    category_id bigint,
    original_category_id bigint,
    department_id bigint,
    project_type_id bigint,
    work_centre_id bigint,
    installation_id bigint,
    submitted_by bigint,
    submitted_role_id bigint,
    wc_coordinator_user_id bigint,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    current_version_id bigint,
    workflow_instance_id bigint,
    referred_mid_year boolean DEFAULT false NOT NULL,
    short_term_marked_by bigint,
    short_term_marked_at timestamp with time zone,
    first_submitted_at timestamp with time zone,
    last_submitted_at timestamp with time zone,
    decided_at timestamp with time zone,
    final_outcome_remarks text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint,
    submission_id bigint,
    follow_up_of_proposal_id bigint,
    validated_at timestamp with time zone
);


ALTER TABLE pragati.proposal OWNER TO digi_user;

--
-- Name: proposal_clarification; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_clarification (
    clarification_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    version_id bigint,
    raised_by bigint,
    raised_to bigint,
    raised_at timestamp with time zone DEFAULT now() NOT NULL,
    question text NOT NULL,
    due_at timestamp with time zone,
    responded_at timestamp with time zone,
    response text,
    status text DEFAULT 'OPEN'::text NOT NULL,
    request_type text DEFAULT 'CLARIFICATION'::text NOT NULL,
    from_role_id bigint,
    assigned_to_user_id bigint,
    extension_requested_till date,
    extension_status text,
    actioned_at timestamp with time zone
);


ALTER TABLE pragati.proposal_clarification OWNER TO digi_user;

--
-- Name: proposal_equipment; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_equipment (
    equipment_row_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    version_id bigint NOT NULL,
    equipment_name text NOT NULL,
    make text,
    model text,
    tag_no text,
    details text
);


ALTER TABLE pragati.proposal_equipment OWNER TO digi_user;

--
-- Name: proposal_officer; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_officer (
    proposal_officer_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    user_id bigint,
    cpf_no text,
    officer_level text DEFAULT 'PROJECT_COORDINATOR'::text NOT NULL,
    is_primary boolean DEFAULT true NOT NULL,
    name text,
    designation text,
    mobile_no text
);


ALTER TABLE pragati.proposal_officer OWNER TO digi_user;

--
-- Name: proposal_schedule; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_schedule (
    schedule_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    revision_no integer DEFAULT 1 NOT NULL,
    classification_value_id bigint,
    fy_id bigint,
    planned_quarter text,
    planned_start date,
    planned_end date,
    duration_days integer,
    priority_no integer,
    is_current boolean DEFAULT true NOT NULL,
    revision_reason text,
    set_by bigint,
    set_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE pragati.proposal_schedule OWNER TO digi_user;

--
-- Name: proposal_section; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_section (
    ps_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    version_id bigint NOT NULL,
    section_id bigint NOT NULL,
    data jsonb DEFAULT '{"contents": []}'::jsonb NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    user_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE pragati.proposal_section OWNER TO digi_user;

--
-- Name: proposal_section_snapshot; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_section_snapshot (
    snapshot_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    version_id bigint NOT NULL,
    source_ps_id bigint NOT NULL,
    section_id bigint NOT NULL,
    version_no integer NOT NULL,
    data jsonb NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    user_id bigint,
    snapped_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE pragati.proposal_section_snapshot OWNER TO digi_user;

--
-- Name: proposal_submission; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_submission (
    submission_event_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    version_id bigint,
    submitted_at timestamp with time zone,
    submitted_by bigint,
    evaluation_deadline timestamp with time zone,
    evaluation_completed_at timestamp with time zone,
    voting_status text,
    final_status text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE pragati.proposal_submission OWNER TO digi_user;

--
-- Name: proposal_team_member; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_team_member (
    team_member_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    user_id bigint NOT NULL,
    team_role text DEFAULT 'CI'::text NOT NULL,
    allotted_by bigint,
    allotted_at timestamp with time zone DEFAULT now() NOT NULL,
    workload_at_allotment numeric,
    released_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE pragati.proposal_team_member OWNER TO digi_user;

--
-- Name: proposal_version; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_version (
    version_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    version_no integer DEFAULT 1 NOT NULL,
    title text NOT NULL,
    problem_statement text,
    scope_of_work text,
    expected_deliverables text,
    custom_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    change_reason text,
    is_submitted boolean DEFAULT false NOT NULL,
    submitted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    search_vector tsvector,
    background_reasons text,
    envisaged_benefit text,
    urgency_justification text,
    required_by_date date,
    samples_to_send boolean,
    sample_description text,
    installation_text text,
    source_document_id bigint,
    source_slide_no integer
);


ALTER TABLE pragati.proposal_version OWNER TO digi_user;

--
-- Name: submission_import_row; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.submission_import_row (
    import_row_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    submission_id bigint NOT NULL,
    slide_no integer NOT NULL,
    parsed_title text,
    parsed_fields jsonb DEFAULT '{}'::jsonb NOT NULL,
    fields_found integer DEFAULT 0,
    parse_status text DEFAULT 'OK'::text NOT NULL,
    department_id bigint,
    project_type_id bigint,
    proposal_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE pragati.submission_import_row OWNER TO digi_user;

--
-- Name: tac_agenda_item; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.tac_agenda_item (
    agenda_item_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    meeting_id bigint NOT NULL,
    proposal_id bigint NOT NULL,
    version_id bigint,
    seq_no integer DEFAULT 1 NOT NULL,
    presenter_user_id bigint,
    notes text
);


ALTER TABLE pragati.tac_agenda_item OWNER TO digi_user;

--
-- Name: tac_decision; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.tac_decision (
    decision_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    agenda_item_id bigint NOT NULL,
    decision text NOT NULL,
    remarks text,
    approved_quarter text,
    workflow_task_id bigint,
    recorded_by bigint,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE pragati.tac_decision OWNER TO digi_user;

--
-- Name: tac_meeting; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.tac_meeting (
    meeting_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    committee_id bigint,
    cycle_id bigint,
    meeting_no text,
    meeting_date date,
    venue text,
    status text DEFAULT 'PLANNED'::text NOT NULL,
    minutes_document_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint
);


ALTER TABLE pragati.tac_meeting OWNER TO digi_user;

--
-- Name: tac_meeting_attendee; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.tac_meeting_attendee (
    meeting_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    user_id bigint NOT NULL,
    member_role text,
    attended boolean
);


ALTER TABLE pragati.tac_meeting_attendee OWNER TO digi_user;

--
-- Name: project; Type: TABLE; Schema: proj; Owner: digi_user
--

CREATE TABLE proj.project (
    project_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    work_centre_id bigint,
    department_id bigint,
    category_id bigint,
    project_type_id bigint,
    accession_no text,
    title text NOT NULL,
    completed_on date,
    status text DEFAULT 'COMPLETED'::text NOT NULL,
    proposal_id bigint,
    wbs_element text,
    chief_investigator_user_id bigint,
    chief_investigator_name text,
    ci_section text,
    installation_text text,
    stage_label text,
    planned_start date,
    planned_end date,
    report_due_on date,
    extension_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE proj.project OWNER TO digi_user;

--
-- Name: project_feedback; Type: TABLE; Schema: proj; Owner: digi_user
--

CREATE TABLE proj.project_feedback (
    feedback_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    project_id bigint NOT NULL,
    rating numeric(2,1),
    comments text,
    given_by bigint,
    given_at timestamp with time zone DEFAULT now() NOT NULL,
    usefulness smallint,
    timeliness smallint,
    clarity smallint,
    responsiveness smallint,
    implementation_status text
);


ALTER TABLE proj.project_feedback OWNER TO digi_user;

--
-- Name: project_milestone; Type: TABLE; Schema: proj; Owner: digi_user
--

CREATE TABLE proj.project_milestone (
    milestone_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    project_id bigint NOT NULL,
    seq integer NOT NULL,
    milestone_name text NOT NULL,
    planned_start date,
    planned_end date,
    actual_start date,
    actual_end date,
    remarks text
);


ALTER TABLE proj.project_milestone OWNER TO digi_user;

--
-- Name: report_publication; Type: TABLE; Schema: proj; Owner: digi_user
--

CREATE TABLE proj.report_publication (
    report_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    project_id bigint NOT NULL,
    document_id bigint,
    published_at timestamp with time zone,
    title text,
    accession_no text,
    approval_path text,
    is_signed boolean DEFAULT true NOT NULL,
    key_recommendations text
);


ALTER TABLE proj.report_publication OWNER TO digi_user;

--
-- Name: sessions; Type: TABLE; Schema: public; Owner: digi_user
--

CREATE TABLE public.sessions (
    sid character varying NOT NULL,
    sess json NOT NULL,
    expire timestamp(6) without time zone NOT NULL
);


ALTER TABLE public.sessions OWNER TO digi_user;

--
-- Name: export_log; Type: TABLE; Schema: rpt; Owner: digi_user
--

CREATE TABLE rpt.export_log (
    export_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    user_id bigint,
    report_code text NOT NULL,
    filters jsonb,
    export_format text,
    requested_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE rpt.export_log OWNER TO digi_user;

--
-- Name: workflow_instance; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_instance (
    instance_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    workflow_id bigint NOT NULL,
    entity_type text NOT NULL,
    entity_id bigint NOT NULL,
    current_stage_id bigint,
    status text DEFAULT 'RUNNING'::text NOT NULL,
    outcome text,
    started_by bigint,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone
);


ALTER TABLE wf.workflow_instance OWNER TO digi_user;

--
-- Name: workflow_stage; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_stage (
    stage_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    workflow_id bigint NOT NULL,
    stage_code text NOT NULL,
    stage_name text NOT NULL,
    seq_no integer NOT NULL,
    stage_type text DEFAULT 'HUMAN'::text NOT NULL,
    assignee_rule text,
    approver_role_id bigint,
    tat_hours integer,
    tat_calendar text DEFAULT 'WORKING'::text,
    reminder_before_hours integer,
    escalation_after_hours integer,
    escalate_to_role_id bigint,
    is_final_authority boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    wc_display_label text,
    wc_progress_step integer
);


ALTER TABLE wf.workflow_stage OWNER TO digi_user;

--
-- Name: v_wc_proposals; Type: VIEW; Schema: rpt; Owner: digi_user
--

CREATE VIEW rpt.v_wc_proposals AS
 SELECT p.proposal_id,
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
   FROM (((((((pragati.proposal p
     LEFT JOIN master.project_category oc ON ((oc.category_id = p.original_category_id)))
     LEFT JOIN master.project_category fc ON ((fc.category_id = p.category_id)))
     LEFT JOIN master.department d ON ((d.department_id = p.department_id)))
     LEFT JOIN master.project_type pt ON ((pt.project_type_id = p.project_type_id)))
     LEFT JOIN pragati.proposal_version pv ON ((pv.version_id = p.current_version_id)))
     LEFT JOIN wf.workflow_instance wi ON ((wi.instance_id = p.workflow_instance_id)))
     LEFT JOIN wf.workflow_stage ws ON ((ws.stage_id = wi.current_stage_id)));


ALTER TABLE rpt.v_wc_proposals OWNER TO digi_user;

--
-- Name: approval_matrix; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.approval_matrix (
    matrix_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    category_id bigint,
    department_id bigint,
    project_type_id bigint,
    condition_json jsonb DEFAULT '{}'::jsonb NOT NULL,
    workflow_id bigint NOT NULL,
    match_priority integer DEFAULT 100 NOT NULL,
    effective_from date,
    effective_to date,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint
);


ALTER TABLE wf.approval_matrix OWNER TO digi_user;

--
-- Name: workflow_definition; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_definition (
    workflow_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    workflow_code text NOT NULL,
    workflow_name text NOT NULL,
    entity_type text DEFAULT 'PROPOSAL'::text NOT NULL,
    version_no integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    effective_from date,
    effective_to date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by bigint
);


ALTER TABLE wf.workflow_definition OWNER TO digi_user;

--
-- Name: workflow_event_log; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_event_log (
    event_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    instance_id bigint NOT NULL,
    from_stage_id bigint,
    to_stage_id bigint,
    action_code text NOT NULL,
    performed_by bigint,
    performed_at timestamp with time zone DEFAULT now() NOT NULL,
    remarks text,
    entity_version_id bigint
);


ALTER TABLE wf.workflow_event_log OWNER TO digi_user;

--
-- Name: workflow_task; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_task (
    task_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    instance_id bigint NOT NULL,
    stage_id bigint NOT NULL,
    visit_no integer DEFAULT 1 NOT NULL,
    assigned_user_id bigint,
    assigned_role_id bigint,
    acting_for_user_id bigint,
    status text DEFAULT 'PENDING'::text NOT NULL,
    entity_version_id bigint,
    arrived_at timestamp with time zone DEFAULT now() NOT NULL,
    due_at timestamp with time zone,
    reminder_sent_at timestamp with time zone,
    escalation_level integer DEFAULT 0 NOT NULL,
    escalated_to_user_id bigint,
    escalated_at timestamp with time zone,
    action_code text,
    remarks text,
    acted_by bigint,
    completed_at timestamp with time zone,
    elapsed_hours numeric
);


ALTER TABLE wf.workflow_task OWNER TO digi_user;

--
-- Name: workflow_transition; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_transition (
    transition_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
    institute_id bigint NOT NULL,
    workflow_id bigint NOT NULL,
    from_stage_id bigint,
    action_code text NOT NULL,
    to_stage_id bigint,
    terminal_outcome text,
    remarks_mandatory boolean DEFAULT false NOT NULL,
    creates_new_version boolean DEFAULT false NOT NULL,
    sets_category_code text,
    notify_event_code text
);


ALTER TABLE wf.workflow_transition OWNER TO digi_user;

--
-- Data for Name: audit_log; Type: TABLE DATA; Schema: audit; Owner: digi_user
--

COPY audit.audit_log (audit_id, occurred_at, institute_id, actor_user_id, action, schema_name, entity_type, entity_id, old_values, new_values, ip_address, request_id) FROM stdin;
100282	2026-12-07 14:09:45.951785+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100283	2026-12-07 14:09:54.181705+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100486	2026-12-08 18:09:13.10978+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100487	2026-12-08 18:09:20.112017+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100524	2026-12-08 18:28:33.991753+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100531	2026-12-09 03:41:15.23359+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100537	2026-12-09 04:49:16.742922+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100543	2026-12-09 04:52:19.121409+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100553	2026-12-09 05:12:02.105372+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100554	2026-12-09 05:12:08.757242+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100284	2026-12-07 14:10:34.144819+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100488	2026-12-08 18:09:56.614204+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100489	2026-12-08 18:10:06.126707+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100525	2026-12-08 18:28:44.124108+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100532	2026-12-09 03:41:27.558123+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100533	2026-12-09 03:41:35.369343+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100538	2026-12-09 04:49:38.137009+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100539	2026-12-09 04:49:45.719921+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100544	2026-12-09 04:55:28.382958+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100545	2026-12-09 04:55:32.754882+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100546	2026-12-09 04:55:41.114687+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100547	2026-12-09 04:55:46.240721+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100548	2026-12-09 04:55:57.856851+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100555	2026-12-09 05:13:03.924047+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100285	2026-12-08 17:36:19.407447+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100490	2026-12-08 18:14:34.449756+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100491	2026-12-08 18:14:42.069592+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100526	2026-12-08 18:40:06.989309+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100527	2026-12-08 18:40:12.838094+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100534	2026-12-09 03:43:26.379917+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100540	2026-12-09 04:50:00.361179+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100549	2026-12-09 04:59:11.842497+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100550	2026-12-09 04:59:17.859208+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100482	2026-12-08 18:06:12.721479+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100509	2026-12-08 18:24:45.041576+00	100068	100122	CREATE	pragati	proposal	100494	\N	{"title": "ZZ test draft", "categoryCode": "UNSCHEDULED"}	\N	\N
100528	2026-12-08 18:40:36.295934+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100529	2026-12-08 18:40:45.878378+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100535	2026-12-09 03:43:36.618382+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100541	2026-12-09 04:50:48.370362+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100551	2026-12-09 04:59:34.723814+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100004	2026-11-27 10:08:45.700478+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "100003", "method": "local"}	\N	\N
100005	2026-11-27 10:08:53.772967+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "100003", "method": "local"}	\N	\N
100008	2026-11-27 10:14:41.73413+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "1000010", "method": "local"}	\N	\N
100025	2026-12-03 05:28:10.566754+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "100003", "method": "local"}	\N	\N
100000	2026-11-27 10:05:52.258754+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100001	2026-11-27 10:08:34.798975+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100002	2026-11-27 10:08:37.44726+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100003	2026-11-27 10:08:43.528834+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100006	2026-11-27 10:10:09.437253+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100007	2026-11-27 10:14:37.899813+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100009	2026-11-27 10:14:44.972466+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100010	2026-11-30 16:15:00.854429+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100011	2026-12-02 10:32:03.562132+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100020	2026-12-03 05:27:11.202058+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100012	2026-12-02 10:32:24.094266+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100013	2026-12-02 11:21:01.531428+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100014	2026-12-02 11:21:07.209965+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100015	2026-12-02 12:03:39.166819+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100016	2026-12-02 12:08:57.607704+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100017	2026-12-02 12:09:21.333233+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100018	2026-12-02 12:09:29.021965+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100019	2026-12-02 12:09:34.46859+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100021	2026-12-03 05:27:24.338729+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100022	2026-12-03 05:27:34.797892+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100023	2026-12-03 05:27:41.608588+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100024	2026-12-03 05:27:58.087243+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100026	2026-12-03 05:28:22.015456+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100027	2026-12-03 05:28:34.733391+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100028	2026-12-03 05:28:44.559142+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100029	2026-12-03 05:28:46.960566+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100030	2026-12-03 05:28:56.749254+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100031	2026-12-03 05:29:12.072166+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100032	2026-12-03 05:29:18.062705+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100033	2026-12-03 05:42:54.533729+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100034	2026-12-03 05:43:26.421099+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100035	2026-12-03 05:44:02.562+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100036	2026-12-03 05:44:17.524849+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100037	2026-12-03 05:44:21.514231+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100038	2026-12-03 05:44:31.172642+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100039	2026-12-03 06:00:32.349077+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100040	2026-12-03 06:03:22.698715+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100041	2026-12-03 06:04:08.85598+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100042	2026-12-03 06:04:14.210489+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100043	2026-12-03 13:25:31.135595+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100044	2026-12-03 13:25:37.04794+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100045	2026-12-03 13:47:53.8432+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100046	2026-12-04 03:58:59.322197+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100047	2026-12-04 04:15:07.696946+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100048	2026-12-04 04:15:11.480908+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100049	2026-12-04 04:15:12.918414+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100050	2026-12-04 04:15:16.509273+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100051	2026-12-04 10:08:05.027499+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100052	2026-12-05 02:58:25.156791+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100053	2026-12-05 03:10:49.161454+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100054	2026-12-05 03:10:57.537827+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100055	2026-12-07 04:31:12.252278+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100056	2026-12-07 04:31:17.054459+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100057	2026-12-07 06:39:52.965402+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100058	2026-12-07 06:39:59.683773+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100059	2026-12-07 06:40:10.270412+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100060	2026-12-07 10:05:36.771896+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100061	2026-12-07 10:05:45.65228+00	\N	100120	login	app	user	100120	\N	{"method": "local"}	\N	\N
100062	2026-12-07 10:24:45.108075+00	\N	100120	logout	app	user	100120	\N	{}	\N	\N
100063	2026-12-07 10:24:51.198811+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
100064	2026-12-07 10:33:40.937723+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100065	2026-12-07 10:33:50.489539+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100483	2026-12-08 18:06:35.689946+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100484	2026-12-08 18:06:43.31826+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "1000010", "method": "local"}	\N	\N
100485	2026-12-08 18:06:47.684682+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100522	2026-12-08 18:26:25.252792+00	\N	100121	logout	app	user	100121	\N	{}	\N	\N
100523	2026-12-08 18:26:35.850645+00	\N	100122	login	app	user	100122	\N	{"method": "local"}	\N	\N
100530	2026-12-09 03:40:22.610497+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100536	2026-12-09 04:47:29.704329+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100542	2026-12-09 04:51:25.966984+00	\N	100122	logout	app	user	100122	\N	{}	\N	\N
100552	2026-12-09 05:02:28.261785+00	\N	100121	login	app	user	100121	\N	{"method": "local"}	\N	\N
\.


--
-- Data for Name: access_request; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.access_request (access_request_id, institute_id, user_id, work_centre_id, requested_role_id, requested_by, requested_at, justification, status, decided_by, decided_at, decision_remarks) FROM stdin;
100066	100068	100123	100184	100107	100123	2026-11-27 10:05:24.403439+00	Need unscheduled submission rights for Chemistry Lab	PENDING	\N	\N	\N
100067	100068	100124	100184	100104	100124	2026-11-27 10:05:24.403439+00	Viewer access for Well Services section	PENDING	\N	\N	\N
\.


--
-- Data for Name: assignment_permission_override; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.assignment_permission_override (institute_id, assignment_id, permission_id, is_granted, granted_by, granted_at) FROM stdin;
\.


--
-- Data for Name: coordinator_handover; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.coordinator_handover (handover_id, institute_id, work_centre_id, outgoing_user_id, incoming_user_id, reason, relieving_date, effective_from, handover_type, temporary_end_date, handover_note, remove_rights_on_effective, retain_viewer_days, workflow_instance_id, summary_document_id, status, created_at, created_by, updated_at, updated_by) FROM stdin;
\.


--
-- Data for Name: institute; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.institute (institute_id, institute_code, institute_name, short_name, location, sap_org_code, website_url, timezone, fiscal_year_start_month, status, go_live_date, created_at, created_by, updated_at, updated_by) FROM stdin;
100068	IPEOT	IPEOT	\N	\N	\N	\N	Asia/Kolkata	4	ACTIVE	\N	2026-11-27 10:05:07.468576+00	\N	2026-11-27 10:05:07.468576+00	\N
\.


--
-- Data for Name: institute_config; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.institute_config (institute_id, config_key, config_value, description, updated_at, updated_by) FROM stdin;
\.


--
-- Data for Name: institute_module; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.institute_module (institute_id, module_code, is_enabled, enabled_from) FROM stdin;
100068	M1_AUTH	t	2026-11-27
100068	M2_AWP	t	2026-11-27
100068	M3_WF	t	2026-11-27
100068	M4_NOTIF	t	2026-11-27
100068	M5_DOC	t	2026-11-27
100068	M6_MIS	t	2026-11-27
\.


--
-- Data for Name: module; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.module (module_code, module_name, phase_no, description) FROM stdin;
M1_AUTH	Identity	\N	\N
M2_AWP	AWP Cycle & Proposals	1	\N
M3_WF	Workflow	1	\N
M4_NOTIF	Notifications	1	\N
M5_DOC	Documents	1	\N
M6_MIS	MIS / Reports	1	\N
\.


--
-- Data for Name: number_series; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.number_series (institute_id, series_code, period_key, last_value, pad_width) FROM stdin;
100068	AWP	26-27	4	4
100068	UNS	26-27	36	4
100068	ACK	26-27	4	4
\.


--
-- Data for Name: permission; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.permission (permission_id, permission_code, module_code, description) FROM stdin;
100069	PROPOSAL_SUBMIT_SCHEDULED	M2_AWP	Submit scheduled AWP proposals
100070	PROPOSAL_SUBMIT_UNSCHEDULED	M2_AWP	Submit unscheduled requests
100071	PROPOSAL_READ	M2_AWP	View proposals for work centre
100072	PROPOSAL_REWORK	M2_AWP	Rework returned proposals
100073	PROPOSAL_VET_REJECTION	M2_AWP	Vet I/C rejection
100074	WC_USER_AUTHORIZE	M1_AUTH	Authorise WC officers
100075	WC_VIEWER_GRANT	M1_AUTH	Grant viewer access
100076	WC_ACTION_ASSIGN	M4_NOTIF	Assign IPEOT action to officer
100077	WC_ACTION_EXTENSION_REQUEST	M4_NOTIF	Request more time on action
100078	HANDOVER_INITIATE	M1_AUTH	Initiate coordinator handover
100079	HANDOVER_APPROVE	M1_AUTH	Approve coordinator handover
100080	NOTIF_READ	M4_NOTIF	Read notifications
100081	HISTORY_READ	M6_MIS	View project history
100082	DASHBOARD_WC	M6_MIS	WC coordinator dashboard
100083	SYS_ADMIN	M1_AUTH	System administration
100084	PCC_DASHBOARD	M2_AWP	PCC dashboard
100085	PCC_PROJECT_CENTER	M2_AWP	Project Center inbox — forward / return
100086	PCC_ACTIONS_READ	M2_AWP	Actions taken register
100087	PCC_CYCLE_MANAGE	M2_AWP	Open / extend / close AWP cycles
100088	PCC_TAC_MANAGE	M2_AWP	TAC agenda and decisions
100089	PCC_MIS_READ	M6_MIS	MIS and project register
100090	PCC_WORK_CENTRES	M1_AUTH	Work centre coordinator master
100091	PCC_DELEGATE	M1_AUTH	Delegate PCC role
100092	PCC_AUDIT_READ	M6_MIS	Read audit trail
100093	PCC_KNOWLEDGE_READ	M6_MIS	Knowledge search (stub)
100094	PCC_REPORTS_READ	M6_MIS	Reports & closure (Phase 2 ready)
100345	FEEDBACK_SUBMIT	M6_MIS	Give feedback on IPEOT reports
\.


--
-- Data for Name: persona; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.persona (persona_id, persona_code, persona_name, description) FROM stdin;
100095	MANAGEMENT_READONLY	Management	\N
100096	WC_COORDINATOR	Work Centre Coordinator	Submits scheduled AWP; manages WC access and handover
100097	PROPOSAL_INITIATOR	Proposal Initiator	L-2 / L-3 unscheduled submitters
100098	PCC_CELL	PCC / AWP Cell	Routes and consolidates AWP
100099	DEPT_IC	Department In-charge	Review, schedule, mark short-term, allot CI
100100	DEPT_HOD	Head of Department	Endorse / authorise
100101	APPROVING_AUTHORITY	Approving Authority	HOI / TAC / Director
\.


--
-- Data for Name: role; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.role (role_id, institute_id, role_code, role_name, persona_id, role_scope, description, is_system, is_active) FROM stdin;
100102	\N	SYS_ADMIN	System Administrator	100095	INSTITUTE	\N	t	t
100103	\N	WC_L1	Asset Manager / L-1	100095	WORK_CENTRE	Handover approver	t	t
100104	\N	WC_VIEWER	Work Centre Viewer	100095	WORK_CENTRE	Status and reports only	t	t
100105	\N	WC_COORDINATOR	Work Centre Coordinator	100096	WORK_CENTRE	AWP coordinator for a work centre	t	t
100106	\N	WC_L2	L-2 Proposal Initiator	100097	WORK_CENTRE	Unscheduled submitter	t	t
100107	\N	L3_PROPOSER	L-3 Proposal Initiator	100097	WORK_CENTRE	Unscheduled submitter	t	t
100108	\N	PCC_AWP_CELL	PCC AWP Cell	100098	INSTITUTE	PCC coordinator	t	t
100109	\N	DEPT_IC	Department In-charge	100099	DEPARTMENT	I/C	t	t
100110	\N	DEPT_HOD	Head of Department	100100	DEPARTMENT	HOD	t	t
100111	\N	DIRECTOR	Director	100101	INSTITUTE	Director	t	t
100112	\N	TAC_MEMBER	TAC Member	100101	INSTITUTE	TAC	t	t
100113	\N	HOI	Head of Institute	100101	INSTITUTE	HOI	t	t
\.


--
-- Data for Name: role_grant_rule; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.role_grant_rule (rule_id, institute_id, grantor_role_id, grantable_role_id, scope_rule, is_active) FROM stdin;
100114	100068	100105	100107	SAME_WORK_CENTRE	t
100115	100068	100105	100106	SAME_WORK_CENTRE	t
100116	100068	100105	100104	SAME_WORK_CENTRE	t
\.


--
-- Data for Name: role_permission; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.role_permission (role_id, permission_id) FROM stdin;
100104	100345
100105	100345
100108	100084
100108	100085
100108	100086
100108	100087
100108	100088
100108	100089
100108	100090
100108	100091
100108	100092
100108	100093
100108	100094
100108	100071
100108	100080
100108	100081
100105	100069
100105	100070
100105	100071
100105	100072
100105	100073
100105	100074
100105	100075
100105	100076
100105	100077
100105	100078
100105	100080
100105	100081
100105	100082
100107	100070
100107	100071
100107	100080
100104	100071
100104	100080
100104	100081
100103	100071
100103	100079
100103	100080
100103	100081
100102	100069
100102	100070
100102	100071
100102	100072
100102	100073
100102	100074
100102	100075
100102	100076
100102	100077
100102	100078
100102	100079
100102	100080
100102	100081
100102	100082
100102	100083
\.


--
-- Data for Name: sequencer; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.sequencer (sequencer_id, institute_id, series_code, series_name, number_format, pad_width, is_active, created_at, updated_at) FROM stdin;
100117	100068	AWP	Scheduled AWP proposal	{institute}/{series}/{period}/{n}	4	t	2026-12-07 13:52:34.063161+00	2026-12-07 13:52:34.063161+00
100118	100068	UNS	Unscheduled proposal	{institute}/{series}/{period}/{n}	4	t	2026-12-07 13:52:34.063161+00	2026-12-07 13:52:34.063161+00
100119	100068	ACK	Submission acknowledgement	{institute}/{series}/{period}/{n}	4	t	2026-12-07 13:52:34.063161+00	2026-12-07 13:52:34.063161+00
\.


--
-- Data for Name: user_account; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.user_account (user_id, cpf_no, sso_principal, full_name, email, mobile_no, designation, grade_level, work_centre_id, sap_employee_id, home_institute_id, is_active, last_login_at, created_at, created_by, updated_at, updated_by, org_unit_name, password_hash) FROM stdin;
100125	100013	100013	Suresh Desai	suresh.desai@ongc.co.in	9999900013	ED – Asset Manager	\N	100184	\N	100068	t	2026-12-07 17:57:29.471048+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Mehsana Asset	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100123	100011	100011	Anita Shah	anita.shah@ongc.co.in	9999900011	CE (Chem)	\N	100184	\N	100068	t	2026-11-26 17:57:29.471048+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Chemistry Lab, CTF	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100124	100012	100012	Vikram Patel	vikram.patel@ongc.co.in	9999900012	EE (P)	\N	100184	\N	100068	t	2026-11-10 17:57:29.471048+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Well Services	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100120	100001	100001	Portal Admin	admin@ipeot.local	9999900001	GM (IT)	\N	\N	\N	100068	t	2026-12-07 10:05:45.649939+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	IPEOT HQ	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100126	100014	100014	Incoming Coord	incoming.coord@ongc.co.in	9999900014	SE (P)	\N	100184	\N	100068	t	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Surface Team	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100346	100015	\N	Manoj Verma	manoj.verma@ongc.co.in	\N	DGM (P)	\N	100184	\N	100068	t	\N	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	Surface Team, GGS-III	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100351	100020	\N	Harish Bhatt	harish.bhatt@ongc.co.in	\N	CE (P)	\N	100184	\N	100068	t	\N	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	Surface Team	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100352	100021	\N	Amit Trivedi	amit.trivedi@ongc.co.in	\N	CE (P)	\N	100184	\N	100068	t	\N	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	Corrosion Section	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100347	100016	\N	Pradeep Joshi	pradeep.joshi@ongc.co.in	\N	DGM (P)	\N	100184	\N	100068	t	2026-12-08 14:57:29.471048+00	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	I/C GGS-IV	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100348	100017	\N	Kiran Rao	kiran.rao@ongc.co.in	\N	GGM (P)	\N	100184	\N	100068	t	2026-12-08 14:57:29.471048+00	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	Surface Manager	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100349	100018	\N	Meera Iyer	meera.iyer@ongc.co.in	\N	CGM (P)	\N	100184	\N	100068	t	2026-11-24 17:57:29.471048+00	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	Subsurface Manager	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100350	100019	\N	Nitin Kulkarni	nitin.kulkarni@ongc.co.in	\N	SE (P)	\N	100184	\N	100068	t	2026-10-02 17:57:29.471048+00	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	GGS-II (transferred out)	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100121	100002	100002	PCC Officer	pcc@ipeot.local	9999900002	Manager (PCC)	\N	\N	\N	100068	t	2026-12-09 05:02:28.258421+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	PCC Cell	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
100122	100010	100010	Rakesh Mehta	rakesh.mehta@ongc.co.in	9999900010	CE (P)	\N	100184	\N	100068	t	2026-12-09 05:12:08.756039+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Surface Team	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
\.


--
-- Data for Name: user_institute_membership; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.user_institute_membership (user_id, institute_id, is_default, status, joined_on) FROM stdin;
100120	100068	t	ACTIVE	2026-11-27
100121	100068	t	ACTIVE	2026-11-27
100122	100068	t	ACTIVE	2026-11-27
100123	100068	t	ACTIVE	2026-11-27
100124	100068	t	ACTIVE	2026-11-27
100125	100068	t	ACTIVE	2026-11-27
100126	100068	t	ACTIVE	2026-11-27
100346	100068	t	ACTIVE	2026-12-08
100347	100068	t	ACTIVE	2026-12-08
100348	100068	t	ACTIVE	2026-12-08
100349	100068	t	ACTIVE	2026-12-08
100350	100068	t	ACTIVE	2026-12-08
100351	100068	t	ACTIVE	2026-12-08
100352	100068	t	ACTIVE	2026-12-08
\.


--
-- Data for Name: user_role_assignment; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.user_role_assignment (assignment_id, institute_id, user_id, role_id, department_id, work_centre_id, valid_from, valid_to, is_delegation, delegated_from_assignment_id, delegation_reason, granted_by_user_id, granted_via_request_id, is_active, created_at, created_by, updated_at, updated_by, scope_installation_ids, revoked_at, revoked_by, revoke_reason, permission_codes, scope_label) FROM stdin;
100127	100068	100120	100102	\N	\N	2024-04-01	\N	f	\N	\N	100120	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N	{}	\N
100128	100068	100121	100108	\N	\N	2024-04-01	\N	f	\N	\N	100120	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N	{}	\N
100129	100068	100122	100105	\N	100184	2024-04-01	\N	f	\N	\N	100120	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N	{}	\N
100132	100068	100125	100103	\N	100184	2024-04-01	\N	f	\N	\N	100120	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N	{VIEW_REPORTS}	Whole work centre
100130	100068	100123	100107	\N	100184	2024-04-01	\N	f	\N	\N	100120	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N	{SUBMIT_UNSCHEDULED,REPLY_REVIEWS,VIEW_REPORTS}	Chemistry Lab
100131	100068	100124	100104	\N	100184	2024-04-01	2026-12-31	f	\N	\N	100120	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N	{VIEW_REPORTS}	Well Services
100353	100068	100348	100107	\N	100184	2025-04-01	\N	f	\N	\N	\N	\N	t	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	{}	\N	\N	\N	{SUBMIT_UNSCHEDULED,REPLY_REVIEWS,VIEW_REPORTS}	Surface installations
100354	100068	100349	100104	\N	100184	2025-04-01	\N	f	\N	\N	\N	\N	t	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	{}	\N	\N	\N	{VIEW_REPORTS}	Subsurface
100355	100068	100347	100107	\N	100184	2025-06-01	\N	f	\N	\N	\N	\N	t	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	{}	\N	\N	\N	{SUBMIT_UNSCHEDULED,REPLY_REVIEWS,VIEW_REPORTS}	GGS-IV
100356	100068	100346	100107	\N	100184	2025-06-01	\N	f	\N	\N	\N	\N	t	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	{}	\N	\N	\N	{SUBMIT_UNSCHEDULED,REPLY_REVIEWS,VIEW_REPORTS}	GGS-III
100357	100068	100350	100107	\N	100184	2024-07-01	\N	f	\N	\N	\N	\N	f	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	{}	2026-10-02 17:57:29.471048+00	\N	Transferred out	{SUBMIT_UNSCHEDULED}	GGS-II
100358	100068	100352	100104	\N	100184	2025-04-01	\N	f	\N	\N	\N	\N	t	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	{}	\N	\N	\N	{REPLY_REVIEWS,VIEW_REPORTS}	Corrosion Section
100359	100068	100351	100105	\N	100184	2021-06-15	2024-03-31	f	\N	\N	\N	\N	f	2026-12-08 17:57:29.471048+00	\N	2026-12-08 17:57:29.471048+00	\N	{}	\N	\N	\N	{}	Whole work centre
\.


--
-- Data for Name: allowed_file_type; Type: TABLE DATA; Schema: doc; Owner: digi_user
--

COPY doc.allowed_file_type (institute_id, file_ext, mime_type, max_size_mb, is_active) FROM stdin;
100068	pdf	application/pdf	50	t
100068	docx	application/vnd.openxmlformats-officedocument.wordprocessingml.document	50	t
100068	xlsx	application/vnd.openxmlformats-officedocument.spreadsheetml.sheet	50	t
100068	pptx	application/vnd.openxmlformats-officedocument.presentationml.presentation	50	t
100068	png	image/png	50	t
100068	jpg	image/jpeg	50	t
100068	jpeg	image/jpeg	50	t
100068	zip	application/zip	50	t
\.


--
-- Data for Name: document; Type: TABLE DATA; Schema: doc; Owner: digi_user
--

COPY doc.document (document_id, institute_id, document_kind, title, current_version_id, is_deleted, created_at, created_by, updated_at, updated_by) FROM stdin;
100432	100068	FINAL_REPORT	Final technical report · Corrosion inhibitor efficiency, MOL trunk line	100433	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100436	100068	FINAL_REPORT	Final technical report · ESP cable failure, Santhal field	100437	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100441	100068	FINAL_REPORT	Final technical report · Gas compositional analysis up to C12	100442	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100445	100068	FINAL_REPORT	Final technical report · Corrosivity assessment, GGS-II trunk lines	100446	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100449	100068	FINAL_REPORT	Final technical report · Sand control for unconsolidated producers	100450	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100453	100068	FINAL_REPORT	Final technical report · HAZOP study, GGS-I revamp	100454	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100458	100068	FINAL_REPORT	Final technical report · CO₂ pitting of N-80 tubing in gas-lift wells	100459	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100463	100068	FINAL_REPORT	Final technical report · Artificial lift mode selection, marginal wells	100464	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100466	100068	FINAL_REPORT	Final technical report · Inhibitor screening for MEH producers	100467	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
100469	100068	FINAL_REPORT	Final technical report · Scale tendency study — CTF injection water	100470	f	2026-12-08 17:57:29.471048+00	100121	2026-12-08 17:57:29.471048+00	\N
\.


--
-- Data for Name: document_version; Type: TABLE DATA; Schema: doc; Owner: digi_user
--

COPY doc.document_version (version_id, institute_id, document_id, version_no, file_name, mime_type, size_bytes, sha256, storage_provider, storage_key, av_scan_status, uploaded_by, uploaded_at, change_note) FROM stdin;
100433	100068	100432	1	IPEOT_ACC_2026_0418.pdf	application/pdf	4404019	\N	GENERATED	report:100424	CLEAN	100121	2026-11-25 09:30:00+00	\N
100437	100068	100436	1	IPEOT_ACC_2026_0371.pdf	application/pdf	4404019	\N	GENERATED	report:100435	CLEAN	100121	2026-09-12 06:30:00+00	\N
100442	100068	100441	1	IPEOT_ACC_2026_0302.pdf	application/pdf	4404019	\N	GENERATED	report:100440	CLEAN	100121	2026-06-30 06:30:00+00	\N
100446	100068	100445	1	IPEOT_ACC_2025_0177.pdf	application/pdf	4404019	\N	GENERATED	report:100248	CLEAN	100121	2025-12-18 06:30:00+00	\N
100450	100068	100449	1	IPEOT_ACC_2025_0140.pdf	application/pdf	4404019	\N	GENERATED	report:100448	CLEAN	100121	2025-10-02 06:30:00+00	\N
100454	100068	100453	1	IPEOT_ACC_2025_0098.pdf	application/pdf	4404019	\N	GENERATED	report:100452	CLEAN	100121	2025-07-21 06:30:00+00	\N
100459	100068	100458	1	IPEOT_ACC_2024_0218.pdf	application/pdf	4404019	\N	GENERATED	report:100457	CLEAN	100121	2024-11-14 06:30:00+00	\N
100464	100068	100463	1	IPEOT_ACC_2024_0162.pdf	application/pdf	4404019	\N	GENERATED	report:100462	CLEAN	100121	2024-08-27 06:30:00+00	\N
100467	100068	100466	1	IPEOT_ACC_2024_0091.pdf	application/pdf	4404019	\N	GENERATED	report:100249	CLEAN	100121	2024-11-03 00:00:00+00	\N
100470	100068	100469	1	IPEOT_ACC_2023_0210.pdf	application/pdf	4404019	\N	GENERATED	report:100250	CLEAN	100121	2023-06-20 00:00:00+00	\N
\.


--
-- Data for Name: entity_document; Type: TABLE DATA; Schema: doc; Owner: digi_user
--

COPY doc.entity_document (entity_document_id, institute_id, entity_type, entity_id, document_id, purpose, linked_at, linked_by) FROM stdin;
\.


--
-- Data for Name: api_client; Type: TABLE DATA; Schema: integ; Owner: digi_user
--

COPY integ.api_client (api_client_id, institute_id, client_name, key_hash, scopes, is_active, expires_at) FROM stdin;
\.


--
-- Data for Name: external_system; Type: TABLE DATA; Schema: integ; Owner: digi_user
--

COPY integ.external_system (system_id, institute_id, system_code, system_name, base_url, auth_type, credential_ref, is_active) FROM stdin;
\.


--
-- Data for Name: outbox_message; Type: TABLE DATA; Schema: integ; Owner: digi_user
--

COPY integ.outbox_message (message_id, institute_id, system_id, direction, operation, entity_type, entity_id, payload, status, attempts, next_attempt_at, last_error, created_at, processed_at) FROM stdin;
\.


--
-- Data for Name: sync_run; Type: TABLE DATA; Schema: integ; Owner: digi_user
--

COPY integ.sync_run (sync_run_id, system_id, sync_type, started_at, finished_at, records_read, records_changed, status, error_text) FROM stdin;
\.


--
-- Data for Name: category_submitter_role; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.category_submitter_role (institute_id, category_id, role_id) FROM stdin;
100068	100177	100105
100068	100178	100105
100068	100178	100106
100068	100178	100107
\.


--
-- Data for Name: committee; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.committee (committee_id, institute_id, committee_code, committee_name, is_active) FROM stdin;
\.


--
-- Data for Name: committee_member; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.committee_member (committee_member_id, institute_id, committee_id, user_id, member_role, valid_from, valid_to) FROM stdin;
\.


--
-- Data for Name: department; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.department (department_id, institute_id, department_code, department_name, department_kind, parent_department_id, sap_org_code, is_active, created_at, created_by, updated_at, updated_by, section_name) FROM stdin;
100140	100068	PCC	PCC Support Cell	SUPPORT	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	\N
100133	100068	D1	Dept-I: Production Engineering	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-12-08 17:54:29.639181+00	\N	Production
100134	100068	D2	Dept-II: Surface Facilities, Process Engg. and Risk & Reliability Engg.	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-12-08 17:54:29.639181+00	\N	Process · Process Lab · RRE
100135	100068	D3	Dept-III: Corrosion, Scale Management and Composite Material	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-12-08 17:54:29.639181+00	\N	Corrosion & Scale
100136	100068	D4	Dept-IV: Artificial Lift & Well Analysis	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-12-08 17:54:29.639181+00	\N	Artificial Lift
100137	100068	D5	Dept-V: Deepwater and Field Development	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-12-08 17:54:29.639181+00	\N	Deep Water
100138	100068	D6	Dept-VI: Structure, Alternate Energy & Geotechnical	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-12-08 17:54:29.639181+00	\N	Structure · Geotech
100139	100068	D7	Dept-VII: New Technology, Business Development, ISO	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-12-08 17:54:29.639181+00	\N	—
100343	100068	TSG	TSG: Technical and Support Group	TECHNICAL	\N	\N	t	2026-12-08 17:54:29.639181+00	\N	2026-12-08 17:54:29.639181+00	\N	—
\.


--
-- Data for Name: financial_year; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.financial_year (fy_id, fy_label, start_date, end_date) FROM stdin;
100141	2026-27	2026-04-01	2027-03-31
100142	2027-28	2027-04-01	2028-03-31
\.


--
-- Data for Name: form_field; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.form_field (field_id, section_id, field_key, name, label, field_type, placeholder, required, default_value, options, "position", version_column, created_at, updated_at) FROM stdin;
100143	100165	field-title	title	Project title	text	\N	t	\N	\N	1	title	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100144	100164	field-background	backgroundReasons	Background and reasons	richtext	\N	t	\N	\N	1	background_reasons	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100145	100163	field-installation	installationText	Installation	text	GGS, CTF, or platform	f	\N	\N	1	installation_text	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100146	100168	field-scope	scopeOfWork	Scope of work	richtext	\N	t	\N	\N	1	scope_of_work	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100147	100167	field-deliverables	expectedDeliverables	Expected deliverables	richtext	\N	f	\N	\N	1	expected_deliverables	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100148	100166	field-benefit	envisagedBenefit	Envisaged benefit	richtext	\N	f	\N	\N	1	envisaged_benefit	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100149	100172	field-urgency	urgencyJustification	Urgency justification	richtext	\N	t	\N	\N	1	urgency_justification	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100150	100171	field-required-by	requiredByDate	Required by	date	\N	f	\N	\N	1	required_by_date	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100151	100170	field-samples	samplesToSend	Samples to send	boolean	\N	f	\N	\N	1	samples_to_send	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100152	100169	field-sample-description	sampleDescription	Sample description	text	\N	f	\N	\N	1	sample_description	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100153	100173	field-equipment	equipment	Equipment	table	\N	f	\N	\N	1	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
\.


--
-- Data for Name: form_field_column; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.form_field_column (column_id, field_id, column_key, name, label, column_type, placeholder, required, default_value, options, "position", formula, width, alignment, validation_rules, notes, created_at, updated_at) FROM stdin;
100154	100153	col-5	details	Details	text	\N	f	\N	\N	5	\N	220	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100155	100153	col-4	tag_no	Tag no.	text	\N	f	\N	\N	4	\N	100	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100156	100153	col-3	model	Model	text	\N	f	\N	\N	3	\N	120	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100157	100153	col-2	make	Make	text	\N	f	\N	\N	2	\N	120	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100158	100153	col-1	equipment_name	Equipment	text	\N	f	\N	\N	1	\N	180	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
\.


--
-- Data for Name: form_page; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.form_page (page_id, institute_id, page_key, name, required, "position", applies_to, created_at, updated_at) FROM stdin;
100159	100068	proposal	Proposal	t	1	{SCHEDULED,UNSCHEDULED,SHORT_TERM}	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100160	100068	study	Study	t	2	{SCHEDULED,UNSCHEDULED,SHORT_TERM}	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100161	100068	urgency	Urgency and samples	t	3	{UNSCHEDULED,SHORT_TERM}	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100162	100068	equipment	Equipment	f	4	{SCHEDULED,UNSCHEDULED,SHORT_TERM}	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
\.


--
-- Data for Name: form_section; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.form_section (section_id, page_id, prefix, name, roles, "position", created_at, updated_at) FROM stdin;
100163	100159	1c	Installation	{"rw": ["proposer"]}	3	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100164	100159	1b	Background and reasons	{"rw": ["proposer"]}	2	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100165	100159	1a	Proposal title	{"rw": ["proposer"]}	1	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100166	100160	2c	Envisaged benefit	{"rw": ["proposer"]}	3	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100167	100160	2b	Expected deliverables	{"rw": ["proposer"]}	2	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100168	100160	2a	Scope of work	{"rw": ["proposer"]}	1	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100169	100161	3d	Sample description	{"rw": ["proposer"]}	4	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100170	100161	3c	Samples to send	{"rw": ["proposer"]}	3	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100171	100161	3b	Required by	{"rw": ["proposer"]}	2	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100172	100161	3a	Urgency justification	{"rw": ["proposer"]}	1	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100173	100162	4a	Equipment	{"rw": ["proposer"]}	1	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
\.


--
-- Data for Name: holiday; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.holiday (holiday_id, institute_id, holiday_date, description) FROM stdin;
\.


--
-- Data for Name: installation; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.installation (installation_id, work_centre_id, installation_code, installation_name, installation_type, is_active) FROM stdin;
100174	100184	CTF	Central Tank Farm	CTF	t
100175	100184	GGS-IV	GGS-IV	GGS	t
100176	100184	GGS-III	GGS-III	GGS	t
\.


--
-- Data for Name: lookup_type; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.lookup_type (lookup_type_code, description) FROM stdin;
\.


--
-- Data for Name: lookup_value; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.lookup_value (lookup_value_id, institute_id, lookup_type_code, value_code, value_label, display_order, is_active) FROM stdin;
\.


--
-- Data for Name: project_category; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.project_category (category_id, institute_id, category_code, category_name, requires_awp_cycle, selectable_at_submission, is_active) FROM stdin;
100177	100068	SCHEDULED	Scheduled (AWP)	t	t	t
100178	100068	UNSCHEDULED	Unscheduled	f	t	t
100179	100068	SHORT_TERM	Short-term	f	f	t
\.


--
-- Data for Name: project_type; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.project_type (project_type_id, institute_id, department_id, type_code, type_name, description, is_active) FROM stdin;
100286	100068	100133	D1-01	Suitable acid stimulation treatment	\N	t
100287	100068	100133	D1-02	Sand control	\N	t
100288	100068	100133	D1-03	Solvent design for organic deposition	\N	t
100289	100068	100133	D1-04	Acid fracturing design for tight carbonate reservoirs	\N	t
100290	100068	100133	D1-05	Suitable work over brine	\N	t
100291	100068	100133	D1-06	Well integrity assessment	\N	t
100292	100068	100133	D1-OTH	Other (specify in scope)	\N	t
100293	100068	100134	D2-01	Flare gas recovery assessment	\N	t
100294	100068	100134	D2-02	Adequacy check of processing facilities	\N	t
100295	100068	100134	D2-03	Adequacy check of after coolers / heat exchangers	\N	t
100296	100068	100134	D2-04	Adequacy check of flare system	\N	t
100297	100068	100134	D2-05	Conceptualization of GDU & DPD facilities	\N	t
100298	100068	100134	D2-06	Scheme conceptualization of surface facilities for existing & new fields	\N	t
100299	100068	100134	D2-07	Feasibility study for merging of installations	\N	t
100300	100068	100134	D2-08	Shrinkage factors / VAP estimation of Uran and Hazira plants	\N	t
100301	100068	100134	D2-09	Flow assurance studies	\N	t
100302	100068	100134	D2-10	Crude characterization and PPD dose optimization	\N	t
100303	100068	100134	D2-11	Gas compositional analysis up to C12 of natural gas sample	\N	t
100304	100068	100134	D2-12	HAZOP study – Onshore & Offshore	\N	t
100305	100068	100134	D2-13	QRA study – Onshore	\N	t
100306	100068	100134	D2-14	QRA study – Offshore	\N	t
100307	100068	100134	D2-15	EERA study – Offshore	\N	t
100308	100068	100134	D2-OTH	Other (specify in scope)	\N	t
100181	100068	100135	CA	Corrosivity Assessment (CA)	\N	t
100309	100068	100135	D3-02	Corrosivity Assessment and Material Recommendation (MOC)	\N	t
100310	100068	100135	D3-03	Failure Analysis / Root Cause Analysis (RCA)	\N	t
100311	100068	100135	D3-04	Material Testing (MT)	\N	t
100180	100068	100135	SM	Scale Mitigation (SM)	\N	t
100312	100068	100135	D3-06	Review of Cathodic Protection of Jackets (CP)	\N	t
100313	100068	100135	D3-07	Coating & Painting	\N	t
100314	100068	100135	D3-OTH	Other (specify in scope)	\N	t
100315	100068	100136	D4-01	Continuous Gas Lift (CGL) design & optimization	\N	t
100316	100068	100136	D4-02	Intermittent Gas Lift (IGL) design & optimization	\N	t
100317	100068	100136	D4-03	Sucker Rod Pump (SRP) design & optimization	\N	t
100318	100068	100136	D4-04	Electrical Submersible Pump (ESP) design & optimization	\N	t
100319	100068	100136	D4-05	Progressive Cavity Pump (PCP) design & optimization	\N	t
100320	100068	100136	D4-06	Plunger Lift (PLF) design & optimization	\N	t
100321	100068	100136	D4-07	Jet Pump (JP) design & optimization	\N	t
100322	100068	100136	D4-08	Gas Lift Network Optimization (GLNO)	\N	t
100323	100068	100136	D4-09	Artificial Lift Mode Selection (LMS)	\N	t
100324	100068	100136	D4-OTH	Other (specify in scope)	\N	t
100325	100068	100137	D5-01	Liquid hold-up estimation & liquid management strategy for trunklines	\N	t
100326	100068	100137	D5-02	Surge analysis	\N	t
100327	100068	100137	D5-03	Flow hydraulic study (offshore lines)	\N	t
100328	100068	100137	D5-04	Field development scheme / feasibility report (offshore)	\N	t
100329	100068	100137	D5-05	Nodal analysis study (offshore networks)	\N	t
100330	100068	100137	D5-06	Transient simulation for deepwater networks	\N	t
100331	100068	100137	D5-07	VLP studies (upcoming offshore fields)	\N	t
100332	100068	100137	D5-08	Field start-up studies	\N	t
100333	100068	100137	D5-OTH	Other (specify in scope)	\N	t
100334	100068	100138	D6-01	Structural Integrity Assessment (SIA)	\N	t
100335	100068	100138	D6-02	Life Extension Study	\N	t
100336	100068	100138	D6-03	Soil investigation for jacket platform locations	\N	t
100337	100068	100138	D6-04	Soil investigation for jack-up rig locations	\N	t
100338	100068	100138	D6-05	Soil investigation for mooring buoy locations / MOPU	\N	t
100339	100068	100138	D6-06	Site-specific assessment of jack-up rigs for platform locations	\N	t
100340	100068	100138	D6-07	Other offshore geotechnical studies	\N	t
100341	100068	100138	D6-OTH	Other (specify in scope)	\N	t
100342	100068	100139	D7-OTH	Other (specify in scope)	\N	t
100344	100068	100343	TSG-OTH	Other (specify in scope)	\N	t
100182	100068	100135	HE	Heat Exchanger Adequacy (HE)	\N	f
100183	100068	100135	IN	Inhibitor Evaluation (IN)	\N	f
\.


--
-- Data for Name: proposal_form_field; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.proposal_form_field (form_field_id, institute_id, project_type_id, field_key, field_label, data_type, is_required, options_json, validation_json, display_order, is_active) FROM stdin;
\.


--
-- Data for Name: work_centre; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.work_centre (work_centre_id, work_centre_code, work_centre_name, work_centre_type, parent_work_centre_id, sap_org_code, region, is_active, created_at, updated_at, updated_by) FROM stdin;
100184	MEH	Mehsana Asset	ASSET	\N	\N	Western	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	\N
100185	AHM	Ahmedabad Asset	ASSET	\N	\N	Western	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	\N
100186	IPS	IPEOT Services	SERVICES	\N	\N	Western	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	\N
\.


--
-- Data for Name: notification; Type: TABLE DATA; Schema: notif; Owner: digi_user
--

COPY notif.notification (notification_id, institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, scheduled_at, sent_at, read_at, retry_count, last_error, created_at, notification_type, due_at, from_label, actioned_at) FROM stdin;
100479	100068	100122	WC_ACTION_DUE	IN_APP	Clarification on heater-treater failure history	Please attach the failure history and operating data for the last 2 years.	PROPOSAL	100396	READ	\N	2026-12-08 17:57:29.471048+00	2026-11-21 19:57:29.471048+00	0	\N	2026-11-21 17:57:29.471048+00	Review	2026-12-10 17:57:29.471048+00	I/C Scale Mgmt. & Composite, Dept-III	\N
100480	100068	100122	REPORT_PUBLISHED	IN_APP	Final report published — feedback requested	The final report (accession IPEOT/ACC/2026/0418) is available in Project History. Please rate the report and share your comments.	PROPOSAL	100384	READ	\N	2026-12-08 17:57:29.471048+00	2026-11-25 12:00:00+00	0	\N	2026-11-25 10:00:00+00	Update	\N	IPEOT PCC	\N
100481	100068	100122	SITE_VISIT	IN_APP	Site visit scheduled, GGS-II flare system	IPEOT team will visit GGS-II. Please arrange a gate pass and the flare system P&IDs.	PROPOSAL	100372	READ	\N	2026-12-08 17:57:29.471048+00	2026-11-19 19:57:29.471048+00	0	\N	2026-11-19 17:57:29.471048+00	Follow-up	2026-12-13 17:57:29.471048+00	Chief Investigator, Dept-II	\N
100476	100068	100122	WC_ACTION_DUE	IN_APP	Modification of scope requested	Please add the latest intelligent pigging / UT thickness data for the trunk lines and confirm the operating pressure and temperature range. Limit the scope to lines with water cut above 60%. The proposal will be reviewed again on resubmission.	PROPOSAL	100197	READ	\N	2026-12-08 17:57:29.471048+00	2026-12-08 18:33:44.015968+00	0	\N	2026-12-08 11:57:29.471048+00	Review	2026-12-11 17:57:29.471048+00	I/C Corrosion Management, Dept-III	\N
100477	100068	100122	WC_ACTION_DUE	IN_APP	Crude samples needed for PPD dose optimisation	Please send 2 × 5 L crude samples from GGS-I with sampling date, temperature and pour point record. Sample IDs will be generated by IPEOT LIMS on receipt.	PROPOSAL	100378	READ	\N	2026-12-08 17:57:29.471048+00	2026-12-08 18:33:44.036722+00	0	\N	2026-12-07 17:57:29.471048+00	Follow-up	2026-12-12 17:57:29.471048+00	Chief Investigator, Dept-II	\N
100475	100068	100122	ASSET_SUBMISSION	IN_APP	New unscheduled proposal: Heat exchanger adequacy check, GGS-III	Manoj Verma, DGM (P), Surface Team, GGS-III, submitted “Heat exchanger adequacy check, GGS-III” (Dept-II · Adequacy check of after coolers / heat exchangers) directly to IPEOT using the unscheduled-submission access you granted. It is now listed on your dashboard. IPEOT will decide its final category after review.	PROPOSAL	100360	READ	\N	2026-12-08 17:57:29.471048+00	2026-12-08 18:33:44.050072+00	0	\N	2026-12-07 10:35:00+00	Asset submission	\N	PRAGATI (system)	\N
100478	100068	100122	AWP_REMINDER	IN_APP	AWP 2027-28 window closes soon — drafts not submitted	Proposals of Mehsana Asset are saved as draft. Please complete and submit before the AWP 2027-28 window closes.	\N	\N	READ	\N	2026-12-08 17:57:29.471048+00	2026-12-08 18:33:44.056762+00	0	\N	2026-12-03 17:57:29.471048+00	Reminder	2026-12-15 12:00:00+00	IPEOT PCC (AWP Cell)	\N
100187	100068	100122	UPDATE	IN_APP	Proposal received by PCC	IPEOT/AWP/26-27/0001 routed to Dept-III.	PROPOSAL	100194	READ	\N	2026-11-27 10:05:24.403439+00	2026-12-08 18:33:44.065437+00	0	\N	2026-11-27 10:05:24.403439+00	Update	\N	IPEOT PCC (AWP Cell)	\N
100188	100068	100122	WC_ACTION_DUE	IN_APP	Review: coupon data required	I/C has requested corrosion coupon data for IPEOT/AWP/26-27/0001. Reply by due date.	PROPOSAL	100194	READ	\N	2026-11-27 10:05:24.403439+00	2026-12-08 18:33:44.073817+00	0	\N	2026-11-27 10:05:24.403439+00	Review	2026-12-02 10:05:24.403439+00	I/C Corrosion Management, Dept-III	\N
100189	100068	100122	ASSET_SUBMISSION	IN_APP	New unscheduled submission	IPEOT/UNS/26-27/0036 submitted by Anita Shah (Chemistry Lab).	PROPOSAL	100198	READ	\N	2026-11-27 10:05:24.403439+00	2026-12-08 18:33:44.086897+00	0	\N	2026-11-27 10:05:24.403439+00	Asset submission	\N	PRAGATI (system)	\N
\.


--
-- Data for Name: notification_action; Type: TABLE DATA; Schema: notif; Owner: digi_user
--

COPY notif.notification_action (action_id, institute_id, notification_id, action_code, response_text, document_id, assigned_to_user_id, extension_till, performed_by, performed_at) FROM stdin;
\.


--
-- Data for Name: notification_template; Type: TABLE DATA; Schema: notif; Owner: digi_user
--

COPY notif.notification_template (template_id, institute_id, event_code, channel, language_code, subject_tpl, body_tpl, is_active) FROM stdin;
\.


--
-- Data for Name: user_preference; Type: TABLE DATA; Schema: notif; Owner: digi_user
--

COPY notif.user_preference (user_id, institute_id, email_enabled, sms_enabled, daily_digest_enabled, digest_time) FROM stdin;
100122	100068	t	f	t	09:00:00
\.


--
-- Data for Name: awp_consolidation; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_consolidation (awp_id, institute_id, cycle_id, version_no, status, prepared_by, approved_by, approved_at, published_by, published_at, pdf_document_id, remarks, created_at) FROM stdin;
\.


--
-- Data for Name: awp_cycle; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_cycle (cycle_id, institute_id, cycle_code, fy_id, title, instructions, status, submission_open_at, submission_close_at, access_token, opened_by, opened_at, closed_at, created_at, created_by, updated_at, updated_by, template_document_id) FROM stdin;
100190	100068	AWP-2027-28	100142	IPEOT AWP 2027-28	Scheduled projects are submitted by the work centre coordinator during the open window.	OPEN	2026-11-01 00:00:00+00	2026-12-15 17:30:00+00	\N	100121	2026-11-01 03:30:00+00	\N	2026-11-27 10:05:24.403439+00	\N	2026-12-09 05:07:50.212921+00	100121	\N
\.


--
-- Data for Name: awp_cycle_window; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_cycle_window (window_id, institute_id, cycle_id, window_type, department_id, work_centre_id, starts_at, ends_at, extension_reason, created_by) FROM stdin;
100191	100068	100190	SUBMISSION	\N	\N	2026-11-01 00:00:00+00	2026-12-15 17:30:00+00	\N	100121
\.


--
-- Data for Name: awp_cycle_work_centre; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_cycle_work_centre (cycle_work_centre_id, institute_id, cycle_id, work_centre_id, coordinator_user_id, link_shared_at, acknowledged_at, nil_return) FROM stdin;
100192	100068	100190	100184	100122	2026-11-01 03:30:00+00	2026-11-03 03:30:00+00	f
\.


--
-- Data for Name: awp_item; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_item (awp_item_id, institute_id, awp_id, proposal_id, version_id, seq_no, department_id, work_centre_id, category_id, project_type_id, ci_user_id, planned_quarter, planned_start, planned_end, approval_remarks, project_id) FROM stdin;
\.


--
-- Data for Name: awp_publication; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_publication (publication_id, institute_id, awp_id, channel, status, published_at, published_by, detail) FROM stdin;
\.


--
-- Data for Name: awp_submission; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_submission (submission_id, institute_id, cycle_id, work_centre_id, cover_details, total_projects, endorsement_confirmed, endorsement_text, endorsed_at, source_document_id, submitted_by, submitted_at, status, created_at, updated_at) FROM stdin;
100193	100068	100190	100184	{"proposedBy": "Mehsana Asset", "coordinatorCpf": "100010", "workCentreType": "Asset", "coordinatorName": "Rakesh Mehta"}	3	f	\N	\N	\N	100122	\N	DRAFT	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00
\.


--
-- Data for Name: proposal; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal (proposal_id, institute_id, proposal_no, acknowledgement_no, cycle_id, category_id, original_category_id, department_id, project_type_id, work_centre_id, installation_id, submitted_by, submitted_role_id, wc_coordinator_user_id, status, current_version_id, workflow_instance_id, referred_mid_year, short_term_marked_by, short_term_marked_at, first_submitted_at, last_submitted_at, decided_at, final_outcome_remarks, created_at, created_by, updated_at, updated_by, submission_id, follow_up_of_proposal_id, validated_at) FROM stdin;
100360	100068	IPEOT/UNS/26-27/0035	IPEOT/ACK/26-27/0035	\N	100178	100178	100134	100295	100184	\N	100346	100107	100122	SUBMITTED	100361	100363	f	\N	\N	2026-12-07 10:35:00+00	2026-12-07 10:35:00+00	\N	\N	2026-12-07 10:35:00+00	100346	2026-12-08 17:57:29.471048+00	\N	\N	\N	\N
100366	100068	IPEOT/UNS/26-27/0034	IPEOT/ACK/26-27/0034	\N	100179	100178	100135	100310	100184	\N	100347	100107	100122	APPROVED	100367	100369	f	\N	2026-11-21 17:57:29.471048+00	2026-11-20 17:57:29.471048+00	2026-11-20 17:57:29.471048+00	\N	\N	2026-11-20 17:57:29.471048+00	100347	2026-12-08 17:57:29.471048+00	\N	\N	\N	\N
100372	100068	IPEOT/UNS/26-27/0022	IPEOT/ACK/26-27/0022	\N	100178	100178	100134	100296	100184	\N	100122	100105	100122	APPROVED	100373	100375	f	\N	\N	2026-09-04 17:57:29.471048+00	2026-09-04 17:57:29.471048+00	\N	\N	2026-09-04 17:57:29.471048+00	100122	2026-12-08 17:57:29.471048+00	\N	\N	\N	\N
100378	100068	IPEOT/AWP/26-27/0044	IPEOT/ACK/26-27/0044	\N	100177	100177	100134	100302	100184	\N	100122	100105	100122	APPROVED	100379	100381	f	\N	\N	2026-04-12 17:57:29.471048+00	2026-04-12 17:57:29.471048+00	\N	\N	2026-04-12 17:57:29.471048+00	100122	2026-12-08 17:57:29.471048+00	\N	\N	\N	\N
100384	100068	IPEOT/AWP/26-27/0058	IPEOT/ACK/26-27/0058	\N	100177	100177	100135	100181	100184	\N	100122	100105	100122	APPROVED	100385	100387	f	\N	\N	2025-11-08 04:30:00+00	2025-11-08 04:30:00+00	\N	\N	2025-11-08 04:30:00+00	100122	2026-12-08 17:57:29.471048+00	\N	\N	\N	\N
100390	100068	IPEOT/UNS/26-27/0017	IPEOT/ACK/26-27/0017	\N	100179	100178	100136	100318	100184	\N	100122	100105	100122	APPROVED	100391	100393	f	\N	2026-07-21 05:30:00+00	2026-07-20 05:30:00+00	2026-07-20 05:30:00+00	\N	\N	2026-07-20 05:30:00+00	100122	2026-12-08 17:57:29.471048+00	\N	\N	\N	\N
100396	100068	IPEOT/UNS/26-27/0009	IPEOT/ACK/26-27/0009	\N	100178	100178	100135	100310	100184	\N	100123	100107	100122	RETURNED	100397	100399	f	\N	\N	2026-10-29 17:57:29.471048+00	2026-10-29 17:57:29.471048+00	\N	\N	2026-10-29 17:57:29.471048+00	100123	2026-12-08 17:57:29.471048+00	\N	\N	\N	\N
100402	100068	IPEOT/UNS/26-27/0004	IPEOT/ACK/26-27/0004	\N	100178	100178	100133	100290	100184	\N	100122	100105	100122	REJECTED	100403	\N	f	\N	\N	2026-06-11 17:57:29.471048+00	2026-06-11 17:57:29.471048+00	2026-07-01 17:57:29.471048+00	Covered by an ongoing institute-level study; not taken up separately.	2026-06-11 17:57:29.471048+00	100122	2026-12-08 17:57:29.471048+00	\N	\N	\N	\N
100198	100068	IPEOT/UNS/26-27/0036	IPEOT/ACK/26-27/0004	\N	100178	100178	100135	100180	100184	\N	100123	100107	100122	SUBMITTED	100247	100261	f	\N	\N	2026-12-08 06:10:00+00	2026-12-08 06:10:00+00	\N	\N	2026-11-27 10:05:24.403439+00	100123	2026-11-27 10:05:24.403439+00	\N	\N	\N	\N
100194	100068	IPEOT/AWP/26-27/0001	IPEOT/ACK/26-27/0003	100190	100177	100177	100135	100181	100184	\N	100122	100105	100122	SUBMITTED	100243	100258	f	\N	\N	2026-11-26 10:05:24.403439+00	2026-11-26 10:05:24.403439+00	\N	\N	2026-11-27 10:05:24.403439+00	100122	2026-11-27 10:05:24.403439+00	\N	100193	\N	\N
100195	100068	IPEOT/AWP/26-27/0002	IPEOT/ACK/26-27/0002	100190	100177	100177	100135	100181	100184	\N	100122	100105	100122	SUBMITTED	100244	100259	f	\N	\N	2026-11-25 10:05:24.403439+00	2026-11-25 10:05:24.403439+00	\N	\N	2026-11-27 10:05:24.403439+00	100122	2026-11-27 10:05:24.403439+00	\N	100193	\N	\N
100196	100068	IPEOT/AWP/26-27/0003	\N	100190	100177	100177	100135	100181	100184	\N	100122	100105	100122	DRAFT	100245	\N	f	\N	\N	\N	\N	\N	\N	2026-11-27 10:05:24.403439+00	100122	2026-11-27 10:05:24.403439+00	\N	100193	\N	\N
100197	100068	IPEOT/AWP/26-27/0004	IPEOT/ACK/26-27/0001	100190	100177	100177	100135	100181	100184	\N	100122	100105	100122	RETURNED	100246	100260	f	\N	\N	2026-11-23 10:05:24.403439+00	2026-11-23 10:05:24.403439+00	\N	\N	2026-11-27 10:05:24.403439+00	100122	2026-11-27 10:05:24.403439+00	\N	100193	\N	\N
\.


--
-- Data for Name: proposal_clarification; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_clarification (clarification_id, institute_id, proposal_id, version_id, raised_by, raised_to, raised_at, question, due_at, responded_at, response, status, request_type, from_role_id, assigned_to_user_id, extension_requested_till, extension_status, actioned_at) FROM stdin;
100199	100068	100194	100243	100121	100122	2026-11-27 10:05:24.403439+00	Please attach latest corrosion coupon data for the last 6 months and confirm sample availability.	2026-12-02 10:05:24.403439+00	\N	\N	OPEN	DATA	100109	\N	\N	\N	\N
100472	100068	100197	100246	100121	100122	2026-12-08 11:57:29.471048+00	Please add the latest intelligent pigging / UT thickness data for the trunk lines and confirm the operating pressure and temperature range. Limit the scope to lines with water cut above 60%. The proposal will be reviewed again on resubmission.	2026-12-11 17:57:29.471048+00	\N	\N	OPEN	MODIFY_SCOPE	\N	\N	\N	\N	\N
100473	100068	100378	100379	100121	100122	2026-12-07 17:57:29.471048+00	Please send 2 × 5 L crude samples from GGS-I with sampling date, temperature and pour point record. Sample IDs will be generated by IPEOT LIMS on receipt.	2026-12-12 17:57:29.471048+00	\N	\N	OPEN	SAMPLE	\N	\N	\N	\N	\N
100474	100068	100396	100397	100121	100122	2026-11-21 17:57:29.471048+00	Please attach the failure history and operating data for the last 2 years.	2026-12-10 17:57:29.471048+00	\N	\N	OPEN	DATA	\N	\N	\N	\N	\N
\.


--
-- Data for Name: proposal_equipment; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_equipment (equipment_row_id, institute_id, version_id, equipment_name, make, model, tag_no, details) FROM stdin;
\.


--
-- Data for Name: proposal_officer; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_officer (proposal_officer_id, institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no) FROM stdin;
100200	100068	100194	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9999900010
100201	100068	100195	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9999900010
100202	100068	100196	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9999900010
100203	100068	100197	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9999900010
100362	100068	100360	100346	100015	PROJECT_COORDINATOR	t	Manoj Verma	DGM (P)	9825000015
100368	100068	100366	100347	100016	PROJECT_COORDINATOR	t	Pradeep Joshi	DGM (P)	9825000016
100374	100068	100372	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9825000010
100380	100068	100378	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9825000010
100386	100068	100384	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9825000010
100392	100068	100390	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9825000010
100398	100068	100396	100123	100011	PROJECT_COORDINATOR	t	Anita Shah	CE (Chem)	9825000011
100404	100068	100402	100122	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9825000010
\.


--
-- Data for Name: proposal_schedule; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_schedule (schedule_id, institute_id, proposal_id, revision_no, classification_value_id, fy_id, planned_quarter, planned_start, planned_end, duration_days, priority_no, is_current, revision_reason, set_by, set_at) FROM stdin;
\.


--
-- Data for Name: proposal_section; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_section (ps_id, institute_id, proposal_id, version_id, section_id, data, metadata, user_id, created_at, updated_at) FROM stdin;
100204	100068	100194	100243	100165	{"contents": [{"id": 100143, "name": "title", "type": "text", "label": "Project title", "value": "Corrosivity assessment of GGS-II trunk lines", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100205	100068	100195	100244	100165	{"contents": [{"id": 100143, "name": "title", "type": "text", "label": "Project title", "value": "Scale mitigation study — produced water reinjection, CTF", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100206	100068	100196	100245	100165	{"contents": [{"id": 100143, "name": "title", "type": "text", "label": "Project title", "value": "Heat exchanger adequacy check, GGS-III", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100207	100068	100197	100246	100165	{"contents": [{"id": 100143, "name": "title", "type": "text", "label": "Project title", "value": "Inhibitor performance evaluation, MEH wells", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100208	100068	100198	100247	100165	{"contents": [{"id": 100143, "name": "title", "type": "text", "label": "Project title", "value": "Scaling in produced water re-injection line, CTF", "required": true}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100209	100068	100194	100243	100164	{"contents": [{"id": 100144, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Field challenges observed during FY 2025-26 operations.", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100210	100068	100195	100244	100164	{"contents": [{"id": 100144, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Field challenges observed during FY 2025-26 operations.", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100211	100068	100196	100245	100164	{"contents": [{"id": 100144, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Field challenges observed during FY 2025-26 operations.", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100212	100068	100197	100246	100164	{"contents": [{"id": 100144, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Field challenges observed during FY 2025-26 operations.", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100213	100068	100198	100247	100164	{"contents": [{"id": 100144, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Severe scaling observed in reinjection header.", "required": true}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100214	100068	100194	100243	100163	{"contents": [{"id": 100145, "name": "installationText", "type": "text", "label": "Installation", "value": "GGS-III / CTF", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100215	100068	100195	100244	100163	{"contents": [{"id": 100145, "name": "installationText", "type": "text", "label": "Installation", "value": "GGS-III / CTF", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100216	100068	100196	100245	100163	{"contents": [{"id": 100145, "name": "installationText", "type": "text", "label": "Installation", "value": "GGS-III / CTF", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100217	100068	100197	100246	100163	{"contents": [{"id": 100145, "name": "installationText", "type": "text", "label": "Installation", "value": "GGS-III / CTF", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100218	100068	100198	100247	100163	{"contents": [{"id": 100145, "name": "installationText", "type": "text", "label": "Installation", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100219	100068	100194	100243	100168	{"contents": [{"id": 100146, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Study scope covering sampling, lab analysis and recommendations.", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100220	100068	100195	100244	100168	{"contents": [{"id": 100146, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Study scope covering sampling, lab analysis and recommendations.", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100221	100068	100196	100245	100168	{"contents": [{"id": 100146, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Study scope covering sampling, lab analysis and recommendations.", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100222	100068	100197	100246	100168	{"contents": [{"id": 100146, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Study scope covering sampling, lab analysis and recommendations.", "required": true}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100223	100068	100198	100247	100168	{"contents": [{"id": 100146, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Diagnose scale composition and recommend mitigation.", "required": true}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100224	100068	100194	100243	100167	{"contents": [{"id": 100147, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "value": "Technical report with actionable recommendations.", "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100225	100068	100195	100244	100167	{"contents": [{"id": 100147, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "value": "Technical report with actionable recommendations.", "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100226	100068	100196	100245	100167	{"contents": [{"id": 100147, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "value": "Technical report with actionable recommendations.", "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100227	100068	100197	100246	100167	{"contents": [{"id": 100147, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "value": "Technical report with actionable recommendations.", "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100228	100068	100198	100247	100167	{"contents": [{"id": 100147, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "required": false}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100229	100068	100194	100243	100166	{"contents": [{"id": 100148, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Reduced unplanned shutdowns and optimised chemical consumption.", "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100230	100068	100195	100244	100166	{"contents": [{"id": 100148, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Reduced unplanned shutdowns and optimised chemical consumption.", "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100231	100068	100196	100245	100166	{"contents": [{"id": 100148, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Reduced unplanned shutdowns and optimised chemical consumption.", "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100232	100068	100197	100246	100166	{"contents": [{"id": 100148, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Reduced unplanned shutdowns and optimised chemical consumption.", "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100233	100068	100198	100247	100166	{"contents": [{"id": 100148, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Restore injection capacity.", "required": false}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100234	100068	100198	100247	100172	{"contents": [{"id": 100149, "name": "urgencyJustification", "type": "richtext", "label": "Urgency justification", "value": "Cannot wait for next AWP — production impact within weeks.", "required": true}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100235	100068	100198	100247	100171	{"contents": [{"id": 100150, "name": "requiredByDate", "type": "date", "label": "Required by", "value": "2026-12-27", "required": false}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100236	100068	100198	100247	100170	{"contents": [{"id": 100151, "name": "samplesToSend", "type": "boolean", "label": "Samples to send", "value": true, "required": false}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100237	100068	100198	100247	100169	{"contents": [{"id": 100152, "name": "sampleDescription", "type": "text", "label": "Sample description", "value": "Yes — 2 tubing pieces", "required": false}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100238	100068	100194	100243	100173	{"contents": [{"id": 100153, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100239	100068	100195	100244	100173	{"contents": [{"id": 100153, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100240	100068	100196	100245	100173	{"contents": [{"id": 100153, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100241	100068	100197	100246	100173	{"contents": [{"id": 100153, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	100122	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
100242	100068	100198	100247	100173	{"contents": [{"id": 100153, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	100123	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
\.


--
-- Data for Name: proposal_section_snapshot; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_section_snapshot (snapshot_id, institute_id, proposal_id, version_id, source_ps_id, section_id, version_no, data, metadata, user_id, snapped_at) FROM stdin;
\.


--
-- Data for Name: proposal_submission; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_submission (submission_event_id, institute_id, proposal_id, version_id, submitted_at, submitted_by, evaluation_deadline, evaluation_completed_at, voting_status, final_status, created_at, updated_at) FROM stdin;
100365	100068	100360	100361	2026-12-07 10:35:00+00	100346	\N	\N	\N	SUBMITTED	2026-12-08 17:57:29.471048+00	2026-12-08 17:57:29.471048+00
100371	100068	100366	100367	2026-11-20 17:57:29.471048+00	100347	\N	\N	\N	SUBMITTED	2026-12-08 17:57:29.471048+00	2026-12-08 17:57:29.471048+00
100377	100068	100372	100373	2026-09-04 17:57:29.471048+00	100122	\N	\N	\N	SUBMITTED	2026-12-08 17:57:29.471048+00	2026-12-08 17:57:29.471048+00
100383	100068	100378	100379	2026-04-12 17:57:29.471048+00	100122	\N	\N	\N	SUBMITTED	2026-12-08 17:57:29.471048+00	2026-12-08 17:57:29.471048+00
100389	100068	100384	100385	2025-11-08 04:30:00+00	100122	\N	\N	\N	SUBMITTED	2026-12-08 17:57:29.471048+00	2026-12-08 17:57:29.471048+00
100395	100068	100390	100391	2026-07-20 05:30:00+00	100122	\N	\N	\N	SUBMITTED	2026-12-08 17:57:29.471048+00	2026-12-08 17:57:29.471048+00
100401	100068	100396	100397	2026-10-29 17:57:29.471048+00	100123	\N	\N	\N	SUBMITTED	2026-12-08 17:57:29.471048+00	2026-12-08 17:57:29.471048+00
100405	100068	100402	100403	2026-06-11 17:57:29.471048+00	100122	\N	\N	\N	SUBMITTED	2026-12-08 17:57:29.471048+00	2026-12-08 17:57:29.471048+00
\.


--
-- Data for Name: proposal_team_member; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_team_member (team_member_id, institute_id, proposal_id, user_id, team_role, allotted_by, allotted_at, workload_at_allotment, released_at, is_active) FROM stdin;
\.


--
-- Data for Name: proposal_version; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_version (version_id, institute_id, proposal_id, version_no, title, problem_statement, scope_of_work, expected_deliverables, custom_data, change_reason, is_submitted, submitted_at, created_at, created_by, search_vector, background_reasons, envisaged_benefit, urgency_justification, required_by_date, samples_to_send, sample_description, installation_text, source_document_id, source_slide_no) FROM stdin;
100243	100068	100194	1	Corrosivity assessment of GGS-II trunk lines	\N	Study scope covering sampling, lab analysis and recommendations.	Technical report with actionable recommendations.	{}	\N	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	100122	\N	Field challenges observed during FY 2025-26 operations.	Reduced unplanned shutdowns and optimised chemical consumption.	\N	\N	\N	\N	GGS-III / CTF	\N	\N
100244	100068	100195	1	Scale mitigation study — produced water reinjection, CTF	\N	Study scope covering sampling, lab analysis and recommendations.	Technical report with actionable recommendations.	{}	\N	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	100122	\N	Field challenges observed during FY 2025-26 operations.	Reduced unplanned shutdowns and optimised chemical consumption.	\N	\N	\N	\N	GGS-III / CTF	\N	\N
100245	100068	100196	1	Heat exchanger adequacy check, GGS-III	\N	Study scope covering sampling, lab analysis and recommendations.	Technical report with actionable recommendations.	{}	\N	f	\N	2026-11-27 10:05:24.403439+00	100122	\N	Field challenges observed during FY 2025-26 operations.	Reduced unplanned shutdowns and optimised chemical consumption.	\N	\N	\N	\N	GGS-III / CTF	\N	\N
100246	100068	100197	1	Inhibitor performance evaluation, MEH wells	\N	Study scope covering sampling, lab analysis and recommendations.	Technical report with actionable recommendations.	{}	\N	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	100122	\N	Field challenges observed during FY 2025-26 operations.	Reduced unplanned shutdowns and optimised chemical consumption.	\N	\N	\N	\N	GGS-III / CTF	\N	\N
100247	100068	100198	1	Scaling in produced water re-injection line, CTF	\N	Diagnose scale composition and recommend mitigation.	\N	{}	\N	t	2026-11-27 08:05:24.403439+00	2026-11-27 10:05:24.403439+00	100123	\N	Severe scaling observed in reinjection header.	Restore injection capacity.	Cannot wait for next AWP — production impact within weeks.	2026-12-27	t	Yes — 2 tubing pieces	\N	\N	\N
100361	100068	100360	1	Heat exchanger adequacy check, GGS-III	\N	Adequacy check of 3 after coolers and 2 shell-and-tube exchangers against present and forecast throughput; recommendations for revamp.	\N	{}	\N	t	2026-12-07 10:35:00+00	2026-12-07 10:35:00+00	100346	\N	Outlet temperature of after coolers at GGS-III rising above design in summer; compressor trips on high discharge temperature.	Avoid compressor trips and gas flaring during peak season.	Peak summer load expected from April; revamp needs to be planned before that.	\N	\N	\N	GGS-III · after coolers AC-1 to AC-3	\N	\N
100367	100068	100366	1	Recurring tubing pitting in gas-lift wells, GGS-IV	\N	Failure analysis of 2 tubing samples, water and gas analysis, root cause and immediate mitigation.	\N	{}	\N	t	2026-11-20 17:57:29.471048+00	2026-11-20 17:57:29.471048+00	100347	\N	Four tubing failures in 3 months in gas-lift wells; pitting near injection depth; production loss.	Avoid further tubing failures and workover cost.	Failures are recurring and affect production now; corrective action is needed before the next workover campaign.	\N	\N	\N	GGS-IV · 2⅞" N-80 tubing	\N	\N
100373	100068	100372	1	Flare system adequacy check, GGS-II	\N	Flare network hydraulics, radiation and dispersion checks; recommendations for knock-out drum and tip.	\N	{}	\N	t	2026-09-04 17:57:29.471048+00	2026-09-04 17:57:29.471048+00	100122	\N	Additional wells hooked up to GGS-II; flare header back-pressure during upsets not verified.	Safe relief capacity for the expanded station.	Station expansion commissioned this quarter.	\N	\N	\N	GGS-II · flare header and KOD	\N	\N
100379	100068	100378	1	Crude characterisation and PPD dose	\N	Crude characterisation of GGS-I and GGS-II streams, PPD screening and dose optimisation.	\N	{}	\N	t	2026-04-12 17:57:29.471048+00	2026-04-12 17:57:29.471048+00	100122	\N	Gelling in trunk lines during winter; pour point depressant dose not optimised for blended crude.	Lower chemical cost and fewer line blockages in winter.	\N	\N	\N	\N	GGS-I and GGS-II crude streams	\N	\N
100385	100068	100384	1	Corrosion inhibitor efficiency, MOL trunk line	\N	Inhibitor efficiency tests on field fluids, corrosivity modelling of 4 segments, dosage optimisation; deliverable — report with dosage and monitoring plan.	\N	{}	\N	t	2025-11-08 04:30:00+00	2025-11-08 04:30:00+00	100122	\N	Repeated internal corrosion on MOL segments despite continuous inhibitor dosing; inhibitor performance at current water cut not verified.	Reduced leak frequency and optimised chemical cost.	\N	\N	\N	\N	MOL, CTF Mehsana · 12" CS line, 18 km	\N	\N
100391	100068	100390	1	ESP cable failure, Santhal field	\N	Failure analysis of cable samples and review of installation practice.	\N	{}	\N	t	2026-07-20 05:30:00+00	2026-07-20 05:30:00+00	100122	\N	Three ESP cable failures in Santhal wells within 60 days of installation.	Longer ESP run life.	Production loss from repeated ESP pulls.	\N	\N	\N	Santhal GGS · ESP wells	\N	\N
100397	100068	100396	1	Heater-treater tube leak	\N	Failure analysis of the leaked tube section and operating data review.	\N	{}	\N	t	2026-10-29 17:57:29.471048+00	2026-10-29 17:57:29.471048+00	100123	\N	Fire tube of heater-treater HT-2 at CTF leaked twice this year.	Avoid unplanned shutdown of the treater.	Second leak in six months.	\N	\N	\N	CTF · heater-treater HT-2	\N	\N
100403	100068	100402	1	Workover brine compatibility	\N	Brine compatibility tests with formation water and core.	\N	{}	\N	t	2026-06-11 17:57:29.471048+00	2026-06-11 17:57:29.471048+00	100122	\N	Formation damage suspected after workover with field brine.	Lower skin after workover.	\N	\N	\N	\N	North Kadi wells	\N	\N
\.


--
-- Data for Name: submission_import_row; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.submission_import_row (import_row_id, institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status, department_id, project_type_id, proposal_id, created_at) FROM stdin;
\.


--
-- Data for Name: tac_agenda_item; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.tac_agenda_item (agenda_item_id, institute_id, meeting_id, proposal_id, version_id, seq_no, presenter_user_id, notes) FROM stdin;
\.


--
-- Data for Name: tac_decision; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.tac_decision (decision_id, institute_id, agenda_item_id, decision, remarks, approved_quarter, workflow_task_id, recorded_by, recorded_at) FROM stdin;
\.


--
-- Data for Name: tac_meeting; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.tac_meeting (meeting_id, institute_id, committee_id, cycle_id, meeting_no, meeting_date, venue, status, minutes_document_id, created_at, created_by, updated_at, updated_by) FROM stdin;
\.


--
-- Data for Name: tac_meeting_attendee; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.tac_meeting_attendee (meeting_id, institute_id, user_id, member_role, attended) FROM stdin;
\.


--
-- Data for Name: project; Type: TABLE DATA; Schema: proj; Owner: digi_user
--

COPY proj.project (project_id, institute_id, work_centre_id, department_id, category_id, project_type_id, accession_no, title, completed_on, status, proposal_id, wbs_element, chief_investigator_user_id, chief_investigator_name, ci_section, installation_text, stage_label, planned_start, planned_end, report_due_on, extension_note, created_at) FROM stdin;
100435	100068	100184	100136	100179	100318	IPEOT/ACC/2026/0371	ESP cable failure, Santhal field	2026-09-12	COMPLETED	100390	I.IPEOT.26.0017	\N	Dr. V. Shetty	Artificial Lift	Santhal GGS	Report published	2026-07-25	2026-09-10	2026-09-10	\N	2026-12-08 17:57:29.471048+00
100440	100068	100184	100134	100178	100303	IPEOT/ACC/2026/0302	Gas compositional analysis up to C12	2026-06-30	COMPLETED	\N	I.IPEOT.26.0302	\N	Dr. M. Pillai	Process Lab	GGS-III	Report published	2026-05-10	2026-06-30	2026-06-30	\N	2026-12-08 17:57:29.471048+00
100248	100068	100184	100135	100177	100181	IPEOT/ACC/2025/0177	Corrosivity assessment, GGS-II trunk lines	2025-12-18	COMPLETED	\N	I.IPEOT.25.0177	\N	Dr. A. Rao	Corrosion Management	GGS-II	Report published	2025-05-01	2025-12-15	2025-12-15	\N	2026-12-08 17:54:29.639181+00
100448	100068	100184	100133	100177	100287	IPEOT/ACC/2025/0140	Sand control for unconsolidated producers	2025-10-02	COMPLETED	\N	I.IPEOT.25.0140	\N	Dr. K. Bose	Production	Becharaji field	Report published	2025-04-15	2025-09-30	2025-09-30	\N	2026-12-08 17:57:29.471048+00
100452	100068	100184	100134	100178	100304	IPEOT/ACC/2025/0098	HAZOP study, GGS-I revamp	2025-07-21	COMPLETED	\N	I.IPEOT.25.0098	\N	Dr. N. Gupta	RRE	GGS-I	Report published	2025-06-01	2025-07-20	2025-07-20	\N	2026-12-08 17:57:29.471048+00
100457	100068	100184	100135	100178	100310	IPEOT/ACC/2024/0218	CO₂ pitting of N-80 tubing in gas-lift wells	2024-11-14	COMPLETED	\N	I.IPEOT.24.0218	\N	Dr. S. Nair	Scale Mgmt. & Composite	Kalol field	Report published	2024-09-15	2024-11-10	2024-11-10	\N	2026-12-08 17:57:29.471048+00
100462	100068	100184	100136	100177	100323	IPEOT/ACC/2024/0162	Artificial lift mode selection, marginal wells	2024-08-27	COMPLETED	\N	I.IPEOT.24.0162	\N	Dr. V. Shetty	Artificial Lift	North Kadi	Report published	2024-04-15	2024-08-25	2024-08-25	\N	2026-12-08 17:57:29.471048+00
100249	100068	100184	100135	100177	100181	IPEOT/ACC/2024/0091	Inhibitor screening for MEH producers	2024-11-03	COMPLETED	\N	\N	\N	Dr. A. Rao	Corrosion Management	MEH producers	\N	\N	\N	\N	\N	2026-12-08 17:54:29.639181+00
100250	100068	100184	100135	100177	100181	IPEOT/ACC/2023/0210	Scale tendency study — CTF injection water	2023-06-20	COMPLETED	\N	\N	\N	Dr. S. Nair	Scale Mgmt. & Composite	CTF injection water	\N	\N	\N	\N	\N	2026-12-08 17:54:29.639181+00
100406	100068	100184	100135	100179	100310	\N	Recurring tubing pitting in gas-lift wells, GGS-IV	\N	ONGOING	100366	I.IPEOT.26.0034	\N	Dr. S. Nair	Scale Mgmt. & Composite	GGS-IV · 2⅞" N-80 tubing	Execution · samples received	2026-11-21	2026-12-18	2026-12-18	\N	2026-12-08 17:57:29.471048+00
100412	100068	100184	100134	100178	100296	\N	Flare system adequacy check, GGS-II	\N	ONGOING	100372	I.IPEOT.26.0022	\N	Dr. R. Menon	Process	GGS-II · flare header and KOD	Execution · 60%	2026-09-19	2027-01-17	2027-01-17	\N	2026-12-08 17:57:29.471048+00
100418	100068	100184	100134	100177	100302	\N	Crude characterisation and PPD dose	\N	ONGOING	100378	I.IPEOT.26.0044	\N	Dr. P. Kulkarni	Process Lab	GGS-I and GGS-II crude streams	Data requested from WC	2026-08-10	2027-02-06	2027-02-06	\N	2026-12-08 17:57:29.471048+00
100424	100068	100184	100135	100177	100181	IPEOT/ACC/2026/0418	Corrosion inhibitor efficiency, MOL trunk line	2026-11-25	COMPLETED	100384	I.IPEOT.26.0058	\N	Dr. A. Rao	Corrosion Management	MOL, CTF Mehsana	Report published · feedback due	2026-04-01	2026-11-30	2026-11-30	\N	2026-12-08 17:57:29.471048+00
\.


--
-- Data for Name: project_feedback; Type: TABLE DATA; Schema: proj; Owner: digi_user
--

COPY proj.project_feedback (feedback_id, project_id, rating, comments, given_by, given_at, usefulness, timeliness, clarity, responsiveness, implementation_status) FROM stdin;
100251	100248	4.5	Useful recommendations implemented.	100122	2026-11-27 10:05:24.403439+00	\N	\N	\N	\N	\N
100439	100435	4.0	Recommendations adopted in the next ESP campaign.	100122	2026-11-08 17:57:29.471048+00	4	4	4	4	Yes — fully
100444	100440	5.0	Data used directly in the DPD design basis.	100122	2026-11-08 17:57:29.471048+00	5	5	5	5	Yes — fully
100456	100452	5.0	Thorough study.	100122	2026-11-08 17:57:29.471048+00	5	5	5	5	Yes — fully
100461	100457	4.0	Adopted for Kalol wells.	100122	2026-11-08 17:57:29.471048+00	4	4	4	4	Yes — fully
\.


--
-- Data for Name: project_milestone; Type: TABLE DATA; Schema: proj; Owner: digi_user
--

COPY proj.project_milestone (milestone_id, project_id, seq, milestone_name, planned_start, planned_end, actual_start, actual_end, remarks) FROM stdin;
100407	100406	1	Sample receipt (LIMS)	2026-11-21	2026-11-23	2026-11-21	2026-11-24	\N
100408	100406	2	Visual, SEM-EDS & metallography	2026-11-23	2026-11-30	2026-11-24	2026-11-30	\N
100409	100406	3	Water & gas analysis	2026-11-25	2026-11-30	2026-11-26	2026-12-01	\N
100410	100406	4	Root cause & mitigation	2026-11-30	2026-12-11	2026-12-01	\N	\N
100411	100406	5	Report approval (I/C → HOD)	2026-12-11	2026-12-18	\N	\N	\N
100413	100412	1	Kick-off & data collection	2026-09-19	2026-10-09	2026-09-19	2026-10-11	\N
100414	100412	2	Site visit	2026-10-11	2026-10-19	2026-10-14	2026-10-19	\N
100415	100412	3	Network hydraulics & radiation	2026-10-19	2026-11-28	2026-10-21	\N	\N
100416	100412	4	Draft report	2026-12-03	2026-12-28	\N	\N	\N
100417	100412	5	Report approval (I/C → HOD → HOI)	2026-12-28	2027-01-17	\N	\N	\N
100419	100418	1	Kick-off & data collection	2026-08-10	2026-09-09	2026-08-12	2026-09-14	\N
100420	100418	2	Sample collection	2026-09-09	2026-12-04	2026-09-19	\N	\N
100421	100418	3	Laboratory testing	2026-11-08	2027-01-07	\N	\N	\N
100422	100418	4	Draft report	2027-01-07	2027-01-27	\N	\N	\N
100423	100418	5	Report approval (I/C → HOD → HOI)	2027-01-27	2027-02-06	\N	\N	\N
100425	100424	1	Kick-off & data collection	2026-04-01	2026-05-15	2026-04-01	2026-05-24	\N
100426	100424	2	Site visit & sample collection	2026-05-01	2026-05-31	2026-05-06	2026-06-05	\N
100427	100424	3	Laboratory testing	2026-06-01	2026-08-31	2026-06-06	2026-09-06	\N
100428	100424	4	Analysis & modelling	2026-08-01	2026-09-15	2026-09-01	2026-10-10	\N
100429	100424	5	Draft report	2026-09-15	2026-10-15	2026-10-06	2026-10-31	\N
100430	100424	6	Report approval (I/C → HOD → HOI)	2026-10-15	2026-11-15	2026-11-01	2026-11-24	\N
100431	100424	7	Publication & closure	2026-11-15	2026-11-30	2026-11-24	2026-11-25	\N
\.


--
-- Data for Name: report_publication; Type: TABLE DATA; Schema: proj; Owner: digi_user
--

COPY proj.report_publication (report_id, project_id, document_id, published_at, title, accession_no, approval_path, is_signed, key_recommendations) FROM stdin;
100434	100424	100432	2026-11-25 09:30:00+00	Final technical report	IPEOT/ACC/2026/0418	Approved I/C → HOD → HOI · digitally signed	t	1. Replace current inhibitor on 3 lines with the qualified alternative; 2. Raise dosage on high water-cut segments; 3. Quarterly coupon and ER probe monitoring.
100438	100435	100436	2026-09-12 06:30:00+00	Final technical report	IPEOT/ACC/2026/0371	Approved I/C → HOD → HOI · digitally signed	t	1. Use lead-sheathed cable in high-H₂S wells; 2. Revise banding practice; 3. Insulation resistance check before each run.
100443	100440	100441	2026-06-30 06:30:00+00	Final technical report	IPEOT/ACC/2026/0302	Approved I/C → HOD → HOI · digitally signed	t	Composition and dew point data for the GGS-III export gas; use updated data in the DPD design.
100447	100248	100445	2025-12-18 06:30:00+00	Final technical report	IPEOT/ACC/2025/0177	Approved I/C → HOD → HOI · digitally signed	t	Line-wise risk ranking with inhibitor dosage per segment; replace two 8" segments within 2 years.
100451	100448	100449	2025-10-02 06:30:00+00	Final technical report	IPEOT/ACC/2025/0140	Approved I/C → HOD → HOI · digitally signed	t	Resin consolidation for 6 wells; gravel pack for 2 high-rate producers.
100455	100452	100453	2025-07-21 06:30:00+00	Final technical report	IPEOT/ACC/2025/0098	Approved I/C → HOD → HOI · digitally signed	t	42 recommendations; 6 high-priority items before commissioning.
100460	100457	100458	2024-11-14 06:30:00+00	Final technical report	IPEOT/ACC/2024/0218	Approved I/C → HOD → HOI · digitally signed	t	Switch to 13Cr tubing in high-CO₂ wells; batch inhibition for the rest.
100465	100462	100463	2024-08-27 06:30:00+00	Final technical report	IPEOT/ACC/2024/0162	Approved I/C → HOD → HOI · digitally signed	t	SRP for 18 wells, PCP for 5 viscous wells, intermittent gas lift for the rest.
100468	100249	100466	2024-11-03 00:00:00+00	Final technical report	IPEOT/ACC/2024/0091	Approved I/C → HOD → HOI · digitally signed	t	\N
100471	100250	100469	2023-06-20 00:00:00+00	Final technical report	IPEOT/ACC/2023/0210	Approved I/C → HOD → HOI · digitally signed	t	\N
\.


--
-- Data for Name: export_log; Type: TABLE DATA; Schema: rpt; Owner: digi_user
--

COPY rpt.export_log (export_id, institute_id, user_id, report_code, filters, export_format, requested_at) FROM stdin;
\.


--
-- Data for Name: approval_matrix; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.approval_matrix (matrix_id, institute_id, category_id, department_id, project_type_id, condition_json, workflow_id, match_priority, effective_from, effective_to, is_active, created_at, created_by, updated_at, updated_by) FROM stdin;
100252	100068	100179	\N	\N	{}	100255	100	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
100253	100068	100178	\N	\N	{}	100255	100	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
100254	100068	100177	\N	\N	{}	100256	100	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
\.


--
-- Data for Name: workflow_definition; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_definition (workflow_id, institute_id, workflow_code, workflow_name, entity_type, version_no, status, effective_from, effective_to, created_at, created_by, updated_at, updated_by) FROM stdin;
100255	100068	AWP_UNSCHEDULED	Unscheduled proposal approval	PROPOSAL	1	ACTIVE	2026-11-27	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
100256	100068	AWP_SCHEDULED	Scheduled AWP proposal approval	PROPOSAL	1	ACTIVE	2026-11-27	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
100257	100068	WC_HANDOVER	Coordinator handover	HANDOVER	1	ACTIVE	2026-11-27	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
\.


--
-- Data for Name: workflow_event_log; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_event_log (event_id, institute_id, instance_id, from_stage_id, to_stage_id, action_code, performed_by, performed_at, remarks, entity_version_id) FROM stdin;
100364	100068	100363	\N	100262	SUBMIT	100346	2026-12-07 10:35:00+00	Submitted to IPEOT PCC	\N
100370	100068	100369	\N	100266	SUBMIT	100347	2026-11-20 17:57:29.471048+00	Submitted to IPEOT PCC	\N
100376	100068	100375	\N	100266	SUBMIT	100122	2026-09-04 17:57:29.471048+00	Submitted to IPEOT PCC	\N
100382	100068	100381	\N	100272	SUBMIT	100122	2026-04-12 17:57:29.471048+00	Submitted to IPEOT PCC	\N
100388	100068	100387	\N	100272	SUBMIT	100122	2025-11-08 04:30:00+00	Submitted to IPEOT PCC	\N
100394	100068	100393	\N	100266	SUBMIT	100122	2026-07-20 05:30:00+00	Submitted to IPEOT PCC	\N
100400	100068	100399	\N	100263	SUBMIT	100123	2026-10-29 17:57:29.471048+00	Submitted to IPEOT PCC	\N
\.


--
-- Data for Name: workflow_instance; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_instance (instance_id, institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, outcome, started_by, started_at, completed_at) FROM stdin;
100258	100068	100256	PROPOSAL	100194	100268	RUNNING	\N	100122	2026-11-27 10:05:24.403439+00	\N
100259	100068	100256	PROPOSAL	100195	100268	RUNNING	\N	100122	2026-11-27 10:05:24.403439+00	\N
100260	100068	100256	PROPOSAL	100197	100268	RUNNING	\N	100122	2026-11-27 10:05:24.403439+00	\N
100261	100068	100255	PROPOSAL	100198	100262	RUNNING	\N	100123	2026-11-27 10:05:24.403439+00	\N
100363	100068	100255	PROPOSAL	100360	100262	RUNNING	\N	100346	2026-12-07 10:35:00+00	\N
100369	100068	100255	PROPOSAL	100366	100266	RUNNING	\N	100347	2026-11-20 17:57:29.471048+00	\N
100375	100068	100255	PROPOSAL	100372	100266	RUNNING	\N	100122	2026-09-04 17:57:29.471048+00	\N
100381	100068	100256	PROPOSAL	100378	100272	RUNNING	\N	100122	2026-04-12 17:57:29.471048+00	\N
100387	100068	100256	PROPOSAL	100384	100272	RUNNING	\N	100122	2025-11-08 04:30:00+00	\N
100393	100068	100255	PROPOSAL	100390	100266	RUNNING	\N	100122	2026-07-20 05:30:00+00	\N
100399	100068	100255	PROPOSAL	100396	100263	RUNNING	\N	100123	2026-10-29 17:57:29.471048+00	\N
\.


--
-- Data for Name: workflow_stage; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_stage (stage_id, institute_id, workflow_id, stage_code, stage_name, seq_no, stage_type, assignee_rule, approver_role_id, tat_hours, tat_calendar, reminder_before_hours, escalation_after_hours, escalate_to_role_id, is_final_authority, is_active, wc_display_label, wc_progress_step) FROM stdin;
100262	100068	100255	PCC_ROUTE	PCC routing	2	HUMAN	ROLE	100108	\N	WORKING	\N	\N	\N	f	t	Received by PCC	2
100263	100068	100255	IC_REVIEW	I/C review	4	HUMAN	ROLE	100109	\N	WORKING	\N	\N	\N	f	t	With I/C	3
100264	100068	100255	AUTHORISATION	Authorisation	5	HUMAN	ROLE	100110	\N	WORKING	\N	\N	\N	f	t	Authorisation	4
100265	100068	100255	HOD_ENDORSE	HOD endorsement	3	HUMAN	ROLE	100110	\N	WORKING	\N	\N	\N	f	t	With HOD	3
100266	100068	100255	APPROVED	Approved	6	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Execution	5
100267	100068	100255	SUBMITTED	Submitted	1	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Submitted	1
100268	100068	100256	PCC_ROUTE	PCC routing	2	HUMAN	ROLE	100108	\N	WORKING	\N	\N	\N	f	t	Received by PCC	2
100269	100068	100256	IC_REVIEW	I/C review	4	HUMAN	ROLE	100109	\N	WORKING	\N	\N	\N	f	t	With I/C	3
100270	100068	100256	AUTHORISATION	Authorisation	5	HUMAN	ROLE	100110	\N	WORKING	\N	\N	\N	f	t	Authorisation	4
100271	100068	100256	HOD_ENDORSE	HOD endorsement	3	HUMAN	ROLE	100110	\N	WORKING	\N	\N	\N	f	t	With HOD	3
100272	100068	100256	APPROVED	Approved	6	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Execution	5
100273	100068	100256	SUBMITTED	Submitted	1	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Submitted	1
100274	100068	100257	INITIATE	Initiate handover	1	HUMAN	ROLE	100105	\N	WORKING	\N	\N	\N	f	t	Initiated	1
100275	100068	100257	INCOMING_ACCEPT	Incoming accepts	2	HUMAN	USER	\N	\N	WORKING	\N	\N	\N	f	t	Incoming accept	2
100276	100068	100257	L1_APPROVE	L-1 approves	3	HUMAN	ROLE	100103	\N	WORKING	\N	\N	\N	f	t	L-1 approval	3
100277	100068	100257	PCC_UPDATE	PCC updates master	4	HUMAN	ROLE	100108	\N	WORKING	\N	\N	\N	f	t	PCC update	4
100278	100068	100257	EFFECTIVE	Charge transferred	5	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Effective	5
\.


--
-- Data for Name: workflow_task; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_task (task_id, institute_id, instance_id, stage_id, visit_no, assigned_user_id, assigned_role_id, acting_for_user_id, status, entity_version_id, arrived_at, due_at, reminder_sent_at, escalation_level, escalated_to_user_id, escalated_at, action_code, remarks, acted_by, completed_at, elapsed_hours) FROM stdin;
100279	100068	100258	100268	1	\N	100108	\N	PENDING	\N	2026-11-27 10:05:24.403439+00	\N	\N	0	\N	\N	\N	\N	\N	\N	\N
100280	100068	100259	100268	1	\N	100108	\N	PENDING	\N	2026-11-27 10:05:24.403439+00	\N	\N	0	\N	\N	\N	\N	\N	\N	\N
100281	100068	100260	100268	1	\N	100108	\N	PENDING	\N	2026-11-27 10:05:24.403439+00	\N	\N	0	\N	\N	\N	\N	\N	\N	\N
\.


--
-- Data for Name: workflow_transition; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_transition (transition_id, institute_id, workflow_id, from_stage_id, action_code, to_stage_id, terminal_outcome, remarks_mandatory, creates_new_version, sets_category_code, notify_event_code) FROM stdin;
\.


--
-- Name: id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.id_seq', 100555, true);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: audit; Owner: digi_user
--

ALTER TABLE ONLY audit.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (audit_id);


--
-- Name: access_request access_request_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.access_request
    ADD CONSTRAINT access_request_pkey PRIMARY KEY (access_request_id);


--
-- Name: assignment_permission_override assignment_permission_override_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.assignment_permission_override
    ADD CONSTRAINT assignment_permission_override_pkey PRIMARY KEY (assignment_id, permission_id);


--
-- Name: coordinator_handover coordinator_handover_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.coordinator_handover
    ADD CONSTRAINT coordinator_handover_pkey PRIMARY KEY (handover_id);


--
-- Name: institute_config institute_config_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.institute_config
    ADD CONSTRAINT institute_config_pkey PRIMARY KEY (institute_id, config_key);


--
-- Name: institute institute_institute_code_key; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.institute
    ADD CONSTRAINT institute_institute_code_key UNIQUE (institute_code);


--
-- Name: institute_module institute_module_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.institute_module
    ADD CONSTRAINT institute_module_pkey PRIMARY KEY (institute_id, module_code);


--
-- Name: institute institute_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.institute
    ADD CONSTRAINT institute_pkey PRIMARY KEY (institute_id);


--
-- Name: module module_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.module
    ADD CONSTRAINT module_pkey PRIMARY KEY (module_code);


--
-- Name: number_series number_series_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.number_series
    ADD CONSTRAINT number_series_pkey PRIMARY KEY (institute_id, series_code, period_key);


--
-- Name: permission permission_permission_code_key; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.permission
    ADD CONSTRAINT permission_permission_code_key UNIQUE (permission_code);


--
-- Name: permission permission_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.permission
    ADD CONSTRAINT permission_pkey PRIMARY KEY (permission_id);


--
-- Name: persona persona_persona_code_key; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.persona
    ADD CONSTRAINT persona_persona_code_key UNIQUE (persona_code);


--
-- Name: persona persona_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.persona
    ADD CONSTRAINT persona_pkey PRIMARY KEY (persona_id);


--
-- Name: role_grant_rule role_grant_rule_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role_grant_rule
    ADD CONSTRAINT role_grant_rule_pkey PRIMARY KEY (rule_id);


--
-- Name: role_permission role_permission_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role_permission
    ADD CONSTRAINT role_permission_pkey PRIMARY KEY (role_id, permission_id);


--
-- Name: role role_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role
    ADD CONSTRAINT role_pkey PRIMARY KEY (role_id);


--
-- Name: sequencer sequencer_institute_id_series_code_key; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.sequencer
    ADD CONSTRAINT sequencer_institute_id_series_code_key UNIQUE (institute_id, series_code);


--
-- Name: sequencer sequencer_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.sequencer
    ADD CONSTRAINT sequencer_pkey PRIMARY KEY (sequencer_id);


--
-- Name: user_account user_account_cpf_no_key; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_account
    ADD CONSTRAINT user_account_cpf_no_key UNIQUE (cpf_no);


--
-- Name: user_account user_account_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_account
    ADD CONSTRAINT user_account_pkey PRIMARY KEY (user_id);


--
-- Name: user_institute_membership user_institute_membership_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_institute_membership
    ADD CONSTRAINT user_institute_membership_pkey PRIMARY KEY (user_id, institute_id);


--
-- Name: user_role_assignment user_role_assignment_pkey; Type: CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_pkey PRIMARY KEY (assignment_id);


--
-- Name: allowed_file_type allowed_file_type_pkey; Type: CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.allowed_file_type
    ADD CONSTRAINT allowed_file_type_pkey PRIMARY KEY (institute_id, file_ext);


--
-- Name: document document_pkey; Type: CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.document
    ADD CONSTRAINT document_pkey PRIMARY KEY (document_id);


--
-- Name: document_version document_version_pkey; Type: CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.document_version
    ADD CONSTRAINT document_version_pkey PRIMARY KEY (version_id);


--
-- Name: entity_document entity_document_pkey; Type: CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.entity_document
    ADD CONSTRAINT entity_document_pkey PRIMARY KEY (entity_document_id);


--
-- Name: api_client api_client_pkey; Type: CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.api_client
    ADD CONSTRAINT api_client_pkey PRIMARY KEY (api_client_id);


--
-- Name: external_system external_system_institute_id_system_code_key; Type: CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.external_system
    ADD CONSTRAINT external_system_institute_id_system_code_key UNIQUE (institute_id, system_code);


--
-- Name: external_system external_system_pkey; Type: CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.external_system
    ADD CONSTRAINT external_system_pkey PRIMARY KEY (system_id);


--
-- Name: outbox_message outbox_message_pkey; Type: CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.outbox_message
    ADD CONSTRAINT outbox_message_pkey PRIMARY KEY (message_id);


--
-- Name: sync_run sync_run_pkey; Type: CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.sync_run
    ADD CONSTRAINT sync_run_pkey PRIMARY KEY (sync_run_id);


--
-- Name: category_submitter_role category_submitter_role_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.category_submitter_role
    ADD CONSTRAINT category_submitter_role_pkey PRIMARY KEY (institute_id, category_id, role_id);


--
-- Name: committee committee_institute_id_committee_code_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.committee
    ADD CONSTRAINT committee_institute_id_committee_code_key UNIQUE (institute_id, committee_code);


--
-- Name: committee_member committee_member_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.committee_member
    ADD CONSTRAINT committee_member_pkey PRIMARY KEY (committee_member_id);


--
-- Name: committee committee_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.committee
    ADD CONSTRAINT committee_pkey PRIMARY KEY (committee_id);


--
-- Name: department department_institute_id_department_code_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.department
    ADD CONSTRAINT department_institute_id_department_code_key UNIQUE (institute_id, department_code);


--
-- Name: department department_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.department
    ADD CONSTRAINT department_pkey PRIMARY KEY (department_id);


--
-- Name: financial_year financial_year_fy_label_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.financial_year
    ADD CONSTRAINT financial_year_fy_label_key UNIQUE (fy_label);


--
-- Name: financial_year financial_year_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.financial_year
    ADD CONSTRAINT financial_year_pkey PRIMARY KEY (fy_id);


--
-- Name: form_field_column form_field_column_field_id_column_key_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_field_column
    ADD CONSTRAINT form_field_column_field_id_column_key_key UNIQUE (field_id, column_key);


--
-- Name: form_field_column form_field_column_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_field_column
    ADD CONSTRAINT form_field_column_pkey PRIMARY KEY (column_id);


--
-- Name: form_field form_field_field_key_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_field
    ADD CONSTRAINT form_field_field_key_key UNIQUE (field_key);


--
-- Name: form_field form_field_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_field
    ADD CONSTRAINT form_field_pkey PRIMARY KEY (field_id);


--
-- Name: form_page form_page_institute_id_page_key_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_page
    ADD CONSTRAINT form_page_institute_id_page_key_key UNIQUE (institute_id, page_key);


--
-- Name: form_page form_page_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_page
    ADD CONSTRAINT form_page_pkey PRIMARY KEY (page_id);


--
-- Name: form_section form_section_page_id_prefix_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_section
    ADD CONSTRAINT form_section_page_id_prefix_key UNIQUE (page_id, prefix);


--
-- Name: form_section form_section_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_section
    ADD CONSTRAINT form_section_pkey PRIMARY KEY (section_id);


--
-- Name: holiday holiday_institute_id_holiday_date_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.holiday
    ADD CONSTRAINT holiday_institute_id_holiday_date_key UNIQUE (institute_id, holiday_date);


--
-- Name: holiday holiday_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.holiday
    ADD CONSTRAINT holiday_pkey PRIMARY KEY (holiday_id);


--
-- Name: installation installation_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.installation
    ADD CONSTRAINT installation_pkey PRIMARY KEY (installation_id);


--
-- Name: installation installation_work_centre_id_installation_code_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.installation
    ADD CONSTRAINT installation_work_centre_id_installation_code_key UNIQUE (work_centre_id, installation_code);


--
-- Name: lookup_type lookup_type_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.lookup_type
    ADD CONSTRAINT lookup_type_pkey PRIMARY KEY (lookup_type_code);


--
-- Name: lookup_value lookup_value_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.lookup_value
    ADD CONSTRAINT lookup_value_pkey PRIMARY KEY (lookup_value_id);


--
-- Name: project_category project_category_institute_id_category_code_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.project_category
    ADD CONSTRAINT project_category_institute_id_category_code_key UNIQUE (institute_id, category_code);


--
-- Name: project_category project_category_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.project_category
    ADD CONSTRAINT project_category_pkey PRIMARY KEY (category_id);


--
-- Name: project_type project_type_institute_id_department_id_type_code_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.project_type
    ADD CONSTRAINT project_type_institute_id_department_id_type_code_key UNIQUE (institute_id, department_id, type_code);


--
-- Name: project_type project_type_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.project_type
    ADD CONSTRAINT project_type_pkey PRIMARY KEY (project_type_id);


--
-- Name: proposal_form_field proposal_form_field_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.proposal_form_field
    ADD CONSTRAINT proposal_form_field_pkey PRIMARY KEY (form_field_id);


--
-- Name: work_centre work_centre_pkey; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.work_centre
    ADD CONSTRAINT work_centre_pkey PRIMARY KEY (work_centre_id);


--
-- Name: work_centre work_centre_work_centre_code_key; Type: CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.work_centre
    ADD CONSTRAINT work_centre_work_centre_code_key UNIQUE (work_centre_code);


--
-- Name: notification_action notification_action_pkey; Type: CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification_action
    ADD CONSTRAINT notification_action_pkey PRIMARY KEY (action_id);


--
-- Name: notification notification_pkey; Type: CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification
    ADD CONSTRAINT notification_pkey PRIMARY KEY (notification_id);


--
-- Name: notification_template notification_template_pkey; Type: CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification_template
    ADD CONSTRAINT notification_template_pkey PRIMARY KEY (template_id);


--
-- Name: user_preference user_preference_pkey; Type: CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.user_preference
    ADD CONSTRAINT user_preference_pkey PRIMARY KEY (user_id, institute_id);


--
-- Name: awp_consolidation awp_consolidation_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_consolidation
    ADD CONSTRAINT awp_consolidation_pkey PRIMARY KEY (awp_id);


--
-- Name: awp_cycle awp_cycle_institute_id_cycle_code_key; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle
    ADD CONSTRAINT awp_cycle_institute_id_cycle_code_key UNIQUE (institute_id, cycle_code);


--
-- Name: awp_cycle awp_cycle_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle
    ADD CONSTRAINT awp_cycle_pkey PRIMARY KEY (cycle_id);


--
-- Name: awp_cycle_window awp_cycle_window_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_window
    ADD CONSTRAINT awp_cycle_window_pkey PRIMARY KEY (window_id);


--
-- Name: awp_cycle_work_centre awp_cycle_work_centre_cycle_id_work_centre_id_key; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_work_centre
    ADD CONSTRAINT awp_cycle_work_centre_cycle_id_work_centre_id_key UNIQUE (cycle_id, work_centre_id);


--
-- Name: awp_cycle_work_centre awp_cycle_work_centre_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_work_centre
    ADD CONSTRAINT awp_cycle_work_centre_pkey PRIMARY KEY (cycle_work_centre_id);


--
-- Name: awp_item awp_item_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_item
    ADD CONSTRAINT awp_item_pkey PRIMARY KEY (awp_item_id);


--
-- Name: awp_publication awp_publication_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_publication
    ADD CONSTRAINT awp_publication_pkey PRIMARY KEY (publication_id);


--
-- Name: awp_submission awp_submission_cycle_id_work_centre_id_key; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_submission
    ADD CONSTRAINT awp_submission_cycle_id_work_centre_id_key UNIQUE (cycle_id, work_centre_id);


--
-- Name: awp_submission awp_submission_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_submission
    ADD CONSTRAINT awp_submission_pkey PRIMARY KEY (submission_id);


--
-- Name: proposal_clarification proposal_clarification_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_clarification
    ADD CONSTRAINT proposal_clarification_pkey PRIMARY KEY (clarification_id);


--
-- Name: proposal_equipment proposal_equipment_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_equipment
    ADD CONSTRAINT proposal_equipment_pkey PRIMARY KEY (equipment_row_id);


--
-- Name: proposal_officer proposal_officer_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_officer
    ADD CONSTRAINT proposal_officer_pkey PRIMARY KEY (proposal_officer_id);


--
-- Name: proposal proposal_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_pkey PRIMARY KEY (proposal_id);


--
-- Name: proposal_schedule proposal_schedule_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_schedule
    ADD CONSTRAINT proposal_schedule_pkey PRIMARY KEY (schedule_id);


--
-- Name: proposal_section proposal_section_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section
    ADD CONSTRAINT proposal_section_pkey PRIMARY KEY (ps_id);


--
-- Name: proposal_section_snapshot proposal_section_snapshot_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section_snapshot
    ADD CONSTRAINT proposal_section_snapshot_pkey PRIMARY KEY (snapshot_id);


--
-- Name: proposal_section proposal_section_version_id_section_id_key; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section
    ADD CONSTRAINT proposal_section_version_id_section_id_key UNIQUE (version_id, section_id);


--
-- Name: proposal_submission proposal_submission_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_submission
    ADD CONSTRAINT proposal_submission_pkey PRIMARY KEY (submission_event_id);


--
-- Name: proposal_team_member proposal_team_member_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_team_member
    ADD CONSTRAINT proposal_team_member_pkey PRIMARY KEY (team_member_id);


--
-- Name: proposal_version proposal_version_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_version
    ADD CONSTRAINT proposal_version_pkey PRIMARY KEY (version_id);


--
-- Name: submission_import_row submission_import_row_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.submission_import_row
    ADD CONSTRAINT submission_import_row_pkey PRIMARY KEY (import_row_id);


--
-- Name: tac_agenda_item tac_agenda_item_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_agenda_item
    ADD CONSTRAINT tac_agenda_item_pkey PRIMARY KEY (agenda_item_id);


--
-- Name: tac_decision tac_decision_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_decision
    ADD CONSTRAINT tac_decision_pkey PRIMARY KEY (decision_id);


--
-- Name: tac_meeting_attendee tac_meeting_attendee_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting_attendee
    ADD CONSTRAINT tac_meeting_attendee_pkey PRIMARY KEY (meeting_id, user_id);


--
-- Name: tac_meeting tac_meeting_pkey; Type: CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting
    ADD CONSTRAINT tac_meeting_pkey PRIMARY KEY (meeting_id);


--
-- Name: project_feedback project_feedback_pkey; Type: CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project_feedback
    ADD CONSTRAINT project_feedback_pkey PRIMARY KEY (feedback_id);


--
-- Name: project_milestone project_milestone_pkey; Type: CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project_milestone
    ADD CONSTRAINT project_milestone_pkey PRIMARY KEY (milestone_id);


--
-- Name: project_milestone project_milestone_project_id_seq_key; Type: CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project_milestone
    ADD CONSTRAINT project_milestone_project_id_seq_key UNIQUE (project_id, seq);


--
-- Name: project project_pkey; Type: CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_pkey PRIMARY KEY (project_id);


--
-- Name: report_publication report_publication_pkey; Type: CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.report_publication
    ADD CONSTRAINT report_publication_pkey PRIMARY KEY (report_id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: digi_user
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (sid);


--
-- Name: export_log export_log_pkey; Type: CONSTRAINT; Schema: rpt; Owner: digi_user
--

ALTER TABLE ONLY rpt.export_log
    ADD CONSTRAINT export_log_pkey PRIMARY KEY (export_id);


--
-- Name: approval_matrix approval_matrix_pkey; Type: CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.approval_matrix
    ADD CONSTRAINT approval_matrix_pkey PRIMARY KEY (matrix_id);


--
-- Name: workflow_definition workflow_definition_institute_id_workflow_code_version_no_key; Type: CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_definition
    ADD CONSTRAINT workflow_definition_institute_id_workflow_code_version_no_key UNIQUE (institute_id, workflow_code, version_no);


--
-- Name: workflow_definition workflow_definition_pkey; Type: CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_definition
    ADD CONSTRAINT workflow_definition_pkey PRIMARY KEY (workflow_id);


--
-- Name: workflow_event_log workflow_event_log_pkey; Type: CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_event_log
    ADD CONSTRAINT workflow_event_log_pkey PRIMARY KEY (event_id);


--
-- Name: workflow_instance workflow_instance_pkey; Type: CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_instance
    ADD CONSTRAINT workflow_instance_pkey PRIMARY KEY (instance_id);


--
-- Name: workflow_stage workflow_stage_pkey; Type: CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_stage
    ADD CONSTRAINT workflow_stage_pkey PRIMARY KEY (stage_id);


--
-- Name: workflow_task workflow_task_pkey; Type: CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_task
    ADD CONSTRAINT workflow_task_pkey PRIMARY KEY (task_id);


--
-- Name: workflow_transition workflow_transition_pkey; Type: CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_transition
    ADD CONSTRAINT workflow_transition_pkey PRIMARY KEY (transition_id);


--
-- Name: role_code_institute_uidx; Type: INDEX; Schema: core; Owner: digi_user
--

CREATE UNIQUE INDEX role_code_institute_uidx ON core.role USING btree (role_code, institute_id);


--
-- Name: role_code_system_uidx; Type: INDEX; Schema: core; Owner: digi_user
--

CREATE UNIQUE INDEX role_code_system_uidx ON core.role USING btree (role_code) WHERE (institute_id IS NULL);


--
-- Name: form_field_column_field_idx; Type: INDEX; Schema: master; Owner: digi_user
--

CREATE INDEX form_field_column_field_idx ON master.form_field_column USING btree (field_id);


--
-- Name: notification_action_notif_idx; Type: INDEX; Schema: notif; Owner: digi_user
--

CREATE INDEX notification_action_notif_idx ON notif.notification_action USING btree (notification_id);


--
-- Name: proposal_section_proposal_idx; Type: INDEX; Schema: pragati; Owner: digi_user
--

CREATE INDEX proposal_section_proposal_idx ON pragati.proposal_section USING btree (proposal_id);


--
-- Name: project_proposal_idx; Type: INDEX; Schema: proj; Owner: digi_user
--

CREATE INDEX project_proposal_idx ON proj.project USING btree (proposal_id);


--
-- Name: idx_sessions_expire; Type: INDEX; Schema: public; Owner: digi_user
--

CREATE INDEX idx_sessions_expire ON public.sessions USING btree (expire);


--
-- Name: access_request access_request_decided_by_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.access_request
    ADD CONSTRAINT access_request_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES core.user_account(user_id);


--
-- Name: access_request access_request_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.access_request
    ADD CONSTRAINT access_request_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: access_request access_request_requested_by_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.access_request
    ADD CONSTRAINT access_request_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES core.user_account(user_id);


--
-- Name: access_request access_request_requested_role_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.access_request
    ADD CONSTRAINT access_request_requested_role_id_fkey FOREIGN KEY (requested_role_id) REFERENCES core.role(role_id);


--
-- Name: access_request access_request_user_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.access_request
    ADD CONSTRAINT access_request_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: access_request access_request_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.access_request
    ADD CONSTRAINT access_request_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: assignment_permission_override assignment_permission_override_assignment_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.assignment_permission_override
    ADD CONSTRAINT assignment_permission_override_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES core.user_role_assignment(assignment_id) ON DELETE CASCADE;


--
-- Name: assignment_permission_override assignment_permission_override_granted_by_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.assignment_permission_override
    ADD CONSTRAINT assignment_permission_override_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES core.user_account(user_id);


--
-- Name: assignment_permission_override assignment_permission_override_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.assignment_permission_override
    ADD CONSTRAINT assignment_permission_override_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: assignment_permission_override assignment_permission_override_permission_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.assignment_permission_override
    ADD CONSTRAINT assignment_permission_override_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES core.permission(permission_id);


--
-- Name: coordinator_handover coordinator_handover_incoming_user_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.coordinator_handover
    ADD CONSTRAINT coordinator_handover_incoming_user_id_fkey FOREIGN KEY (incoming_user_id) REFERENCES core.user_account(user_id);


--
-- Name: coordinator_handover coordinator_handover_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.coordinator_handover
    ADD CONSTRAINT coordinator_handover_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: coordinator_handover coordinator_handover_outgoing_user_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.coordinator_handover
    ADD CONSTRAINT coordinator_handover_outgoing_user_id_fkey FOREIGN KEY (outgoing_user_id) REFERENCES core.user_account(user_id);


--
-- Name: coordinator_handover coordinator_handover_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.coordinator_handover
    ADD CONSTRAINT coordinator_handover_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: institute_config institute_config_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.institute_config
    ADD CONSTRAINT institute_config_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id) ON DELETE CASCADE;


--
-- Name: institute_module institute_module_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.institute_module
    ADD CONSTRAINT institute_module_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id) ON DELETE CASCADE;


--
-- Name: institute_module institute_module_module_code_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.institute_module
    ADD CONSTRAINT institute_module_module_code_fkey FOREIGN KEY (module_code) REFERENCES core.module(module_code);


--
-- Name: number_series number_series_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.number_series
    ADD CONSTRAINT number_series_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id) ON DELETE CASCADE;


--
-- Name: number_series number_series_sequencer_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.number_series
    ADD CONSTRAINT number_series_sequencer_fkey FOREIGN KEY (institute_id, series_code) REFERENCES core.sequencer(institute_id, series_code);


--
-- Name: permission permission_module_code_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.permission
    ADD CONSTRAINT permission_module_code_fkey FOREIGN KEY (module_code) REFERENCES core.module(module_code);


--
-- Name: role_grant_rule role_grant_rule_grantable_role_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role_grant_rule
    ADD CONSTRAINT role_grant_rule_grantable_role_id_fkey FOREIGN KEY (grantable_role_id) REFERENCES core.role(role_id);


--
-- Name: role_grant_rule role_grant_rule_grantor_role_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role_grant_rule
    ADD CONSTRAINT role_grant_rule_grantor_role_id_fkey FOREIGN KEY (grantor_role_id) REFERENCES core.role(role_id);


--
-- Name: role_grant_rule role_grant_rule_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role_grant_rule
    ADD CONSTRAINT role_grant_rule_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: role role_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role
    ADD CONSTRAINT role_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: role_permission role_permission_permission_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role_permission
    ADD CONSTRAINT role_permission_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES core.permission(permission_id) ON DELETE CASCADE;


--
-- Name: role_permission role_permission_role_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role_permission
    ADD CONSTRAINT role_permission_role_id_fkey FOREIGN KEY (role_id) REFERENCES core.role(role_id) ON DELETE CASCADE;


--
-- Name: role role_persona_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.role
    ADD CONSTRAINT role_persona_id_fkey FOREIGN KEY (persona_id) REFERENCES core.persona(persona_id);


--
-- Name: sequencer sequencer_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.sequencer
    ADD CONSTRAINT sequencer_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id) ON DELETE CASCADE;


--
-- Name: user_account user_account_home_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_account
    ADD CONSTRAINT user_account_home_institute_id_fkey FOREIGN KEY (home_institute_id) REFERENCES core.institute(institute_id);


--
-- Name: user_account user_account_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_account
    ADD CONSTRAINT user_account_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: user_institute_membership user_institute_membership_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_institute_membership
    ADD CONSTRAINT user_institute_membership_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id) ON DELETE CASCADE;


--
-- Name: user_institute_membership user_institute_membership_user_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_institute_membership
    ADD CONSTRAINT user_institute_membership_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id) ON DELETE CASCADE;


--
-- Name: user_role_assignment user_role_assignment_delegated_from_assignment_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_delegated_from_assignment_id_fkey FOREIGN KEY (delegated_from_assignment_id) REFERENCES core.user_role_assignment(assignment_id);


--
-- Name: user_role_assignment user_role_assignment_department_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_department_id_fkey FOREIGN KEY (department_id) REFERENCES master.department(department_id);


--
-- Name: user_role_assignment user_role_assignment_granted_by_user_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_granted_by_user_id_fkey FOREIGN KEY (granted_by_user_id) REFERENCES core.user_account(user_id);


--
-- Name: user_role_assignment user_role_assignment_institute_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: user_role_assignment user_role_assignment_revoked_by_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES core.user_account(user_id);


--
-- Name: user_role_assignment user_role_assignment_role_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_role_id_fkey FOREIGN KEY (role_id) REFERENCES core.role(role_id);


--
-- Name: user_role_assignment user_role_assignment_user_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: user_role_assignment user_role_assignment_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: digi_user
--

ALTER TABLE ONLY core.user_role_assignment
    ADD CONSTRAINT user_role_assignment_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: allowed_file_type allowed_file_type_institute_id_fkey; Type: FK CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.allowed_file_type
    ADD CONSTRAINT allowed_file_type_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: document document_institute_id_fkey; Type: FK CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.document
    ADD CONSTRAINT document_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: document_version document_version_document_id_fkey; Type: FK CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.document_version
    ADD CONSTRAINT document_version_document_id_fkey FOREIGN KEY (document_id) REFERENCES doc.document(document_id) ON DELETE CASCADE;


--
-- Name: document_version document_version_institute_id_fkey; Type: FK CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.document_version
    ADD CONSTRAINT document_version_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: entity_document entity_document_document_id_fkey; Type: FK CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.entity_document
    ADD CONSTRAINT entity_document_document_id_fkey FOREIGN KEY (document_id) REFERENCES doc.document(document_id);


--
-- Name: entity_document entity_document_institute_id_fkey; Type: FK CONSTRAINT; Schema: doc; Owner: digi_user
--

ALTER TABLE ONLY doc.entity_document
    ADD CONSTRAINT entity_document_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: api_client api_client_institute_id_fkey; Type: FK CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.api_client
    ADD CONSTRAINT api_client_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: external_system external_system_institute_id_fkey; Type: FK CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.external_system
    ADD CONSTRAINT external_system_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: outbox_message outbox_message_institute_id_fkey; Type: FK CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.outbox_message
    ADD CONSTRAINT outbox_message_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: outbox_message outbox_message_system_id_fkey; Type: FK CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.outbox_message
    ADD CONSTRAINT outbox_message_system_id_fkey FOREIGN KEY (system_id) REFERENCES integ.external_system(system_id);


--
-- Name: sync_run sync_run_system_id_fkey; Type: FK CONSTRAINT; Schema: integ; Owner: digi_user
--

ALTER TABLE ONLY integ.sync_run
    ADD CONSTRAINT sync_run_system_id_fkey FOREIGN KEY (system_id) REFERENCES integ.external_system(system_id);


--
-- Name: category_submitter_role category_submitter_role_category_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.category_submitter_role
    ADD CONSTRAINT category_submitter_role_category_id_fkey FOREIGN KEY (category_id) REFERENCES master.project_category(category_id);


--
-- Name: category_submitter_role category_submitter_role_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.category_submitter_role
    ADD CONSTRAINT category_submitter_role_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: category_submitter_role category_submitter_role_role_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.category_submitter_role
    ADD CONSTRAINT category_submitter_role_role_id_fkey FOREIGN KEY (role_id) REFERENCES core.role(role_id);


--
-- Name: committee committee_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.committee
    ADD CONSTRAINT committee_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: committee_member committee_member_committee_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.committee_member
    ADD CONSTRAINT committee_member_committee_id_fkey FOREIGN KEY (committee_id) REFERENCES master.committee(committee_id);


--
-- Name: committee_member committee_member_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.committee_member
    ADD CONSTRAINT committee_member_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: committee_member committee_member_user_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.committee_member
    ADD CONSTRAINT committee_member_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: department department_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.department
    ADD CONSTRAINT department_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: department department_parent_department_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.department
    ADD CONSTRAINT department_parent_department_id_fkey FOREIGN KEY (parent_department_id) REFERENCES master.department(department_id);


--
-- Name: form_field_column form_field_column_field_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_field_column
    ADD CONSTRAINT form_field_column_field_id_fkey FOREIGN KEY (field_id) REFERENCES master.form_field(field_id) ON DELETE CASCADE;


--
-- Name: form_field form_field_section_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_field
    ADD CONSTRAINT form_field_section_id_fkey FOREIGN KEY (section_id) REFERENCES master.form_section(section_id) ON DELETE CASCADE;


--
-- Name: form_page form_page_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_page
    ADD CONSTRAINT form_page_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: form_section form_section_page_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.form_section
    ADD CONSTRAINT form_section_page_id_fkey FOREIGN KEY (page_id) REFERENCES master.form_page(page_id) ON DELETE CASCADE;


--
-- Name: holiday holiday_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.holiday
    ADD CONSTRAINT holiday_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: installation installation_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.installation
    ADD CONSTRAINT installation_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: lookup_value lookup_value_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.lookup_value
    ADD CONSTRAINT lookup_value_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: lookup_value lookup_value_lookup_type_code_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.lookup_value
    ADD CONSTRAINT lookup_value_lookup_type_code_fkey FOREIGN KEY (lookup_type_code) REFERENCES master.lookup_type(lookup_type_code);


--
-- Name: project_category project_category_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.project_category
    ADD CONSTRAINT project_category_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: project_type project_type_department_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.project_type
    ADD CONSTRAINT project_type_department_id_fkey FOREIGN KEY (department_id) REFERENCES master.department(department_id);


--
-- Name: project_type project_type_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.project_type
    ADD CONSTRAINT project_type_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_form_field proposal_form_field_institute_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.proposal_form_field
    ADD CONSTRAINT proposal_form_field_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_form_field proposal_form_field_project_type_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.proposal_form_field
    ADD CONSTRAINT proposal_form_field_project_type_id_fkey FOREIGN KEY (project_type_id) REFERENCES master.project_type(project_type_id);


--
-- Name: work_centre work_centre_parent_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: master; Owner: digi_user
--

ALTER TABLE ONLY master.work_centre
    ADD CONSTRAINT work_centre_parent_work_centre_id_fkey FOREIGN KEY (parent_work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: notification_action notification_action_assigned_to_user_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification_action
    ADD CONSTRAINT notification_action_assigned_to_user_id_fkey FOREIGN KEY (assigned_to_user_id) REFERENCES core.user_account(user_id);


--
-- Name: notification_action notification_action_document_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification_action
    ADD CONSTRAINT notification_action_document_id_fkey FOREIGN KEY (document_id) REFERENCES doc.document(document_id);


--
-- Name: notification_action notification_action_institute_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification_action
    ADD CONSTRAINT notification_action_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: notification_action notification_action_notification_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification_action
    ADD CONSTRAINT notification_action_notification_id_fkey FOREIGN KEY (notification_id) REFERENCES notif.notification(notification_id) ON DELETE CASCADE;


--
-- Name: notification_action notification_action_performed_by_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification_action
    ADD CONSTRAINT notification_action_performed_by_fkey FOREIGN KEY (performed_by) REFERENCES core.user_account(user_id);


--
-- Name: notification notification_institute_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification
    ADD CONSTRAINT notification_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: notification_template notification_template_institute_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification_template
    ADD CONSTRAINT notification_template_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: notification notification_user_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.notification
    ADD CONSTRAINT notification_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: user_preference user_preference_institute_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.user_preference
    ADD CONSTRAINT user_preference_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: user_preference user_preference_user_id_fkey; Type: FK CONSTRAINT; Schema: notif; Owner: digi_user
--

ALTER TABLE ONLY notif.user_preference
    ADD CONSTRAINT user_preference_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: awp_consolidation awp_consolidation_cycle_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_consolidation
    ADD CONSTRAINT awp_consolidation_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES pragati.awp_cycle(cycle_id);


--
-- Name: awp_consolidation awp_consolidation_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_consolidation
    ADD CONSTRAINT awp_consolidation_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: awp_consolidation awp_consolidation_pdf_document_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_consolidation
    ADD CONSTRAINT awp_consolidation_pdf_document_id_fkey FOREIGN KEY (pdf_document_id) REFERENCES doc.document(document_id);


--
-- Name: awp_cycle awp_cycle_fy_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle
    ADD CONSTRAINT awp_cycle_fy_id_fkey FOREIGN KEY (fy_id) REFERENCES master.financial_year(fy_id);


--
-- Name: awp_cycle awp_cycle_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle
    ADD CONSTRAINT awp_cycle_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: awp_cycle awp_cycle_template_document_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle
    ADD CONSTRAINT awp_cycle_template_document_id_fkey FOREIGN KEY (template_document_id) REFERENCES doc.document(document_id);


--
-- Name: awp_cycle_window awp_cycle_window_cycle_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_window
    ADD CONSTRAINT awp_cycle_window_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES pragati.awp_cycle(cycle_id) ON DELETE CASCADE;


--
-- Name: awp_cycle_window awp_cycle_window_department_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_window
    ADD CONSTRAINT awp_cycle_window_department_id_fkey FOREIGN KEY (department_id) REFERENCES master.department(department_id);


--
-- Name: awp_cycle_window awp_cycle_window_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_window
    ADD CONSTRAINT awp_cycle_window_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: awp_cycle_window awp_cycle_window_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_window
    ADD CONSTRAINT awp_cycle_window_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: awp_cycle_work_centre awp_cycle_work_centre_coordinator_user_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_work_centre
    ADD CONSTRAINT awp_cycle_work_centre_coordinator_user_id_fkey FOREIGN KEY (coordinator_user_id) REFERENCES core.user_account(user_id);


--
-- Name: awp_cycle_work_centre awp_cycle_work_centre_cycle_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_work_centre
    ADD CONSTRAINT awp_cycle_work_centre_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES pragati.awp_cycle(cycle_id) ON DELETE CASCADE;


--
-- Name: awp_cycle_work_centre awp_cycle_work_centre_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_work_centre
    ADD CONSTRAINT awp_cycle_work_centre_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: awp_cycle_work_centre awp_cycle_work_centre_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_cycle_work_centre
    ADD CONSTRAINT awp_cycle_work_centre_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: awp_item awp_item_awp_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_item
    ADD CONSTRAINT awp_item_awp_id_fkey FOREIGN KEY (awp_id) REFERENCES pragati.awp_consolidation(awp_id) ON DELETE CASCADE;


--
-- Name: awp_item awp_item_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_item
    ADD CONSTRAINT awp_item_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: awp_item awp_item_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_item
    ADD CONSTRAINT awp_item_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id);


--
-- Name: awp_item awp_item_version_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_item
    ADD CONSTRAINT awp_item_version_id_fkey FOREIGN KEY (version_id) REFERENCES pragati.proposal_version(version_id);


--
-- Name: awp_publication awp_publication_awp_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_publication
    ADD CONSTRAINT awp_publication_awp_id_fkey FOREIGN KEY (awp_id) REFERENCES pragati.awp_consolidation(awp_id);


--
-- Name: awp_publication awp_publication_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_publication
    ADD CONSTRAINT awp_publication_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: awp_submission awp_submission_cycle_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_submission
    ADD CONSTRAINT awp_submission_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES pragati.awp_cycle(cycle_id);


--
-- Name: awp_submission awp_submission_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_submission
    ADD CONSTRAINT awp_submission_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: awp_submission awp_submission_source_document_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_submission
    ADD CONSTRAINT awp_submission_source_document_id_fkey FOREIGN KEY (source_document_id) REFERENCES doc.document(document_id);


--
-- Name: awp_submission awp_submission_submitted_by_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_submission
    ADD CONSTRAINT awp_submission_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES core.user_account(user_id);


--
-- Name: awp_submission awp_submission_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.awp_submission
    ADD CONSTRAINT awp_submission_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: proposal proposal_category_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_category_id_fkey FOREIGN KEY (category_id) REFERENCES master.project_category(category_id);


--
-- Name: proposal_clarification proposal_clarification_assigned_to_user_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_clarification
    ADD CONSTRAINT proposal_clarification_assigned_to_user_id_fkey FOREIGN KEY (assigned_to_user_id) REFERENCES core.user_account(user_id);


--
-- Name: proposal_clarification proposal_clarification_from_role_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_clarification
    ADD CONSTRAINT proposal_clarification_from_role_id_fkey FOREIGN KEY (from_role_id) REFERENCES core.role(role_id);


--
-- Name: proposal_clarification proposal_clarification_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_clarification
    ADD CONSTRAINT proposal_clarification_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_clarification proposal_clarification_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_clarification
    ADD CONSTRAINT proposal_clarification_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id) ON DELETE CASCADE;


--
-- Name: proposal_clarification proposal_clarification_raised_by_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_clarification
    ADD CONSTRAINT proposal_clarification_raised_by_fkey FOREIGN KEY (raised_by) REFERENCES core.user_account(user_id);


--
-- Name: proposal_clarification proposal_clarification_raised_to_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_clarification
    ADD CONSTRAINT proposal_clarification_raised_to_fkey FOREIGN KEY (raised_to) REFERENCES core.user_account(user_id);


--
-- Name: proposal_clarification proposal_clarification_version_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_clarification
    ADD CONSTRAINT proposal_clarification_version_id_fkey FOREIGN KEY (version_id) REFERENCES pragati.proposal_version(version_id);


--
-- Name: proposal proposal_cycle_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES pragati.awp_cycle(cycle_id);


--
-- Name: proposal proposal_department_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_department_id_fkey FOREIGN KEY (department_id) REFERENCES master.department(department_id);


--
-- Name: proposal_equipment proposal_equipment_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_equipment
    ADD CONSTRAINT proposal_equipment_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_equipment proposal_equipment_version_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_equipment
    ADD CONSTRAINT proposal_equipment_version_id_fkey FOREIGN KEY (version_id) REFERENCES pragati.proposal_version(version_id) ON DELETE CASCADE;


--
-- Name: proposal proposal_follow_up_of_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_follow_up_of_proposal_id_fkey FOREIGN KEY (follow_up_of_proposal_id) REFERENCES pragati.proposal(proposal_id);


--
-- Name: proposal proposal_installation_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_installation_id_fkey FOREIGN KEY (installation_id) REFERENCES master.installation(installation_id);


--
-- Name: proposal proposal_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_officer proposal_officer_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_officer
    ADD CONSTRAINT proposal_officer_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_officer proposal_officer_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_officer
    ADD CONSTRAINT proposal_officer_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id) ON DELETE CASCADE;


--
-- Name: proposal_officer proposal_officer_user_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_officer
    ADD CONSTRAINT proposal_officer_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: proposal proposal_original_category_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_original_category_id_fkey FOREIGN KEY (original_category_id) REFERENCES master.project_category(category_id);


--
-- Name: proposal proposal_project_type_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_project_type_id_fkey FOREIGN KEY (project_type_id) REFERENCES master.project_type(project_type_id);


--
-- Name: proposal_schedule proposal_schedule_classification_value_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_schedule
    ADD CONSTRAINT proposal_schedule_classification_value_id_fkey FOREIGN KEY (classification_value_id) REFERENCES master.lookup_value(lookup_value_id);


--
-- Name: proposal_schedule proposal_schedule_fy_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_schedule
    ADD CONSTRAINT proposal_schedule_fy_id_fkey FOREIGN KEY (fy_id) REFERENCES master.financial_year(fy_id);


--
-- Name: proposal_schedule proposal_schedule_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_schedule
    ADD CONSTRAINT proposal_schedule_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_schedule proposal_schedule_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_schedule
    ADD CONSTRAINT proposal_schedule_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id) ON DELETE CASCADE;


--
-- Name: proposal_section proposal_section_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section
    ADD CONSTRAINT proposal_section_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_section proposal_section_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section
    ADD CONSTRAINT proposal_section_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id) ON DELETE CASCADE;


--
-- Name: proposal_section proposal_section_section_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section
    ADD CONSTRAINT proposal_section_section_id_fkey FOREIGN KEY (section_id) REFERENCES master.form_section(section_id);


--
-- Name: proposal_section_snapshot proposal_section_snapshot_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section_snapshot
    ADD CONSTRAINT proposal_section_snapshot_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_section_snapshot proposal_section_snapshot_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section_snapshot
    ADD CONSTRAINT proposal_section_snapshot_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id) ON DELETE CASCADE;


--
-- Name: proposal_section_snapshot proposal_section_snapshot_version_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section_snapshot
    ADD CONSTRAINT proposal_section_snapshot_version_id_fkey FOREIGN KEY (version_id) REFERENCES pragati.proposal_version(version_id) ON DELETE CASCADE;


--
-- Name: proposal_section proposal_section_user_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section
    ADD CONSTRAINT proposal_section_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: proposal_section proposal_section_version_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_section
    ADD CONSTRAINT proposal_section_version_id_fkey FOREIGN KEY (version_id) REFERENCES pragati.proposal_version(version_id) ON DELETE CASCADE;


--
-- Name: proposal proposal_submission_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES pragati.awp_submission(submission_id);


--
-- Name: proposal_submission proposal_submission_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_submission
    ADD CONSTRAINT proposal_submission_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_submission proposal_submission_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_submission
    ADD CONSTRAINT proposal_submission_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id) ON DELETE CASCADE;


--
-- Name: proposal_submission proposal_submission_submitted_by_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_submission
    ADD CONSTRAINT proposal_submission_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES core.user_account(user_id);


--
-- Name: proposal_submission proposal_submission_version_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_submission
    ADD CONSTRAINT proposal_submission_version_id_fkey FOREIGN KEY (version_id) REFERENCES pragati.proposal_version(version_id);


--
-- Name: proposal proposal_submitted_by_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES core.user_account(user_id);


--
-- Name: proposal proposal_submitted_role_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_submitted_role_id_fkey FOREIGN KEY (submitted_role_id) REFERENCES core.role(role_id);


--
-- Name: proposal_team_member proposal_team_member_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_team_member
    ADD CONSTRAINT proposal_team_member_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_team_member proposal_team_member_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_team_member
    ADD CONSTRAINT proposal_team_member_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id) ON DELETE CASCADE;


--
-- Name: proposal_team_member proposal_team_member_user_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_team_member
    ADD CONSTRAINT proposal_team_member_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: proposal_version proposal_version_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_version
    ADD CONSTRAINT proposal_version_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: proposal_version proposal_version_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_version
    ADD CONSTRAINT proposal_version_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id) ON DELETE CASCADE;


--
-- Name: proposal_version proposal_version_source_document_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal_version
    ADD CONSTRAINT proposal_version_source_document_id_fkey FOREIGN KEY (source_document_id) REFERENCES doc.document(document_id);


--
-- Name: proposal proposal_wc_coordinator_user_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_wc_coordinator_user_id_fkey FOREIGN KEY (wc_coordinator_user_id) REFERENCES core.user_account(user_id);


--
-- Name: proposal proposal_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.proposal
    ADD CONSTRAINT proposal_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: submission_import_row submission_import_row_department_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.submission_import_row
    ADD CONSTRAINT submission_import_row_department_id_fkey FOREIGN KEY (department_id) REFERENCES master.department(department_id);


--
-- Name: submission_import_row submission_import_row_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.submission_import_row
    ADD CONSTRAINT submission_import_row_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: submission_import_row submission_import_row_project_type_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.submission_import_row
    ADD CONSTRAINT submission_import_row_project_type_id_fkey FOREIGN KEY (project_type_id) REFERENCES master.project_type(project_type_id);


--
-- Name: submission_import_row submission_import_row_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.submission_import_row
    ADD CONSTRAINT submission_import_row_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id);


--
-- Name: submission_import_row submission_import_row_submission_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.submission_import_row
    ADD CONSTRAINT submission_import_row_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES pragati.awp_submission(submission_id) ON DELETE CASCADE;


--
-- Name: tac_agenda_item tac_agenda_item_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_agenda_item
    ADD CONSTRAINT tac_agenda_item_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: tac_agenda_item tac_agenda_item_meeting_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_agenda_item
    ADD CONSTRAINT tac_agenda_item_meeting_id_fkey FOREIGN KEY (meeting_id) REFERENCES pragati.tac_meeting(meeting_id) ON DELETE CASCADE;


--
-- Name: tac_agenda_item tac_agenda_item_proposal_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_agenda_item
    ADD CONSTRAINT tac_agenda_item_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id);


--
-- Name: tac_agenda_item tac_agenda_item_version_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_agenda_item
    ADD CONSTRAINT tac_agenda_item_version_id_fkey FOREIGN KEY (version_id) REFERENCES pragati.proposal_version(version_id);


--
-- Name: tac_decision tac_decision_agenda_item_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_decision
    ADD CONSTRAINT tac_decision_agenda_item_id_fkey FOREIGN KEY (agenda_item_id) REFERENCES pragati.tac_agenda_item(agenda_item_id);


--
-- Name: tac_decision tac_decision_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_decision
    ADD CONSTRAINT tac_decision_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: tac_meeting_attendee tac_meeting_attendee_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting_attendee
    ADD CONSTRAINT tac_meeting_attendee_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: tac_meeting_attendee tac_meeting_attendee_meeting_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting_attendee
    ADD CONSTRAINT tac_meeting_attendee_meeting_id_fkey FOREIGN KEY (meeting_id) REFERENCES pragati.tac_meeting(meeting_id) ON DELETE CASCADE;


--
-- Name: tac_meeting_attendee tac_meeting_attendee_user_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting_attendee
    ADD CONSTRAINT tac_meeting_attendee_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: tac_meeting tac_meeting_committee_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting
    ADD CONSTRAINT tac_meeting_committee_id_fkey FOREIGN KEY (committee_id) REFERENCES master.committee(committee_id);


--
-- Name: tac_meeting tac_meeting_cycle_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting
    ADD CONSTRAINT tac_meeting_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES pragati.awp_cycle(cycle_id);


--
-- Name: tac_meeting tac_meeting_institute_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting
    ADD CONSTRAINT tac_meeting_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: tac_meeting tac_meeting_minutes_document_id_fkey; Type: FK CONSTRAINT; Schema: pragati; Owner: digi_user
--

ALTER TABLE ONLY pragati.tac_meeting
    ADD CONSTRAINT tac_meeting_minutes_document_id_fkey FOREIGN KEY (minutes_document_id) REFERENCES doc.document(document_id);


--
-- Name: project project_category_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_category_id_fkey FOREIGN KEY (category_id) REFERENCES master.project_category(category_id);


--
-- Name: project project_chief_investigator_user_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_chief_investigator_user_id_fkey FOREIGN KEY (chief_investigator_user_id) REFERENCES core.user_account(user_id);


--
-- Name: project project_department_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_department_id_fkey FOREIGN KEY (department_id) REFERENCES master.department(department_id);


--
-- Name: project_feedback project_feedback_given_by_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project_feedback
    ADD CONSTRAINT project_feedback_given_by_fkey FOREIGN KEY (given_by) REFERENCES core.user_account(user_id);


--
-- Name: project_feedback project_feedback_project_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project_feedback
    ADD CONSTRAINT project_feedback_project_id_fkey FOREIGN KEY (project_id) REFERENCES proj.project(project_id) ON DELETE CASCADE;


--
-- Name: project project_institute_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: project_milestone project_milestone_project_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project_milestone
    ADD CONSTRAINT project_milestone_project_id_fkey FOREIGN KEY (project_id) REFERENCES proj.project(project_id) ON DELETE CASCADE;


--
-- Name: project project_project_type_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_project_type_id_fkey FOREIGN KEY (project_type_id) REFERENCES master.project_type(project_type_id);


--
-- Name: project project_proposal_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES pragati.proposal(proposal_id);


--
-- Name: project project_work_centre_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_work_centre_id_fkey FOREIGN KEY (work_centre_id) REFERENCES master.work_centre(work_centre_id);


--
-- Name: report_publication report_publication_document_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.report_publication
    ADD CONSTRAINT report_publication_document_id_fkey FOREIGN KEY (document_id) REFERENCES doc.document(document_id);


--
-- Name: report_publication report_publication_project_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.report_publication
    ADD CONSTRAINT report_publication_project_id_fkey FOREIGN KEY (project_id) REFERENCES proj.project(project_id) ON DELETE CASCADE;


--
-- Name: export_log export_log_institute_id_fkey; Type: FK CONSTRAINT; Schema: rpt; Owner: digi_user
--

ALTER TABLE ONLY rpt.export_log
    ADD CONSTRAINT export_log_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: export_log export_log_user_id_fkey; Type: FK CONSTRAINT; Schema: rpt; Owner: digi_user
--

ALTER TABLE ONLY rpt.export_log
    ADD CONSTRAINT export_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES core.user_account(user_id);


--
-- Name: approval_matrix approval_matrix_category_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.approval_matrix
    ADD CONSTRAINT approval_matrix_category_id_fkey FOREIGN KEY (category_id) REFERENCES master.project_category(category_id);


--
-- Name: approval_matrix approval_matrix_department_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.approval_matrix
    ADD CONSTRAINT approval_matrix_department_id_fkey FOREIGN KEY (department_id) REFERENCES master.department(department_id);


--
-- Name: approval_matrix approval_matrix_institute_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.approval_matrix
    ADD CONSTRAINT approval_matrix_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: approval_matrix approval_matrix_project_type_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.approval_matrix
    ADD CONSTRAINT approval_matrix_project_type_id_fkey FOREIGN KEY (project_type_id) REFERENCES master.project_type(project_type_id);


--
-- Name: approval_matrix approval_matrix_workflow_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.approval_matrix
    ADD CONSTRAINT approval_matrix_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES wf.workflow_definition(workflow_id);


--
-- Name: workflow_definition workflow_definition_institute_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_definition
    ADD CONSTRAINT workflow_definition_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: workflow_event_log workflow_event_log_instance_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_event_log
    ADD CONSTRAINT workflow_event_log_instance_id_fkey FOREIGN KEY (instance_id) REFERENCES wf.workflow_instance(instance_id);


--
-- Name: workflow_event_log workflow_event_log_institute_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_event_log
    ADD CONSTRAINT workflow_event_log_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: workflow_instance workflow_instance_current_stage_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_instance
    ADD CONSTRAINT workflow_instance_current_stage_id_fkey FOREIGN KEY (current_stage_id) REFERENCES wf.workflow_stage(stage_id);


--
-- Name: workflow_instance workflow_instance_institute_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_instance
    ADD CONSTRAINT workflow_instance_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: workflow_instance workflow_instance_workflow_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_instance
    ADD CONSTRAINT workflow_instance_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES wf.workflow_definition(workflow_id);


--
-- Name: workflow_stage workflow_stage_approver_role_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_stage
    ADD CONSTRAINT workflow_stage_approver_role_id_fkey FOREIGN KEY (approver_role_id) REFERENCES core.role(role_id);


--
-- Name: workflow_stage workflow_stage_escalate_to_role_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_stage
    ADD CONSTRAINT workflow_stage_escalate_to_role_id_fkey FOREIGN KEY (escalate_to_role_id) REFERENCES core.role(role_id);


--
-- Name: workflow_stage workflow_stage_institute_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_stage
    ADD CONSTRAINT workflow_stage_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: workflow_stage workflow_stage_workflow_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_stage
    ADD CONSTRAINT workflow_stage_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES wf.workflow_definition(workflow_id) ON DELETE CASCADE;


--
-- Name: workflow_task workflow_task_assigned_role_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_task
    ADD CONSTRAINT workflow_task_assigned_role_id_fkey FOREIGN KEY (assigned_role_id) REFERENCES core.role(role_id);


--
-- Name: workflow_task workflow_task_assigned_user_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_task
    ADD CONSTRAINT workflow_task_assigned_user_id_fkey FOREIGN KEY (assigned_user_id) REFERENCES core.user_account(user_id);


--
-- Name: workflow_task workflow_task_instance_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_task
    ADD CONSTRAINT workflow_task_instance_id_fkey FOREIGN KEY (instance_id) REFERENCES wf.workflow_instance(instance_id) ON DELETE CASCADE;


--
-- Name: workflow_task workflow_task_institute_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_task
    ADD CONSTRAINT workflow_task_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: workflow_task workflow_task_stage_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_task
    ADD CONSTRAINT workflow_task_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES wf.workflow_stage(stage_id);


--
-- Name: workflow_transition workflow_transition_from_stage_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_transition
    ADD CONSTRAINT workflow_transition_from_stage_id_fkey FOREIGN KEY (from_stage_id) REFERENCES wf.workflow_stage(stage_id);


--
-- Name: workflow_transition workflow_transition_institute_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_transition
    ADD CONSTRAINT workflow_transition_institute_id_fkey FOREIGN KEY (institute_id) REFERENCES core.institute(institute_id);


--
-- Name: workflow_transition workflow_transition_to_stage_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_transition
    ADD CONSTRAINT workflow_transition_to_stage_id_fkey FOREIGN KEY (to_stage_id) REFERENCES wf.workflow_stage(stage_id);


--
-- Name: workflow_transition workflow_transition_workflow_id_fkey; Type: FK CONSTRAINT; Schema: wf; Owner: digi_user
--

ALTER TABLE ONLY wf.workflow_transition
    ADD CONSTRAINT workflow_transition_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES wf.workflow_definition(workflow_id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict Lw0AYYaKpXAOw8GggL6TxGzxAAkgsXrIAl2FF6iRzChckt4qHLEPY55ATqFCBAd


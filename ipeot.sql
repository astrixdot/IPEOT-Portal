--
-- PostgreSQL database dump
--

\restrict D10BOQXwZ27JdtoEyeQhmdR4oKHM3DKVFlD0HXfpO7CrqegVfEIDk00SghcWcUT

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
-- Name: next_number(bigint, text, text, integer); Type: FUNCTION; Schema: core; Owner: digi_user
--

CREATE FUNCTION core.next_number(p_institute_id bigint, p_series_code text, p_period_key text, p_pad integer DEFAULT 4) RETURNS text
    LANGUAGE plpgsql
    AS $$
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


ALTER FUNCTION core.next_number(p_institute_id bigint, p_series_code text, p_period_key text, p_pad integer) OWNER TO digi_user;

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

SET default_table_access_method = heap;

--
-- Name: audit_log; Type: TABLE; Schema: audit; Owner: digi_user
--

CREATE TABLE audit.audit_log (
    audit_id bigint NOT NULL,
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
-- Name: audit_log_audit_id_seq; Type: SEQUENCE; Schema: audit; Owner: digi_user
--

ALTER TABLE audit.audit_log ALTER COLUMN audit_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME audit.audit_log_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: access_request; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.access_request (
    access_request_id bigint NOT NULL,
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
-- Name: access_request_access_request_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.access_request ALTER COLUMN access_request_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.access_request_access_request_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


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
    handover_id bigint NOT NULL,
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
-- Name: coordinator_handover_handover_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.coordinator_handover ALTER COLUMN handover_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.coordinator_handover_handover_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: institute; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.institute (
    institute_id bigint NOT NULL,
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
-- Name: institute_institute_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.institute ALTER COLUMN institute_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.institute_institute_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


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
    permission_id bigint NOT NULL,
    permission_code text NOT NULL,
    module_code text,
    description text
);


ALTER TABLE core.permission OWNER TO digi_user;

--
-- Name: permission_permission_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.permission ALTER COLUMN permission_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.permission_permission_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: persona; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.persona (
    persona_id bigint NOT NULL,
    persona_code text NOT NULL,
    persona_name text NOT NULL,
    description text
);


ALTER TABLE core.persona OWNER TO digi_user;

--
-- Name: persona_persona_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.persona ALTER COLUMN persona_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.persona_persona_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: role; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.role (
    role_id bigint NOT NULL,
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
    rule_id bigint NOT NULL,
    institute_id bigint,
    grantor_role_id bigint NOT NULL,
    grantable_role_id bigint NOT NULL,
    scope_rule text DEFAULT 'SAME_WORK_CENTRE'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE core.role_grant_rule OWNER TO digi_user;

--
-- Name: role_grant_rule_rule_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.role_grant_rule ALTER COLUMN rule_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.role_grant_rule_rule_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: role_permission; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.role_permission (
    role_id bigint NOT NULL,
    permission_id bigint NOT NULL
);


ALTER TABLE core.role_permission OWNER TO digi_user;

--
-- Name: role_role_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.role ALTER COLUMN role_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.role_role_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: user_account; Type: TABLE; Schema: core; Owner: digi_user
--

CREATE TABLE core.user_account (
    user_id bigint NOT NULL,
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
-- Name: user_account_user_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.user_account ALTER COLUMN user_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.user_account_user_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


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
    assignment_id bigint NOT NULL,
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
    revoke_reason text
);


ALTER TABLE core.user_role_assignment OWNER TO digi_user;

--
-- Name: user_role_assignment_assignment_id_seq; Type: SEQUENCE; Schema: core; Owner: digi_user
--

ALTER TABLE core.user_role_assignment ALTER COLUMN assignment_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.user_role_assignment_assignment_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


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
    document_id bigint NOT NULL,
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
-- Name: document_document_id_seq; Type: SEQUENCE; Schema: doc; Owner: digi_user
--

ALTER TABLE doc.document ALTER COLUMN document_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME doc.document_document_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: document_version; Type: TABLE; Schema: doc; Owner: digi_user
--

CREATE TABLE doc.document_version (
    version_id bigint NOT NULL,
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
-- Name: document_version_version_id_seq; Type: SEQUENCE; Schema: doc; Owner: digi_user
--

ALTER TABLE doc.document_version ALTER COLUMN version_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME doc.document_version_version_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: entity_document; Type: TABLE; Schema: doc; Owner: digi_user
--

CREATE TABLE doc.entity_document (
    entity_document_id bigint NOT NULL,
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
-- Name: entity_document_entity_document_id_seq; Type: SEQUENCE; Schema: doc; Owner: digi_user
--

ALTER TABLE doc.entity_document ALTER COLUMN entity_document_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME doc.entity_document_entity_document_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: api_client; Type: TABLE; Schema: integ; Owner: digi_user
--

CREATE TABLE integ.api_client (
    api_client_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    client_name text NOT NULL,
    key_hash text NOT NULL,
    scopes text[] DEFAULT '{}'::text[],
    is_active boolean DEFAULT true NOT NULL,
    expires_at timestamp with time zone
);


ALTER TABLE integ.api_client OWNER TO digi_user;

--
-- Name: api_client_api_client_id_seq; Type: SEQUENCE; Schema: integ; Owner: digi_user
--

ALTER TABLE integ.api_client ALTER COLUMN api_client_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME integ.api_client_api_client_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: external_system; Type: TABLE; Schema: integ; Owner: digi_user
--

CREATE TABLE integ.external_system (
    system_id bigint NOT NULL,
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
-- Name: external_system_system_id_seq; Type: SEQUENCE; Schema: integ; Owner: digi_user
--

ALTER TABLE integ.external_system ALTER COLUMN system_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME integ.external_system_system_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: outbox_message; Type: TABLE; Schema: integ; Owner: digi_user
--

CREATE TABLE integ.outbox_message (
    message_id bigint NOT NULL,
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
-- Name: outbox_message_message_id_seq; Type: SEQUENCE; Schema: integ; Owner: digi_user
--

ALTER TABLE integ.outbox_message ALTER COLUMN message_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME integ.outbox_message_message_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: sync_run; Type: TABLE; Schema: integ; Owner: digi_user
--

CREATE TABLE integ.sync_run (
    sync_run_id bigint NOT NULL,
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
-- Name: sync_run_sync_run_id_seq; Type: SEQUENCE; Schema: integ; Owner: digi_user
--

ALTER TABLE integ.sync_run ALTER COLUMN sync_run_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME integ.sync_run_sync_run_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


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
    committee_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    committee_code text NOT NULL,
    committee_name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.committee OWNER TO digi_user;

--
-- Name: committee_committee_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.committee ALTER COLUMN committee_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.committee_committee_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: committee_member; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.committee_member (
    committee_member_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    committee_id bigint NOT NULL,
    user_id bigint NOT NULL,
    member_role text DEFAULT 'MEMBER'::text NOT NULL,
    valid_from date DEFAULT CURRENT_DATE NOT NULL,
    valid_to date
);


ALTER TABLE master.committee_member OWNER TO digi_user;

--
-- Name: committee_member_committee_member_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.committee_member ALTER COLUMN committee_member_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.committee_member_committee_member_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: department; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.department (
    department_id bigint NOT NULL,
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
    updated_by bigint
);


ALTER TABLE master.department OWNER TO digi_user;

--
-- Name: department_department_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.department ALTER COLUMN department_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.department_department_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: financial_year; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.financial_year (
    fy_id bigint NOT NULL,
    fy_label text NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL
);


ALTER TABLE master.financial_year OWNER TO digi_user;

--
-- Name: financial_year_fy_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.financial_year ALTER COLUMN fy_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.financial_year_fy_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: form_field; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.form_field (
    field_id bigint NOT NULL,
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
    column_id bigint NOT NULL,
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
-- Name: form_field_column_column_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.form_field_column ALTER COLUMN column_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.form_field_column_column_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: form_field_field_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.form_field ALTER COLUMN field_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.form_field_field_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: form_page; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.form_page (
    page_id bigint NOT NULL,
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
-- Name: form_page_page_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.form_page ALTER COLUMN page_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.form_page_page_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: form_section; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.form_section (
    section_id bigint NOT NULL,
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
-- Name: form_section_section_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.form_section ALTER COLUMN section_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.form_section_section_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: holiday; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.holiday (
    holiday_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    holiday_date date NOT NULL,
    description text
);


ALTER TABLE master.holiday OWNER TO digi_user;

--
-- Name: holiday_holiday_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.holiday ALTER COLUMN holiday_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.holiday_holiday_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: installation; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.installation (
    installation_id bigint NOT NULL,
    work_centre_id bigint NOT NULL,
    installation_code text NOT NULL,
    installation_name text NOT NULL,
    installation_type text,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.installation OWNER TO digi_user;

--
-- Name: installation_installation_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.installation ALTER COLUMN installation_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.installation_installation_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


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
    lookup_value_id bigint NOT NULL,
    institute_id bigint,
    lookup_type_code text NOT NULL,
    value_code text NOT NULL,
    value_label text NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.lookup_value OWNER TO digi_user;

--
-- Name: lookup_value_lookup_value_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.lookup_value ALTER COLUMN lookup_value_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.lookup_value_lookup_value_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: project_category; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.project_category (
    category_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    category_code text NOT NULL,
    category_name text NOT NULL,
    requires_awp_cycle boolean DEFAULT false NOT NULL,
    selectable_at_submission boolean DEFAULT true NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.project_category OWNER TO digi_user;

--
-- Name: project_category_category_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.project_category ALTER COLUMN category_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.project_category_category_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: project_type; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.project_type (
    project_type_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    department_id bigint,
    type_code text NOT NULL,
    type_name text NOT NULL,
    description text,
    is_active boolean DEFAULT true NOT NULL
);


ALTER TABLE master.project_type OWNER TO digi_user;

--
-- Name: project_type_project_type_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.project_type ALTER COLUMN project_type_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.project_type_project_type_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_form_field; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.proposal_form_field (
    form_field_id bigint NOT NULL,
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
-- Name: proposal_form_field_form_field_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.proposal_form_field ALTER COLUMN form_field_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.proposal_form_field_form_field_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: work_centre; Type: TABLE; Schema: master; Owner: digi_user
--

CREATE TABLE master.work_centre (
    work_centre_id bigint NOT NULL,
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
-- Name: work_centre_work_centre_id_seq; Type: SEQUENCE; Schema: master; Owner: digi_user
--

ALTER TABLE master.work_centre ALTER COLUMN work_centre_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME master.work_centre_work_centre_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: notification; Type: TABLE; Schema: notif; Owner: digi_user
--

CREATE TABLE notif.notification (
    notification_id bigint NOT NULL,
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
    due_at timestamp with time zone
);


ALTER TABLE notif.notification OWNER TO digi_user;

--
-- Name: notification_notification_id_seq; Type: SEQUENCE; Schema: notif; Owner: digi_user
--

ALTER TABLE notif.notification ALTER COLUMN notification_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME notif.notification_notification_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: notification_template; Type: TABLE; Schema: notif; Owner: digi_user
--

CREATE TABLE notif.notification_template (
    template_id bigint NOT NULL,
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
-- Name: notification_template_template_id_seq; Type: SEQUENCE; Schema: notif; Owner: digi_user
--

ALTER TABLE notif.notification_template ALTER COLUMN template_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME notif.notification_template_template_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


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
    awp_id bigint NOT NULL,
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
-- Name: awp_consolidation_awp_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.awp_consolidation ALTER COLUMN awp_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.awp_consolidation_awp_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: awp_cycle; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_cycle (
    cycle_id bigint NOT NULL,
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
-- Name: awp_cycle_cycle_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.awp_cycle ALTER COLUMN cycle_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.awp_cycle_cycle_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: awp_cycle_window; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_cycle_window (
    window_id bigint NOT NULL,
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
-- Name: awp_cycle_window_window_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.awp_cycle_window ALTER COLUMN window_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.awp_cycle_window_window_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: awp_cycle_work_centre; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_cycle_work_centre (
    cycle_work_centre_id bigint NOT NULL,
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
-- Name: awp_cycle_work_centre_cycle_work_centre_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.awp_cycle_work_centre ALTER COLUMN cycle_work_centre_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.awp_cycle_work_centre_cycle_work_centre_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: awp_item; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_item (
    awp_item_id bigint NOT NULL,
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
-- Name: awp_item_awp_item_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.awp_item ALTER COLUMN awp_item_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.awp_item_awp_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: awp_publication; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_publication (
    publication_id bigint NOT NULL,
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
-- Name: awp_publication_publication_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.awp_publication ALTER COLUMN publication_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.awp_publication_publication_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: awp_submission; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.awp_submission (
    submission_id bigint NOT NULL,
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
-- Name: awp_submission_submission_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.awp_submission ALTER COLUMN submission_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.awp_submission_submission_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal (
    proposal_id bigint NOT NULL,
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
    follow_up_of_proposal_id bigint
);


ALTER TABLE pragati.proposal OWNER TO digi_user;

--
-- Name: proposal_clarification; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_clarification (
    clarification_id bigint NOT NULL,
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
-- Name: proposal_clarification_clarification_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_clarification ALTER COLUMN clarification_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_clarification_clarification_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_equipment; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_equipment (
    equipment_row_id bigint NOT NULL,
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
-- Name: proposal_equipment_equipment_row_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_equipment ALTER COLUMN equipment_row_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_equipment_equipment_row_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_officer; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_officer (
    proposal_officer_id bigint NOT NULL,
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
-- Name: proposal_officer_proposal_officer_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_officer ALTER COLUMN proposal_officer_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_officer_proposal_officer_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_proposal_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal ALTER COLUMN proposal_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_proposal_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_schedule; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_schedule (
    schedule_id bigint NOT NULL,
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
-- Name: proposal_schedule_schedule_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_schedule ALTER COLUMN schedule_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_schedule_schedule_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_section; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_section (
    ps_id bigint NOT NULL,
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
-- Name: proposal_section_ps_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_section ALTER COLUMN ps_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_section_ps_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_section_snapshot; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_section_snapshot (
    snapshot_id bigint NOT NULL,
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
-- Name: proposal_section_snapshot_snapshot_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_section_snapshot ALTER COLUMN snapshot_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_section_snapshot_snapshot_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_submission; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_submission (
    submission_event_id bigint NOT NULL,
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
-- Name: proposal_submission_submission_event_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_submission ALTER COLUMN submission_event_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_submission_submission_event_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_team_member; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_team_member (
    team_member_id bigint NOT NULL,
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
-- Name: proposal_team_member_team_member_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_team_member ALTER COLUMN team_member_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_team_member_team_member_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: proposal_version; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.proposal_version (
    version_id bigint NOT NULL,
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
-- Name: proposal_version_version_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.proposal_version ALTER COLUMN version_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.proposal_version_version_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: submission_import_row; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.submission_import_row (
    import_row_id bigint NOT NULL,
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
-- Name: submission_import_row_import_row_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.submission_import_row ALTER COLUMN import_row_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.submission_import_row_import_row_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tac_agenda_item; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.tac_agenda_item (
    agenda_item_id bigint NOT NULL,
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
-- Name: tac_agenda_item_agenda_item_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.tac_agenda_item ALTER COLUMN agenda_item_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.tac_agenda_item_agenda_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tac_decision; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.tac_decision (
    decision_id bigint NOT NULL,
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
-- Name: tac_decision_decision_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.tac_decision ALTER COLUMN decision_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.tac_decision_decision_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tac_meeting; Type: TABLE; Schema: pragati; Owner: digi_user
--

CREATE TABLE pragati.tac_meeting (
    meeting_id bigint NOT NULL,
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
-- Name: tac_meeting_meeting_id_seq; Type: SEQUENCE; Schema: pragati; Owner: digi_user
--

ALTER TABLE pragati.tac_meeting ALTER COLUMN meeting_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME pragati.tac_meeting_meeting_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: project; Type: TABLE; Schema: proj; Owner: digi_user
--

CREATE TABLE proj.project (
    project_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    work_centre_id bigint,
    department_id bigint,
    category_id bigint,
    project_type_id bigint,
    accession_no text,
    title text NOT NULL,
    completed_on date,
    status text DEFAULT 'COMPLETED'::text NOT NULL
);


ALTER TABLE proj.project OWNER TO digi_user;

--
-- Name: project_feedback; Type: TABLE; Schema: proj; Owner: digi_user
--

CREATE TABLE proj.project_feedback (
    feedback_id bigint NOT NULL,
    project_id bigint NOT NULL,
    rating numeric(2,1),
    comments text,
    given_by bigint,
    given_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE proj.project_feedback OWNER TO digi_user;

--
-- Name: project_feedback_feedback_id_seq; Type: SEQUENCE; Schema: proj; Owner: digi_user
--

ALTER TABLE proj.project_feedback ALTER COLUMN feedback_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME proj.project_feedback_feedback_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: project_project_id_seq; Type: SEQUENCE; Schema: proj; Owner: digi_user
--

ALTER TABLE proj.project ALTER COLUMN project_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME proj.project_project_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: report_publication; Type: TABLE; Schema: proj; Owner: digi_user
--

CREATE TABLE proj.report_publication (
    report_id bigint NOT NULL,
    project_id bigint NOT NULL,
    document_id bigint,
    published_at timestamp with time zone,
    title text
);


ALTER TABLE proj.report_publication OWNER TO digi_user;

--
-- Name: report_publication_report_id_seq; Type: SEQUENCE; Schema: proj; Owner: digi_user
--

ALTER TABLE proj.report_publication ALTER COLUMN report_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME proj.report_publication_report_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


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
    export_id bigint NOT NULL,
    institute_id bigint NOT NULL,
    user_id bigint,
    report_code text NOT NULL,
    filters jsonb,
    export_format text,
    requested_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE rpt.export_log OWNER TO digi_user;

--
-- Name: export_log_export_id_seq; Type: SEQUENCE; Schema: rpt; Owner: digi_user
--

ALTER TABLE rpt.export_log ALTER COLUMN export_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME rpt.export_log_export_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_instance; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_instance (
    instance_id bigint NOT NULL,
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
    stage_id bigint NOT NULL,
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
    matrix_id bigint NOT NULL,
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
-- Name: approval_matrix_matrix_id_seq; Type: SEQUENCE; Schema: wf; Owner: digi_user
--

ALTER TABLE wf.approval_matrix ALTER COLUMN matrix_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME wf.approval_matrix_matrix_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_definition; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_definition (
    workflow_id bigint NOT NULL,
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
-- Name: workflow_definition_workflow_id_seq; Type: SEQUENCE; Schema: wf; Owner: digi_user
--

ALTER TABLE wf.workflow_definition ALTER COLUMN workflow_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME wf.workflow_definition_workflow_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_event_log; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_event_log (
    event_id bigint NOT NULL,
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
-- Name: workflow_event_log_event_id_seq; Type: SEQUENCE; Schema: wf; Owner: digi_user
--

ALTER TABLE wf.workflow_event_log ALTER COLUMN event_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME wf.workflow_event_log_event_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_instance_instance_id_seq; Type: SEQUENCE; Schema: wf; Owner: digi_user
--

ALTER TABLE wf.workflow_instance ALTER COLUMN instance_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME wf.workflow_instance_instance_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_stage_stage_id_seq; Type: SEQUENCE; Schema: wf; Owner: digi_user
--

ALTER TABLE wf.workflow_stage ALTER COLUMN stage_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME wf.workflow_stage_stage_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_task; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_task (
    task_id bigint NOT NULL,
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
-- Name: workflow_task_task_id_seq; Type: SEQUENCE; Schema: wf; Owner: digi_user
--

ALTER TABLE wf.workflow_task ALTER COLUMN task_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME wf.workflow_task_task_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_transition; Type: TABLE; Schema: wf; Owner: digi_user
--

CREATE TABLE wf.workflow_transition (
    transition_id bigint NOT NULL,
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
-- Name: workflow_transition_transition_id_seq; Type: SEQUENCE; Schema: wf; Owner: digi_user
--

ALTER TABLE wf.workflow_transition ALTER COLUMN transition_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME wf.workflow_transition_transition_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Data for Name: audit_log; Type: TABLE DATA; Schema: audit; Owner: digi_user
--

COPY audit.audit_log (audit_id, occurred_at, institute_id, actor_user_id, action, schema_name, entity_type, entity_id, old_values, new_values, ip_address, request_id) FROM stdin;
1	2026-11-27 10:05:52.258754+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
2	2026-11-27 10:08:34.798975+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
3	2026-11-27 10:08:37.44726+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
4	2026-11-27 10:08:43.528834+00	\N	17	logout	app	user	17	\N	{}	\N	\N
5	2026-11-27 10:08:45.700478+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "100003", "method": "local"}	\N	\N
6	2026-11-27 10:08:53.772967+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "100003", "method": "local"}	\N	\N
7	2026-11-27 10:10:09.437253+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
8	2026-11-27 10:14:37.899813+00	\N	18	logout	app	user	18	\N	{}	\N	\N
9	2026-11-27 10:14:41.73413+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "1000010", "method": "local"}	\N	\N
10	2026-11-27 10:14:44.972466+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
11	2026-11-30 16:15:00.854429+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
12	2026-12-02 10:32:03.562132+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
13	2026-12-02 10:32:24.094266+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
14	2026-12-02 11:21:01.531428+00	\N	17	logout	app	user	17	\N	{}	\N	\N
15	2026-12-02 11:21:07.209965+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
16	2026-12-02 12:03:39.166819+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
17	2026-12-02 12:08:57.607704+00	\N	17	logout	app	user	17	\N	{}	\N	\N
18	2026-12-02 12:09:21.333233+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
19	2026-12-02 12:09:29.021965+00	\N	17	logout	app	user	17	\N	{}	\N	\N
20	2026-12-02 12:09:34.46859+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
21	2026-12-03 05:27:11.202058+00	\N	17	logout	app	user	17	\N	{}	\N	\N
22	2026-12-03 05:27:24.338729+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
23	2026-12-03 05:27:34.797892+00	\N	17	logout	app	user	17	\N	{}	\N	\N
24	2026-12-03 05:27:41.608588+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
25	2026-12-03 05:27:58.087243+00	\N	17	logout	app	user	17	\N	{}	\N	\N
26	2026-12-03 05:28:10.566754+00	\N	\N	login_failed	app	user	\N	\N	{"cpf": "100003", "method": "local"}	\N	\N
27	2026-12-03 05:28:22.015456+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
28	2026-12-03 05:28:34.733391+00	\N	18	logout	app	user	18	\N	{}	\N	\N
29	2026-12-03 05:28:44.559142+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
30	2026-12-03 05:28:46.960566+00	\N	17	logout	app	user	17	\N	{}	\N	\N
31	2026-12-03 05:28:56.749254+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
32	2026-12-03 05:29:12.072166+00	\N	18	logout	app	user	18	\N	{}	\N	\N
33	2026-12-03 05:29:18.062705+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
34	2026-12-03 05:42:54.533729+00	\N	17	logout	app	user	17	\N	{}	\N	\N
35	2026-12-03 05:43:26.421099+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
36	2026-12-03 05:44:02.562+00	\N	17	logout	app	user	17	\N	{}	\N	\N
37	2026-12-03 05:44:17.524849+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
38	2026-12-03 05:44:21.514231+00	\N	17	logout	app	user	17	\N	{}	\N	\N
39	2026-12-03 05:44:31.172642+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
40	2026-12-03 06:00:32.349077+00	\N	18	logout	app	user	18	\N	{}	\N	\N
41	2026-12-03 06:03:22.698715+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
42	2026-12-03 06:04:08.85598+00	\N	18	logout	app	user	18	\N	{}	\N	\N
43	2026-12-03 06:04:14.210489+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
44	2026-12-03 13:25:31.135595+00	\N	17	logout	app	user	17	\N	{}	\N	\N
45	2026-12-03 13:25:37.04794+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
46	2026-12-03 13:47:53.8432+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
47	2026-12-04 03:58:59.322197+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
48	2026-12-04 04:15:07.696946+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
49	2026-12-04 04:15:11.480908+00	\N	17	logout	app	user	17	\N	{}	\N	\N
50	2026-12-04 04:15:12.918414+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
51	2026-12-04 04:15:16.509273+00	\N	17	logout	app	user	17	\N	{}	\N	\N
52	2026-12-04 10:08:05.027499+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
53	2026-12-05 02:58:25.156791+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
54	2026-12-05 03:10:49.161454+00	\N	17	logout	app	user	17	\N	{}	\N	\N
55	2026-12-05 03:10:57.537827+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
56	2026-12-07 04:31:12.252278+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
57	2026-12-07 04:31:17.054459+00	\N	17	logout	app	user	17	\N	{}	\N	\N
58	2026-12-07 06:39:52.965402+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
59	2026-12-07 06:39:59.683773+00	\N	17	logout	app	user	17	\N	{}	\N	\N
60	2026-12-07 06:40:10.270412+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
61	2026-12-07 10:05:36.771896+00	\N	18	logout	app	user	18	\N	{}	\N	\N
62	2026-12-07 10:05:45.65228+00	\N	16	login	app	user	16	\N	{"method": "local"}	\N	\N
63	2026-12-07 10:24:45.108075+00	\N	16	logout	app	user	16	\N	{}	\N	\N
64	2026-12-07 10:24:51.198811+00	\N	17	login	app	user	17	\N	{"method": "local"}	\N	\N
65	2026-12-07 10:33:40.937723+00	\N	17	logout	app	user	17	\N	{}	\N	\N
66	2026-12-07 10:33:50.489539+00	\N	18	login	app	user	18	\N	{"method": "local"}	\N	\N
\.


--
-- Data for Name: access_request; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.access_request (access_request_id, institute_id, user_id, work_centre_id, requested_role_id, requested_by, requested_at, justification, status, decided_by, decided_at, decision_remarks) FROM stdin;
1	3	19	7	30	19	2026-11-27 10:05:24.403439+00	Need unscheduled submission rights for Chemistry Lab	PENDING	\N	\N	\N
2	3	20	7	27	20	2026-11-27 10:05:24.403439+00	Viewer access for Well Services section	PENDING	\N	\N	\N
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
3	IPEOT	IPEOT	\N	\N	\N	\N	Asia/Kolkata	4	ACTIVE	\N	2026-11-27 10:05:07.468576+00	\N	2026-11-27 10:05:07.468576+00	\N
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
3	M1_AUTH	t	2026-11-27
3	M2_AWP	t	2026-11-27
3	M3_WF	t	2026-11-27
3	M4_NOTIF	t	2026-11-27
3	M5_DOC	t	2026-11-27
3	M6_MIS	t	2026-11-27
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
\.


--
-- Data for Name: permission; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.permission (permission_id, permission_code, module_code, description) FROM stdin;
31	PROPOSAL_SUBMIT_SCHEDULED	M2_AWP	Submit scheduled AWP proposals
32	PROPOSAL_SUBMIT_UNSCHEDULED	M2_AWP	Submit unscheduled requests
33	PROPOSAL_READ	M2_AWP	View proposals for work centre
34	PROPOSAL_REWORK	M2_AWP	Rework returned proposals
35	PROPOSAL_VET_REJECTION	M2_AWP	Vet I/C rejection
36	WC_USER_AUTHORIZE	M1_AUTH	Authorise WC officers
37	WC_VIEWER_GRANT	M1_AUTH	Grant viewer access
38	WC_ACTION_ASSIGN	M4_NOTIF	Assign IPEOT action to officer
39	WC_ACTION_EXTENSION_REQUEST	M4_NOTIF	Request more time on action
40	HANDOVER_INITIATE	M1_AUTH	Initiate coordinator handover
41	HANDOVER_APPROVE	M1_AUTH	Approve coordinator handover
42	NOTIF_READ	M4_NOTIF	Read notifications
43	HISTORY_READ	M6_MIS	View project history
44	DASHBOARD_WC	M6_MIS	WC coordinator dashboard
45	SYS_ADMIN	M1_AUTH	System administration
46	PCC_DASHBOARD	M2_AWP	PCC dashboard
47	PCC_PROJECT_CENTER	M2_AWP	Project Center inbox — forward / return
48	PCC_ACTIONS_READ	M2_AWP	Actions taken register
49	PCC_CYCLE_MANAGE	M2_AWP	Open / extend / close AWP cycles
50	PCC_TAC_MANAGE	M2_AWP	TAC agenda and decisions
51	PCC_MIS_READ	M6_MIS	MIS and project register
52	PCC_WORK_CENTRES	M1_AUTH	Work centre coordinator master
53	PCC_DELEGATE	M1_AUTH	Delegate PCC role
54	PCC_AUDIT_READ	M6_MIS	Read audit trail
55	PCC_KNOWLEDGE_READ	M6_MIS	Knowledge search (stub)
56	PCC_REPORTS_READ	M6_MIS	Reports & closure (Phase 2 ready)
\.


--
-- Data for Name: persona; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.persona (persona_id, persona_code, persona_name, description) FROM stdin;
15	MANAGEMENT_READONLY	Management	\N
16	WC_COORDINATOR	Work Centre Coordinator	Submits scheduled AWP; manages WC access and handover
17	PROPOSAL_INITIATOR	Proposal Initiator	L-2 / L-3 unscheduled submitters
18	PCC_CELL	PCC / AWP Cell	Routes and consolidates AWP
19	DEPT_IC	Department In-charge	Review, schedule, mark short-term, allot CI
20	DEPT_HOD	Head of Department	Endorse / authorise
21	APPROVING_AUTHORITY	Approving Authority	HOI / TAC / Director
\.


--
-- Data for Name: role; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.role (role_id, institute_id, role_code, role_name, persona_id, role_scope, description, is_system, is_active) FROM stdin;
25	\N	SYS_ADMIN	System Administrator	15	INSTITUTE	\N	t	t
26	\N	WC_L1	Asset Manager / L-1	15	WORK_CENTRE	Handover approver	t	t
27	\N	WC_VIEWER	Work Centre Viewer	15	WORK_CENTRE	Status and reports only	t	t
28	\N	WC_COORDINATOR	Work Centre Coordinator	16	WORK_CENTRE	AWP coordinator for a work centre	t	t
29	\N	WC_L2	L-2 Proposal Initiator	17	WORK_CENTRE	Unscheduled submitter	t	t
30	\N	L3_PROPOSER	L-3 Proposal Initiator	17	WORK_CENTRE	Unscheduled submitter	t	t
31	\N	PCC_AWP_CELL	PCC AWP Cell	18	INSTITUTE	PCC coordinator	t	t
32	\N	DEPT_IC	Department In-charge	19	DEPARTMENT	I/C	t	t
33	\N	DEPT_HOD	Head of Department	20	DEPARTMENT	HOD	t	t
34	\N	DIRECTOR	Director	21	INSTITUTE	Director	t	t
35	\N	TAC_MEMBER	TAC Member	21	INSTITUTE	TAC	t	t
36	\N	HOI	Head of Institute	21	INSTITUTE	HOI	t	t
\.


--
-- Data for Name: role_grant_rule; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.role_grant_rule (rule_id, institute_id, grantor_role_id, grantable_role_id, scope_rule, is_active) FROM stdin;
7	3	28	30	SAME_WORK_CENTRE	t
8	3	28	29	SAME_WORK_CENTRE	t
9	3	28	27	SAME_WORK_CENTRE	t
\.


--
-- Data for Name: role_permission; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.role_permission (role_id, permission_id) FROM stdin;
31	46
31	47
31	48
31	49
31	50
31	51
31	52
31	53
31	54
31	55
31	56
31	33
31	42
31	43
28	31
28	32
28	33
28	34
28	35
28	36
28	37
28	38
28	39
28	40
28	42
28	43
28	44
30	32
30	33
30	42
27	33
27	42
27	43
26	33
26	41
26	42
26	43
25	31
25	32
25	33
25	34
25	35
25	36
25	37
25	38
25	39
25	40
25	41
25	42
25	43
25	44
25	45
\.


--
-- Data for Name: user_account; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.user_account (user_id, cpf_no, sso_principal, full_name, email, mobile_no, designation, grade_level, work_centre_id, sap_employee_id, home_institute_id, is_active, last_login_at, created_at, created_by, updated_at, updated_by, org_unit_name, password_hash) FROM stdin;
19	100011	100011	Anita Shah	anita.shah@ongc.co.in	9999900011	CE (Chem)	\N	7	\N	3	t	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Chemistry Lab	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
20	100012	100012	Vikram Patel	vikram.patel@ongc.co.in	9999900012	EE (P)	\N	7	\N	3	t	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Well Services	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
21	100013	100013	Suresh Desai	suresh.desai@ongc.co.in	9999900013	DGM (P)	\N	7	\N	3	t	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Asset Manager	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
22	100014	100014	Incoming Coord	incoming.coord@ongc.co.in	9999900014	SE (P)	\N	7	\N	3	t	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Surface Team	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
16	100001	100001	Portal Admin	admin@ipeot.local	9999900001	GM (IT)	\N	\N	\N	3	t	2026-12-07 10:05:45.649939+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	IPEOT HQ	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
17	100002	100002	PCC Officer	pcc@ipeot.local	9999900002	Manager (PCC)	\N	\N	\N	3	t	2026-12-07 10:24:51.197256+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	PCC Cell	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
18	100010	100010	Rakesh Mehta	rakesh.mehta@ongc.co.in	9999900010	CE (P)	\N	7	\N	3	t	2026-12-07 10:33:50.486697+00	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	Surface Team	$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi
\.


--
-- Data for Name: user_institute_membership; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.user_institute_membership (user_id, institute_id, is_default, status, joined_on) FROM stdin;
16	3	t	ACTIVE	2026-11-27
17	3	t	ACTIVE	2026-11-27
18	3	t	ACTIVE	2026-11-27
19	3	t	ACTIVE	2026-11-27
20	3	t	ACTIVE	2026-11-27
21	3	t	ACTIVE	2026-11-27
22	3	t	ACTIVE	2026-11-27
\.


--
-- Data for Name: user_role_assignment; Type: TABLE DATA; Schema: core; Owner: digi_user
--

COPY core.user_role_assignment (assignment_id, institute_id, user_id, role_id, department_id, work_centre_id, valid_from, valid_to, is_delegation, delegated_from_assignment_id, delegation_reason, granted_by_user_id, granted_via_request_id, is_active, created_at, created_by, updated_at, updated_by, scope_installation_ids, revoked_at, revoked_by, revoke_reason) FROM stdin;
1	3	16	25	\N	\N	2024-04-01	\N	f	\N	\N	16	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N
2	3	17	31	\N	\N	2024-04-01	\N	f	\N	\N	16	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N
3	3	18	28	\N	7	2024-04-01	\N	f	\N	\N	16	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N
4	3	19	30	\N	7	2024-04-01	\N	f	\N	\N	16	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N
5	3	20	27	\N	7	2024-04-01	\N	f	\N	\N	16	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N
6	3	21	26	\N	7	2024-04-01	\N	f	\N	\N	16	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N	{}	\N	\N	\N
\.


--
-- Data for Name: allowed_file_type; Type: TABLE DATA; Schema: doc; Owner: digi_user
--

COPY doc.allowed_file_type (institute_id, file_ext, mime_type, max_size_mb, is_active) FROM stdin;
3	pdf	application/pdf	50	t
3	docx	application/vnd.openxmlformats-officedocument.wordprocessingml.document	50	t
3	xlsx	application/vnd.openxmlformats-officedocument.spreadsheetml.sheet	50	t
3	pptx	application/vnd.openxmlformats-officedocument.presentationml.presentation	50	t
3	png	image/png	50	t
3	jpg	image/jpeg	50	t
\.


--
-- Data for Name: document; Type: TABLE DATA; Schema: doc; Owner: digi_user
--

COPY doc.document (document_id, institute_id, document_kind, title, current_version_id, is_deleted, created_at, created_by, updated_at, updated_by) FROM stdin;
\.


--
-- Data for Name: document_version; Type: TABLE DATA; Schema: doc; Owner: digi_user
--

COPY doc.document_version (version_id, institute_id, document_id, version_no, file_name, mime_type, size_bytes, sha256, storage_provider, storage_key, av_scan_status, uploaded_by, uploaded_at, change_note) FROM stdin;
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
3	7	28
3	8	28
3	8	29
3	8	30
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

COPY master.department (department_id, institute_id, department_code, department_name, department_kind, parent_department_id, sap_org_code, is_active, created_at, created_by, updated_at, updated_by) FROM stdin;
17	3	D1	Department-I (Reservoir)	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
18	3	D2	Department-II (Drilling)	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
19	3	D3	Department-III (Production / Corrosion)	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
20	3	D4	Department-IV (Process)	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
21	3	D5	Department-V (Environment)	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
22	3	D6	Department-VI (Materials)	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
23	3	D7	Department-VII (Analytics)	TECHNICAL	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
24	3	PCC	PCC Support Cell	SUPPORT	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
\.


--
-- Data for Name: financial_year; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.financial_year (fy_id, fy_label, start_date, end_date) FROM stdin;
5	2026-27	2026-04-01	2027-03-31
6	2027-28	2027-04-01	2028-03-31
\.


--
-- Data for Name: form_field; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.form_field (field_id, section_id, field_key, name, label, field_type, placeholder, required, default_value, options, "position", version_column, created_at, updated_at) FROM stdin;
1	3	field-title	title	Project title	text	\N	t	\N	\N	1	title	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
2	2	field-background	backgroundReasons	Background and reasons	richtext	\N	t	\N	\N	1	background_reasons	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
3	1	field-installation	installationText	Installation	text	GGS, CTF, or platform	f	\N	\N	1	installation_text	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
4	6	field-scope	scopeOfWork	Scope of work	richtext	\N	t	\N	\N	1	scope_of_work	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
5	5	field-deliverables	expectedDeliverables	Expected deliverables	richtext	\N	f	\N	\N	1	expected_deliverables	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
6	4	field-benefit	envisagedBenefit	Envisaged benefit	richtext	\N	f	\N	\N	1	envisaged_benefit	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
7	10	field-urgency	urgencyJustification	Urgency justification	richtext	\N	t	\N	\N	1	urgency_justification	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
8	9	field-required-by	requiredByDate	Required by	date	\N	f	\N	\N	1	required_by_date	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
9	8	field-samples	samplesToSend	Samples to send	boolean	\N	f	\N	\N	1	samples_to_send	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
10	7	field-sample-description	sampleDescription	Sample description	text	\N	f	\N	\N	1	sample_description	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
11	11	field-equipment	equipment	Equipment	table	\N	f	\N	\N	1	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
\.


--
-- Data for Name: form_field_column; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.form_field_column (column_id, field_id, column_key, name, label, column_type, placeholder, required, default_value, options, "position", formula, width, alignment, validation_rules, notes, created_at, updated_at) FROM stdin;
1	11	col-5	details	Details	text	\N	f	\N	\N	5	\N	220	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
2	11	col-4	tag_no	Tag no.	text	\N	f	\N	\N	4	\N	100	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
3	11	col-3	model	Model	text	\N	f	\N	\N	3	\N	120	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
4	11	col-2	make	Make	text	\N	f	\N	\N	2	\N	120	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
5	11	col-1	equipment_name	Equipment	text	\N	f	\N	\N	1	\N	180	left	\N	\N	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
\.


--
-- Data for Name: form_page; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.form_page (page_id, institute_id, page_key, name, required, "position", applies_to, created_at, updated_at) FROM stdin;
1	3	proposal	Proposal	t	1	{SCHEDULED,UNSCHEDULED,SHORT_TERM}	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
2	3	study	Study	t	2	{SCHEDULED,UNSCHEDULED,SHORT_TERM}	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
3	3	urgency	Urgency and samples	t	3	{UNSCHEDULED,SHORT_TERM}	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
4	3	equipment	Equipment	f	4	{SCHEDULED,UNSCHEDULED,SHORT_TERM}	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
\.


--
-- Data for Name: form_section; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.form_section (section_id, page_id, prefix, name, roles, "position", created_at, updated_at) FROM stdin;
1	1	1c	Installation	{"rw": ["proposer"]}	3	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
2	1	1b	Background and reasons	{"rw": ["proposer"]}	2	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
3	1	1a	Proposal title	{"rw": ["proposer"]}	1	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
4	2	2c	Envisaged benefit	{"rw": ["proposer"]}	3	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
5	2	2b	Expected deliverables	{"rw": ["proposer"]}	2	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
6	2	2a	Scope of work	{"rw": ["proposer"]}	1	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
7	3	3d	Sample description	{"rw": ["proposer"]}	4	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
8	3	3c	Samples to send	{"rw": ["proposer"]}	3	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
9	3	3b	Required by	{"rw": ["proposer"]}	2	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
10	3	3a	Urgency justification	{"rw": ["proposer"]}	1	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
11	4	4a	Equipment	{"rw": ["proposer"]}	1	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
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
7	7	CTF	Central Tank Farm	CTF	t
8	7	GGS-IV	GGS-IV	GGS	t
9	7	GGS-III	GGS-III	GGS	t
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
7	3	SCHEDULED	Scheduled (AWP)	t	t	t
8	3	UNSCHEDULED	Unscheduled	f	t	t
9	3	SHORT_TERM	Short-term	f	f	t
\.


--
-- Data for Name: project_type; Type: TABLE DATA; Schema: master; Owner: digi_user
--

COPY master.project_type (project_type_id, institute_id, department_id, type_code, type_name, description, is_active) FROM stdin;
9	3	19	SM	Scale Mitigation (SM)	\N	t
10	3	19	CA	Corrosivity Assessment (CA)	\N	t
11	3	19	HE	Heat Exchanger Adequacy (HE)	\N	t
12	3	19	IN	Inhibitor Evaluation (IN)	\N	t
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
7	MEH	Mehsana Asset	ASSET	\N	\N	Western	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	\N
8	AHM	Ahmedabad Asset	ASSET	\N	\N	Western	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	\N
9	IPS	IPEOT Services	SERVICES	\N	\N	Western	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	\N
\.


--
-- Data for Name: notification; Type: TABLE DATA; Schema: notif; Owner: digi_user
--

COPY notif.notification (notification_id, institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, scheduled_at, sent_at, read_at, retry_count, last_error, created_at, notification_type, due_at) FROM stdin;
1	3	18	UPDATE	IN_APP	Proposal received by PCC	IPEOT/AWP/26-27/0001 routed to Dept-III.	PROPOSAL	1	UNREAD	\N	2026-11-27 10:05:24.403439+00	\N	0	\N	2026-11-27 10:05:24.403439+00	Update	\N
2	3	18	WC_ACTION_DUE	IN_APP	Review: coupon data required	I/C has requested corrosion coupon data for IPEOT/AWP/26-27/0001. Reply by due date.	PROPOSAL	1	UNREAD	\N	2026-11-27 10:05:24.403439+00	\N	0	\N	2026-11-27 10:05:24.403439+00	Review	2026-12-02 10:05:24.403439+00
3	3	18	ASSET_SUBMISSION	IN_APP	New unscheduled submission	IPEOT/UNS/26-27/0036 submitted by Anita Shah (Chemistry Lab).	PROPOSAL	5	UNREAD	\N	2026-11-27 10:05:24.403439+00	\N	0	\N	2026-11-27 10:05:24.403439+00	Asset submission	\N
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
18	3	t	f	t	09:00:00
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
1	3	AWP-2027-28	6	IPEOT AWP 2027-28	Scheduled projects are submitted by the work centre coordinator during the open window.	CLOSED	2026-10-31 18:30:00+00	2026-12-15 12:00:00+00	\N	17	2026-11-01 03:30:00+00	2026-12-02 17:35:04.704322+00	2026-11-27 10:05:24.403439+00	\N	2026-12-02 17:35:04.704322+00	17	\N
\.


--
-- Data for Name: awp_cycle_window; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_cycle_window (window_id, institute_id, cycle_id, window_type, department_id, work_centre_id, starts_at, ends_at, extension_reason, created_by) FROM stdin;
1	3	1	SUBMISSION	\N	\N	2026-10-31 18:30:00+00	2026-12-15 12:00:00+00	\N	17
\.


--
-- Data for Name: awp_cycle_work_centre; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.awp_cycle_work_centre (cycle_work_centre_id, institute_id, cycle_id, work_centre_id, coordinator_user_id, link_shared_at, acknowledged_at, nil_return) FROM stdin;
1	3	1	7	18	2026-11-01 03:30:00+00	2026-11-03 03:30:00+00	f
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
1	3	1	7	{"proposedBy": "Mehsana Asset", "coordinatorCpf": "100010", "workCentreType": "Asset", "coordinatorName": "Rakesh Mehta"}	3	f	\N	\N	\N	18	\N	DRAFT	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00
\.


--
-- Data for Name: proposal; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal (proposal_id, institute_id, proposal_no, acknowledgement_no, cycle_id, category_id, original_category_id, department_id, project_type_id, work_centre_id, installation_id, submitted_by, submitted_role_id, wc_coordinator_user_id, status, current_version_id, workflow_instance_id, referred_mid_year, short_term_marked_by, short_term_marked_at, first_submitted_at, last_submitted_at, decided_at, final_outcome_remarks, created_at, created_by, updated_at, updated_by, submission_id, follow_up_of_proposal_id) FROM stdin;
1	3	IPEOT/AWP/26-27/0001	\N	1	7	7	19	10	7	\N	18	28	18	SUBMITTED	1	1	f	\N	\N	2026-11-26 10:05:24.403439+00	2026-11-26 10:05:24.403439+00	\N	\N	2026-11-27 10:05:24.403439+00	18	2026-11-27 10:05:24.403439+00	\N	1	\N
2	3	IPEOT/AWP/26-27/0002	\N	1	7	7	19	10	7	\N	18	28	18	SUBMITTED	2	2	f	\N	\N	2026-11-25 10:05:24.403439+00	2026-11-25 10:05:24.403439+00	\N	\N	2026-11-27 10:05:24.403439+00	18	2026-11-27 10:05:24.403439+00	\N	1	\N
3	3	IPEOT/AWP/26-27/0003	\N	1	7	7	19	10	7	\N	18	28	18	DRAFT	3	\N	f	\N	\N	\N	\N	\N	\N	2026-11-27 10:05:24.403439+00	18	2026-11-27 10:05:24.403439+00	\N	1	\N
4	3	IPEOT/AWP/26-27/0004	\N	1	7	7	19	10	7	\N	18	28	18	RETURNED	4	3	f	\N	\N	2026-11-23 10:05:24.403439+00	2026-11-23 10:05:24.403439+00	\N	\N	2026-11-27 10:05:24.403439+00	18	2026-11-27 10:05:24.403439+00	\N	1	\N
5	3	IPEOT/UNS/26-27/0036	\N	\N	8	8	19	10	7	\N	19	30	18	SUBMITTED	5	4	f	\N	\N	2026-11-27 08:05:24.403439+00	2026-11-27 08:05:24.403439+00	\N	\N	2026-11-27 10:05:24.403439+00	19	2026-11-27 10:05:24.403439+00	\N	\N	\N
\.


--
-- Data for Name: proposal_clarification; Type: TABLE DATA; Schema: pragati; Owner: digi_user
--

COPY pragati.proposal_clarification (clarification_id, institute_id, proposal_id, version_id, raised_by, raised_to, raised_at, question, due_at, responded_at, response, status, request_type, from_role_id, assigned_to_user_id, extension_requested_till, extension_status, actioned_at) FROM stdin;
1	3	1	1	17	18	2026-11-27 10:05:24.403439+00	Please attach latest corrosion coupon data for the last 6 months and confirm sample availability.	2026-12-02 10:05:24.403439+00	\N	\N	OPEN	DATA	32	\N	\N	\N	\N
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
1	3	1	18	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9999900010
2	3	2	18	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9999900010
3	3	3	18	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9999900010
4	3	4	18	100010	PROJECT_COORDINATOR	t	Rakesh Mehta	CE (P)	9999900010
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
1	3	1	1	3	{"contents": [{"id": 1, "name": "title", "type": "text", "label": "Project title", "value": "Corrosivity assessment of GGS-II trunk lines", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
2	3	2	2	3	{"contents": [{"id": 1, "name": "title", "type": "text", "label": "Project title", "value": "Scale mitigation study — produced water reinjection, CTF", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
3	3	3	3	3	{"contents": [{"id": 1, "name": "title", "type": "text", "label": "Project title", "value": "Heat exchanger adequacy check, GGS-III", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
4	3	4	4	3	{"contents": [{"id": 1, "name": "title", "type": "text", "label": "Project title", "value": "Inhibitor performance evaluation, MEH wells", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
5	3	5	5	3	{"contents": [{"id": 1, "name": "title", "type": "text", "label": "Project title", "value": "Scaling in produced water re-injection line, CTF", "required": true}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
6	3	1	1	2	{"contents": [{"id": 2, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Field challenges observed during FY 2025-26 operations.", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
7	3	2	2	2	{"contents": [{"id": 2, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Field challenges observed during FY 2025-26 operations.", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
8	3	3	3	2	{"contents": [{"id": 2, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Field challenges observed during FY 2025-26 operations.", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
9	3	4	4	2	{"contents": [{"id": 2, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Field challenges observed during FY 2025-26 operations.", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
10	3	5	5	2	{"contents": [{"id": 2, "name": "backgroundReasons", "type": "richtext", "label": "Background and reasons", "value": "Severe scaling observed in reinjection header.", "required": true}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
11	3	1	1	1	{"contents": [{"id": 3, "name": "installationText", "type": "text", "label": "Installation", "value": "GGS-III / CTF", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
12	3	2	2	1	{"contents": [{"id": 3, "name": "installationText", "type": "text", "label": "Installation", "value": "GGS-III / CTF", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
13	3	3	3	1	{"contents": [{"id": 3, "name": "installationText", "type": "text", "label": "Installation", "value": "GGS-III / CTF", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
14	3	4	4	1	{"contents": [{"id": 3, "name": "installationText", "type": "text", "label": "Installation", "value": "GGS-III / CTF", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
15	3	5	5	1	{"contents": [{"id": 3, "name": "installationText", "type": "text", "label": "Installation", "required": false, "placeholder": "GGS, CTF, or platform"}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
16	3	1	1	6	{"contents": [{"id": 4, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Study scope covering sampling, lab analysis and recommendations.", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
17	3	2	2	6	{"contents": [{"id": 4, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Study scope covering sampling, lab analysis and recommendations.", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
18	3	3	3	6	{"contents": [{"id": 4, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Study scope covering sampling, lab analysis and recommendations.", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
19	3	4	4	6	{"contents": [{"id": 4, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Study scope covering sampling, lab analysis and recommendations.", "required": true}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
20	3	5	5	6	{"contents": [{"id": 4, "name": "scopeOfWork", "type": "richtext", "label": "Scope of work", "value": "Diagnose scale composition and recommend mitigation.", "required": true}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
21	3	1	1	5	{"contents": [{"id": 5, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "value": "Technical report with actionable recommendations.", "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
22	3	2	2	5	{"contents": [{"id": 5, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "value": "Technical report with actionable recommendations.", "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
23	3	3	3	5	{"contents": [{"id": 5, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "value": "Technical report with actionable recommendations.", "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
24	3	4	4	5	{"contents": [{"id": 5, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "value": "Technical report with actionable recommendations.", "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
25	3	5	5	5	{"contents": [{"id": 5, "name": "expectedDeliverables", "type": "richtext", "label": "Expected deliverables", "required": false}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
26	3	1	1	4	{"contents": [{"id": 6, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Reduced unplanned shutdowns and optimised chemical consumption.", "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
27	3	2	2	4	{"contents": [{"id": 6, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Reduced unplanned shutdowns and optimised chemical consumption.", "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
28	3	3	3	4	{"contents": [{"id": 6, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Reduced unplanned shutdowns and optimised chemical consumption.", "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
29	3	4	4	4	{"contents": [{"id": 6, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Reduced unplanned shutdowns and optimised chemical consumption.", "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
30	3	5	5	4	{"contents": [{"id": 6, "name": "envisagedBenefit", "type": "richtext", "label": "Envisaged benefit", "value": "Restore injection capacity.", "required": false}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
31	3	5	5	10	{"contents": [{"id": 7, "name": "urgencyJustification", "type": "richtext", "label": "Urgency justification", "value": "Cannot wait for next AWP — production impact within weeks.", "required": true}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
32	3	5	5	9	{"contents": [{"id": 8, "name": "requiredByDate", "type": "date", "label": "Required by", "value": "2026-12-27", "required": false}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
33	3	5	5	8	{"contents": [{"id": 9, "name": "samplesToSend", "type": "boolean", "label": "Samples to send", "value": true, "required": false}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
34	3	5	5	7	{"contents": [{"id": 10, "name": "sampleDescription", "type": "text", "label": "Sample description", "value": "Yes — 2 tubing pieces", "required": false}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
35	3	1	1	11	{"contents": [{"id": 11, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
36	3	2	2	11	{"contents": [{"id": 11, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
37	3	3	3	11	{"contents": [{"id": 11, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
38	3	4	4	11	{"contents": [{"id": 11, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	18	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
39	3	5	5	11	{"contents": [{"id": 11, "name": "equipment", "type": "table", "label": "Equipment", "value": [], "metadata": {"columns": [{"key": "equipment_name", "name": "equipment_name", "type": "text", "label": "Equipment", "notes": null, "width": 180, "formula": null, "options": null, "position": 1, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "make", "name": "make", "type": "text", "label": "Make", "notes": null, "width": 120, "formula": null, "options": null, "position": 2, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "model", "name": "model", "type": "text", "label": "Model", "notes": null, "width": 120, "formula": null, "options": null, "position": 3, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "tag_no", "name": "tag_no", "type": "text", "label": "Tag no.", "notes": null, "width": 100, "formula": null, "options": null, "position": 4, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}, {"key": "details", "name": "details", "type": "text", "label": "Details", "notes": null, "width": 220, "formula": null, "options": null, "position": 5, "required": false, "alignment": "left", "placeholder": null, "default_value": null, "validation_rules": null}]}, "required": false}]}	{}	19	2026-12-05 03:51:03.661264+00	2026-12-05 03:51:03.661264+00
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
1	3	1	1	Corrosivity assessment of GGS-II trunk lines	\N	Study scope covering sampling, lab analysis and recommendations.	Technical report with actionable recommendations.	{}	\N	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	18	\N	Field challenges observed during FY 2025-26 operations.	Reduced unplanned shutdowns and optimised chemical consumption.	\N	\N	\N	\N	GGS-III / CTF	\N	\N
2	3	2	1	Scale mitigation study — produced water reinjection, CTF	\N	Study scope covering sampling, lab analysis and recommendations.	Technical report with actionable recommendations.	{}	\N	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	18	\N	Field challenges observed during FY 2025-26 operations.	Reduced unplanned shutdowns and optimised chemical consumption.	\N	\N	\N	\N	GGS-III / CTF	\N	\N
3	3	3	1	Heat exchanger adequacy check, GGS-III	\N	Study scope covering sampling, lab analysis and recommendations.	Technical report with actionable recommendations.	{}	\N	f	\N	2026-11-27 10:05:24.403439+00	18	\N	Field challenges observed during FY 2025-26 operations.	Reduced unplanned shutdowns and optimised chemical consumption.	\N	\N	\N	\N	GGS-III / CTF	\N	\N
4	3	4	1	Inhibitor performance evaluation, MEH wells	\N	Study scope covering sampling, lab analysis and recommendations.	Technical report with actionable recommendations.	{}	\N	t	2026-11-27 10:05:24.403439+00	2026-11-27 10:05:24.403439+00	18	\N	Field challenges observed during FY 2025-26 operations.	Reduced unplanned shutdowns and optimised chemical consumption.	\N	\N	\N	\N	GGS-III / CTF	\N	\N
5	3	5	1	Scaling in produced water re-injection line, CTF	\N	Diagnose scale composition and recommend mitigation.	\N	{}	\N	t	2026-11-27 08:05:24.403439+00	2026-11-27 10:05:24.403439+00	19	\N	Severe scaling observed in reinjection header.	Restore injection capacity.	Cannot wait for next AWP — production impact within weeks.	2026-12-27	t	Yes — 2 tubing pieces	\N	\N	\N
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

COPY proj.project (project_id, institute_id, work_centre_id, department_id, category_id, project_type_id, accession_no, title, completed_on, status) FROM stdin;
1	3	7	19	7	10	IPEOT/ACC/2025/0177	Corrosivity assessment, GGS-II trunk lines	2025-08-12	COMPLETED
2	3	7	19	7	10	IPEOT/ACC/2024/0091	Inhibitor screening for MEH producers	2024-11-03	COMPLETED
3	3	7	19	7	10	IPEOT/ACC/2023/0210	Scale tendency study — CTF injection water	2023-06-20	COMPLETED
\.


--
-- Data for Name: project_feedback; Type: TABLE DATA; Schema: proj; Owner: digi_user
--

COPY proj.project_feedback (feedback_id, project_id, rating, comments, given_by, given_at) FROM stdin;
1	1	4.5	Useful recommendations implemented.	18	2026-11-27 10:05:24.403439+00
\.


--
-- Data for Name: report_publication; Type: TABLE DATA; Schema: proj; Owner: digi_user
--

COPY proj.report_publication (report_id, project_id, document_id, published_at, title) FROM stdin;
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
1	3	9	\N	\N	{}	1	100	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
2	3	8	\N	\N	{}	1	100	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
3	3	7	\N	\N	{}	2	100	\N	\N	t	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
\.


--
-- Data for Name: workflow_definition; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_definition (workflow_id, institute_id, workflow_code, workflow_name, entity_type, version_no, status, effective_from, effective_to, created_at, created_by, updated_at, updated_by) FROM stdin;
1	3	AWP_UNSCHEDULED	Unscheduled proposal approval	PROPOSAL	1	ACTIVE	2026-11-27	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
2	3	AWP_SCHEDULED	Scheduled AWP proposal approval	PROPOSAL	1	ACTIVE	2026-11-27	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
3	3	WC_HANDOVER	Coordinator handover	HANDOVER	1	ACTIVE	2026-11-27	\N	2026-11-27 10:05:24.403439+00	\N	2026-11-27 10:05:24.403439+00	\N
\.


--
-- Data for Name: workflow_event_log; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_event_log (event_id, institute_id, instance_id, from_stage_id, to_stage_id, action_code, performed_by, performed_at, remarks, entity_version_id) FROM stdin;
\.


--
-- Data for Name: workflow_instance; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_instance (instance_id, institute_id, workflow_id, entity_type, entity_id, current_stage_id, status, outcome, started_by, started_at, completed_at) FROM stdin;
1	3	2	PROPOSAL	1	7	RUNNING	\N	18	2026-11-27 10:05:24.403439+00	\N
2	3	2	PROPOSAL	2	7	RUNNING	\N	18	2026-11-27 10:05:24.403439+00	\N
3	3	2	PROPOSAL	4	7	RUNNING	\N	18	2026-11-27 10:05:24.403439+00	\N
4	3	1	PROPOSAL	5	1	RUNNING	\N	19	2026-11-27 10:05:24.403439+00	\N
\.


--
-- Data for Name: workflow_stage; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_stage (stage_id, institute_id, workflow_id, stage_code, stage_name, seq_no, stage_type, assignee_rule, approver_role_id, tat_hours, tat_calendar, reminder_before_hours, escalation_after_hours, escalate_to_role_id, is_final_authority, is_active, wc_display_label, wc_progress_step) FROM stdin;
1	3	1	PCC_ROUTE	PCC routing	2	HUMAN	ROLE	31	\N	WORKING	\N	\N	\N	f	t	Received by PCC	2
2	3	1	IC_REVIEW	I/C review	4	HUMAN	ROLE	32	\N	WORKING	\N	\N	\N	f	t	With I/C	3
3	3	1	AUTHORISATION	Authorisation	5	HUMAN	ROLE	33	\N	WORKING	\N	\N	\N	f	t	Authorisation	4
4	3	1	HOD_ENDORSE	HOD endorsement	3	HUMAN	ROLE	33	\N	WORKING	\N	\N	\N	f	t	With HOD	3
5	3	1	APPROVED	Approved	6	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Execution	5
6	3	1	SUBMITTED	Submitted	1	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Submitted	1
7	3	2	PCC_ROUTE	PCC routing	2	HUMAN	ROLE	31	\N	WORKING	\N	\N	\N	f	t	Received by PCC	2
8	3	2	IC_REVIEW	I/C review	4	HUMAN	ROLE	32	\N	WORKING	\N	\N	\N	f	t	With I/C	3
9	3	2	AUTHORISATION	Authorisation	5	HUMAN	ROLE	33	\N	WORKING	\N	\N	\N	f	t	Authorisation	4
10	3	2	HOD_ENDORSE	HOD endorsement	3	HUMAN	ROLE	33	\N	WORKING	\N	\N	\N	f	t	With HOD	3
11	3	2	APPROVED	Approved	6	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Execution	5
12	3	2	SUBMITTED	Submitted	1	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Submitted	1
13	3	3	INITIATE	Initiate handover	1	HUMAN	ROLE	28	\N	WORKING	\N	\N	\N	f	t	Initiated	1
14	3	3	INCOMING_ACCEPT	Incoming accepts	2	HUMAN	USER	\N	\N	WORKING	\N	\N	\N	f	t	Incoming accept	2
15	3	3	L1_APPROVE	L-1 approves	3	HUMAN	ROLE	26	\N	WORKING	\N	\N	\N	f	t	L-1 approval	3
16	3	3	PCC_UPDATE	PCC updates master	4	HUMAN	ROLE	31	\N	WORKING	\N	\N	\N	f	t	PCC update	4
17	3	3	EFFECTIVE	Charge transferred	5	HUMAN	SYSTEM	\N	\N	WORKING	\N	\N	\N	f	t	Effective	5
\.


--
-- Data for Name: workflow_task; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_task (task_id, institute_id, instance_id, stage_id, visit_no, assigned_user_id, assigned_role_id, acting_for_user_id, status, entity_version_id, arrived_at, due_at, reminder_sent_at, escalation_level, escalated_to_user_id, escalated_at, action_code, remarks, acted_by, completed_at, elapsed_hours) FROM stdin;
1	3	1	7	1	\N	31	\N	PENDING	\N	2026-11-27 10:05:24.403439+00	\N	\N	0	\N	\N	\N	\N	\N	\N	\N
2	3	2	7	1	\N	31	\N	PENDING	\N	2026-11-27 10:05:24.403439+00	\N	\N	0	\N	\N	\N	\N	\N	\N	\N
3	3	3	7	1	\N	31	\N	PENDING	\N	2026-11-27 10:05:24.403439+00	\N	\N	0	\N	\N	\N	\N	\N	\N	\N
\.


--
-- Data for Name: workflow_transition; Type: TABLE DATA; Schema: wf; Owner: digi_user
--

COPY wf.workflow_transition (transition_id, institute_id, workflow_id, from_stage_id, action_code, to_stage_id, terminal_outcome, remarks_mandatory, creates_new_version, sets_category_code, notify_event_code) FROM stdin;
\.


--
-- Name: audit_log_audit_id_seq; Type: SEQUENCE SET; Schema: audit; Owner: digi_user
--

SELECT pg_catalog.setval('audit.audit_log_audit_id_seq', 66, true);


--
-- Name: access_request_access_request_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.access_request_access_request_id_seq', 2, true);


--
-- Name: coordinator_handover_handover_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.coordinator_handover_handover_id_seq', 1, false);


--
-- Name: institute_institute_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.institute_institute_id_seq', 3, true);


--
-- Name: permission_permission_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.permission_permission_id_seq', 56, true);


--
-- Name: persona_persona_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.persona_persona_id_seq', 21, true);


--
-- Name: role_grant_rule_rule_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.role_grant_rule_rule_id_seq', 9, true);


--
-- Name: role_role_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.role_role_id_seq', 36, true);


--
-- Name: user_account_user_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.user_account_user_id_seq', 22, true);


--
-- Name: user_role_assignment_assignment_id_seq; Type: SEQUENCE SET; Schema: core; Owner: digi_user
--

SELECT pg_catalog.setval('core.user_role_assignment_assignment_id_seq', 6, true);


--
-- Name: document_document_id_seq; Type: SEQUENCE SET; Schema: doc; Owner: digi_user
--

SELECT pg_catalog.setval('doc.document_document_id_seq', 1, false);


--
-- Name: document_version_version_id_seq; Type: SEQUENCE SET; Schema: doc; Owner: digi_user
--

SELECT pg_catalog.setval('doc.document_version_version_id_seq', 1, false);


--
-- Name: entity_document_entity_document_id_seq; Type: SEQUENCE SET; Schema: doc; Owner: digi_user
--

SELECT pg_catalog.setval('doc.entity_document_entity_document_id_seq', 1, false);


--
-- Name: api_client_api_client_id_seq; Type: SEQUENCE SET; Schema: integ; Owner: digi_user
--

SELECT pg_catalog.setval('integ.api_client_api_client_id_seq', 1, false);


--
-- Name: external_system_system_id_seq; Type: SEQUENCE SET; Schema: integ; Owner: digi_user
--

SELECT pg_catalog.setval('integ.external_system_system_id_seq', 1, false);


--
-- Name: outbox_message_message_id_seq; Type: SEQUENCE SET; Schema: integ; Owner: digi_user
--

SELECT pg_catalog.setval('integ.outbox_message_message_id_seq', 1, false);


--
-- Name: sync_run_sync_run_id_seq; Type: SEQUENCE SET; Schema: integ; Owner: digi_user
--

SELECT pg_catalog.setval('integ.sync_run_sync_run_id_seq', 1, false);


--
-- Name: committee_committee_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.committee_committee_id_seq', 1, false);


--
-- Name: committee_member_committee_member_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.committee_member_committee_member_id_seq', 1, false);


--
-- Name: department_department_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.department_department_id_seq', 24, true);


--
-- Name: financial_year_fy_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.financial_year_fy_id_seq', 6, true);


--
-- Name: form_field_column_column_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.form_field_column_column_id_seq', 5, true);


--
-- Name: form_field_field_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.form_field_field_id_seq', 11, true);


--
-- Name: form_page_page_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.form_page_page_id_seq', 4, true);


--
-- Name: form_section_section_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.form_section_section_id_seq', 11, true);


--
-- Name: holiday_holiday_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.holiday_holiday_id_seq', 1, false);


--
-- Name: installation_installation_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.installation_installation_id_seq', 9, true);


--
-- Name: lookup_value_lookup_value_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.lookup_value_lookup_value_id_seq', 1, false);


--
-- Name: project_category_category_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.project_category_category_id_seq', 9, true);


--
-- Name: project_type_project_type_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.project_type_project_type_id_seq', 12, true);


--
-- Name: proposal_form_field_form_field_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.proposal_form_field_form_field_id_seq', 1, false);


--
-- Name: work_centre_work_centre_id_seq; Type: SEQUENCE SET; Schema: master; Owner: digi_user
--

SELECT pg_catalog.setval('master.work_centre_work_centre_id_seq', 9, true);


--
-- Name: notification_notification_id_seq; Type: SEQUENCE SET; Schema: notif; Owner: digi_user
--

SELECT pg_catalog.setval('notif.notification_notification_id_seq', 3, true);


--
-- Name: notification_template_template_id_seq; Type: SEQUENCE SET; Schema: notif; Owner: digi_user
--

SELECT pg_catalog.setval('notif.notification_template_template_id_seq', 1, false);


--
-- Name: awp_consolidation_awp_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.awp_consolidation_awp_id_seq', 1, false);


--
-- Name: awp_cycle_cycle_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.awp_cycle_cycle_id_seq', 1, true);


--
-- Name: awp_cycle_window_window_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.awp_cycle_window_window_id_seq', 1, true);


--
-- Name: awp_cycle_work_centre_cycle_work_centre_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.awp_cycle_work_centre_cycle_work_centre_id_seq', 1, true);


--
-- Name: awp_item_awp_item_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.awp_item_awp_item_id_seq', 1, false);


--
-- Name: awp_publication_publication_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.awp_publication_publication_id_seq', 1, false);


--
-- Name: awp_submission_submission_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.awp_submission_submission_id_seq', 1, true);


--
-- Name: proposal_clarification_clarification_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_clarification_clarification_id_seq', 1, true);


--
-- Name: proposal_equipment_equipment_row_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_equipment_equipment_row_id_seq', 1, false);


--
-- Name: proposal_officer_proposal_officer_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_officer_proposal_officer_id_seq', 4, true);


--
-- Name: proposal_proposal_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_proposal_id_seq', 5, true);


--
-- Name: proposal_schedule_schedule_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_schedule_schedule_id_seq', 1, false);


--
-- Name: proposal_section_ps_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_section_ps_id_seq', 39, true);


--
-- Name: proposal_section_snapshot_snapshot_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_section_snapshot_snapshot_id_seq', 1, false);


--
-- Name: proposal_submission_submission_event_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_submission_submission_event_id_seq', 1, false);


--
-- Name: proposal_team_member_team_member_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_team_member_team_member_id_seq', 1, false);


--
-- Name: proposal_version_version_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.proposal_version_version_id_seq', 5, true);


--
-- Name: submission_import_row_import_row_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.submission_import_row_import_row_id_seq', 1, false);


--
-- Name: tac_agenda_item_agenda_item_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.tac_agenda_item_agenda_item_id_seq', 1, false);


--
-- Name: tac_decision_decision_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.tac_decision_decision_id_seq', 1, false);


--
-- Name: tac_meeting_meeting_id_seq; Type: SEQUENCE SET; Schema: pragati; Owner: digi_user
--

SELECT pg_catalog.setval('pragati.tac_meeting_meeting_id_seq', 1, false);


--
-- Name: project_feedback_feedback_id_seq; Type: SEQUENCE SET; Schema: proj; Owner: digi_user
--

SELECT pg_catalog.setval('proj.project_feedback_feedback_id_seq', 1, true);


--
-- Name: project_project_id_seq; Type: SEQUENCE SET; Schema: proj; Owner: digi_user
--

SELECT pg_catalog.setval('proj.project_project_id_seq', 3, true);


--
-- Name: report_publication_report_id_seq; Type: SEQUENCE SET; Schema: proj; Owner: digi_user
--

SELECT pg_catalog.setval('proj.report_publication_report_id_seq', 1, false);


--
-- Name: export_log_export_id_seq; Type: SEQUENCE SET; Schema: rpt; Owner: digi_user
--

SELECT pg_catalog.setval('rpt.export_log_export_id_seq', 1, false);


--
-- Name: approval_matrix_matrix_id_seq; Type: SEQUENCE SET; Schema: wf; Owner: digi_user
--

SELECT pg_catalog.setval('wf.approval_matrix_matrix_id_seq', 3, true);


--
-- Name: workflow_definition_workflow_id_seq; Type: SEQUENCE SET; Schema: wf; Owner: digi_user
--

SELECT pg_catalog.setval('wf.workflow_definition_workflow_id_seq', 3, true);


--
-- Name: workflow_event_log_event_id_seq; Type: SEQUENCE SET; Schema: wf; Owner: digi_user
--

SELECT pg_catalog.setval('wf.workflow_event_log_event_id_seq', 1, false);


--
-- Name: workflow_instance_instance_id_seq; Type: SEQUENCE SET; Schema: wf; Owner: digi_user
--

SELECT pg_catalog.setval('wf.workflow_instance_instance_id_seq', 4, true);


--
-- Name: workflow_stage_stage_id_seq; Type: SEQUENCE SET; Schema: wf; Owner: digi_user
--

SELECT pg_catalog.setval('wf.workflow_stage_stage_id_seq', 17, true);


--
-- Name: workflow_task_task_id_seq; Type: SEQUENCE SET; Schema: wf; Owner: digi_user
--

SELECT pg_catalog.setval('wf.workflow_task_task_id_seq', 3, true);


--
-- Name: workflow_transition_transition_id_seq; Type: SEQUENCE SET; Schema: wf; Owner: digi_user
--

SELECT pg_catalog.setval('wf.workflow_transition_transition_id_seq', 1, false);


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
-- Name: proposal_section_proposal_idx; Type: INDEX; Schema: pragati; Owner: digi_user
--

CREATE INDEX proposal_section_proposal_idx ON pragati.proposal_section USING btree (proposal_id);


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
-- Name: project project_project_type_id_fkey; Type: FK CONSTRAINT; Schema: proj; Owner: digi_user
--

ALTER TABLE ONLY proj.project
    ADD CONSTRAINT project_project_type_id_fkey FOREIGN KEY (project_type_id) REFERENCES master.project_type(project_type_id);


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

\unrestrict D10BOQXwZ27JdtoEyeQhmdR4oKHM3DKVFlD0HXfpO7CrqegVfEIDk00SghcWcUT


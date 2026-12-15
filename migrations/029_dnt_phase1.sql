-- D&T Phase 1 (Design v9, sections 13.6 and 13.7).
-- New tables carry institute_id, composite foreign keys, and the institute
-- policy in this same migration. IPEOT routing_mode stays CODE. D&T workflow
-- definitions are seeded in Phase 2, not here.
-- proj.project_milestone is unchanged. pragati.plan_milestone is the D&T baseline.

BEGIN;

-- Role check used by the confidentiality policies.
-- Same shape as the sign-in functions: fixed search path, schema-qualified
-- tables, and execute granted only to pragati_app.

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

-- Existing tables.

ALTER TABLE wf.workflow_instance
  ADD COLUMN parent_instance_id bigint,
  ADD COLUMN branch_code text;

ALTER TABLE wf.workflow_instance
  ADD CONSTRAINT p1_workflow_instance_parent_fkey
  FOREIGN KEY (institute_id, parent_instance_id)
  REFERENCES wf.workflow_instance (institute_id, instance_id);

-- HUMAN is the only stage_type stored today. JOIN, GATE and COMMITTEE are the new ones.
ALTER TABLE wf.workflow_stage
  ADD CONSTRAINT p1_workflow_stage_stage_type_check
  CHECK (stage_type IN ('HUMAN', 'JOIN', 'GATE', 'COMMITTEE'));

ALTER TABLE pragati.proposal
  ADD COLUMN implementation_mode text,
  ADD COLUMN priority text,
  ADD CONSTRAINT p1_proposal_implementation_mode_check
  CHECK (implementation_mode IN ('DNT_INHOUSE', 'GROUP_LED', 'EXTERNAL_AGENCY'));

-- As-built officer_level values, kept so existing IPEOT rows and the
-- work-centre service still fit: PROJECT_COORDINATOR (stored) and L2_L3
-- (inserted by ipeot-crudservice/routes/wc.js, not currently stored).
-- BUSINESS_OWNER and PROJECT_OWNER are the D&T values.
ALTER TABLE pragati.proposal_officer
  ADD CONSTRAINT p1_proposal_officer_officer_level_check
  CHECK (officer_level IN ('PROJECT_COORDINATOR', 'L2_L3', 'BUSINESS_OWNER', 'PROJECT_OWNER'));

ALTER TABLE pragati.tac_agenda_item
  ADD COLUMN carried_from_agenda_item_id bigint;

ALTER TABLE pragati.tac_agenda_item
  ADD CONSTRAINT p1_tac_agenda_item_carried_from_fkey
  FOREIGN KEY (institute_id, carried_from_agenda_item_id)
  REFERENCES pragati.tac_agenda_item (institute_id, agenda_item_id);

-- No decision values are stored. The check is the union of TAC and DGC.
-- Which committee may use which value is enforced in the service.
ALTER TABLE pragati.tac_decision
  ADD CONSTRAINT p1_tac_decision_decision_check
  CHECK (decision IN (
    'APPROVED',
    'APPROVED_WITH_MODIFICATION',
    'RETURNED',
    'REJECTED',
    'DEFERRED',
    'CLEARED',
    'CLARIFICATION_SOUGHT',
    'POSTPONED'
  ));

ALTER TABLE pragati.tac_decision
  ADD CONSTRAINT tac_decision_agenda_item_id_key
  UNIQUE USING INDEX p0_tac_decision_agenda_key;

ALTER TABLE pragati.tac_decision
  ADD CONSTRAINT p1_tac_decision_inst_pk
  UNIQUE (institute_id, decision_id);

ALTER TABLE doc.document
  ADD COLUMN confidentiality text NOT NULL DEFAULT 'NORMAL',
  ADD CONSTRAINT p1_document_confidentiality_check
  CHECK (confidentiality IN ('NORMAL', 'RESTRICTED'));

CREATE POLICY p1_document_restricted ON doc.document
  AS RESTRICTIVE
  FOR ALL
  USING (
    confidentiality IS DISTINCT FROM 'RESTRICTED'
    OR core.user_has_role('CISO_OFFICIAL')
    OR core.user_has_role('CHIEF_DIGITAL')
    OR core.user_has_role('DGC_MEMBER')
    OR EXISTS (
      SELECT 1
      FROM doc.entity_document ed
      JOIN pragati.proposal p
        ON p.institute_id = ed.institute_id
       AND p.proposal_id = ed.entity_id
      WHERE ed.entity_type = 'PROPOSAL'
        AND ed.institute_id = document.institute_id
        AND ed.document_id = document.document_id
        AND p.department_id IS NOT NULL
        AND core.user_has_role('VERTICAL_HEAD', p.department_id)
    )
  )
  WITH CHECK (
    confidentiality IS DISTINCT FROM 'RESTRICTED'
    OR core.user_has_role('CISO_OFFICIAL')
    OR core.user_has_role('CHIEF_DIGITAL')
    OR core.user_has_role('DGC_MEMBER')
    OR EXISTS (
      SELECT 1
      FROM doc.entity_document ed
      JOIN pragati.proposal p
        ON p.institute_id = ed.institute_id
       AND p.proposal_id = ed.entity_id
      WHERE ed.entity_type = 'PROPOSAL'
        AND ed.institute_id = document.institute_id
        AND ed.document_id = document.document_id
        AND p.department_id IS NOT NULL
        AND core.user_has_role('VERTICAL_HEAD', p.department_id)
    )
  );

-- CISO rows default to RESTRICTED. CIS and any other type default to NORMAL.
-- A column default cannot see review_type, so the trigger fills a missing value.

CREATE OR REPLACE FUNCTION pragati.initiative_review_set_confidentiality()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $fn$
BEGIN
  IF NEW.confidentiality IS NULL THEN
    IF NEW.review_type = 'CISO' THEN
      NEW.confidentiality := 'RESTRICTED';
    ELSE
      NEW.confidentiality := 'NORMAL';
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION pragati.initiative_review_set_confidentiality() FROM PUBLIC;
REVOKE ALL ON FUNCTION pragati.initiative_review_set_confidentiality() FROM digi_user;
GRANT EXECUTE ON FUNCTION pragati.initiative_review_set_confidentiality() TO pragati_app;

CREATE TABLE pragati.initiative_review (
  review_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
  institute_id bigint NOT NULL,
  proposal_id bigint NOT NULL,
  review_type text NOT NULL,
  phase text NOT NULL,
  status text NOT NULL,
  requested_by bigint,
  requested_at timestamptz,
  assigned_to_user_id bigint,
  target_date date,
  findings text,
  conditions text,
  confidentiality text NOT NULL,
  workflow_instance_id bigint,
  completed_by bigint,
  completed_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by bigint,
  updated_at timestamptz,
  updated_by bigint,
  CONSTRAINT initiative_review_pkey PRIMARY KEY (review_id),
  CONSTRAINT p1_initiative_review_inst_pk UNIQUE (institute_id, review_id),
  CONSTRAINT p1_initiative_review_type_check CHECK (review_type IN ('CIS', 'CISO')),
  CONSTRAINT p1_initiative_review_phase_check CHECK (phase IN ('PRELIM', 'DETAILED')),
  CONSTRAINT p1_initiative_review_status_check CHECK (status IN (
    'REQUESTED', 'NOT_REQUIRED', 'IN_PROGRESS', 'CLEARED', 'CLEARED_WITH_CONDITIONS', 'BLOCKED'
  )),
  CONSTRAINT p1_initiative_review_confidentiality_check CHECK (confidentiality IN ('NORMAL', 'RESTRICTED')),
  CONSTRAINT p1_initiative_review_institute_fkey
    FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id),
  CONSTRAINT p1_initiative_review_proposal_fkey
    FOREIGN KEY (institute_id, proposal_id)
    REFERENCES pragati.proposal (institute_id, proposal_id),
  CONSTRAINT p1_initiative_review_instance_fkey
    FOREIGN KEY (institute_id, workflow_instance_id)
    REFERENCES wf.workflow_instance (institute_id, instance_id),
  CONSTRAINT p1_initiative_review_requested_by_fkey
    FOREIGN KEY (requested_by) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_initiative_review_assigned_to_fkey
    FOREIGN KEY (assigned_to_user_id) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_initiative_review_completed_by_fkey
    FOREIGN KEY (completed_by) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_initiative_review_created_by_fkey
    FOREIGN KEY (created_by) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_initiative_review_updated_by_fkey
    FOREIGN KEY (updated_by) REFERENCES core.user_account (user_id)
);

CREATE TRIGGER initiative_review_confidentiality
  BEFORE INSERT OR UPDATE ON pragati.initiative_review
  FOR EACH ROW
  EXECUTE FUNCTION pragati.initiative_review_set_confidentiality();

ALTER TABLE pragati.initiative_review ENABLE ROW LEVEL SECURITY;

CREATE POLICY p0_tenant_all ON pragati.initiative_review
  FOR ALL
  USING (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint)
  WITH CHECK (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint);

CREATE POLICY p1_initiative_review_restricted ON pragati.initiative_review
  AS RESTRICTIVE
  FOR ALL
  USING (
    confidentiality IS DISTINCT FROM 'RESTRICTED'
    OR core.user_has_role('CISO_OFFICIAL')
    OR core.user_has_role('CHIEF_DIGITAL')
    OR core.user_has_role('DGC_MEMBER')
    OR EXISTS (
      SELECT 1
      FROM pragati.proposal p
      WHERE p.institute_id = initiative_review.institute_id
        AND p.proposal_id = initiative_review.proposal_id
        AND p.department_id IS NOT NULL
        AND core.user_has_role('VERTICAL_HEAD', p.department_id)
    )
  )
  WITH CHECK (
    confidentiality IS DISTINCT FROM 'RESTRICTED'
    OR core.user_has_role('CISO_OFFICIAL')
    OR core.user_has_role('CHIEF_DIGITAL')
    OR core.user_has_role('DGC_MEMBER')
    OR EXISTS (
      SELECT 1
      FROM pragati.proposal p
      WHERE p.institute_id = initiative_review.institute_id
        AND p.proposal_id = initiative_review.proposal_id
        AND p.department_id IS NOT NULL
        AND core.user_has_role('VERTICAL_HEAD', p.department_id)
    )
  );

CREATE TABLE pragati.initiative_plan (
  plan_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
  institute_id bigint NOT NULL,
  proposal_id bigint NOT NULL,
  baseline_no integer NOT NULL,
  status text NOT NULL,
  planned_start date,
  planned_end date,
  drafted_by bigint,
  wc_agreed_by bigint,
  wc_agreed_at timestamptz,
  dgc_decision_id bigint,
  change_request_id bigint,
  superseded_by_plan_id bigint,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by bigint,
  updated_at timestamptz,
  updated_by bigint,
  CONSTRAINT initiative_plan_pkey PRIMARY KEY (plan_id),
  CONSTRAINT p1_initiative_plan_inst_pk UNIQUE (institute_id, plan_id),
  CONSTRAINT p1_initiative_plan_baseline_key UNIQUE (proposal_id, baseline_no),
  CONSTRAINT p1_initiative_plan_status_check CHECK (status IN ('INDICATIVE', 'AGREED', 'SUPERSEDED')),
  CONSTRAINT p1_initiative_plan_institute_fkey
    FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id),
  CONSTRAINT p1_initiative_plan_proposal_fkey
    FOREIGN KEY (institute_id, proposal_id)
    REFERENCES pragati.proposal (institute_id, proposal_id),
  CONSTRAINT p1_initiative_plan_decision_fkey
    FOREIGN KEY (institute_id, dgc_decision_id)
    REFERENCES pragati.tac_decision (institute_id, decision_id),
  CONSTRAINT p1_initiative_plan_superseded_by_fkey
    FOREIGN KEY (institute_id, superseded_by_plan_id)
    REFERENCES pragati.initiative_plan (institute_id, plan_id),
  CONSTRAINT p1_initiative_plan_drafted_by_fkey
    FOREIGN KEY (drafted_by) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_initiative_plan_wc_agreed_by_fkey
    FOREIGN KEY (wc_agreed_by) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_initiative_plan_created_by_fkey
    FOREIGN KEY (created_by) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_initiative_plan_updated_by_fkey
    FOREIGN KEY (updated_by) REFERENCES core.user_account (user_id)
);

ALTER TABLE pragati.initiative_plan ENABLE ROW LEVEL SECURITY;

CREATE POLICY p0_tenant_all ON pragati.initiative_plan
  FOR ALL
  USING (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint)
  WITH CHECK (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint);

CREATE TABLE pragati.plan_milestone (
  milestone_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
  institute_id bigint NOT NULL,
  plan_id bigint NOT NULL,
  seq_no integer NOT NULL,
  milestone_code text,
  milestone_name text,
  owner_entity text,
  owner_user_id bigint,
  planned_start date,
  planned_end date,
  actual_start date,
  actual_end date,
  status text,
  is_deployment_gate boolean DEFAULT false NOT NULL,
  remarks text,
  CONSTRAINT plan_milestone_pkey PRIMARY KEY (milestone_id),
  CONSTRAINT p1_plan_milestone_inst_pk UNIQUE (institute_id, milestone_id),
  CONSTRAINT p1_plan_milestone_owner_check CHECK (owner_entity IN ('DNT', 'CIS', 'CISO', 'WC')),
  CONSTRAINT p1_plan_milestone_status_check CHECK (status IN (
    'NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'DELAYED', 'ON_HOLD'
  )),
  CONSTRAINT p1_plan_milestone_institute_fkey
    FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id),
  CONSTRAINT p1_plan_milestone_plan_fkey
    FOREIGN KEY (institute_id, plan_id)
    REFERENCES pragati.initiative_plan (institute_id, plan_id),
  CONSTRAINT p1_plan_milestone_owner_user_fkey
    FOREIGN KEY (owner_user_id) REFERENCES core.user_account (user_id)
);

ALTER TABLE pragati.plan_milestone ENABLE ROW LEVEL SECURITY;

CREATE POLICY p0_tenant_all ON pragati.plan_milestone
  FOR ALL
  USING (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint)
  WITH CHECK (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint);

CREATE TABLE pragati.schedule_change_request (
  change_request_id bigint DEFAULT nextval('core.id_seq'::regclass) NOT NULL,
  institute_id bigint NOT NULL,
  proposal_id bigint NOT NULL,
  from_plan_id bigint NOT NULL,
  proposed_plan_id bigint,
  delay_days integer,
  cumulative_delay_days integer,
  tolerance_days integer,
  route text,
  reason text,
  impact text,
  status text NOT NULL,
  raised_by bigint,
  raised_at timestamptz,
  wc_agreed_by bigint,
  wc_agreed_at timestamptz,
  decided_by bigint,
  decided_at timestamptz,
  decision_remarks text,
  workflow_instance_id bigint,
  CONSTRAINT schedule_change_request_pkey PRIMARY KEY (change_request_id),
  CONSTRAINT p1_schedule_change_request_inst_pk UNIQUE (institute_id, change_request_id),
  CONSTRAINT p1_schedule_change_request_route_check CHECK (route IN ('WITHIN_TOLERANCE', 'CHIEF_DIGITAL')),
  CONSTRAINT p1_schedule_change_request_status_check CHECK (status IN (
    'DRAFT', 'PENDING_WC', 'PENDING_CD', 'APPROVED', 'REJECTED'
  )),
  CONSTRAINT p1_schedule_change_request_institute_fkey
    FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id),
  CONSTRAINT p1_schedule_change_request_proposal_fkey
    FOREIGN KEY (institute_id, proposal_id)
    REFERENCES pragati.proposal (institute_id, proposal_id),
  CONSTRAINT p1_schedule_change_request_from_plan_fkey
    FOREIGN KEY (institute_id, from_plan_id)
    REFERENCES pragati.initiative_plan (institute_id, plan_id),
  CONSTRAINT p1_schedule_change_request_proposed_plan_fkey
    FOREIGN KEY (institute_id, proposed_plan_id)
    REFERENCES pragati.initiative_plan (institute_id, plan_id),
  CONSTRAINT p1_schedule_change_request_instance_fkey
    FOREIGN KEY (institute_id, workflow_instance_id)
    REFERENCES wf.workflow_instance (institute_id, instance_id),
  CONSTRAINT p1_schedule_change_request_raised_by_fkey
    FOREIGN KEY (raised_by) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_schedule_change_request_wc_agreed_by_fkey
    FOREIGN KEY (wc_agreed_by) REFERENCES core.user_account (user_id),
  CONSTRAINT p1_schedule_change_request_decided_by_fkey
    FOREIGN KEY (decided_by) REFERENCES core.user_account (user_id)
);

ALTER TABLE pragati.schedule_change_request ENABLE ROW LEVEL SECURITY;

CREATE POLICY p0_tenant_all ON pragati.schedule_change_request
  FOR ALL
  USING (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint)
  WITH CHECK (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint);

ALTER TABLE pragati.initiative_plan
  ADD CONSTRAINT p1_initiative_plan_change_request_fkey
  FOREIGN KEY (institute_id, change_request_id)
  REFERENCES pragati.schedule_change_request (institute_id, change_request_id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE pragati.initiative_workstream (
  institute_id bigint NOT NULL,
  proposal_id bigint NOT NULL,
  stream text NOT NULL,
  status text,
  status_reason text,
  updated_by bigint,
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT initiative_workstream_pkey PRIMARY KEY (proposal_id, stream),
  CONSTRAINT p1_initiative_workstream_stream_check CHECK (stream IN (
    'REQUIREMENT', 'APPROVAL', 'EXECUTION', 'INFRASTRUCTURE', 'SECURITY', 'DEPLOYMENT', 'CLOSURE'
  )),
  CONSTRAINT p1_initiative_workstream_reason_check CHECK (
    status IS NULL
    OR upper(status) NOT IN ('DELAYED', 'BLOCKED', 'ON HOLD', 'ON_HOLD')
    OR (status_reason IS NOT NULL AND btrim(status_reason) <> '')
  ),
  CONSTRAINT p1_initiative_workstream_institute_fkey
    FOREIGN KEY (institute_id) REFERENCES core.institute (institute_id),
  CONSTRAINT p1_initiative_workstream_proposal_fkey
    FOREIGN KEY (institute_id, proposal_id)
    REFERENCES pragati.proposal (institute_id, proposal_id),
  CONSTRAINT p1_initiative_workstream_updated_by_fkey
    FOREIGN KEY (updated_by) REFERENCES core.user_account (user_id)
);

ALTER TABLE pragati.initiative_workstream ENABLE ROW LEVEL SECURITY;

CREATE POLICY p0_tenant_all ON pragati.initiative_workstream
  FOR ALL
  USING (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint)
  WITH CHECK (institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint);

CREATE VIEW rpt.v_dgc_portfolio
WITH (security_invoker = true) AS
SELECT
  p.institute_id,
  p.proposal_id,
  p.proposal_no AS di_number,
  ver.title,
  dep.department_name AS vertical,
  cat.category_name AS category,
  p.priority,
  st.stage_code AS workflow_stage,
  cis.status AS cis_status,
  ciso.status AS ciso_status,
  plan.planned_end,
  forecast.forecast_end,
  slip.cumulative_delay_days,
  open_cr.open_change_requests,
  last_dec.decision AS last_dgc_decision
FROM pragati.proposal p
JOIN wf.workflow_instance wi
  ON wi.institute_id = p.institute_id
 AND wi.instance_id = p.workflow_instance_id
JOIN wf.workflow_definition wd
  ON wd.institute_id = wi.institute_id
 AND wd.workflow_id = wi.workflow_id
 AND wd.workflow_code = 'DNT_INITIATIVE'
LEFT JOIN wf.workflow_stage st
  ON st.institute_id = wi.institute_id
 AND st.stage_id = wi.current_stage_id
LEFT JOIN LATERAL (
  SELECT pv.title
  FROM pragati.proposal_version pv
  WHERE pv.institute_id = p.institute_id
    AND pv.proposal_id = p.proposal_id
  ORDER BY pv.version_no DESC
  LIMIT 1
) ver ON true
LEFT JOIN master.department dep
  ON dep.institute_id = p.institute_id
 AND dep.department_id = p.department_id
LEFT JOIN master.project_category cat
  ON cat.institute_id = p.institute_id
 AND cat.category_id = p.category_id
LEFT JOIN LATERAL (
  SELECT ir.status
  FROM pragati.initiative_review ir
  WHERE ir.institute_id = p.institute_id
    AND ir.proposal_id = p.proposal_id
    AND ir.review_type = 'CIS'
  ORDER BY ir.review_id DESC
  LIMIT 1
) cis ON true
LEFT JOIN LATERAL (
  SELECT ir.status
  FROM pragati.initiative_review ir
  WHERE ir.institute_id = p.institute_id
    AND ir.proposal_id = p.proposal_id
    AND ir.review_type = 'CISO'
  ORDER BY ir.review_id DESC
  LIMIT 1
) ciso ON true
LEFT JOIN LATERAL (
  SELECT ip.plan_id, ip.institute_id, ip.planned_end
  FROM pragati.initiative_plan ip
  WHERE ip.institute_id = p.institute_id
    AND ip.proposal_id = p.proposal_id
    AND ip.status IN ('INDICATIVE', 'AGREED')
  ORDER BY ip.baseline_no DESC
  LIMIT 1
) plan ON true
LEFT JOIN LATERAL (
  SELECT max(m.planned_end) AS forecast_end
  FROM pragati.plan_milestone m
  WHERE m.institute_id = plan.institute_id
    AND m.plan_id = plan.plan_id
    AND m.status IS DISTINCT FROM 'COMPLETED'
) forecast ON true
LEFT JOIN LATERAL (
  SELECT r.cumulative_delay_days
  FROM pragati.schedule_change_request r
  WHERE r.institute_id = p.institute_id
    AND r.proposal_id = p.proposal_id
  ORDER BY r.change_request_id DESC
  LIMIT 1
) slip ON true
LEFT JOIN LATERAL (
  SELECT count(*)::integer AS open_change_requests
  FROM pragati.schedule_change_request r
  WHERE r.institute_id = p.institute_id
    AND r.proposal_id = p.proposal_id
    AND r.status IN ('DRAFT', 'PENDING_WC', 'PENDING_CD')
) open_cr ON true
LEFT JOIN LATERAL (
  SELECT td.decision
  FROM pragati.tac_agenda_item ai
  JOIN pragati.tac_decision td
    ON td.institute_id = ai.institute_id
   AND td.agenda_item_id = ai.agenda_item_id
  JOIN pragati.tac_meeting tm
    ON tm.institute_id = ai.institute_id
   AND tm.meeting_id = ai.meeting_id
  JOIN master.committee cm
    ON cm.institute_id = tm.institute_id
   AND cm.committee_id = tm.committee_id
   AND cm.committee_code = 'DGC'
  WHERE ai.institute_id = p.institute_id
    AND ai.proposal_id = p.proposal_id
  ORDER BY td.recorded_at DESC
  LIMIT 1
) last_dec ON true
WHERE st.stage_code IN (
  'AWAITING_DGC', 'DGC_DECIDE', 'VERTICAL_CLARIFY',
  'BASELINE', 'EXECUTION', 'UAT', 'DEPLOYMENT'
);

-- Default privileges grant full DML to views as well as tables. A view is read-only.
REVOKE INSERT, UPDATE, DELETE ON TABLE rpt.v_dgc_portfolio FROM pragati_app;

-- The restrictive policies call core.user_has_role once per row.
CREATE INDEX IF NOT EXISTS p1_user_role_assignment_active_user_role
  ON core.user_role_assignment (user_id, role_id)
  WHERE is_active AND revoked_at IS NULL;

COMMIT;

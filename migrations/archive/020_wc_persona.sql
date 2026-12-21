-- Work centre coordinator persona, as in the AWP Cell Coordinator wireframes.
-- Departments and study types follow the IPEOT organogram used in the proposal forms.
-- Adds what the project details page, notifications, user access and AWP drafts need.

BEGIN;

-- Organogram ---------------------------------------------------------------

ALTER TABLE master.department ADD COLUMN IF NOT EXISTS section_name text;

DO $$
DECLARE
  v_iid bigint;
  v_dept bigint;
  v_n int;
  d record;
  t text;
BEGIN
  SELECT institute_id INTO v_iid FROM core.institute WHERE institute_code = 'IPEOT';
  IF v_iid IS NULL THEN
    RETURN;
  END IF;

  FOR d IN
    SELECT * FROM (VALUES
      ('D1', 'Dept-I: Production Engineering', 'Production', 1,
        ARRAY['Suitable acid stimulation treatment','Sand control','Solvent design for organic deposition','Acid fracturing design for tight carbonate reservoirs','Suitable work over brine','Well integrity assessment']),
      ('D2', 'Dept-II: Surface Facilities, Process Engg. and Risk & Reliability Engg.', 'Process · Process Lab · RRE', 2,
        ARRAY['Flare gas recovery assessment','Adequacy check of processing facilities','Adequacy check of after coolers / heat exchangers','Adequacy check of flare system','Conceptualization of GDU & DPD facilities','Scheme conceptualization of surface facilities for existing & new fields','Feasibility study for merging of installations','Shrinkage factors / VAP estimation of Uran and Hazira plants','Flow assurance studies','Crude characterization and PPD dose optimization','Gas compositional analysis up to C12 of natural gas sample','HAZOP study – Onshore & Offshore','QRA study – Onshore','QRA study – Offshore','EERA study – Offshore']),
      ('D3', 'Dept-III: Corrosion, Scale Management and Composite Material', 'Corrosion & Scale', 3,
        ARRAY['Corrosivity Assessment (CA)','Corrosivity Assessment and Material Recommendation (MOC)','Failure Analysis / Root Cause Analysis (RCA)','Material Testing (MT)','Scale Mitigation (SM)','Review of Cathodic Protection of Jackets (CP)','Coating & Painting']),
      ('D4', 'Dept-IV: Artificial Lift & Well Analysis', 'Artificial Lift', 4,
        ARRAY['Continuous Gas Lift (CGL) design & optimization','Intermittent Gas Lift (IGL) design & optimization','Sucker Rod Pump (SRP) design & optimization','Electrical Submersible Pump (ESP) design & optimization','Progressive Cavity Pump (PCP) design & optimization','Plunger Lift (PLF) design & optimization','Jet Pump (JP) design & optimization','Gas Lift Network Optimization (GLNO)','Artificial Lift Mode Selection (LMS)']),
      ('D5', 'Dept-V: Deepwater and Field Development', 'Deep Water', 5,
        ARRAY['Liquid hold-up estimation & liquid management strategy for trunklines','Surge analysis','Flow hydraulic study (offshore lines)','Field development scheme / feasibility report (offshore)','Nodal analysis study (offshore networks)','Transient simulation for deepwater networks','VLP studies (upcoming offshore fields)','Field start-up studies']),
      ('D6', 'Dept-VI: Structure, Alternate Energy & Geotechnical', 'Structure · Geotech', 6,
        ARRAY['Structural Integrity Assessment (SIA)','Life Extension Study','Soil investigation for jacket platform locations','Soil investigation for jack-up rig locations','Soil investigation for mooring buoy locations / MOPU','Site-specific assessment of jack-up rigs for platform locations','Other offshore geotechnical studies']),
      ('D7', 'Dept-VII: New Technology, Business Development, ISO', '—', 7, ARRAY[]::text[]),
      ('TSG', 'TSG: Technical and Support Group', '—', 8, ARRAY[]::text[])
    ) AS x(code, name, section, ord, jobs)
  LOOP
    SELECT department_id INTO v_dept FROM master.department WHERE institute_id = v_iid AND department_code = d.code;
    IF v_dept IS NULL THEN
      INSERT INTO master.department (institute_id, department_code, department_name, department_kind, section_name, is_active)
      VALUES (v_iid, d.code, d.name, 'TECHNICAL', d.section, true)
      RETURNING department_id INTO v_dept;
    ELSE
      UPDATE master.department SET department_name = d.name, section_name = d.section, department_kind = 'TECHNICAL', is_active = true, updated_at = now()
      WHERE department_id = v_dept;
    END IF;

    v_n := 0;
    FOREACH t IN ARRAY d.jobs || ARRAY['Other (specify in scope)'] LOOP
      v_n := v_n + 1;
      IF EXISTS (SELECT 1 FROM master.project_type WHERE institute_id = v_iid AND type_name = t AND department_id = v_dept) THEN
        UPDATE master.project_type SET is_active = true WHERE institute_id = v_iid AND type_name = t AND department_id = v_dept;
      ELSE
        INSERT INTO master.project_type (institute_id, department_id, type_code, type_name, is_active)
        VALUES (v_iid, v_dept,
                CASE WHEN t = 'Other (specify in scope)' THEN d.code || '-OTH' ELSE d.code || '-' || lpad(v_n::text, 2, '0') END,
                t, true);
      END IF;
    END LOOP;
  END LOOP;

  -- Earlier placeholder types move to their organogram equivalents.
  UPDATE pragati.proposal p SET project_type_id = nt.project_type_id, department_id = nt.department_id
  FROM master.project_type ot, master.project_type nt
  WHERE p.project_type_id = ot.project_type_id AND ot.institute_id = v_iid AND nt.institute_id = v_iid
    AND ((ot.type_code = 'HE' AND nt.type_name = 'Adequacy check of after coolers / heat exchangers')
      OR (ot.type_code = 'IN' AND nt.type_name = 'Corrosivity Assessment (CA)'));
  UPDATE proj.project p SET project_type_id = nt.project_type_id, department_id = nt.department_id
  FROM master.project_type ot, master.project_type nt
  WHERE p.project_type_id = ot.project_type_id AND ot.institute_id = v_iid AND nt.institute_id = v_iid
    AND ((ot.type_code = 'HE' AND nt.type_name = 'Adequacy check of after coolers / heat exchangers')
      OR (ot.type_code = 'IN' AND nt.type_name = 'Corrosivity Assessment (CA)'));
  UPDATE master.project_type SET is_active = false WHERE institute_id = v_iid AND type_code IN ('HE', 'IN');
END $$;

-- AWP drafts ----------------------------------------------------------------

-- A draft the coordinator has validated and added to the batch; only these go on Submit.
ALTER TABLE pragati.proposal ADD COLUMN IF NOT EXISTS validated_at timestamptz;

-- Projects --------------------------------------------------------------------

ALTER TABLE proj.project
  ADD COLUMN IF NOT EXISTS proposal_id bigint REFERENCES pragati.proposal (proposal_id),
  ADD COLUMN IF NOT EXISTS wbs_element text,
  ADD COLUMN IF NOT EXISTS chief_investigator_user_id bigint REFERENCES core.user_account (user_id),
  ADD COLUMN IF NOT EXISTS chief_investigator_name text,
  ADD COLUMN IF NOT EXISTS ci_section text,
  ADD COLUMN IF NOT EXISTS installation_text text,
  ADD COLUMN IF NOT EXISTS stage_label text,
  ADD COLUMN IF NOT EXISTS planned_start date,
  ADD COLUMN IF NOT EXISTS planned_end date,
  ADD COLUMN IF NOT EXISTS report_due_on date,
  ADD COLUMN IF NOT EXISTS extension_note text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS project_proposal_idx ON proj.project (proposal_id);

CREATE TABLE IF NOT EXISTS proj.project_milestone (
  milestone_id bigint PRIMARY KEY DEFAULT nextval('core.id_seq'),
  project_id bigint NOT NULL REFERENCES proj.project (project_id) ON DELETE CASCADE,
  seq int NOT NULL,
  milestone_name text NOT NULL,
  planned_start date,
  planned_end date,
  actual_start date,
  actual_end date,
  remarks text,
  UNIQUE (project_id, seq)
);

ALTER TABLE proj.report_publication
  ADD COLUMN IF NOT EXISTS accession_no text,
  ADD COLUMN IF NOT EXISTS approval_path text,
  ADD COLUMN IF NOT EXISTS is_signed boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS key_recommendations text;

ALTER TABLE proj.project_feedback
  ADD COLUMN IF NOT EXISTS usefulness smallint,
  ADD COLUMN IF NOT EXISTS timeliness smallint,
  ADD COLUMN IF NOT EXISTS clarity smallint,
  ADD COLUMN IF NOT EXISTS responsiveness smallint,
  ADD COLUMN IF NOT EXISTS implementation_status text;

-- Notifications ---------------------------------------------------------------

ALTER TABLE notif.notification ADD COLUMN IF NOT EXISTS from_label text;

-- What the work centre did with a notification: reply, more time, actioned, assigned.
CREATE TABLE IF NOT EXISTS notif.notification_action (
  action_id bigint PRIMARY KEY DEFAULT nextval('core.id_seq'),
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id),
  notification_id bigint NOT NULL REFERENCES notif.notification (notification_id) ON DELETE CASCADE,
  action_code text NOT NULL,
  response_text text,
  document_id bigint REFERENCES doc.document (document_id),
  assigned_to_user_id bigint REFERENCES core.user_account (user_id),
  extension_till date,
  performed_by bigint REFERENCES core.user_account (user_id),
  performed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notification_action_notif_idx ON notif.notification_action (notification_id);

ALTER TABLE notif.notification ADD COLUMN IF NOT EXISTS actioned_at timestamptz;

-- User access -----------------------------------------------------------------

ALTER TABLE core.user_role_assignment
  ADD COLUMN IF NOT EXISTS permission_codes text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS scope_label text;

-- Files -----------------------------------------------------------------------

INSERT INTO doc.allowed_file_type (institute_id, file_ext, mime_type, max_size_mb, is_active)
SELECT i.institute_id, x.ext, x.mime, 50, true
FROM core.institute i
CROSS JOIN (VALUES
  ('pdf', 'application/pdf'),
  ('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  ('docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  ('pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
  ('png', 'image/png'),
  ('jpg', 'image/jpeg'),
  ('jpeg', 'image/jpeg'),
  ('zip', 'application/zip')
) AS x(ext, mime)
WHERE NOT EXISTS (
  SELECT 1 FROM doc.allowed_file_type a WHERE a.institute_id = i.institute_id AND a.file_ext = x.ext
);

-- Feedback on reports is a work centre right.
INSERT INTO core.permission (permission_code, description, module_code)
SELECT 'FEEDBACK_SUBMIT', 'Give feedback on IPEOT reports', 'M6_MIS'
WHERE NOT EXISTS (SELECT 1 FROM core.permission WHERE permission_code = 'FEEDBACK_SUBMIT');

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r, core.permission p
WHERE r.role_code IN ('WC_COORDINATOR', 'WC_VIEWER') AND p.permission_code = 'FEEDBACK_SUBMIT'
  AND NOT EXISTS (SELECT 1 FROM core.role_permission x WHERE x.role_id = r.role_id AND x.permission_id = p.permission_id);

COMMIT;

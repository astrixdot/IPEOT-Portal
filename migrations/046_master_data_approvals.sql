-- Master data page for the PCC coordinator (BRD requirement 3).
--
-- 1. Laboratories, the tests they run, and template files. None of these had a table.
-- 2. Change requests. A change to a controlled register waits for an approver:
--      department, study type, laboratory, test, category, template -> PCC in-charge
--      approval route (workflow stage)                              -> L-II
--    master.change_rule holds that mapping per institute. An institute with no
--    row for a register saves directly, so D&T is unaffected.
-- 3. The approvers hold existing roles, for a named department (no new roles):
--      I/C PCC, L-III          C.H. Sardar  (94428)   Department In-charge of PCC
--      Head TSG, L-II          G.S. Makkar  (70108)   Head of Department of TSG
--
-- Also restores the organogram designations, fills a missing institute on shared roles,
-- and removes PCC_INCHARGE and PCC_L2 if an earlier copy of this script created them.
-- Safe to run more than once.

BEGIN;

-- Registers -------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS master.laboratory (
  laboratory_id   bigint PRIMARY KEY DEFAULT nextval('core.id_seq'),
  institute_id    bigint NOT NULL REFERENCES core.institute (institute_id),
  department_id   bigint NOT NULL,
  laboratory_code text NOT NULL,
  laboratory_name text NOT NULL,
  incharge_user_id bigint REFERENCES core.user_account (user_id),
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, laboratory_code),
  UNIQUE (institute_id, laboratory_id),
  FOREIGN KEY (institute_id, department_id) REFERENCES master.department (institute_id, department_id)
);

CREATE TABLE IF NOT EXISTS master.lab_test (
  lab_test_id     bigint PRIMARY KEY DEFAULT nextval('core.id_seq'),
  institute_id    bigint NOT NULL REFERENCES core.institute (institute_id),
  laboratory_id   bigint NOT NULL,
  test_code       text NOT NULL,
  test_name       text NOT NULL,
  method_standard text,
  project_type_id bigint,
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, test_code),
  UNIQUE (institute_id, lab_test_id),
  FOREIGN KEY (institute_id, laboratory_id) REFERENCES master.laboratory (institute_id, laboratory_id),
  FOREIGN KEY (institute_id, project_type_id) REFERENCES master.project_type (institute_id, project_type_id)
);

CREATE TABLE IF NOT EXISTS master.template_file (
  template_file_id bigint PRIMARY KEY DEFAULT nextval('core.id_seq'),
  institute_id     bigint NOT NULL REFERENCES core.institute (institute_id),
  template_code    text NOT NULL,
  template_name    text NOT NULL,
  version_no       integer NOT NULL DEFAULT 0,
  document_id      bigint REFERENCES doc.document (document_id),
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, template_code),
  UNIQUE (institute_id, template_file_id)
);

-- Every approved file stays listed, so an older version can still be opened.
CREATE TABLE IF NOT EXISTS master.template_file_version (
  template_file_id bigint NOT NULL,
  institute_id     bigint NOT NULL REFERENCES core.institute (institute_id),
  version_no       integer NOT NULL,
  document_id      bigint NOT NULL REFERENCES doc.document (document_id),
  approved_by      bigint REFERENCES core.user_account (user_id),
  approved_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (template_file_id, version_no),
  FOREIGN KEY (institute_id, template_file_id) REFERENCES master.template_file (institute_id, template_file_id)
);

-- Change control --------------------------------------------------------------

CREATE TABLE IF NOT EXISTS master.change_rule (
  institute_id     bigint NOT NULL REFERENCES core.institute (institute_id),
  register         text NOT NULL,
  approver_role_code text NOT NULL,
  -- A more senior role that may also decide, so the approver's own request is not stuck.
  senior_role_code text,
  -- False lets a new row save directly while edits still wait for approval.
  on_create        boolean NOT NULL DEFAULT true,
  PRIMARY KEY (institute_id, register)
);

CREATE TABLE IF NOT EXISTS master.change_request (
  change_request_id bigint PRIMARY KEY DEFAULT nextval('core.id_seq'),
  institute_id     bigint NOT NULL REFERENCES core.institute (institute_id),
  register         text NOT NULL,
  entity_id        bigint,
  natural_key      text,
  action           text NOT NULL CHECK (action IN ('create', 'update', 'reorder', 'bulk')),
  summary          text NOT NULL,
  -- [{action, entityId, key, value, before, detail: [{label, from, to}]}]
  items            jsonb NOT NULL,
  file_name        text,
  status           text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN')),
  approver_role_code text NOT NULL,
  senior_role_code text,
  requested_by     bigint NOT NULL REFERENCES core.user_account (user_id),
  requested_at     timestamptz NOT NULL DEFAULT now(),
  decided_by       bigint REFERENCES core.user_account (user_id),
  decided_at       timestamptz,
  remarks          text,
  CHECK (decided_by IS NULL OR status = 'WITHDRAWN' OR decided_by <> requested_by)
);

CREATE UNIQUE INDEX IF NOT EXISTS change_request_one_pending_per_row
  ON master.change_request (institute_id, register, entity_id)
  WHERE status = 'PENDING' AND entity_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS change_request_one_pending_per_new_key
  ON master.change_request (institute_id, register, natural_key)
  WHERE status = 'PENDING' AND action = 'create';
CREATE INDEX IF NOT EXISTS change_request_recent
  ON master.change_request (institute_id, status, requested_at DESC);

-- Tenant isolation, the same policy 028 puts on every institute table ----------

DO $rls$
DECLARE
  t text;
  v_expr text := 'NULLIF(pg_catalog.current_setting(''app.institute_id'', true), '''')::bigint';
BEGIN
  FOREACH t IN ARRAY ARRAY['laboratory', 'lab_test', 'template_file', 'template_file_version', 'change_rule', 'change_request'] LOOP
    EXECUTE format('ALTER TABLE master.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS p0_tenant_all ON master.%I', t);
    EXECUTE format('CREATE POLICY p0_tenant_all ON master.%I FOR ALL USING (institute_id = %s) WITH CHECK (institute_id = %s)', t, v_expr, v_expr);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pragati_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON master.laboratory, master.lab_test, master.template_file TO pragati_app;
    GRANT SELECT, INSERT ON master.template_file_version TO pragati_app;
    -- The app reads the rules and cannot rewrite them; a decided request cannot be deleted.
    REVOKE INSERT, UPDATE, DELETE ON master.change_rule FROM pragati_app;
    GRANT SELECT ON master.change_rule TO pragati_app;
    REVOKE DELETE ON master.change_request FROM pragati_app;
    REVOKE UPDATE, DELETE ON master.template_file_version FROM pragati_app;
    GRANT SELECT, INSERT, UPDATE ON master.change_request TO pragati_app;
  END IF;
END
$rls$;

-- Approvers -------------------------------------------------------------------
-- C.H. Sardar is I/C PCC. Makkar already heads TSG (migration 036).

INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id)
SELECT i.institute_id, u.user_id, r.role_id, d.department_id
FROM core.institute i
JOIN core.user_account u ON u.cpf_no = '94428'
JOIN core.role r ON r.role_code = 'DEPT_IC' AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'))
JOIN master.department d ON d.institute_id = i.institute_id AND d.department_code = 'PCC'
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM core.user_role_assignment a
    WHERE a.user_id = u.user_id AND a.role_id = r.role_id AND a.department_id = d.department_id AND a.is_active
  );

INSERT INTO master.change_rule (institute_id, register, approver_role_code, senior_role_code)
SELECT i.institute_id, v.register, v.approver, v.senior
FROM (VALUES
  ('departments',   'DEPT_IC@PCC',  'DEPT_HOD@TSG'),
  ('types',         'DEPT_IC@PCC',  'DEPT_HOD@TSG'),
  ('labs',          'DEPT_IC@PCC',  'DEPT_HOD@TSG'),
  ('tests',         'DEPT_IC@PCC',  'DEPT_HOD@TSG'),
  ('categories',    'DEPT_IC@PCC',  'DEPT_HOD@TSG'),
  ('fields',        'DEPT_IC@PCC',  'DEPT_HOD@TSG'),
  ('files',         'DEPT_IC@PCC',  'DEPT_HOD@TSG'),
  ('stages',        'DEPT_HOD@TSG', NULL)
) AS v(register, approver, senior)
JOIN core.institute i ON i.institute_code = 'IPEOT'
ON CONFLICT (institute_id, register) DO NOTHING;

-- Starting rows ----------------------------------------------------------------
-- The five laboratories and their in-charges are the ones on the organogram
-- (BRD annexure 3). The tests are the TEST_NAME rows in
-- Unified IPEOT Portal/IPEOT Labs Tests Merged.xlsx. Parameters and hours are
-- kept in method_standard. TEST_COST is blank, so no cost is stored. Study types
-- are not in the workbook, so project_type_id stays empty. Test codes are
-- generated; the workbook has no codes. Artificial Lift Lab stays with no tests.

INSERT INTO master.laboratory (institute_id, department_id, laboratory_code, laboratory_name, incharge_user_id)
SELECT i.institute_id, d.department_id, v.code, v.name, u.user_id
FROM (VALUES
  ('D1', 'LAB-PROD', 'Production Lab',         '125370'),
  ('D2', 'LAB-PROC', 'Process Lab',            '125813'),
  ('D3', 'LAB-CS',   'Corrosion & Scale Lab',  '78248'),
  ('D4', 'LAB-AL',   'Artificial Lift Lab',    '127077'),
  ('D6', 'LAB-GEO',  'Geotechnical Lab',       '106020')
) AS v(department_code, code, name, cpf)
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN master.department d ON d.institute_id = i.institute_id AND d.department_code = v.department_code
LEFT JOIN core.user_account u ON u.cpf_no = v.cpf
ON CONFLICT (institute_id, laboratory_code) DO NOTHING;

INSERT INTO master.lab_test (institute_id, laboratory_id, test_code, test_name, method_standard)
SELECT i.institute_id, l.laboratory_id, v.code, v.name, v.standard
FROM (VALUES
  ('LAB-PROD', 'PROD-01', 'Elemental Analysis', 'Aluminium (ppm) (1 h); Antimony (ppm) (1 h); Arsenic (ppm) (1 h); Barium (ppm) (1 h); Bismuth (ppm) (1 h); Calcium (ppm) (1 h); Chromium (ppm) (1 h); Cobalt (ppm) (1 h); Copper (ppm) (1 h); Iron (ppm) (1 h); Lead (ppm) (1 h); Magnesium (ppm) (1 h); Manganese (ppm) (1 h); Mercury (ppm) (1 h); Molybdenum (ppm) (1 h); Nickel (ppm) (1 h); Potassium (ppm) (1 h); Selenium (ppm) (1 h); Silicon(ppm) (1 h); Sodium (ppm) (1 h); Strontium (ppm) (1 h); Tellurium (ppm) (1 h); Tin (ppm) (1 h); Vanadium (ppm) (1 h); Lithium (ppm) (1 h); Zinc (ppm) (1 h)'),
  ('LAB-PROD', 'PROD-02', 'Core Analysis', 'Core plugging (1 h); Core cutting (1 h); Core cleaning (Soxhlet) (24 h); Solubility test (6 h); Porosity measurement (2 h); Permeability measurement (2 h); Core flow studies (10-40 h); Sludge test (6 h); Emulsion test (6 h)'),
  ('LAB-PROD', 'PROD-03', 'Particle size Distribution', 'PSD analysis (8 h); Swelling test (prepartion+observation) (6-24 h); Sandpack study (8-24 h)'),
  ('LAB-PROD', 'PROD-04', 'Fluid loss pill testing', 'Fluid analysis (1.5 h); Filter cake removal analysis (8-16 h)'),
  ('LAB-PROC', 'PROC-01', 'Density/API/Specific Gravity', 'Density (15oC); API (Deg); Specific Gravity. Hours: 2'),
  ('LAB-PROC', 'PROC-02', 'Free water Content', 'Free water Content (% v/v) (2 h)'),
  ('LAB-PROC', 'PROC-03', 'water Content', 'water Content (% v/v) (24 h)'),
  ('LAB-PROC', 'PROC-04', 'Bottom, Sediments and Water (BS&W)', 'Bottom, Sediments and Water (BS&W)(% v/v) (2 h)'),
  ('LAB-PROC', 'PROC-05', 'Pour Point', 'Pour Point (0C) (3 h)'),
  ('LAB-PROC', 'PROC-06', 'Viscosity', 'Viscosity/Viscosity profiling (Rheology) (4 h); Yield Stress (4 h)'),
  ('LAB-PROC', 'PROC-07', 'SARA Analysis', 'Saturates(% w/w); Aromatics (% w/w); Resin (% w/w); Asphaltene (% w/w); Colloidal Instability Index(CII); Refractive Index (ΔRI); A/R Ratio; Wax Deposition Index (WDI). Hours: 40'),
  ('LAB-PROC', 'PROC-08', 'Carbon Profiling of Crude', 'Carbon Profiling of Crude (C5-C120); Average carbon number of crude (Cn); Average molecular wt. of crude; Crude Less than C20 (% w/w); Crude from C20-C40 (% w/w); Crude more than C40 (% w/w). Hours: 16'),
  ('LAB-PROC', 'PROC-09', 'Wax Content', 'Wax Content (%) (16 h)'),
  ('LAB-PROC', 'PROC-10', 'Wax Profiling', 'Carbon Profiling of Wax (C17-C120); Average carbon number of wax (Cn); Average molecular wt. of wax; Normal paraffin (% w/w); Non-normal hydrocarbon (% w/w); Normal / non-normal ratio; Wax less than C20 (% w/w); Wax from C20-C40 (% w/w); Wax more than C40 (% w/w). Hours: 16'),
  ('LAB-PROC', 'PROC-11', 'Wax Appearance Temperature(WAT)', 'Wax Appearance Temperature(WAT) (4 h)'),
  ('LAB-PROC', 'PROC-12', 'Wax Dissolution Temperature(WDT)', 'Wax Dissolution Temperature(WDT) (4 h)'),
  ('LAB-PROC', 'PROC-13', 'Distillation Profile', 'Distillation Profile; Initial Boiling Point (IBP); Final Boiling Point (FBP); Residue remains after FBP. Hours: 6'),
  ('LAB-PROC', 'PROC-14', 'Solid Deposit Characterization and dissolution Studies', 'Organic Content; inorganic content; Solubility; SARA Analysis; Wax content. Hours: 40'),
  ('LAB-PROC', 'PROC-15', 'Compositional analysis and Characterization of Natural Gas', 'Mol% (C1-C12); Nitrogen (Mole %); Carbon Di Oxide (Mole %); H2S (Mole %); Gross Calorific Value (GCV); Net Calorific Value (NCV); Relative density; Molar Mass of dry gas. Hours: 8'),
  ('LAB-CS', 'CS-01', 'Water Analysis', 'pH; Electric Conductivity (mho); Bicarbonate (ppm); Calcium (ppm); Carbonate (ppm); Sulphate (ppm); Magnesium (ppm); Chloride (ppm). Hours: 1'),
  ('LAB-CS', 'CS-02', 'Bacteriological Monitoring', 'SRB & IOB (1 h)'),
  ('LAB-CS', 'CS-03', 'SEM-EDS', 'Fractographic analysis (4 h); Elemental analysis (1 h)'),
  ('LAB-CS', 'CS-04', 'Hardness testing', 'Hardness of material (1 h)'),
  ('LAB-CS', 'CS-05', 'Sample preparation', 'Sample preparation for microstructure (2 h)'),
  ('LAB-CS', 'CS-06', 'Microscopic Studies', 'Microstructure (2 h); Inclusions (2 h); surface morphology of failed area (1 h)'),
  ('LAB-CS', 'CS-07', 'Corrosion Rate prediction', 'Weight loss method (8 h)'),
  ('LAB-CS', 'CS-08', 'Corrosion Rate prediction (Potentistatic )', 'i corr; OCP. Hours: 2'),
  ('LAB-CS', 'CS-09', 'Corrosion product analysis', 'Iron (Fe2+ , Fe3+ ); Sulphate; Chloride; Iron Oxide; Carbonate; Sulphide. Hours: 4'),
  ('LAB-CS', 'CS-10', 'Cutting Machine', 'Sample Cutting (2 h)'),
  ('LAB-GEO', 'GEO-01', 'Grain size analysis - Hydrometer', 'Clay, Silt fraction (100 h)'),
  ('LAB-GEO', 'GEO-02', 'Grain size analysis - Wet sieve', 'Sand, Silt fraction (52 h)'),
  ('LAB-GEO', 'GEO-03', 'Triaxial test', 'Undrained shear strength; Strain at 50% of failure stress; Strain at failure stress; Submerged Unit weight; Water content. Hours: 30'),
  ('LAB-GEO', 'GEO-04', 'Atterberg limits', 'Liquid limit, Plastic limit (52 h)'),
  ('LAB-GEO', 'GEO-05', 'Carbonate content test', 'Carbonate percentage (26 h)')
) AS v(lab_code, code, name, standard)
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN master.laboratory l ON l.institute_id = i.institute_id AND l.laboratory_code = v.lab_code
ON CONFLICT (institute_id, test_code) DO UPDATE
SET laboratory_id = EXCLUDED.laboratory_id,
    test_name = EXCLUDED.test_name,
    method_standard = EXCLUDED.method_standard,
    is_active = true,
    updated_at = now();

-- The standard templates named in BRD section 2.3. Files are uploaded on the page.
INSERT INTO master.template_file (institute_id, template_code, template_name)
SELECT i.institute_id, v.code, v.name
FROM (VALUES
  ('REQUISITION', 'Requisition'),
  ('PDS',         'Project Description Sheet'),
  ('PAS',         'Project Activity Schedule'),
  ('PCR',         'Project Completion Report'),
  ('TECH-REPORT', 'Technical report')
) AS v(code, name)
JOIN core.institute i ON i.institute_code = 'IPEOT'
ON CONFLICT (institute_id, template_code) DO NOTHING;



-- An earlier copy of this script created PCC_INCHARGE and PCC_L2. Those roles are
-- not used: the in-charge is Department In-charge of PCC and the second approver is
-- Head of Department of TSG. The statements below move any leftover rows and then
-- restore the organogram designations and the institute on shared roles.
-- The development sign-ins 100022 / 100023, if present, move to the same roles.
INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id)
SELECT i.institute_id, u.user_id, r.role_id, d.department_id
FROM (VALUES ('100022', 'DEPT_IC', 'PCC'), ('100023', 'DEPT_HOD', 'TSG')) AS v(cpf, role_code, dept)
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN core.user_account u ON u.cpf_no = v.cpf
JOIN core.role r ON r.role_code = v.role_code AND (r.institute_id IS NULL OR r.institute_id = i.institute_id)
JOIN master.department d ON d.institute_id = i.institute_id AND d.department_code = v.dept
WHERE EXISTS (
    SELECT 1 FROM core.user_role_assignment a JOIN core.role o ON o.role_id = a.role_id
    WHERE a.user_id = u.user_id AND o.role_code IN ('PCC_INCHARGE', 'PCC_L2'))
  AND NOT EXISTS (
    SELECT 1 FROM core.user_role_assignment a
    WHERE a.user_id = u.user_id AND a.role_id = r.role_id AND a.department_id = d.department_id AND a.is_active);

-- Who approves what.
UPDATE master.change_rule SET approver_role_code = 'DEPT_IC@PCC' WHERE approver_role_code = 'PCC_INCHARGE';
UPDATE master.change_rule SET approver_role_code = 'DEPT_HOD@TSG' WHERE approver_role_code = 'PCC_L2';
UPDATE master.change_rule SET senior_role_code = 'DEPT_HOD@TSG' WHERE senior_role_code = 'PCC_L2';
UPDATE master.change_rule SET senior_role_code = 'DEPT_IC@PCC' WHERE senior_role_code = 'PCC_INCHARGE';
-- Requests already raised keep their place in the queue under the new names.
-- (master.change_request may refuse updates to the app role; this script runs as the owner.)
UPDATE master.change_request SET approver_role_code = 'DEPT_IC@PCC' WHERE approver_role_code = 'PCC_INCHARGE';
UPDATE master.change_request SET approver_role_code = 'DEPT_HOD@TSG' WHERE approver_role_code = 'PCC_L2';
UPDATE master.change_request SET senior_role_code = 'DEPT_HOD@TSG' WHERE senior_role_code = 'PCC_L2';
UPDATE master.change_request SET senior_role_code = 'DEPT_IC@PCC' WHERE senior_role_code = 'PCC_INCHARGE';

-- Remove the two extra roles.
DELETE FROM core.user_role_assignment d
WHERE d.delegated_from_assignment_id IN (
  SELECT a.assignment_id FROM core.user_role_assignment a JOIN core.role r ON r.role_id = a.role_id
  WHERE r.role_code IN ('PCC_INCHARGE', 'PCC_L2') AND r.institute_id IS NULL);
DELETE FROM core.assignment_permission_override o
WHERE o.assignment_id IN (
  SELECT a.assignment_id FROM core.user_role_assignment a JOIN core.role r ON r.role_id = a.role_id
  WHERE r.role_code IN ('PCC_INCHARGE', 'PCC_L2') AND r.institute_id IS NULL);
DELETE FROM core.user_role_assignment a USING core.role r
WHERE r.role_id = a.role_id AND r.role_code IN ('PCC_INCHARGE', 'PCC_L2') AND r.institute_id IS NULL;
DELETE FROM core.access_request x USING core.role r
WHERE r.role_id = x.requested_role_id AND r.role_code IN ('PCC_INCHARGE', 'PCC_L2') AND r.institute_id IS NULL;
DELETE FROM core.role_grant_rule g USING core.role r
WHERE r.role_id IN (g.grantable_role_id, g.grantor_role_id) AND r.role_code IN ('PCC_INCHARGE', 'PCC_L2') AND r.institute_id IS NULL;
DELETE FROM core.role_permission rp USING core.role r
WHERE r.role_id = rp.role_id AND r.role_code IN ('PCC_INCHARGE', 'PCC_L2') AND r.institute_id IS NULL;
DELETE FROM core.role WHERE role_code IN ('PCC_INCHARGE', 'PCC_L2') AND institute_id IS NULL;


-- 2. Designations as printed on the organogram (IPEOT_Organogram.xlsx). An earlier script (045, now withdrawn)
--    had replaced them with those drawn on the master data wireframe.
UPDATE core.user_account AS u
SET designation = v.designation, updated_at = now()
FROM (VALUES
  ('83815', 'CGM (P)'),
  ('83845', 'CGM (P)'),
  ('83154', 'CGM (P)'),
  ('82150', 'CGM (P)'),
  ('81577', 'CGM (Civil)'),
  ('70307', 'CGM (P)'),
  ('125668', 'SE (P)')
) AS v(cpf_no, designation)
WHERE u.cpf_no = v.cpf_no
  AND u.designation IS DISTINCT FROM v.designation;

-- 3. institute_id wherever the column exists and is empty.
-- 3a. The roles every IPEOT officer holds belong to IPEOT. (D&T keeps its own roles.)
UPDATE core.role r
SET institute_id = (SELECT institute_id FROM core.institute WHERE institute_code = 'IPEOT')
WHERE r.institute_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM core.role own
    WHERE own.role_code = r.role_code AND own.institute_id = (SELECT institute_id FROM core.institute WHERE institute_code = 'IPEOT'));

-- 3b. Sign-in, sign-out and failed sign-in lines: the officer's institute; IPEOT when the CPF is unknown.
UPDATE audit.audit_log l
SET institute_id = COALESCE(
  (SELECT u.home_institute_id FROM core.user_account u WHERE u.user_id = l.actor_user_id),
  (SELECT u.home_institute_id FROM core.user_account u WHERE u.user_id::text = l.entity_id AND l.entity_type = 'user'),
  (SELECT u.home_institute_id FROM core.user_account u WHERE u.cpf_no = l.new_values ->> 'cpf'),
  (SELECT institute_id FROM core.institute WHERE institute_code = 'IPEOT'))
WHERE l.institute_id IS NULL;

-- A failed sign-in for an unknown CPF is logged against IPEOT. The sign-in service cannot see core.institute
-- before anyone is signed in, so it asks this function for the id.
CREATE OR REPLACE FUNCTION core.institute_id_of(p_code text)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT i.institute_id FROM core.institute i WHERE i.institute_code = p_code;
$function$;
GRANT EXECUTE ON FUNCTION core.institute_id_of(text) TO PUBLIC;

-- The administrator's sign-in log now reads those lines by what they are, not by an empty institute.
CREATE OR REPLACE FUNCTION core.sign_in_audit()
 RETURNS SETOF audit.audit_log
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE a.user_id = NULLIF(pg_catalog.current_setting('app.user_id', true), '')::bigint
      AND r.role_code = 'SYS_ADMIN'
      AND a.is_active
      AND a.revoked_at IS NULL
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
  ) THEN
    RAISE EXCEPTION 'sys_admin_required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT l.*
  FROM audit.audit_log l
  WHERE l.entity_type = 'user' AND l.action IN ('login', 'logout', 'login_failed')
  ORDER BY l.audit_id;
END;
$function$;

COMMIT;

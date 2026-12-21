-- Real IPEOT master data from somya-dev commit 21697d9 (022_organogram_staff.sql).
-- Numbered from 036 so it does not replace the D&T migrations 022-034.
-- Loaded after 035 has removed the IPEOT demo rows. DNT is not updated.

-- IPEOT organogram (IPEOT_Organogram.xlsx).
--
-- Job List sheet: department, section, and type of job.
-- Organogram sheet: the named officers. org_unit_name is the section
-- from the Job List, not the post title. L-II, L-III and L-IV are the
-- level printed on the organogram (grade_level). They are not the
-- workflow roles DEPT_HOD and DEPT_IC, so this script does not assign those.
--
-- A head of a department that has more than one section has no single
-- section, so org_unit_name is left empty. EA to HOI and PS to HOI are
-- not in a department section.
--
-- The Organogram sheet names every head and in-charge, including CPF.
-- A head of a department with more than one section (D2, D6) has no single
-- section. HOI, EA, PS, D7 and TSG are not in a Job List section.
-- The sheet names B. Ravishankar as HOI, so that one workflow role is assigned.
-- L-II / L-III / L-IV are not DEPT_HOD or DEPT_IC.

BEGIN;

-- Departments and their sections -------------------------------------------

UPDATE master.department AS d
SET department_name = v.department_name,
    section_name = v.section_name,
    department_kind = 'TECHNICAL',
    is_active = true,
    updated_at = now()
FROM (VALUES
  ('D1',  'Dept-I: Production Engineering',                                          'Production'),
  ('D2',  'Dept-II: Surface Facilities, Process Engineering and Risk & Reliability Engineering', 'Process · Process Lab · RRE'),
  ('D3',  'Dept-III: Corrosion, Scale Management and Composite Material',            'Corrosion & Scale'),
  ('D4',  'Dept-IV: Artificial Lift & Well Analysis',                                'Artificial Lift'),
  ('D5',  'Dept-V: Deepwater and Field Development',                                 'Deep Water'),
  ('D6',  'Dept-VI: Structure, Alternate Energy & Geotechnical',                     'Structure · Geotech'),
  ('D7',  'Dept-VII: New Technology, Business Development, ISO',                     NULL),
  ('TSG', 'TSG: Technical and Support Group',                                        NULL)
) AS v(department_code, department_name, section_name)
JOIN core.institute i ON i.institute_code = 'IPEOT'
WHERE d.institute_id = i.institute_id
  AND d.department_code = v.department_code;

-- Types of job, keyed by the code already used for that study ----------------

UPDATE master.project_type AS pt
SET type_name = v.type_name,
    is_active = true
FROM (VALUES
  ('D1', 'D1-01', 'Suitable acid stimulation treatment'),
  ('D1', 'D1-02', 'Sand control'),
  ('D1', 'D1-03', 'Solvent design for organic deposition'),
  ('D1', 'D1-04', 'Acid fracturing design for tight carbonate reservoirs'),
  ('D1', 'D1-05', 'Suitable work over brine'),
  ('D1', 'D1-06', 'Well integrity assessment'),
  ('D2', 'D2-01', 'Flare gas recovery assessment'),
  ('D2', 'D2-02', 'Adequacy check of processing facilities'),
  ('D2', 'D2-03', 'Adequacy check of after coolers / heat exchangers'),
  ('D2', 'D2-04', 'Adequacy check of flare system'),
  ('D2', 'D2-05', 'Conceptualization of GDU & DPD facilities'),
  ('D2', 'D2-06', 'Scheme conceptualization of surface facilities for existing & new fields'),
  ('D2', 'D2-07', 'Feasibility study for merging of installations'),
  ('D2', 'D2-08', 'Shrinkage factors / VAP estimation of Uran and Hazira plants'),
  ('D2', 'D2-09', 'Flow assurance studies'),
  ('D2', 'D2-10', 'Crude characterization and PPD dose optimization'),
  ('D2', 'D2-11', 'Gas compositional analysis up to C12 of natural gas sample'),
  ('D2', 'D2-12', 'HAZOP study – Onshore & Offshore'),
  ('D2', 'D2-13', 'QRA study – Onshore'),
  ('D2', 'D2-14', 'QRA study – Offshore'),
  ('D2', 'D2-15', 'EERA study – Offshore'),
  ('D2', 'D2-16', 'HAZID study'),
  ('D3', 'CA',    'Corrosivity Assessment (CA)'),
  ('D3', 'D3-02', 'Corrosivity Assessment and Material Recommendation (MOC)'),
  ('D3', 'D3-03', 'Failure Analysis / Root Cause Analysis (RCA)'),
  ('D3', 'D3-04', 'Material Testing (MT)'),
  ('D3', 'SM',    'Scale Mitigation (SM)'),
  ('D3', 'D3-06', 'Review of Cathodic Protection of Jackets (CP)'),
  ('D3', 'D3-07', 'Coating & Painting'),
  ('D4', 'D4-01', 'Continuous Gas Lift (CGL) design & optimization'),
  ('D4', 'D4-02', 'Intermittent Gas Lift (IGL) design & optimization'),
  ('D4', 'D4-03', 'Sucker Rod Pump (SRP) design & optimization'),
  ('D4', 'D4-04', 'Electrical Submersible Pump (ESP) design & optimization'),
  ('D4', 'D4-05', 'Progressive Cavity Pump (PCP) design & optimization'),
  ('D4', 'D4-06', 'Plunger Lift (PLF) design & optimization'),
  ('D4', 'D4-07', 'Jet Pump (JP) design & optimization'),
  ('D4', 'D4-08', 'Gas Lift Network Optimization (GLNO)'),
  ('D4', 'D4-09', 'Artificial Lift Mode Selection (LMS)'),
  ('D5', 'D5-01', 'Liquid hold-up estimation & liquid management strategy for trunklines'),
  ('D5', 'D5-02', 'Surge analysis'),
  ('D5', 'D5-03', 'Flow hydraulic study (offshore lines)'),
  ('D5', 'D5-04', 'Field development scheme / feasibility report (offshore)'),
  ('D5', 'D5-05', 'Nodal analysis study (offshore networks)'),
  ('D5', 'D5-06', 'Transient simulation for deepwater networks'),
  ('D5', 'D5-07', 'VLP studies (upcoming offshore fields)'),
  ('D5', 'D5-08', 'Field start-up studies'),
  ('D6', 'D6-01', 'Structural Integrity Assessment (SIA)'),
  ('D6', 'D6-02', 'Life Extension Study'),
  ('D6', 'D6-03', 'Soil investigation for jacket platform locations'),
  ('D6', 'D6-04', 'Soil investigation for jack-up rig locations'),
  ('D6', 'D6-05', 'Soil investigation for mooring buoy locations / MOPU'),
  ('D6', 'D6-06', 'Site-specific assessment of jack-up rigs for platform locations'),
  ('D6', 'D6-07', 'Other offshore geotechnical studies')
) AS v(department_code, type_code, type_name)
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN master.department d
  ON d.institute_id = i.institute_id AND d.department_code = v.department_code
WHERE pt.institute_id = i.institute_id
  AND pt.department_id = d.department_id
  AND pt.type_code = v.type_code;

INSERT INTO master.project_type (institute_id, department_id, type_code, type_name, is_active)
SELECT i.institute_id, d.department_id, v.type_code, v.type_name, true
FROM (VALUES
  ('D1', 'D1-01', 'Suitable acid stimulation treatment'),
  ('D1', 'D1-02', 'Sand control'),
  ('D1', 'D1-03', 'Solvent design for organic deposition'),
  ('D1', 'D1-04', 'Acid fracturing design for tight carbonate reservoirs'),
  ('D1', 'D1-05', 'Suitable work over brine'),
  ('D1', 'D1-06', 'Well integrity assessment'),
  ('D2', 'D2-01', 'Flare gas recovery assessment'),
  ('D2', 'D2-02', 'Adequacy check of processing facilities'),
  ('D2', 'D2-03', 'Adequacy check of after coolers / heat exchangers'),
  ('D2', 'D2-04', 'Adequacy check of flare system'),
  ('D2', 'D2-05', 'Conceptualization of GDU & DPD facilities'),
  ('D2', 'D2-06', 'Scheme conceptualization of surface facilities for existing & new fields'),
  ('D2', 'D2-07', 'Feasibility study for merging of installations'),
  ('D2', 'D2-08', 'Shrinkage factors / VAP estimation of Uran and Hazira plants'),
  ('D2', 'D2-09', 'Flow assurance studies'),
  ('D2', 'D2-10', 'Crude characterization and PPD dose optimization'),
  ('D2', 'D2-11', 'Gas compositional analysis up to C12 of natural gas sample'),
  ('D2', 'D2-12', 'HAZOP study – Onshore & Offshore'),
  ('D2', 'D2-13', 'QRA study – Onshore'),
  ('D2', 'D2-14', 'QRA study – Offshore'),
  ('D2', 'D2-15', 'EERA study – Offshore'),
  ('D2', 'D2-16', 'HAZID study'),
  ('D3', 'CA',    'Corrosivity Assessment (CA)'),
  ('D3', 'D3-02', 'Corrosivity Assessment and Material Recommendation (MOC)'),
  ('D3', 'D3-03', 'Failure Analysis / Root Cause Analysis (RCA)'),
  ('D3', 'D3-04', 'Material Testing (MT)'),
  ('D3', 'SM',    'Scale Mitigation (SM)'),
  ('D3', 'D3-06', 'Review of Cathodic Protection of Jackets (CP)'),
  ('D3', 'D3-07', 'Coating & Painting'),
  ('D4', 'D4-01', 'Continuous Gas Lift (CGL) design & optimization'),
  ('D4', 'D4-02', 'Intermittent Gas Lift (IGL) design & optimization'),
  ('D4', 'D4-03', 'Sucker Rod Pump (SRP) design & optimization'),
  ('D4', 'D4-04', 'Electrical Submersible Pump (ESP) design & optimization'),
  ('D4', 'D4-05', 'Progressive Cavity Pump (PCP) design & optimization'),
  ('D4', 'D4-06', 'Plunger Lift (PLF) design & optimization'),
  ('D4', 'D4-07', 'Jet Pump (JP) design & optimization'),
  ('D4', 'D4-08', 'Gas Lift Network Optimization (GLNO)'),
  ('D4', 'D4-09', 'Artificial Lift Mode Selection (LMS)'),
  ('D5', 'D5-01', 'Liquid hold-up estimation & liquid management strategy for trunklines'),
  ('D5', 'D5-02', 'Surge analysis'),
  ('D5', 'D5-03', 'Flow hydraulic study (offshore lines)'),
  ('D5', 'D5-04', 'Field development scheme / feasibility report (offshore)'),
  ('D5', 'D5-05', 'Nodal analysis study (offshore networks)'),
  ('D5', 'D5-06', 'Transient simulation for deepwater networks'),
  ('D5', 'D5-07', 'VLP studies (upcoming offshore fields)'),
  ('D5', 'D5-08', 'Field start-up studies'),
  ('D6', 'D6-01', 'Structural Integrity Assessment (SIA)'),
  ('D6', 'D6-02', 'Life Extension Study'),
  ('D6', 'D6-03', 'Soil investigation for jacket platform locations'),
  ('D6', 'D6-04', 'Soil investigation for jack-up rig locations'),
  ('D6', 'D6-05', 'Soil investigation for mooring buoy locations / MOPU'),
  ('D6', 'D6-06', 'Site-specific assessment of jack-up rigs for platform locations'),
  ('D6', 'D6-07', 'Other offshore geotechnical studies')
) AS v(department_code, type_code, type_name)
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN master.department d
  ON d.institute_id = i.institute_id AND d.department_code = v.department_code
WHERE NOT EXISTS (
  SELECT 1 FROM master.project_type pt
  WHERE pt.institute_id = i.institute_id
    AND pt.department_id = d.department_id
    AND pt.type_code = v.type_code
);

-- Officers from the full Organogram sheet. org_unit_name is the Job List section.
-- D1 is Production. D2 splits into Process, Process Lab and RRE.
-- D3 is Corrosion & Scale. D4 is Artificial Lift. D5 is Deep Water.
-- D6 splits into Structure and Geotech, so the head has no single section.

INSERT INTO core.user_account (
  cpf_no, full_name, designation, grade_level, org_unit_name, home_institute_id
)
SELECT v.cpf_no, v.full_name, v.designation, v.grade_level, v.section_name, i.institute_id
FROM (VALUES
  ('73569',  'B. Ravishankar',       'GGM (P)',        NULL,    NULL),
  ('133660', 'Md. Imtiaz',           'SE (P)',         NULL,    NULL),
  ('83245',  'Sabita Panda',         'Sr. HRE',        NULL,    NULL),
  ('64806',  'BVRV Prasad',          'CGM (P)',        'L-II',  'Production'),
  ('96031',  'Sharad Matey',         'DGM (P)',        'L-III', 'Production'),
  ('96172',  'Mayank Chahal',        'CE (P)',         'L-III', 'Production'),
  ('125370', 'Indu Singh',           'Manager (Chem)', 'L-IV',  'Production'),
  ('83815',  'B. Harish Krishna',    'CGM (P)',        'L-II',  NULL),
  ('105438', 'T. Balakrishna',       'DGM (P)',        'L-III', 'Process'),
  ('91988',  'Rani Borah Borthakur', 'GM (P)',         'L-III', 'Process'),
  ('125813', 'Manisha Meena',        'Manager (Chem)', 'L-III', 'Process Lab'),
  ('95649',  'M.P. Yadav',           'GM (P)',         'L-III', 'RRE'),
  ('83845',  'Mangesh Kekre',        'CGM (P)',        'L-II',  'Corrosion & Scale'),
  ('96004',  'Manish Gupta',         'GM (P)',         'L-III', 'Corrosion & Scale'),
  ('78248',  'Bharati Rawat',        'GM (Chem)',      'L-III', 'Corrosion & Scale'),
  ('83154',  'Usha Pakala',          'CGM (P)',        'L-II',  'Artificial Lift'),
  ('105016', 'Senthil Thangaraju',   'DGM (P)',        'L-III', 'Artificial Lift'),
  ('127077', 'Ankit Garg',           'SE (P)',         'L-III', 'Artificial Lift'),
  ('82150',  'B. Prasada Rao',       'CGM (P)',        'L-II',  'Deep Water'),
  ('96022',  'Samit Pradhan',        'GM (P)',         'L-III', 'Deep Water'),
  ('104786', 'Anoop Yadav',          'CE (P)',         'L-III', 'Deep Water'),
  ('81577',  'B.N. Baro',            'CGM (Civil)',    'L-II',  NULL),
  ('122413', 'Manoj Kumar',          'CE (Civil)',     'L-III', 'Structure'),
  ('106020', 'Somali Pant Kund',     'CE (Civil)',     'L-IV',  'Geotech'),
  ('70307',  'S. Umesha',            'CGM (P)',        'L-II',  NULL),
  ('82361',  'S.S. Sodhi',           'GM (MM)',        'L-III', NULL),
  ('70108',  'G.S. Makkar',          'CGM (P)',        'L-II',  NULL),
  ('94428',  'C.H. Sardar',          'GM (E)',         'L-III', NULL)
) AS v(cpf_no, full_name, designation, grade_level, section_name)
CROSS JOIN core.institute i
WHERE i.institute_code = 'IPEOT'
ON CONFLICT (cpf_no) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  designation = EXCLUDED.designation,
  grade_level = EXCLUDED.grade_level,
  org_unit_name = EXCLUDED.org_unit_name,
  home_institute_id = EXCLUDED.home_institute_id,
  updated_at = now();

INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
WHERE u.cpf_no IN (
  '73569','133660','83245','94428',
  '64806','96031','96172','125370',
  '83815','105438','91988','95649','125813',
  '83845','96004','78248',
  '83154','105016','127077',
  '82150','96022','104786',
  '81577','122413','106020',
  '70307','82361','70108'
)
ON CONFLICT (user_id, institute_id) DO NOTHING;

-- HOI and Director are named in 03.HOI & Director.docx.
-- The organogram already has B. Ravishankar as HOI (GGM (P); the note writes GGM (Prodn)).
UPDATE core.user_account
SET mobile_no = COALESCE(mobile_no, '9969228751'),
    email = COALESCE(email, 'ravishankar@ongc.co.in'),
    updated_at = now()
WHERE cpf_no = '73569';

INSERT INTO core.user_account (
  cpf_no, full_name, designation, mobile_no, email, home_institute_id
)
SELECT '83170', 'Bhaskar Chowdary Nettem', 'Director (P)', '7086011715',
       'n_bhaskarchowdary@ongc.co.in', i.institute_id
FROM core.institute i
WHERE i.institute_code = 'IPEOT'
ON CONFLICT (cpf_no) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  designation = EXCLUDED.designation,
  mobile_no = EXCLUDED.mobile_no,
  email = EXCLUDED.email,
  home_institute_id = EXCLUDED.home_institute_id,
  updated_at = now();

INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
WHERE u.cpf_no = '83170'
ON CONFLICT (user_id, institute_id) DO NOTHING;

INSERT INTO core.user_role_assignment (institute_id, user_id, role_id)
SELECT i.institute_id, u.user_id, r.role_id
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN core.role r ON r.role_code = 'HOI' AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'))
WHERE u.cpf_no = '73569'
  AND NOT EXISTS (
    SELECT 1 FROM core.user_role_assignment a
    WHERE a.user_id = u.user_id AND a.role_id = r.role_id AND a.is_active
  );

INSERT INTO core.user_role_assignment (institute_id, user_id, role_id)
SELECT i.institute_id, u.user_id, r.role_id
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN core.role r ON r.role_code = 'DIRECTOR' AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'))
WHERE u.cpf_no = '83170'
  AND NOT EXISTS (
    SELECT 1 FROM core.user_role_assignment a
    WHERE a.user_id = u.user_id AND a.role_id = r.role_id AND a.is_active
  );

-- Job List names the head of each department. In-charges stay unassigned:
-- the BRD puts investigator and laboratory roles in the later phase.
INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id)
SELECT i.institute_id, u.user_id, r.role_id, d.department_id
FROM (VALUES
  ('64806', 'D1'),
  ('83815', 'D2'),
  ('83845', 'D3'),
  ('83154', 'D4'),
  ('82150', 'D5'),
  ('81577', 'D6'),
  ('70307', 'D7'),
  ('70108', 'TSG')
) AS v(cpf_no, department_code)
JOIN core.user_account u ON u.cpf_no = v.cpf_no
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN master.department d ON d.institute_id = i.institute_id AND d.department_code = v.department_code
JOIN core.role r ON r.role_code = 'DEPT_HOD' AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'))
WHERE NOT EXISTS (
  SELECT 1 FROM core.user_role_assignment a
  WHERE a.user_id = u.user_id AND a.role_id = r.role_id AND a.department_id = d.department_id AND a.is_active
);

COMMIT;

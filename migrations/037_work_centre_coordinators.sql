-- Real IPEOT master data from somya-dev commit 21697d9 (023_work_centre_coordinators.sql).
-- Numbered from 036 so it does not replace the D&T migrations 022-034.
-- Loaded after 035 has removed the IPEOT demo rows. DNT is not updated.

-- Work centres and 2026-27 coordinators from 01_Cordinator list.xlsx.
-- Asset Code sheet supplies the unit code. CBM MUMBAI repeats code CM,
-- so it is stored as CM-MUM. The sheet groups WOB, IMR, Marine Survey and
-- Pipeline under WO; the coordinator list names them separately, so those
-- three keep their own codes. Basin Manager, Western Onshore and Asset
-- Integrity Management Services have no coordinator on the list.
-- Placeholder codes MEH and AHM become the sheet codes MH and AM.

BEGIN;

UPDATE master.work_centre SET work_centre_code = 'MH', updated_at = now() WHERE work_centre_code = 'MEH';
UPDATE master.work_centre SET work_centre_code = 'AM', updated_at = now() WHERE work_centre_code = 'AHM';

INSERT INTO master.work_centre (work_centre_code, work_centre_name, work_centre_type)
SELECT v.code, v.name, v.kind
FROM (VALUES
  ('PZ', '3D3C PROJECTS, VADODARA', 'SERVICES'),
  ('AA', 'A & AA BASIN INCLUDING SILCHAR', 'BASIN'),
  ('AM', 'AHMEDABAD ASSET', 'ASSET'),
  ('AN', 'ANKLESHWAR ASSET', 'ASSET'),
  ('SB', 'ASSAM ASSET', 'ASSET'),
  ('BS', 'BASSEIN & SATELLITES ASSET', 'ASSET'),
  ('DP', 'C2C3 PLANT(Dahej Plant)', 'PLANT'),
  ('CA', 'CAMBAY ASSET', 'ASSET'),
  ('CY', 'CAMBAY BASIN', 'BASIN'),
  ('KK', 'CAUVERY ASSET / KARAIKAL ASSET', 'ASSET'),
  ('CB', 'CAUVERY BASIN', 'BASIN'),
  ('CM', 'CBM ASSET', 'ASSET'),
  ('CC', 'CBM CHENNAI', 'SERVICES'),
  ('CD', 'CBM DEHRADUN', 'SERVICES'),
  ('CJ', 'CBM JORHAT', 'SERVICES'),
  ('CK', 'CBM KOLKATA', 'SERVICES'),
  ('CM-MUM', 'CBM MUMBAI', 'SERVICES'),
  ('CV', 'CBM VADODARA', 'SERVICES'),
  ('BP', 'CBM-BPM BASIN & RO', 'BASIN'),
  ('CH', 'CHENNAIO RO', 'SERVICES'),
  ('BL', 'CTR WELLLOGING', 'SERVICES'),
  ('DD', 'DEHRADUN HEADQUARTER, P&DD', 'SERVICES'),
  ('DL', 'DELHI HEADQUARTER', 'SERVICES'),
  ('KA', 'EASTERN OFFSHORE ASSET(EOA)', 'ASSET'),
  ('GV', 'FRONTIER BASIN INCLUDING JODHPUR', 'BASIN'),
  ('PG', 'GEOPIC', 'INSTITUTE'),
  ('HZ', 'HAZIRA PLANT', 'PLANT'),
  ('ID', 'IDT (IDWE)', 'SERVICES'),
  ('IE', 'IEOT', 'INSTITUTE'),
  ('IB', 'INBIGS', 'INSTITUTE'),
  ('IT', 'IPEOT', 'INSTITUTE'),
  ('IO', 'IOGPT', 'INSTITUTE'),
  ('IP', 'IPE', 'INSTITUTE'),
  ('GO', 'IPSHEM', 'INSTITUTE'),
  ('IR', 'IRS', 'INSTITUTE'),
  ('JD', 'JODHPUR', 'SERVICES'),
  ('JV', 'JOINT VENTURES', 'SERVICES'),
  ('DV', 'JORHAT', 'SERVICES'),
  ('JS', 'JV ASSAM', 'SERVICES'),
  ('JC', 'JV CHENNAI', 'SERVICES'),
  ('JF', 'JV GVK FRONTIER BASIN', 'BASIN'),
  ('JK', 'JV KOLKATA', 'SERVICES'),
  ('JM', 'JV MUMBAI', 'SERVICES'),
  ('JP', 'JV PANNA MUKTA TAPTI', 'SERVICES'),
  ('JB', 'JV WESTERN ONSHORE', 'SERVICES'),
  ('KG', 'KRISHNA GODAVARI BASIN', 'BASIN'),
  ('MB', 'MBA BASIN', 'BASIN'),
  ('MH', 'MEHSANA ASSET', 'ASSET'),
  ('MU', 'MUMBAI HIGH ASSET', 'ASSET'),
  ('NH', 'NEELAM & HEERA ASSET', 'ASSET'),
  ('NC', 'NELP CHENNAI', 'SERVICES'),
  ('ND', 'NELP DEHRADUN', 'SERVICES'),
  ('NJ', 'NELP JORHAT', 'SERVICES'),
  ('NK', 'NELP KOLKATA', 'SERVICES'),
  ('NM', 'NELP MUMBAI', 'SERVICES'),
  ('NV', 'NELP VADODARA', 'SERVICES'),
  ('OB', 'OBV-GNPOC', 'SERVICES'),
  ('DR', 'OFFSHORE DRILLING SERVICES', 'SERVICES'),
  ('ER', 'OFFSHORE ENGINEERING SERVICES', 'SERVICES'),
  ('LG', 'OFFSHORE LOGGING SERVICES', 'SERVICES'),
  ('LS', 'OFFSHORE LOGISTICS SERVICES/NHAVA/JUHU HELIBASE', 'SERVICES'),
  ('WL', 'OFFSHORE WELL SERVICES', 'SERVICES'),
  ('IM', 'ONGC ACADEMY, DEHRADUN', 'INSTITUTE'),
  ('OV', 'OVL', 'SERVICES'),
  ('RJ', 'RAJAHMUNDRY ASSET', 'ASSET'),
  ('PC', 'RCC, CHENNAI', 'SERVICES'),
  ('PJ', 'RCC, JOHRAT', 'SERVICES'),
  ('PK', 'RCC, KOLKATA', 'SERVICES'),
  ('PB', 'RCC, VADODARA', 'SERVICES'),
  ('RO', 'REGIONAL OFFICE, MUMBAI', 'SERVICES'),
  ('RN', 'RNT Company', 'SERVICES'),
  ('SW', 'SIBSAGAR WORKSHOP', 'SERVICES'),
  ('SI', 'SILCHAR', 'SERVICES'),
  ('PS', 'SPIC', 'SERVICES'),
  ('AG', 'TRIPURA ASSET', 'ASSET'),
  ('UR', 'URAN PLANT', 'PLANT'),
  ('BD', 'VADODARA BASIN & RO', 'BASIN'),
  ('BW', 'VADODARA WORKSHOP', 'SERVICES'),
  ('WO', 'WESTERN OFFSHORE BASIN / IMR / Marine Survey / PIPELINE', 'BASIN'),
  ('WN', 'WESTERN ONSHORE BASIN', 'BASIN'),
  ('EP', 'Engineering & Projects Excellence Centre (EPEC)', 'SERVICES'),
  ('CW', 'Corporate Well Services (CWS)', 'SERVICES')
) AS v(code, name, kind)
ON CONFLICT (work_centre_code) DO UPDATE SET
  work_centre_name = EXCLUDED.work_centre_name,
  work_centre_type = EXCLUDED.work_centre_type,
  is_active = true,
  updated_at = now();

INSERT INTO master.work_centre (work_centre_code, work_centre_name, work_centre_type)
SELECT v.code, v.name, v.kind
FROM (VALUES
  ('WSS', 'WSS, Ahmedabad', 'SERVICES'),
  ('WSM', 'Well Services - MR', 'SERVICES'),
  ('MRS', 'Marine Survey', 'SERVICES'),
  ('AIMS', 'Asset Integrity Management Services', 'SERVICES'),
  ('PIP', 'Pipeline', 'SERVICES'),
  ('IMR', 'IMR', 'SERVICES')
) AS v(code, name, kind)
ON CONFLICT (work_centre_code) DO UPDATE SET
  work_centre_name = EXCLUDED.work_centre_name,
  work_centre_type = EXCLUDED.work_centre_type,
  is_active = true,
  updated_at = now();

-- Names used on the 2026-27 coordinator list.
UPDATE master.work_centre AS w
SET work_centre_name = v.name, updated_at = now()
FROM (VALUES
  ('MU', 'Mumbai High Asset'),
  ('NH', 'Neelam & Heera Asset'),
  ('BS', 'Bassein & Satellite Asset'),
  ('KA', 'EOA & HP-HT Asset'),
  ('UR', 'Uran Plant'),
  ('HZ', 'Hazira Plant'),
  ('DP', 'Dahej Plant'),
  ('AN', 'Ankleshwar Asset'),
  ('AM', 'Ahmedabad Asset'),
  ('CA', 'Cambay Asset'),
  ('MH', 'Mehsana Asset'),
  ('SB', 'Assam Asset'),
  ('DV', 'Jorhat Asset'),
  ('AA', 'AAFBEA-Silchar'),
  ('AG', 'Tripura Asset'),
  ('KK', 'Cauvery Asset'),
  ('CM', 'CBM Asset'),
  ('RJ', 'Rajahmundry Asset'),
  ('GV', 'RKOEA Jodhpur'),
  ('WN', 'Basin Manager, Western Onshore'),
  ('DD', 'P&DD'),
  ('JV', 'JVBD: Production JV Assets & BD'),
  ('WO', 'WOB (Western Offshore Basin)'),
  ('MB', 'MBA Basin'),
  ('EP', 'EPEC')
) AS v(code, name)
WHERE w.work_centre_code = v.code;

INSERT INTO core.user_account (
  cpf_no, full_name, designation, mobile_no, email, org_unit_name, work_centre_id, home_institute_id
)
SELECT v.cpf_no, v.full_name, v.designation, v.mobile_no, v.email, w.work_centre_name, w.work_centre_id, i.institute_id
FROM (VALUES
  ('81575', 'Bitopan Duarah', 'GM (P)', '9643301140', 'duarah_bitopan@ongc.co.in', 'MU'),
  ('105442', 'Swetha Pandit', NULL, '9969228920', 'swetha_g@ongc.co.in', 'NH'),
  ('138236', 'Preeti Rani Boruah', NULL, '7208940906', 'Boruah_Preeti@ongc.co.in', 'BS'),
  ('106001', 'Seetharam Neeli', NULL, '8332997429', 'neeli_st@ongc.co.in', 'KA'),
  ('70328', 'Rajsekhar Komaraju', NULL, '9428828049', 'kamaraju_rajsekhar@ongc.co.in', 'UR'),
  ('105893', 'Mallika Katlamudi', 'CE (P)', '9969220673', 'mallika@ongc.co.in', 'HZ'),
  ('105025', 'Sunil Salame', 'DGM (P)', '9427504530', 'salame_sunilr@ongc.co.in', 'DP'),
  ('82312', 'Bunga Rama Rao', 'GM (P)', '9515124537', 'Ramarao_Bunga@ongc.co.in', 'AN'),
  ('125668', 'Shilpy Gargmukh', 'SE (P)', '9428332906', 'Gargmukh_Shilpy@ongc.co.in', 'AM'),
  ('137117', 'Manav Agarwal', NULL, '8160334469', 'Agarwal_Manav@ongc.co.in', 'CA'),
  ('125103', 'Rishabh Uniyal', NULL, '9969229057', 'Uniyal_Rishabh1@ongc.co.in', 'MH'),
  ('95810', 'Indrajit Borah', NULL, '9968282845', 'borah_indrajit@ongc.co.in', 'SB'),
  ('132407', 'Harpal Singh', 'SE (P)', '9969228282', 'Singh_Harpal3@ongc.co.in', 'DV'),
  ('123345', 'Manu Prasannan', 'SE (P)', '9037750351', 'Prasannan_Manu@ongc.co.in', 'AA'),
  ('106109', 'Nalin Ranjan', 'DGM (P)', '7710091941', 'ranjan_nalin@ongc.co.in', 'AG'),
  ('83094', 'Sunil Raj A Bhaskaran', NULL, '9442500557', 'sunilraj_ab@ongc.co.in', 'KK'),
  ('135450', 'Rekha Gorai', 'EE (P)', '7085051017', 'Gorai_Rekha@ongc.co.in', 'CM'),
  ('83122', 'Shreepada Rama Krishna', NULL, '9490168373', 'RAMAKRISHNA_SREEPADA@ongc.co.in', 'RJ'),
  ('93187', 'Abhimanyu', 'Surface Manager', '9969220521', 'Abhimanyu@ongc.co.in', 'GV'),
  ('93158', 'MBK Roy', 'GM (P)', '9435718192', 'roy_mbk@ongc.co.in', 'DD'),
  ('82051', 'Hemendra Kumar', 'GM (P)', '9968282540', 'kumar_hemendra@ongc.co.in', 'JV'),
  ('123410', 'Rahul Anand', NULL, '9426614928', 'ANAND_RAHUL@ongc.co.in', 'WSS'),
  ('67854', 'M. R. Bhatt', 'GM (P)', '9426613574', 'BHATT_MADHAV@ongc.co.in', 'WSM'),
  ('76257', 'R K Pati', 'CGM (Geology)', '9968282366', NULL, 'WO'),
  ('106026', 'Neelabh Kapoor', 'CE (P)', '9428332515', 'Kapoor_Neelabh@ongc.co.in', 'MRS'),
  ('70235', 'Goutam Roy', 'CGM (P)', '7710091716', 'roy_goutam@ongc.co.in', 'MB'),
  ('95811', 'Ganesh Maske', 'GM (P)', '9435716569', 'mhaske_ganesh@ongc.co.in', 'PIP'),
  ('123546', 'Gautam Kumar', 'CE (P)', '9428333043', 'Kumar3_Gautam@ongc.co.in', 'IMR'),
  ('121851', 'Nishant Kumar', 'CE (Civil)', '7042693514', 'Kumar2_Nishant@ongc.co.in', 'EP')
) AS v(cpf_no, full_name, designation, mobile_no, email, code)
JOIN master.work_centre w ON w.work_centre_code = v.code
CROSS JOIN core.institute i
WHERE i.institute_code = 'IPEOT'
ON CONFLICT (cpf_no) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  designation = EXCLUDED.designation,
  mobile_no = EXCLUDED.mobile_no,
  email = EXCLUDED.email,
  org_unit_name = EXCLUDED.org_unit_name,
  work_centre_id = EXCLUDED.work_centre_id,
  home_institute_id = EXCLUDED.home_institute_id,
  updated_at = now();

INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
WHERE u.cpf_no IN (
  '81575','105442','138236','106001','70328','105893','105025','82312','125668','137117','125103','95810','132407','123345','106109','83094','135450','83122','93187','93158','82051','123410','67854','76257','106026','70235','95811','123546','121851'
)
ON CONFLICT (user_id, institute_id) DO NOTHING;

INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, work_centre_id)
SELECT i.institute_id, u.user_id, r.role_id, u.work_centre_id
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN core.role r ON r.role_code = 'WC_COORDINATOR' AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'))
WHERE u.cpf_no IN (
  '81575','105442','138236','106001','70328','105893','105025','82312','125668','137117','125103','95810','132407','123345','106109','83094','135450','83122','93187','93158','82051','123410','67854','76257','106026','70235','95811','123546','121851'
)
AND NOT EXISTS (
  SELECT 1 FROM core.user_role_assignment a
  WHERE a.user_id = u.user_id AND a.role_id = r.role_id
    AND a.work_centre_id = u.work_centre_id AND a.is_active
);

COMMIT;

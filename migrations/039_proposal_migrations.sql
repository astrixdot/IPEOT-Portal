-- Real IPEOT master data from somya-dev commit 21697d9 (025_proposal_migrations.sql).
-- Numbered from 036 so it does not replace the D&T migrations 022-034.
-- Loaded after 035 has removed the IPEOT demo rows. DNT is not updated.

-- AWP 2026-27 proposals received from work centres.
-- Each deck is one submitted pack on cycle AWP-2026-27.
-- A second run leaves an already loaded pack in place, so document numbers are not reissued.
--
-- B&S Asset: 06 Project received B&S_Proposed project_B&S Asset_IPEOT AWP 2025-26_151225.pptx
--   (file date 15 Dec 2025), 23 projects, coordinator Preeti Rani Boruah.
-- Ahmedabad Asset: Ahmedabad SST_IPEOT AWP 2026-27.pptx
--   (file modified 12 Jan 2026), 6 projects. The pack is the asset's;
--   each slide names its own project coordinator.

BEGIN;

INSERT INTO pragati.awp_cycle (institute_id, cycle_code, fy_id, title, status)
SELECT i.institute_id, 'AWP-2026-27', fy.fy_id, 'IPEOT AWP 2026-27', 'OPEN'
FROM core.institute i
JOIN master.financial_year fy ON fy.fy_label = '2026-27'
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM pragati.awp_cycle c
    WHERE c.institute_id = i.institute_id AND c.cycle_code = 'AWP-2026-27'
  );

INSERT INTO pragati.awp_cycle_work_centre (institute_id, cycle_id, work_centre_id, coordinator_user_id)
SELECT i.institute_id, c.cycle_id, w.work_centre_id, u.user_id
FROM core.institute i
JOIN pragati.awp_cycle c ON c.institute_id = i.institute_id AND c.cycle_code = 'AWP-2026-27'
JOIN master.work_centre w ON w.work_centre_code = 'BS'
JOIN core.user_account u ON u.cpf_no = '138236'
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM pragati.awp_cycle_work_centre x
    WHERE x.cycle_id = c.cycle_id AND x.work_centre_id = w.work_centre_id
  );

INSERT INTO pragati.awp_submission (
  institute_id, cycle_id, work_centre_id, cover_details, total_projects,
  submitted_by, submitted_at, status
)
SELECT i.institute_id, c.cycle_id, w.work_centre_id,
       jsonb_build_object(
         'source_file', '06 Project received B&S_Proposed project_B&S Asset_IPEOT AWP 2025-26_151225.pptx',
         'proposed_by', 'B&S Asset',
         'awp', '2026-27',
         'projects_proposed', 23
       ),
       23, u.user_id, TIMESTAMPTZ '2025-12-15 00:00:00+00', 'SUBMITTED'
FROM core.institute i
JOIN pragati.awp_cycle c ON c.institute_id = i.institute_id AND c.cycle_code = 'AWP-2026-27'
JOIN master.work_centre w ON w.work_centre_code = 'BS'
JOIN core.user_account u ON u.cpf_no = '138236'
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM pragati.awp_submission s
    WHERE s.cycle_id = c.cycle_id AND s.work_centre_id = w.work_centre_id
  );

UPDATE core.user_account
SET designation = COALESCE(NULLIF(designation, ''), 'EE (P)'),
    mobile_no = COALESCE(mobile_no, '7208940906'),
    updated_at = now()
WHERE cpf_no = '138236';

DO $load$
DECLARE
  v_iid bigint;
  v_cycle bigint;
  v_wc bigint;
  v_user bigint;
  v_role bigint;
  v_cat bigint;
  v_sub bigint;
  v_existing int;
  v_prop bigint;
  v_ver bigint;
  v_no text;
BEGIN
  SELECT i.institute_id INTO v_iid FROM core.institute i WHERE i.institute_code = 'IPEOT';
  SELECT c.cycle_id INTO v_cycle FROM pragati.awp_cycle c WHERE c.institute_id = v_iid AND c.cycle_code = 'AWP-2026-27';
  SELECT w.work_centre_id INTO v_wc FROM master.work_centre w WHERE w.work_centre_code = 'BS';
  SELECT u.user_id INTO v_user FROM core.user_account u WHERE u.cpf_no = '138236';
  SELECT r.role_id INTO v_role FROM core.role r WHERE r.role_code = 'WC_COORDINATOR' AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'));
  SELECT category_id INTO v_cat FROM master.project_category WHERE category_code = 'SCHEDULED' AND institute_id = v_iid;
  SELECT s.submission_id INTO v_sub FROM pragati.awp_submission s WHERE s.cycle_id = v_cycle AND s.work_centre_id = v_wc;
  SELECT count(*) INTO v_existing FROM pragati.proposal p WHERE p.submission_id = v_sub;
  IF v_existing > 0 THEN
    RAISE NOTICE 'B&S 2026-27 pack already has % proposals', v_existing;
    RETURN;
  END IF;
  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-09' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-09' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Flow assurance study of wells flowing from Panna formation of SB-14 & Bassein field$bs$, $bs$Oil well BH#8 of SB-14 field which was put on production on 04.12.2024 was ceased to flow on 13.01.2025 due to waxy nature of crude oil. One new oil well SB#21 of Bassein field facing flow assurance issues due to high Pour point (42 o C)$bs$, $bs$Review of existing practices Lab Study Crude characterization (SARA, WAT, Pour point) Wax & Scale evaluation Solubility testing in different solvent at concentrations Effect on rheology Identification of suitable formulation for PPD$bs$,
    NULL, $bs$Improvement in flow rates of the oil wells completed in Panna pay$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 2
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 2, $bs$Flow assurance study of wells flowing from Panna formation of SB-14 & Bassein field$bs$,
    jsonb_build_object('asset_project_no', 1), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-09' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-09' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Feasibility of reduction of Suction pressure at BPA & BPB.$bs$, $bs$Presently 32 wells are flowing with less than 20 ksc . Production rate of these wells will gradually decline due to decline in FTHP and constant back pressure which will impact the overall output from these fields$bs$, $bs$Review of existing practices Review and modification of existing surface facility.$bs$,
    NULL, $bs$Improvement in flow rates of the oil wells completed in Panna pay$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 3
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 3, $bs$Feasibility of reduction of Suction pressure at BPA & BPB.$bs$,
    jsonb_build_object('asset_project_no', 2), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Quantification of Gas Gain due to Implementation of MTPB Project in Tapti Process Platform (TCPP/TPP)$bs$, $bs$Daman Upside Development Project (DUDP), apart from drilling of new development wells (Greenfield Development), involves several modification in Tapti Process Platform (TCPP/TPP) for lowering of suction pressure at TCPP (Brownfield Development) with addition of new LP bundles in the existing two compressor trains, and addition of third identical PGC train at TCPP (for standby) with operation of TCPP/TPP at 675 psi and later at 280/180 psi. These upgrades will reduce back pressure at WHPs connected to TCPP and enhance the productivity as well as life of connected gas wells. Envisaged facilities include 3-Phase Separator, Hydrocyclone , condensate pump, LP stage addition in existing PGCs ( 2 nos ) and one New PGC at an estimated capital cost of ~ 170 MMMUSD. Incremental gain from lowering of suction pressure at TCPP/TPP is estimated to be 7.65 BCM of gas + 1.10 MMt of condensate. Facility upgradation at TCPP/TPP has been conceptualized under MTPB project and the work has already started in December 2025. In order to properly quantify and monitor the gain with the implementation of facilities under MTPBP , B&S intends to sponsor a project to IPEOT for AWP 2026-27.$bs$, $bs$Gathering of data- Historical production data. Production testing of wells, line pressure at respective WHPs before and after implementation of MTPBP. Analysis of wellwise production behaviour through simulation of pipeline network vis a vis actual production, and quantification of wellwise gain due to MTPBP .$bs$,
    NULL, $bs$1) The study will aid in prediction of well performance in future . 2) The output of the study may be utilized to suitably plan well interventions based on the envisaged line pressure. 3) The study will become part of DUDP closure report.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 4
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 4, $bs$Quantification of Gas Gain due to Implementation of MTPB Project in Tapti Process Platform (TCPP/TPP)$bs$,
    jsonb_build_object('asset_project_no', 3), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Energy balance of Gas and condensate produced, dispatch and its utilization at offshore and Hazira to improve accuracy of measurement and production accounting.$bs$, $bs$Existing volumetric gas and condensate measurement is sensitive to variations in gas composition leading to reconciliation deviations; energy-based measurement offers a more accurate alternative.$bs$, $bs$Development of a matrix for validation of methodology to convert existing volumetric measurement data to energy-based calculation using available composition, pressure, temperature and inputs.$bs$,
    NULL, $bs$Proper accounting of gas and condensate produced.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 5
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 5, $bs$Energy balance of Gas and condensate produced, dispatch and its utilization at offshore and Hazira to improve accuracy of measurement and production accounting.$bs$,
    jsonb_build_object('asset_project_no', 4), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D1-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D1-01' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Identifying Candidate wells for Advanced Carbonate Stimulation Job to liquidate sick wells.$bs$, $bs$Many wells in the field are currently sick due to less influx and gets loaded when opened in ML. Advanced Carbonate stimulation (ACS) job was carried out in a sick well MB # 9 in Dec 2024 . Study candidate wells which have potential to produce and could not be monetized due to poor influx.$bs$, $bs$Study of ACS job formulation , identification of candidate wells for carrying similar stimulation jobs, suggesting alternative stimulation formulations.$bs$,
    NULL, $bs$Increased oil and gas production , Increase in flowing well inventory.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 6
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 6, $bs$Identifying Candidate wells for Advanced Carbonate Stimulation Job to liquidate sick wells.$bs$,
    jsonb_build_object('asset_project_no', 5), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D1-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D1-01' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D4-08' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D4-08' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Study of GL sufficiency of PH platform and action plan for activating PH wells by additional GL Header .$bs$, $bs$Currently only one well – PH #8 is flowing in Gas lift . GL Header( 2 ”) pressure maintains at 1200 psi . Attempt has been done in past to activate additional wells ( e.g PH #4 ) however while doing so flowing well PH#8 gets affected and underperforms. Currently 8 wells are sick in PH platform and could not be activated due to insufficient gas lift .$bs$, $bs$SGS Study of PH wells , feasibility study for activating PH wells and estimating GL requirement to revive the wells . Determining the GL header size in line with recent PRP VIII project at MB and PG.$bs$,
    NULL, $bs$Increased oil and gas production , Increase in flowing well inventory.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 7
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 7, $bs$Study of GL sufficiency of PH platform and action plan for activating PH wells by additional GL Header .$bs$,
    jsonb_build_object('asset_project_no', 6), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D4-08' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D4-08' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D4-08' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D4-08' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Study of feasibility of installing Flow Control Valves ( FCVs ) in GL network for increased efficiency of GL network in Panna-Mukta wells.$bs$, $bs$GL Network Specific : GL requirements for PD , PE and PF platform is catered by a common header . Total 18 wells are currently flowing in these platforms. Activity in any of the GL well across PD , PE and PF affects the GL header pressure and GL flow to the wells. ( FCVs are not installed anywhere in Panna- Mukta ) . Platform Specific : Similar constraint is observed for the PB wells ( 9 flowing , 2 closed and 1 under ST ) to optimize the GL flow to PB wells specifically when flow rate changes to individual wells$bs$, $bs$Study of GL network, Optimized GL requirement for maximum production , Designing FCVs for platform to study its effectiveness.$bs$,
    NULL, $bs$Gas lift savings , Increased oil and gas production , Increase in flowing well inventory.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 8
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 8, $bs$Study of feasibility of installing Flow Control Valves ( FCVs ) in GL network for increased efficiency of GL network in Panna-Mukta wells.$bs$,
    jsonb_build_object('asset_project_no', 7), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D4-08' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D4-08' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Study of effectiveness of recent TTP jobs at Panna –Mukta and identifying possible reasons for shortfall in post job gains .$bs$, $bs$TTP job was carried out for PE #5 , PF #17 and PF #18 in last one year . However, in spite of these efforts , no notable improvement in production observed from these wells . TTP jobs have delivered good results in past ( e.g PE #3- 120 BOPD , PD#9 -215 BOPD )$bs$, $bs$Study of recent TTP job plan and comparison with previous job plans , analysis and identifying the contributing factors so as to identify the possible reason for shortfall in expected gains in current TTP jobs.$bs$,
    NULL, $bs$Useful inputs to design future TTP jobs., devising action plan to revive the currently ceased TTP wells.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 9
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 9, $bs$Study of effectiveness of recent TTP jobs at Panna –Mukta and identifying possible reasons for shortfall in post job gains .$bs$,
    jsonb_build_object('asset_project_no', 8), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Power and OFC cables to all unmanned platforms through sub-sea cable from process complex.$bs$, $bs$Present power supply requirement are met through battery banks and DG sets. During monsoon solar panels and battery banks becomes less efficient. Deployment of manpower is difficult in rough weather during monsoon season. Frequent connectivity issues.$bs$, $bs$Laying sub-sea cables. Installation and commissioning of HT-LT breakers and communication system.$bs$,
    NULL, $bs$Consumption of costly HSD can be drastically reduced. Reduce carbon emissions due to less consumption of HSD. Reduction in helicopter sorties and boat movements will lead to large amount of OPEX cost savings. Reduced manpower deployment will lead to reduction in OPEX cost. Future installation of multiphase pumps for enhanced oil recovery at unmanned platforms will be easier. Better connection integrity will enhance the reliability, security, and quality of data flow in networks and systems.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 10
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 10, $bs$Power and OFC cables to all unmanned platforms through sub-sea cable from process complex.$bs$,
    jsonb_build_object('asset_project_no', 9), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-01' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Feasibility study for Ejector installation on LP flare line to recover atmospheric flare gas and deliver it to Flash Gas Compressor (FGC) inlet.$bs$, $bs$Reduce carbon emissions by capturing and compressing the gas instead of flaring.$bs$, $bs$Install a jet ejector (single or multistage as needed) on the LP flare line to entrain flare gas at atmospheric pressure and boost it to ≈ 30 psig (to meet the inlet requirement of the FGC).$bs$,
    NULL, $bs$Carbon emission reduction (no flaring of recovered volume).$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 11
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 11, $bs$Feasibility study for Ejector installation on LP flare line to recover atmospheric flare gas and deliver it to Flash Gas Compressor (FGC) inlet.$bs$,
    jsonb_build_object('asset_project_no', 10), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-01' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Gas lift utilization from other platforms or from new buy back line for start up of PGCs in case of platform shut down.$bs$, $bs$Due to declining potential of self flow wells, in future there will be shortage of gas required to start and run a PGC. Compressed gas from PGC further supplies gas for activation of gas lift wells.$bs$, $bs$Feasibility study of gas lift utilization from other platforms like BPA or from buy back line for start up of PGCs including SIA of PPA platform in view of additional load bearing on PPA jacket due additional piping network.$bs$,
    NULL, $bs$Redundancy in case the declining self flow wells don’t suffice the requirement to run a PGC and further normalizing of the plant in case of plant shutdown.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 12
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 12, $bs$Gas lift utilization from other platforms or from new buy back line for start up of PGCs in case of platform shut down.$bs$,
    jsonb_build_object('asset_project_no', 11), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D6-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D6-01' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Comprehensive Structural Integrity Assessment (SIA) of both the topside and jacket of PQ Platform to evaluate the overall structural health of the platform.$bs$, $bs$Post Tauktae cyclonic storm, the PQ Platform is experiencing significantly increased shuddering, likely caused by strong underwater sea currents and due to additional loads of new Water makers, Chlorinator, Surface mounted SWLP and Project material. A similar issue was observed last year; however, the present Shivering & Shaking movements are noticeably more severe.$bs$, $bs$Comprehensive Structural Integrity Assessment (SIA) of both the topside and jacket of PQ Platform to evaluate the overall structural health of the platform and to suggest remedial measure, if any, required for strengthening of PQ Platform.$bs$,
    NULL, $bs$Ensuring platform integrity and safe working conditions.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 13
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 13, $bs$Comprehensive Structural Integrity Assessment (SIA) of both the topside and jacket of PQ Platform to evaluate the overall structural health of the platform.$bs$,
    jsonb_build_object('asset_project_no', 12), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D6-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D6-01' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Simulation-based Capacity Analysis of Three-Phase HP Separator of B-193 for Future Well Expansion$bs$, $bs$Background : Currently, the separator is operating within its design limits. However, with the anticipated addition of new wells in the future, both gas and liquid (oil and water) flow rates are expected to increase beyond present levels. Reasons for sponsoring : Ensure continued separator performance at higher combined liquid and gas flows , avoid overloading and operational inefficiencies. Challenges: Risk of separator overload, flow distribution issues, and impacts of increased gas flow rates on separation efficiency.$bs$, $bs$Simulate separator performance under varying gas flow and liquid flow rates. Determine the maximum liquid handling capacity at various gas rates. Identify any operational limitations or performance issues$bs$,
    $bs$1. Maximum liquid (oil & water) handling at various gas flow rates. 2. Report on separator capacity thresholds. 3. Recommendations to avoid overload and maintain reliable operation.$bs$, $bs$Ensure optimal separator operation, clarity on operational limits for future planning, prevent overload and separator inefficiencies.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 14
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 14, $bs$Simulation-based Capacity Analysis of Three-Phase HP Separator of B-193 for Future Well Expansion$bs$,
    jsonb_build_object('asset_project_no', 13), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Capacity Evaluation and Optimization of Acid Gas Recovery Unit for Future Sour Gas Expansion$bs$, $bs$Background : The Acid Gas Recovery unit (AGRU) currently operates within design limits to remove hydrogen sulfide (H₂S) from gas before compression. However, with new highly sour wells (~20,000 ppm) expected from BG platform in the future, envisaged revival of B23AA wells & likely WOJs in existing B178A wells, the AGRU may face higher gas & H₂S load, potentially exceeding its current design capacity. Reasons for Sponsoring : Understand the operational challenges when exceeding design limits and identify strategies to ensure continued efficient operation. Challenges : Exceeding AGRU capacity may lead to H₂S removal inefficiencies, equipment stress, safety concerns, and the need for cost-effective solutions to expand capacity.$bs$, $bs$1.Assess the impact of increased sour gas on AGRU performance beyond design limits. Design capacity: 1.1 MMSCMD @ 9000 ppm H2S or 0.6 MMSCMD @ 18000 ppm H2S Current handling: ~0.7 MMSCMD @ 8000-9,000 ppm H2S 2.Identify potential issues (e.g., reduced H₂S removal efficiency, equipment degradation).3.Evaluate feasible, cost-effective options to increase AGRU capacity (e.g., process optimization, equipment upgrades)$bs$,
    $bs$A comprehensive report outlining likely future AGRU operational issues, recommend cost-effective and feasible capacity expansion options.$bs$, $bs$Ensure continued safe and efficient AGRU operation as sour gas load increases, identify potential risks and providing cost-effective solutions to expand capacity without major overhauls.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 15
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 15, $bs$Capacity Evaluation and Optimization of Acid Gas Recovery Unit for Future Sour Gas Expansion$bs$,
    jsonb_build_object('asset_project_no', 14), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-02' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Additional Accommodation Facility for 15 Personnel at B-193 Process Platform$bs$, $bs$The B-193 Process Platform has accommodation facilities for ~110 personnel. Due to increased manpower requirements for project activities, specialized contract work, and other safety-critical tasks, the average POB is expected to routinely exceed 130. To maintain safe, efficient, and uninterrupted operations, an additional structurally compliant and appropriately located accommodation facility is now essential.$bs$, $bs$1. Location Assessment: Preferably below Helideck (Level-5) or above Technical Building at B193 AQ 2. Design accommodation facility evaluating structural load bearing adequacy 3. Accommodation module for 15 personnel including bunks, HVAC, lighting & emergency systems 5. Safety : Fire protection, Safe access & emergency egress, PAGA integration etc 6. Sanitary Facilities: Portable toilet & bath cabins connect to sewage system$bs$,
    $bs$Technical feasibility assessment Design concept, layout and drawings Cost effectiveness$bs$, $bs$Safe, adequate housing for additional manpower Un-interrupted and timely execution of projects/contractual work$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 16
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 16, $bs$Additional Accommodation Facility for 15 Personnel at B-193 Process Platform$bs$,
    jsonb_build_object('asset_project_no', 15), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$QRA study of BPA process complex$bs$, $bs$There was an addition of BCPA-3 platform (2017-18) with BPA process complex. To assess risk due to addition of BCPA3 platform with BPA process complex QRA study is required as per clause 6.1.6 (b) of OISD GDN 206$bs$, $bs$QRA study of BPA process complex to assess risk .$bs$,
    NULL, $bs$Statutory requirement and mitigation of risks if any.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 17
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 17, $bs$QRA study of BPA process complex$bs$,
    jsonb_build_object('asset_project_no', 16), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$QRA study of BPB process complex$bs$, $bs$QRA study is required as per clause 6.1.6 (b) of OISD GDN 206$bs$, $bs$QRA study of BPB process complex to assess risks.$bs$,
    NULL, $bs$Statutory requirement and mitigation of risks if any.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 18
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 18, $bs$QRA study of BPB process complex$bs$,
    jsonb_build_object('asset_project_no', 17), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$QRA study of Panna process complex$bs$, $bs$QRA study is required after addition of equipmets in LESF project in 2025-26 as per clause 6.1.6 (b) of OISD GDN 206$bs$, $bs$QRA study of Panna process complex to assess risks.$bs$,
    NULL, $bs$Statutory requirement and mitigation of risks if any.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 19
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 19, $bs$QRA study of Panna process complex$bs$,
    jsonb_build_object('asset_project_no', 18), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-14' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Optimisation of flow through FWKS system at D1-A to enhance production by reducing back pressure on D1A/D1B header$bs$, $bs$Changes in header pressure of D1A/D1B is observed when wells diverted to FWKS are changed resulting in significant loss/gain of production depending on the wells diverted in FWKS$bs$, $bs$Enhance oil and gas production$bs$,
    NULL, $bs$Production gain$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 20
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 20, $bs$Optimisation of flow through FWKS system at D1-A to enhance production by reducing back pressure on D1A/D1B header$bs$,
    jsonb_build_object('asset_project_no', 19), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Study for incorporation of Novec / Fire suppression system in battery room and XFRMR room of unmanned platforms$bs$, $bs$Recently, D1C battery room batteries caught fire due to overheating. Any Fire suppression system installed there could have avoided the accident.$bs$, $bs$To prevent fire in battery rooms$bs$,
    NULL, $bs$Safety of unmanned platforms$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 21
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 21, $bs$Study for incorporation of Novec / Fire suppression system in battery room and XFRMR room of unmanned platforms$bs$,
    jsonb_build_object('asset_project_no', 20), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, NULL, NULL, v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$A study on the optimization of TG fuel gas consumption by replacing high power-consuming equipment with lower power-consuming alternatives.$bs$, $bs$The full flow rate of the seawater pump is not being fully utilized for cooling water service in the PTHE. Almost half of the seawater discharge is bypassed from the PTHE inlet, which ultimately reduces the overall plant efficiency. A low flow rate discharge pump (for both the seawater pump and cooling water pump) can be designed to optimize TG fuel gas consumption.$bs$, $bs$Calculation of current requirement of cooling water flow rate as well as sea water flow rate. Suitable recommendations for designing revised sea water pump, cooling water pump and pipeline network. Quantity of fuel gas after installing lower power consuming equipment.$bs$,
    NULL, $bs$Optimization of internal consumption can lead to an improvement in the overall plant efficiency.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 22
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 22, $bs$A study on the optimization of TG fuel gas consumption by replacing high power-consuming equipment with lower power-consuming alternatives.$bs$,
    jsonb_build_object('asset_project_no', 21), 4, 'OK', NULL, NULL, v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-09' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-09' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Flow assurance study of oil wells through T/L from BF to BE and BF to BPB$bs$, $bs$Observed high back pressure at BF end in oil T/L. Currently there is one well (SB#21) which is producing oil at BF unmanned platform. Observed high pour point SB#21.$bs$, $bs$1. Study on oil well parameters and finding suitable recommendation for flow assurance of oil wells through BF to BPB T/L (PRP-IV) & BF to BE oil T/L (PRP-VIII). 2. Suitable study for reducing pour point temperature of SB#21 economically viable.$bs$,
    NULL, $bs$Production loss could be avoided due to high T/L back pressure.$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 23
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 23, $bs$Flow assurance study of oil wells through T/L from BF to BE and BF to BPB$bs$,
    jsonb_build_object('asset_project_no', 22), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-09' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-09' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D3-02' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D3-02' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-15 00:00:00+00', TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $bs$Detailed study of corrosion/ losses material of pipe /valve internal surface BS13A$bs$, $bs$Heavy internal corrosion observed in flow line spool and flow line valves (CS-Nace material).$bs$, $bs$Finding reasons for this heavy corrosion of the CS-Nace pipelines at BS-13A platform. Select of suitable materials for pipelines in this field.$bs$,
    NULL, $bs$Suitable selection of material could be adopted in future designed platform (like BG platform).$bs$, true, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 24
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_user, '138236', 'PROJECT_COORDINATOR', true, 'Preeti Rani Boruah', 'EE (P)', '7208940906');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-15 00:00:00+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 24, $bs$Detailed study of corrosion/ losses material of pipe /valve internal surface BS13A$bs$,
    jsonb_build_object('asset_project_no', 23), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D3-02' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D3-02' AND pt.institute_id = v_iid LIMIT 1), v_prop);

END
$load$;

-- Ahmedabad Asset (Ahmedabad SST deck). Work-centre coordinator is Shilpy Gargmukh.
-- Project coordinators named on the slides are added as users and linked on each proposal.

INSERT INTO core.user_account (
  cpf_no, full_name, designation, mobile_no, org_unit_name, work_centre_id, home_institute_id
)
SELECT v.cpf_no, v.full_name, v.designation, v.mobile_no, w.work_centre_name, w.work_centre_id, i.institute_id
FROM (VALUES
  ('106074', 'Dherendra Kumar Panday', 'CM (Res)',     '9428333915'),
  ('134348', 'Pukhraj Prajapat',       'EE (Res)', '9909048604'),
  ('133850', 'Harsh K. Shah',          'EE (Res)',     '7043781644'),
  ('140522', 'Bikramaditya Mondal',    'AEE (Res)',    '9898018487')
) AS v(cpf_no, full_name, designation, mobile_no)
JOIN master.work_centre w ON w.work_centre_code = 'AM'
CROSS JOIN core.institute i
WHERE i.institute_code = 'IPEOT'
ON CONFLICT (cpf_no) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  designation = EXCLUDED.designation,
  mobile_no = EXCLUDED.mobile_no,
  org_unit_name = EXCLUDED.org_unit_name,
  work_centre_id = EXCLUDED.work_centre_id,
  home_institute_id = EXCLUDED.home_institute_id,
  updated_at = now();

INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
WHERE u.cpf_no IN ('106074', '134348', '133850', '140522')
ON CONFLICT (user_id, institute_id) DO NOTHING;

INSERT INTO pragati.awp_cycle_work_centre (institute_id, cycle_id, work_centre_id, coordinator_user_id)
SELECT i.institute_id, c.cycle_id, w.work_centre_id, u.user_id
FROM core.institute i
JOIN pragati.awp_cycle c ON c.institute_id = i.institute_id AND c.cycle_code = 'AWP-2026-27'
JOIN master.work_centre w ON w.work_centre_code = 'AM'
JOIN core.user_account u ON u.cpf_no = '125668'
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM pragati.awp_cycle_work_centre x
    WHERE x.cycle_id = c.cycle_id AND x.work_centre_id = w.work_centre_id
  );

INSERT INTO pragati.awp_submission (
  institute_id, cycle_id, work_centre_id, cover_details, total_projects,
  submitted_by, submitted_at, status
)
SELECT i.institute_id, c.cycle_id, w.work_centre_id,
       jsonb_build_object(
         'source_file', 'Ahmedabad SST_IPEOT AWP 2026-27.pptx',
         'proposed_by', 'Ahmedabad Asset',
         'awp', '2026-27',
         'projects_proposed', 6
       ),
       6, u.user_id, TIMESTAMPTZ '2026-01-12 07:40:41+00', 'SUBMITTED'
FROM core.institute i
JOIN pragati.awp_cycle c ON c.institute_id = i.institute_id AND c.cycle_code = 'AWP-2026-27'
JOIN master.work_centre w ON w.work_centre_code = 'AM'
JOIN core.user_account u ON u.cpf_no = '125668'
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM pragati.awp_submission s
    WHERE s.cycle_id = c.cycle_id AND s.work_centre_id = w.work_centre_id
  );

DO $load_am$
DECLARE
  v_iid bigint;
  v_cycle bigint;
  v_wc bigint;
  v_user bigint;
  v_role bigint;
  v_cat bigint;
  v_sub bigint;
  v_existing int;
  v_prop bigint;
  v_ver bigint;
  v_no text;
  v_officer bigint;
BEGIN
  SELECT i.institute_id INTO v_iid FROM core.institute i WHERE i.institute_code = 'IPEOT';
  SELECT c.cycle_id INTO v_cycle FROM pragati.awp_cycle c WHERE c.institute_id = v_iid AND c.cycle_code = 'AWP-2026-27';
  SELECT w.work_centre_id INTO v_wc FROM master.work_centre w WHERE w.work_centre_code = 'AM';
  SELECT u.user_id INTO v_user FROM core.user_account u WHERE u.cpf_no = '125668';
  SELECT r.role_id INTO v_role FROM core.role r WHERE r.role_code = 'WC_COORDINATOR' AND (r.institute_id IS NULL OR r.institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'));
  SELECT category_id INTO v_cat FROM master.project_category WHERE category_code = 'SCHEDULED' AND institute_id = v_iid;
  SELECT s.submission_id INTO v_sub FROM pragati.awp_submission s WHERE s.cycle_id = v_cycle AND s.work_centre_id = v_wc;
  SELECT count(*) INTO v_existing FROM pragati.proposal p WHERE p.submission_id = v_sub;
  IF v_existing > 0 THEN
    RAISE NOTICE 'Ahmedabad 2026-27 pack already has % proposals', v_existing;
    RETURN;
  END IF;
  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  SELECT u.user_id INTO v_officer FROM core.user_account u WHERE u.cpf_no = '106074';
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D4-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D4-01' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2026-01-12 07:40:41+00', TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $am$Nodal Analysis of Gas Lift wells in Lower pay of Nawagam Field$am$, $am$Current GL pressure~36 Ksc. Gas injection pressure design for Lower pay wells.$am$, $am$-IPR Curve Analysis
-Optimal lift pressure for maximum withdrawal
-Injection operating Pressure in view of declined reservoir pressure$am$,
    NULL, $am$Incremental oil gain after lift optimization$am$, true, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 2
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_officer, '106074', 'PROJECT_COORDINATOR', true, $am$Dherendra Kumar Panday$am$, $am$CM (Res)$am$, '9428333915');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 2, $am$Nodal Analysis of Gas Lift wells in Lower pay of Nawagam Field$am$,
    jsonb_build_object('asset_project_no', 1), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D4-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D4-01' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  SELECT u.user_id INTO v_officer FROM core.user_account u WHERE u.cpf_no = '134348';
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D1-05' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D1-05' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2026-01-12 07:40:41+00', TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $am$Designing of Workover fluid in Wasna field to mitigate the clay ingression issue$am$, $am$After HF the newly drilled wells are self flowing but after work over for ISRP installation the production rate decrease significantly. So current work over fluids require validation as well as identification of non-damaging reservoir fluid$am$, $am$Identification of non-damaging work over fluid in the reservoir$am$,
    NULL, $am$Full Realization of oil gain after Work over$am$, true, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 3
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_officer, '134348', 'PROJECT_COORDINATOR', true, $am$Pukhraj Prajapat$am$, $am$EE (Res)$am$, '9909048604');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 3, $am$Designing of Workover fluid in Wasna field to mitigate the clay ingression issue$am$,
    jsonb_build_object('asset_project_no', 2), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D1-05' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D1-05' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  SELECT u.user_id INTO v_officer FROM core.user_account u WHERE u.cpf_no = '106074';
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2026-01-12 07:40:41+00', TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $am$Designing of chemical formulation and dosing system for heavier crude oil in Ahmedabad field and upper pay of Nawagam field$am$, $am$Suboptimal flow of oil wells$am$, $am$Laboratory study, chemical analysis, formulation of chemicals for flow assurance$am$,
    NULL, $am$Optimal well flow and enhancement of production by addressing flow assurance issues$am$, true, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 4
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_officer, '106074', 'PROJECT_COORDINATOR', true, $am$Dherendra Kumar Panday$am$, $am$CM (Res)$am$, '9428333915');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 4, $am$Designing of chemical formulation and dosing system for heavier crude oil in Ahmedabad field and upper pay of Nawagam field$am$,
    jsonb_build_object('asset_project_no', 3), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  SELECT u.user_id INTO v_officer FROM core.user_account u WHERE u.cpf_no = '133850';
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2026-01-12 07:40:41+00', TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $am$SARA Analysis, Wax appearing and Disappearing temperature & Designing of suitable chemical/ PPD for flow assurance in fields of Ahmedabad Asset$am$, $am$Flow assurance issue during winter session$am$, $am$1. SARA Analysis, Wax appearing and Disappearing temperature
2. Laboratory study, chemical analysis, formulation of chemicals for flow assurance$am$,
    NULL, $am$Designing optimal chemical formulation for flow assurance and enhance production by addressing flow assurance issues on oil network$am$, true, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 5
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_officer, '133850', 'PROJECT_COORDINATOR', true, $am$Harsh K. Shah$am$, $am$EE (Res)$am$, '7043781644');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 5, $am$SARA Analysis, Wax appearing and Disappearing temperature & Designing of suitable chemical/ PPD for flow assurance in fields of Ahmedabad Asset$am$,
    jsonb_build_object('asset_project_no', 4), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  SELECT u.user_id INTO v_officer FROM core.user_account u WHERE u.cpf_no = '140522';
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2026-01-12 07:40:41+00', TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $am$Crude Characteristic analysis for Chhatral Pays of Gamij field, K-VIII Pay of Limbodra field$am$, $am$Flow assurance issues$am$, $am$1. SARA Analysis, Wax appearing and Disappearing temperature
2. Laboratory study, chemical analysis, formulation of chemicals for flow assurance
3. Asphaltene onset pressure
4. Viscosity profiling and Pour point$am$,
    NULL, $am$Designing optimal chemical formulation for flow assurance and enhancing production by addressing flow assurance issues on oil network$am$, true, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 6
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_officer, '140522', 'PROJECT_COORDINATOR', true, $am$Bikramaditya Mondal$am$, $am$AEE (Res)$am$, '9898018487');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 6, $am$Crude Characteristic analysis for Chhatral Pays of Gamij field, K-VIII Pay of Limbodra field$am$,
    jsonb_build_object('asset_project_no', 5), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D2-10' AND pt.institute_id = v_iid LIMIT 1), v_prop);

  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  SELECT u.user_id INTO v_officer FROM core.user_account u WHERE u.cpf_no = '133850';
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
    wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D1-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D1-01' AND pt.institute_id = v_iid LIMIT 1), v_wc, v_user, v_role,
    v_user, 'SUBMITTED', v_sub, TIMESTAMPTZ '2026-01-12 07:40:41+00', TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
    expected_deliverables, envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no
  ) VALUES (
    v_iid, v_prop, 1, $am$Designing of suitable/ effective stimulation job composition (other than HF) in fields of Ahmedabad Asset$am$, $am$Limited improvement in production during Rigless Stimulation job.$am$, $am$Laboratory study, chemical analysis$am$,
    NULL, $am$Field specific designing of optimal chemical formulation for rigless stimulation job (Acid/Solvent etc.)$am$, true, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 7
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_officer (
    institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
  ) VALUES (
    v_iid, v_prop, v_officer, '133850', 'PROJECT_COORDINATOR', true, $am$Harsh K. Shah$am$, $am$EE (Res)$am$, '7043781644');
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2026-01-12 07:40:41+00', v_user, 'SUBMITTED');
  INSERT INTO pragati.submission_import_row (
    institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
    department_id, project_type_id, proposal_id
  ) VALUES (
    v_iid, v_sub, 7, $am$Designing of suitable/ effective stimulation job composition (other than HF) in fields of Ahmedabad Asset$am$,
    jsonb_build_object('asset_project_no', 6), 4, 'OK', (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = 'D1-01' AND pt.institute_id = v_iid LIMIT 1), (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = 'D1-01' AND pt.institute_id = v_iid LIMIT 1), v_prop);

END
$load_am$;

COMMIT;

-- Remaining work-centre packs from 2026-27/Projects received from work center.
-- B&S and Ahmedabad SST are already loaded above. The later Neelam & Heera deck
-- (12 Jan 2026, 10 projects) is used; the shorter 15 Dec copy is the same list with two fewer studies.
-- A second run skips a slide already stored on that work centre's submission.
BEGIN;
CREATE TEMP TABLE pack_proj (
  source_file text, wc_code text, submitted_at timestamptz, pack_cpf text,
  slide_no int, title text, background text, scope_text text, benefit text,
  officer_name text, officer_desig text, officer_cpf text, officer_mobile text,
  officer_raw text, type_code text
) ON COMMIT DROP;
INSERT INTO pack_proj VALUES ($p0f$AAFBEA_R&D project by workcentres_IPEOT AWP 2026-27.pptx$p0f$, $p0w$AA$p0w$, TIMESTAMPTZ $p0t$2025-12-15T01:29:24+00$p0t$, $p0c$123345$p0c$, 2, $p0ti$Adequacy and Quantitative Risk Assessment (QRA) study of the flare header, flare stack and associated accessories of existing flare system at SBK GCS if utilized for process train consisting of Group separator, GDU , DPD unit of 2,40,000 SCMD capacity operating at 55-60 ksc$p0ti$, $p0b$/ Reasons for sponsoring / Challenges South Banskandi GCS was commissioned in March 2020 with gas handling capacity of 1,80,000 SCMD for monetization of South Banskandi Field and Bhubandar Field. Recent development in marketing scenario like development of Northeast Gas Grid network and dispatch of PNGRB compliant gas to the network. IPEOT has carried out adequacy study and submitted report on 22nd September 2023 wherein multiple options has been identified. Economically viable option is to divert entire well fluid from North banskandi fields to SBK-GCS through 4”x 10.0 km long pipe and providing PNGRB standard gas by hiring of services for additional facilities like GDU, DPDU etc. Envisaged maximum condensate production would be 6 m3/day$p0b$, $p0s$and expected deliverables Adequacy and Quantitative Risk Assessment (QRA) study of the flare header, flare stack and associated accessories of existing flare system at SBK GCS if utilized for process train consisting of Group separator, GDU , DPD unit of 2,40,000 SCMD capacity operating at 55-60 ksc$p0s$, $p0e$Saving revamping cost and operational cost of BK EPS and utilization of SBK plant capacity with the hired system consisting of separator, GDU , DPD unit for dispatching gas to IGGL network.$p0e$, $p0n$MANU PRASANNAN$p0n$, $p0d$SE (P)$p0d$, $p0k$123345$p0k$, $p0m$7099035459$p0m$, $p0r$Name & Designation: MANU PRASANNAN, SE(P), CPF No.: 123345 Mobile No.: 7099035459 email id: prasannan_manu@ongc.co.in$p0r$, $p0y$D2-13$p0y$);
INSERT INTO pack_proj VALUES ($p1f$Ahmedabad_IPEOT AWP 2026-27.pptx$p1f$, $p1w$AM$p1w$, TIMESTAMPTZ $p1t$2025-12-22T06:28:35+00$p1t$, $p1c$125668$p1c$, 2, $p1ti$Comprehensive HAZOP Study of Desalter Plant Post-Commissioning Integration.$p1ti$, $p1b$/ Reasons for sponsoring / Challenges At Desalter Plant, we have recently commissioned a 30,000 m^3 floating roof tank for our crude oil operations. Concurrently, the redevelopment of our Oily Water Sewerage (OWS) system is nearing completion and will soon be commissioned. Although we've conducted essential HAZOP reviews covering the individual expansions and their immediate connections, it is critical to note that the entire Desalter Plant now operates with significant new infrastructure. It's absolutely crucial that we perform a single, comprehensive Process Hazard Analysis to ensure the safety of the integrated facility now that all these new elements are coming together. Additionally as per the regulatory norms of 5 year frequency for HAZOP study, same is due for Desalter Plant.$p1b$, $p1s$& expected deliverables Work will involve conducting a full-scale HAZOP study across the entire Desalter Plant. The primary focus will be on the critical interfaces—how the newly commissioned 30,000 m^3 crude oil floating roof tank and the redeveloped OWS system connect and interact with the existing plant. This includes a thorough review of all updated operating procedures and the relevant control system logic.$p1s$, $p1e$This study will allows us to proactively catch and address complex risks that only emerge when major new systems, like this large crude oil tank and the updated OWS, are run together with the existing plant. By validating the new operating limits, we can prevent serious incidents such as tank overfilling or unexpected back-flows in the OWS lines. Ultimately, this effort will guarantee our compliance with key safety regulations, reinforce our Process Safety Management framework, and ensure we achieve maximum operational safety and efficiency across the whole Desalter Plant site.$p1e$, $p1n$Jiju Rajan$p1n$, $p1d$SE (P)$p1d$, $p1k$125387$p1k$, $p1m$9442500283$p1m$, $p1r$Jiju Rajan, SE(P), CPF No. 125387, Mobile No. 9442500283$p1r$, $p1y$D2-12$p1y$);
INSERT INTO pack_proj VALUES ($p2f$Ahmedabad_IPEOT AWP 2026-27.pptx$p2f$, $p2w$AM$p2w$, TIMESTAMPTZ $p2t$2025-12-22T06:28:35+00$p2t$, $p2c$125668$p2c$, 3, $p2ti$In line with Proposal 1 QRA may be done for Desalter Plant incorporating the major changes done in the last few years$p2ti$, $p2b$/ Reasons for sponsoring / Challenges$p2b$, $p2s$and expected deliverables$p2s$, NULL, $p2n$Jiju Rajan$p2n$, $p2d$SE (P)$p2d$, $p2k$125387$p2k$, $p2m$9442500283$p2m$, $p2r$Jiju Rajan, SE(P), CPF No. 125387, Mobile No. 9442500283$p2r$, $p2y$D2-13$p2y$);
INSERT INTO pack_proj VALUES ($p3f$Ahmedabad_IPEOT AWP 2026-27.pptx$p3f$, $p3w$AM$p3w$, TIMESTAMPTZ $p3t$2025-12-22T06:28:35+00$p3t$, $p3c$125668$p3c$, 4, $p3ti$Study and Design of Sludge Treatment Mechanism for Desalter Plant.$p3ti$, $p3b$/ Reasons for sponsoring / Challenges It is observed that there is a significant increase in the heavy sludge content within the crude oil being processed at our Desalter Plant. This sludge may be a result of increasing maturity of the field and is envisaged to increase further in near future. Currently, the established procedure for its removal involves cleaning it out from the bottom of the tanks as a necessary part of the overall process operation. The challenge we face is that, after removal, the Desalter Plant is currently operating without any dedicated facility or specific mechanism whatsoever in place for the proper handling and treatment of this substantial quantity of recovered sludge.$p3b$, $p3s$and expected deliverables The focus of this proposal is to develop and commission a comprehensive mechanism (Mechanical/Chemical/other) specifically designed for the treatment of the challenging sludge we are encountering at the Desalter Plant. This study will further facility development will encompass all stages, including the detailed engineering, procurement, and construction of all the necessary and requisite equipment. This integrated system must be capable of efficiently processing the recovered tank bottom sludge, ensuring that it is treated according to environmental standards and operational requirements. The aim is to create a complete, self-contained mechanism that permanently addresses the current lack of a proper post-removal treatment solution for this heavy sludge stream. This will significantly improve our operational efficiency and environmental compliance regarding crude oil processing.$p3s$, $p3e$This proposal is vital for mitigating operational and environmental risks posed by rising heavy crude oil sludge. Developing a comprehensive treatment mechanism ensures regulatory compliance and provide a permanent, self-contained solution for sludge handling. the system will significantly improve operational efficiency, minimise cleanup time, and sustain compliant crude oil processing.$p3e$, $p3n$Jiju Rajan$p3n$, $p3d$SE (P)$p3d$, $p3k$125387$p3k$, $p3m$9442500283$p3m$, $p3r$Jiju Rajan, SE(P), CPF No. 125387, Mobile No. 9442500283$p3r$, NULL);
INSERT INTO pack_proj VALUES ($p4f$Ahmedabad_IPEOT AWP 2026-27.pptx$p4f$, $p4w$AM$p4w$, TIMESTAMPTZ $p4t$2025-12-22T06:28:35+00$p4t$, $p4c$125668$p4c$, 5, $p4ti$Corrosion Monitoring System Implementation for Critical Plant Pipelines.$p4ti$, $p4b$/ Reasons for sponsoring / Challenges The pipelines within the Desalter Plant are aged and may not in the best possible operational state. Recent leakage in 16" receipt header and Ultrasonic Testing (UT) reports have raised a critical concern, indicating a continuous and sustained decreasing trend in wall thickness. This is a serious signal that demands immediate attention. We must actively monitor the corrosion rate and plan for the timely replacement of these crucial pipelines to prevent catastrophic failure.$p4b$, $p4s$and expected deliverables Given the severe nature of the installation's aging infrastructure and its high criticality to operations, the primary goal is to design and implement a dedicated pipeline corrosion monitoring system. This system must be capable of continuously tracking internal and external corrosion rates to anticipate and help prevent any potential pipe failures before they occur. The proposal involve a comprehensive feasibility study to determine the optimal monitoring technologies and network architecture, ensuring we select the most effective and reliable solution for a best-in-class corrosion monitoring program.$p4s$, $p4e$Implementing this Corrosion Monitoring System offers crucial benefits: it prevents catastrophic failures by continuously tracking wall thickness loss, ensuring proactive replacement and avoiding unexpected leaks. This sustains operational continuity for high-criticality plant processes and drives optimized, condition-based maintenance while significantly enhancing safety and environmental compliance.$p4e$, $p4n$Jiju Rajan$p4n$, $p4d$SE (P)$p4d$, $p4k$125387$p4k$, $p4m$9442500283$p4m$, $p4r$Jiju Rajan, SE(P), CPF No. 125387, Mobile No. 9442500283$p4r$, $p4y$CA$p4y$);
INSERT INTO pack_proj VALUES ($p5f$Ahmedabad_IPEOT AWP 2026-27.pptx$p5f$, $p5w$AM$p5w$, TIMESTAMPTZ $p5t$2025-12-22T06:28:35+00$p5t$, $p5c$125668$p5c$, 6, $p5ti$Flow Assurance and Flow line nodal network modeling.$p5ti$, $p5b$/ Reasons for sponsoring / Challenges$p5b$, $p5s$and expected deliverables Pressure and Flow modeling for oil flow line networks connected with oil header at GGS installation for reduction in pressure at individual well head.$p5s$, $p5e$Uneven elevation for line laying, presence of multiple bend and multiple wells connected with single flow line creates high pressure at individual wellhead. Line network modeling can ensure pressure reduction thus enhancing emulsion flow from individual wells due to reduction in back pressure.$p5e$, NULL, NULL, NULL, NULL, $p5r$Name,Designation, CPF No., Mobile No.$p5r$, $p5y$D2-09$p5y$);
INSERT INTO pack_proj VALUES ($p6f$Ahmedabad_IPEOT AWP 2026-27.pptx$p6f$, $p6w$AM$p6w$, TIMESTAMPTZ $p6t$2025-12-22T06:28:35+00$p6t$, $p6c$125668$p6c$, 7, $p6ti$Up gradation of Surface (process) facility.$p6ti$, $p6b$/ Reasons for sponsoring / Challenges$p6b$, $p6s$and expected deliverables Addition of physical liquid level indicators at separators and pressure vessels and integration with SCADA display.(HAZOP and QRA can be carried out to assess the significance of this up-gradation)$p6s$, $p6e$Presently there are no level indicators present in pressure vessel like separator at process installation. Level indicators helps to gauge/monitor the liquid level in pressure vessels(Separator) effectively thus preventing entrainment of emulsion liquid to connected Associated gas header line and thus preventing safety hazard.$p6e$, NULL, NULL, NULL, NULL, $p6r$Name,Designation, CPF No., Mobile No.$p6r$, NULL);
INSERT INTO pack_proj VALUES ($p7f$Ahmedabad_IPEOT AWP 2026-27.pptx$p7f$, $p7w$AM$p7w$, TIMESTAMPTZ $p7t$2025-12-22T06:28:35+00$p7t$, $p7c$125668$p7c$, 8, $p7ti$Failure analysis of process pipeline and dispatch pump residual life assessment at GGS installation$p7ti$, $p7b$/ Reasons for sponsoring / Challenges$p7b$, $p7s$and expected deliverables Failure analysis of process pipeline and dispatch pump residual life assessment at GGS installation$p7s$, $p7e$Many Process flow line and dispatch inside GGS are very old and thus require failure analysis and residual life assessment (fit for use assessment) for safety reasons.$p7e$, NULL, NULL, NULL, NULL, $p7r$Name,Designation, CPF No., Mobile No.$p7r$, NULL);
INSERT INTO pack_proj VALUES ($p8f$Ahmedabad_IPEOT AWP 2026-27.pptx$p8f$, $p8w$AM$p8w$, TIMESTAMPTZ $p8t$2025-12-22T06:28:35+00$p8t$, $p8c$125668$p8c$, 9, $p8ti$Flow assurance analysis for High Paraffin/wax (low pour point) content well fluid.$p8ti$, $p8b$/ Reasons for sponsoring / Challenges$p8b$, $p8s$and expected deliverables Composition analysis and designing of enhanced dozing facility for high wax/paraffin (low pour point)content well fluid flow assurance along with detailed study of optimal dosing composition.$p8s$, $p8e$High wax content/low pour point well fluid cause heavy wax deposition in tubing and requirement of various stimulation job in regular interval. Enhanced dosing system may improve the flow quality thus limiting the requirement of regular stimulation jobs and enhance production.$p8e$, NULL, NULL, NULL, NULL, $p8r$Name,Designation, CPF No., Mobile No.$p8r$, $p8y$D2-09$p8y$);
INSERT INTO pack_proj VALUES ($p9f$Ahmedabad_IPEOT AWP 2026-27.pptx$p9f$, $p9w$AM$p9w$, TIMESTAMPTZ $p9t$2025-12-22T06:28:35+00$p9t$, $p9c$125668$p9c$, 10, $p9ti$Up gradation of Surface (process) facility$p9ti$, $p9b$/ Reasons for sponsoring / Challenges$p9b$, $p9s$and expected deliverables Remote operation control for critical equipment. (HAZOP and QRA can be carried out to assess the significance of this up-gradation)$p9s$, $p9e$Various critical equipment: heater treater, separator and dispatch pump require manual intervention to perform operations (valve operation, drain valve operation, ON-OFF system). The mentioned operations could be controlled remotely to prevent hazard and maintain safe operation during emergency conditions.$p9e$, NULL, NULL, NULL, NULL, $p9r$Name,Designation, CPF No., Mobile No.$p9r$, NULL);
INSERT INTO pack_proj VALUES ($p10f$Ahmedabad_IPEOT AWP 2026-27.pptx$p10f$, $p10w$AM$p10w$, TIMESTAMPTZ $p10t$2025-12-22T06:28:35+00$p10t$, $p10c$125668$p10c$, 11, $p10ti$Development of Chemical Formulation for Loss Control during circulation in SRP Wells$p10ti$, $p10b$/ Reasons for sponsoring / Challenges Periodic effluent water circulation is routinely carried out in SRP wells to remove debris and organic deposition from the wellbore and tubing. Circulation is also undertaken by the Artificial Lift team during troubleshooting activities such as No Build-Up and Stuck-Up conditions. However, in many sub-hydrostatic SRP wells, effluent water return is not observed during circulation due to losses into the formation. In such cases, circulation cannot be established, leading to failure in reviving the well and in some instances, necessitating costly workover operations. In view of the above, IPEOT is requested to suggest a generic chemical formulation for loss control that can be mixed with effluent water in the Mobile Pumping Unit (MPU) tank at the well site and pumped prior to effluent circulation. The formulation should be capable of temporarily controlling formation losses to establish circulation.$p10b$, $p10s$and expected deliverables Literature survey of suitable generic chemicals for loss control applications Laboratory testing to develop and optimize the chemical formulation Field trials to establish applicability and effectiveness in SRP wells using MPU$p10s$, $p10e$Improve the success rate of SRP well revival Reduce the number of workover interventions Minimize production loss by reducing the time required for water knockout$p10e$, NULL, NULL, NULL, NULL, $p10r$Name,Designation, CPF No., Mobile No.$p10r$, $p10y$D1-05$p10y$);
INSERT INTO pack_proj VALUES ($p11f$Ahmedabad_IPEOT AWP 2026-27.pptx$p11f$, $p11w$AM$p11w$, TIMESTAMPTZ $p11t$2025-12-22T06:28:35+00$p11t$, $p11c$125668$p11c$, 13, $p11ti$Development of Alternate Chemical Formulation to Xylene & Toluene for Dozing in SRP Wells Through Annulus$p11ti$, $p11b$/ Reasons for sponsoring / Challenges Problem Description: Chemical dozing is routinely carried out in SRP wells producing viscous crude with high paraffin content to prevent stuck-up and build-up issues. In most SRP wells, chemical injection is performed through the annulus, while in a limited number of wells, injection is through control lines below the subsurface pump. In wells where annulus dozing is practiced, the annular liquid level is often at 250–300 m above the pump depth. Due to this, effective mixing of the injected chemical with the oil column does not take place, resulting in reduced chemical effectiveness at the pump suction. Xylene and Toluene, which are currently used, have a specific gravity in the range of 0.86–0.88, which is comparable to that of crude oil. As a result, these chemicals tend to remain suspended in the annulus oil column and do not preferentially migrate downward toward the pump intake. / Reasons for sponsoring / Challenges It is envisaged that a chemical formulation with a slightly higher specific gravity than crude oil would enhance downward migration, improve mixing in the annulus oil column, and ensure that chemically treated oil reaches the pump suction more effectively. Requirement: In view of the above, IPEOT is requested to suggest a generic chemical formulation as an alternate to Xylene & Toluene for use in SRP wells, particularly suitable for annulus injection.$p11b$, $p11s$and expected deliverables Literature survey of suitable generic chemicals as alternatives to Xylene & Toluene Laboratory testing to evaluate compatibility, effectiveness, and density optimization of the chemical formulation Field trials in SRP wells to establish performance using current chemical dozing pumps$p11s$, NULL, NULL, NULL, NULL, NULL, $p11r$Name,Designation, CPF No., Mobile No.$p11r$, NULL);
INSERT INTO pack_proj VALUES ($p12f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p12f$, $p12w$AN$p12w$, TIMESTAMPTZ $p12t$2025-12-18T10:12:21+00$p12t$, $p12c$82312$p12c$, 2, $p12ti$QRA study of EPS NADA of Ankleshwar Asset.$p12ti$, $p12b$/ Reasons for sponsoring / Challenges QRA study due in Sep-25.$p12b$, $p12s$& expected deliverables • Assess Fatality Risk • Risk Evaluation • Identify Vulnerable Zones • Gas Dispersion Assessment • Safety Recommendations$p12s$, $p12e$• Identifies Hazardous Scenarios • Quantifies Risk Levels • Supports Safe Design & Engineering • Enhances Emergency Preparedness • Ensures Regulatory Compliance$p12e$, $p12n$Bunga Rama Rao$p12n$, $p12d$GM (P)$p12d$, $p12k$82312$p12k$, $p12m$9515124537$p12m$, $p12r$Bunga Rama Rao, GM(P), 82312, 09515124537$p12r$, $p12y$D2-13$p12y$);
INSERT INTO pack_proj VALUES ($p13f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p13f$, $p13w$AN$p13w$, TIMESTAMPTZ $p13t$2025-12-18T10:12:21+00$p13t$, $p13c$82312$p13c$, 3, $p13ti$QRA study of GGS JAMBUSAR of Ankleshwar Asset.$p13ti$, $p13b$/ Reasons for sponsoring / Challenges QRA study due in Sep-25.$p13b$, $p13s$& expected deliverables • Assess Fatality Risk • Risk Evaluation • Identify Vulnerable Zones • Gas Dispersion Assessment • Safety Recommendations$p13s$, $p13e$• Identifies Hazardous Scenarios • Quantifies Risk Levels • Supports Safe Design & Engineering • Enhances Emergency Preparedness • Ensures Regulatory Compliance$p13e$, $p13n$Bunga Rama Rao$p13n$, $p13d$GM (P)$p13d$, $p13k$82312$p13k$, $p13m$9515124537$p13m$, $p13r$Bunga Rama Rao, GM(P), 82312, 09515124537$p13r$, $p13y$D2-13$p13y$);
INSERT INTO pack_proj VALUES ($p14f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p14f$, $p14w$AN$p14w$, TIMESTAMPTZ $p14t$2025-12-18T10:12:21+00$p14t$, $p14c$82312$p14c$, 4, $p14ti$QRA study of EPS 3 ANK of Ankleshwar Asset.$p14ti$, $p14b$/ Reasons for sponsoring / Challenges QRA study due in Sep-25.$p14b$, $p14s$& expected deliverables • Assess Fatality Risk • Risk Evaluation • Identify Vulnerable Zones • Gas Dispersion Assessment • Safety Recommendations$p14s$, $p14e$• Identifies Hazardous Scenarios • Quantifies Risk Levels • Supports Safe Design & Engineering • Enhances Emergency Preparedness • Ensures Regulatory Compliance$p14e$, $p14n$Bunga Rama Rao$p14n$, $p14d$GM (P)$p14d$, $p14k$82312$p14k$, $p14m$9515124537$p14m$, $p14r$Bunga Rama Rao, GM(P), 82312, 09515124537$p14r$, $p14y$D2-13$p14y$);
INSERT INTO pack_proj VALUES ($p15f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p15f$, $p15w$AN$p15w$, TIMESTAMPTZ $p15t$2025-12-18T10:12:21+00$p15t$, $p15c$82312$p15c$, 5, $p15ti$QRA study of GGS 4 ANK of Ankleshwar Asset.$p15ti$, $p15b$/ Reasons for sponsoring / Challenges QRA study due in Sep-25.$p15b$, $p15s$& expected deliverables • Assess Fatality Risk • Risk Evaluation • Identify Vulnerable Zones • Gas Dispersion Assessment • Safety Recommendations$p15s$, $p15e$• Identifies Hazardous Scenarios • Quantifies Risk Levels • Supports Safe Design & Engineering • Enhances Emergency Preparedness • Ensures Regulatory Compliance$p15e$, $p15n$Bunga Rama Rao$p15n$, $p15d$GM (P)$p15d$, $p15k$82312$p15k$, $p15m$9515124537$p15m$, $p15r$Bunga Rama Rao, GM(P), 82312, 09515124537$p15r$, $p15y$D2-13$p15y$);
INSERT INTO pack_proj VALUES ($p16f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p16f$, $p16w$AN$p16w$, TIMESTAMPTZ $p16t$2025-12-18T10:12:21+00$p16t$, $p16c$82312$p16c$, 6, $p16ti$QRA study of GGS 4 GDR of Ankleshwar Asset.$p16ti$, $p16b$/ Reasons for sponsoring / Challenges QRA study due in Jan-26.$p16b$, $p16s$& expected deliverables • Assess Fatality Risk • Risk Evaluation • Identify Vulnerable Zones • Gas Dispersion Assessment • Safety Recommendations$p16s$, $p16e$• Identifies Hazardous Scenarios • Quantifies Risk Levels • Supports Safe Design & Engineering • Enhances Emergency Preparedness • Ensures Regulatory Compliance$p16e$, $p16n$Bunga Rama Rao$p16n$, $p16d$GM (P)$p16d$, $p16k$82312$p16k$, $p16m$9515124537$p16m$, $p16r$Bunga Rama Rao, GM(P), 82312, 09515124537$p16r$, $p16y$D2-13$p16y$);
INSERT INTO pack_proj VALUES ($p17f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p17f$, $p17w$AN$p17w$, TIMESTAMPTZ $p17t$2025-12-18T10:12:21+00$p17t$, $p17c$82312$p17c$, 7, $p17ti$QRA study of GCS MOTWAN of Ankleshwar Asset.$p17ti$, $p17b$/ Reasons for sponsoring / Challenges QRA study due in Mar-27.$p17b$, $p17s$& expected deliverables • Assess Fatality Risk • Risk Evaluation • Identify Vulnerable Zones • Gas Dispersion Assessment • Safety Recommendations$p17s$, $p17e$• Identifies Hazardous Scenarios • Quantifies Risk Levels • Supports Safe Design & Engineering • Enhances Emergency Preparedness • Ensures Regulatory Compliance$p17e$, $p17n$Bunga Rama Rao$p17n$, $p17d$GM (P)$p17d$, $p17k$82312$p17k$, $p17m$9515124537$p17m$, $p17r$Bunga Rama Rao, GM(P), 82312, 09515124537$p17r$, $p17y$D2-13$p17y$);
INSERT INTO pack_proj VALUES ($p18f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p18f$, $p18w$AN$p18w$, TIMESTAMPTZ $p18t$2025-12-18T10:12:21+00$p18t$, $p18c$82312$p18c$, 8, $p18ti$HAZOP Study of CTF ANK Ankleshwar Asset.$p18ti$, $p18b$/ Reasons for sponsoring / Challenges HAZOP study due in Mar-26.$p18b$, $p18s$and expected deliverables The primary aim is to identify the potential major process hazards and operability problems associated with hydrocarbon handling and processing facilities and to recommend suitable remedial measures to safeguard against them.$p18s$, $p18e$1. Enhances Safety 2. Improves Process Reliability 3. Strengthens Compliance 4. Optimizes Existing Safeguards$p18e$, $p18n$Bunga Rama Rao$p18n$, $p18d$GM (P)$p18d$, $p18k$82312$p18k$, $p18m$9515124537$p18m$, $p18r$Bunga Rama Rao, GM(P), 82312, 09515124537$p18r$, $p18y$D2-12$p18y$);
INSERT INTO pack_proj VALUES ($p19f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p19f$, $p19w$AN$p19w$, TIMESTAMPTZ $p19t$2025-12-18T10:12:21+00$p19t$, $p19c$82312$p19c$, 9, $p19ti$HAZOP Study of GGS 4 ANK Ankleshwar Asset.$p19ti$, $p19b$/ Reasons for sponsoring / Challenges HAZOP study due in Aug-26.$p19b$, $p19s$and expected deliverables The primary aim is to identify the potential major process hazards and operability problems associated with hydrocarbon handling and processing facilities and to recommend suitable remedial measures to safeguard against them.$p19s$, $p19e$1. Enhances Safety 2. Improves Process Reliability 3. Strengthens Compliance 4. Optimizes Existing Safeguards$p19e$, $p19n$Bunga Rama Rao$p19n$, $p19d$GM (P)$p19d$, $p19k$82312$p19k$, $p19m$9515124537$p19m$, $p19r$Bunga Rama Rao, GM(P), 82312, 09515124537$p19r$, $p19y$D2-12$p19y$);
INSERT INTO pack_proj VALUES ($p20f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p20f$, $p20w$AN$p20w$, TIMESTAMPTZ $p20t$2025-12-18T10:12:21+00$p20t$, $p20c$82312$p20c$, 10, $p20ti$HAZOP Study of GGS 4 GDR Ankleshwar Asset.$p20ti$, $p20b$/ Reasons for sponsoring / Challenges HAZOP study due in Aug-26.$p20b$, $p20s$and expected deliverables The primary aim is to identify the potential major process hazards and operability problems associated with hydrocarbon handling and processing facilities and to recommend suitable remedial measures to safeguard against them.$p20s$, $p20e$1. Enhances Safety 2. Improves Process Reliability 3. Strengthens Compliance 4. Optimizes Existing Safeguards$p20e$, $p20n$Bunga Rama Rao$p20n$, $p20d$GM (P)$p20d$, $p20k$82312$p20k$, $p20m$9515124537$p20m$, $p20r$Bunga Rama Rao, GM(P), 82312, 09515124537$p20r$, $p20y$D2-12$p20y$);
INSERT INTO pack_proj VALUES ($p21f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p21f$, $p21w$AN$p21w$, TIMESTAMPTZ $p21t$2025-12-18T10:12:21+00$p21t$, $p21c$82312$p21c$, 11, $p21ti$HAZOP Study of GGS 253 Ankleshwar Asset.$p21ti$, $p21b$/ Reasons for sponsoring / Challenges HAZOP study due in Aug-26.$p21b$, $p21s$and expected deliverables The primary aim is to identify the potential major process hazards and operability problems associated with hydrocarbon handling and processing facilities and to recommend suitable remedial measures to safeguard against them.$p21s$, $p21e$1. Enhances Safety 2. Improves Process Reliability 3. Strengthens Compliance 4. Optimizes Existing Safeguards$p21e$, $p21n$Bunga Rama Rao$p21n$, $p21d$GM (P)$p21d$, $p21k$82312$p21k$, $p21m$9515124537$p21m$, $p21r$Bunga Rama Rao, GM(P), 82312, 09515124537$p21r$, $p21y$D2-12$p21y$);
INSERT INTO pack_proj VALUES ($p22f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p22f$, $p22w$AN$p22w$, TIMESTAMPTZ $p22t$2025-12-18T10:12:21+00$p22t$, $p22c$82312$p22c$, 12, $p22ti$HAZOP Study of CPF GDR Ankleshwar Asset.$p22ti$, $p22b$/ Reasons for sponsoring / Challenges HAZOP study due in Sep-26.$p22b$, $p22s$and expected deliverables The primary aim is to identify the potential major process hazards and operability problems associated with hydrocarbon handling and processing facilities and to recommend suitable remedial measures to safeguard against them.$p22s$, $p22e$1. Enhances Safety 2. Improves Process Reliability 3. Strengthens Compliance 4. Optimizes Existing Safeguards$p22e$, $p22n$Bunga Rama Rao$p22n$, $p22d$GM (P)$p22d$, $p22k$82312$p22k$, $p22m$9515124537$p22m$, $p22r$Bunga Rama Rao, GM(P), 82312, 09515124537$p22r$, $p22y$D2-12$p22y$);
INSERT INTO pack_proj VALUES ($p23f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p23f$, $p23w$AN$p23w$, TIMESTAMPTZ $p23t$2025-12-18T10:12:21+00$p23t$, $p23c$82312$p23c$, 13, $p23ti$HAZOP Study of EPS MOTWAN Ankleshwar Asset.$p23ti$, $p23b$/ Reasons for sponsoring / Challenges HAZOP study due in Nov-26.$p23b$, $p23s$and expected deliverables The primary aim is to identify the potential major process hazards and operability problems associated with hydrocarbon handling and processing facilities and to recommend suitable remedial measures to safeguard against them.$p23s$, $p23e$1. Enhances Safety 2. Improves Process Reliability 3. Strengthens Compliance 4. Optimizes Existing Safeguards$p23e$, $p23n$Bunga Rama Rao$p23n$, $p23d$GM (P)$p23d$, $p23k$82312$p23k$, $p23m$9515124537$p23m$, $p23r$Bunga Rama Rao, GM(P), 82312, 09515124537$p23r$, $p23y$D2-12$p23y$);
INSERT INTO pack_proj VALUES ($p24f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p24f$, $p24w$AN$p24w$, TIMESTAMPTZ $p24t$2025-12-18T10:12:21+00$p24t$, $p24c$82312$p24c$, 14, $p24ti$To analyze the root cause of the holes observed in the GLV mandrels$p24ti$, $p24b$/ Reasons for sponsoring / Challenges An analysis is needed to determine the root cause of the holes observed in the GLV mandrels during workover operations in wells such as Ank#226, GND#800, Ank#212, and Ank#270 in the Ankleshwar and Gandhar fields. Identifying the root cause may help in implementing preventative measures and improving well integrity in future completions$p24b$, $p24s$& expected deliverables SOW: 1. Failed equipment analysis. Identifying the root cause 2. Operational and environmental co-relation 3. Mitigation and prevention Deliverables: Failure analysis report Root cause analysis Recommendation$p24s$, $p24e$Improved well integrity and efficient well planning$p24e$, $p24n$Name: Dinesh Kumar Vashisth, Designation$p24n$, $p24d$CE (P)$p24d$, $p24k$106754$p24k$, $p24m$7086067791$p24m$, $p24r$Name: Dinesh Kumar Vashisth, Designation: CE(P), CPF No. 106754, Mobile No. 07086067791$p24r$, NULL);
INSERT INTO pack_proj VALUES ($p25f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p25f$, $p25w$AN$p25w$, TIMESTAMPTZ $p25t$2025-12-18T10:12:21+00$p25t$, $p25c$82312$p25c$, 15, $p25ti$Fire Adequacy Study Covering all Extended Areas for GGS-253, Gandhar, Ankleshwar Asset.$p25ti$, $p25b$/ Reasons for sponsoring / Challenges In line with OISD-STD-189, Clause 4.3$p25b$, $p25s$and expected deliverables Conduct site survey of all extended facilities to verify field conditions. Identify credible fire and explosion hazards and associated risks. Recommend corrective measures with priority classification and indicative cost estimates.$p25s$, $p25e$Ensures compliance with statutory and regulatory requirements. Improves personnel safety and asset protection.$p25e$, $p25n$Bunga Rama Rao$p25n$, $p25d$GM (P)$p25d$, $p25k$82312$p25k$, $p25m$9515124537$p25m$, $p25r$Bunga Rama Rao, GM(P), 82312, 09515124537$p25r$, NULL);
INSERT INTO pack_proj VALUES ($p26f$Ankleshwar Asset_IPEOT AWP 2026-27.pptx$p26f$, $p26w$AN$p26w$, TIMESTAMPTZ $p26t$2025-12-18T10:12:21+00$p26t$, $p26c$82312$p26c$, 16, $p26ti$Structural integrity test & Remaining Life analysis of Infocom Tower near control room at CPF Gandhar.$p26ti$, $p26b$/ Reasons for sponsoring / Challenges OISD Audit point – An Infocom tower (80-100 m high) was installed just adjacent to control room . OISD recommendation : There shall be no structure that would fall directly on the control room in case of a blast as per clause 5.1 (d) of OISD-STD- 118 and clause 5.1 of OISD-STD-163. Said tower to be shifted away from control room or precautionary measures to be provided to safeguard control room in case of fall of this tower.$p26b$, $p26s$and expected deliverables To perform structural integrity test of the infocom tower along with Remaining Life analysis to eliminate the above mentioned OISD observation.$p26s$, $p26e$If the structural integrity & Remaining Life Assessment is found to be adequate then there will be significant cost saving as there won’t be any need to shift the infocom tower.$p26e$, $p26n$Bunga Rama Rao$p26n$, $p26d$GM (P)$p26d$, $p26k$82312$p26k$, $p26m$9515124537$p26m$, $p26r$Bunga Rama Rao, GM(P), 82312, 09515124537$p26r$, $p26y$D6-01$p26y$);
INSERT INTO pack_proj VALUES ($p27f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p27f$, $p27w$SB$p27w$, TIMESTAMPTZ $p27t$2025-12-17T13:17:09+00$p27t$, $p27c$95810$p27c$, 2, $p27ti$Suitable stimulation technique to control sand production at LKW#211$p27ti$, $p27b$/ Reasons for sponsoring / Challenges Sand production issue was there with LKW#211. BC job being taken on monthly or bimonthly to control sand issue. Off late, heavy sand production is encountered from the well. Even after multiple BC job well sand issue was not resolved.$p27b$, $p27s$& expected deliverables Prepare a suitable stimulation job to control the sand production issue.To revive the production from the well$p27s$, $p27e$To sustain production$p27e$, $p27n$Name: Syrwetlang Rynjah Designation$p27n$, $p27d$GM (P)$p27d$, $p27k$82133$p27k$, $p27m$9435715124$p27m$, $p27r$Name: Syrwetlang Rynjah Designation: GM (P) CPF No: 82133 Mobile No: 9435715124$p27r$, $p27y$D1-02$p27y$);
INSERT INTO pack_proj VALUES ($p28f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p28f$, $p28w$SB$p28w$, TIMESTAMPTZ $p28t$2025-12-17T13:17:09+00$p28t$, $p28c$95810$p28c$, 3, $p28ti$Feasibility study for installation of velocity string in TAC (tubing annulus communication).$p28ti$, $p28b$/ Reasons for sponsoring / Challenges TAC wells are having issue of less crude oil production and more GI consumption.$p28b$, $p28s$and expected deliverables Feasibility of installation of velocity string in Assam Asset wells. Guide lines in selection of candidate well for velocity string with available surface facility.$p28s$, $p28e$Improving production, Reducing GI consumption$p28e$, $p28n$Name: Syrwetlang Rynjah Designation$p28n$, $p28d$GM (P)$p28d$, $p28k$82133$p28k$, $p28m$9435715124$p28m$, $p28r$Name: Syrwetlang Rynjah Designation: GM (P) CPF No: 82133 Mobile No: 9435715124$p28r$, NULL);
INSERT INTO pack_proj VALUES ($p29f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p29f$, $p29w$SB$p29w$, TIMESTAMPTZ $p29t$2025-12-17T13:17:09+00$p29t$, $p29c$95810$p29c$, 4, $p29ti$Feasibility study for installation of Multiphase pump (MPP) at GGS-3 Lakwa and for transformation of well fluid from GGS3 to GGS2 and from GGS4 to GGS1 in RDS Area$p29ti$, $p29b$/ Reasons for sponsoring / Challenges Presently well fluids of GGS-3 Lakwa are being diverted to GGS-1 through GGS-3 Lakwa. It has resulted increased back pressure to GGS-3 wells which in turn decline liquid production from the wells. RDS GGS-3 is proposed to be merged with RDS GGS-2 and RDS GGS-4 to be merged with RDS GGS-1. To facilitate the same, feasibility of installing MPP at GGS-3 and GGS4 to be studied.$p29b$, $p29s$and expected deliverables Feasibility for installation of MPP for GGS-3 Lakwa, GGS-3 RDS and GGS-4 RDS to enhance production from these wells at the lower back pressure$p29s$, $p29e$Enhance production$p29e$, $p29n$Name: Indrajit Borah Designation$p29n$, $p29d$GM (P)$p29d$, $p29k$95810$p29k$, $p29m$9968282845$p29m$, $p29r$Name: Indrajit Borah Designation: GM (P) CPF No: 95810 Mobile No: 9968282845$p29r$, NULL);
INSERT INTO pack_proj VALUES ($p30f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p30f$, $p30w$SB$p30w$, TIMESTAMPTZ $p30t$2025-12-17T13:17:09+00$p30t$, $p30c$95810$p30c$, 5, $p30ti$Conduct a study on sand control for RDS GGS-1 wells with a history of sand production, including the addition of surface facilities at RDS GGS-1 to prevent process upsets caused by sand.$p30ti$, $p30b$/ Reasons for sponsoring / Challenges Due to the sand incursion in the wells of RDS GGS-1, process facilities are getting upset and disturbed leading to reduction in processing efficiency of the installation.$p30b$, $p30s$and expected deliverables Study is to be carried out for sand control for RDS GGS-1 wells with a history of sand production, including the addition of surface facilities at RDS GGS-1 to prevent process upsets caused by sand.$p30s$, $p30e$Efficiency of the process will improve leading to optimisation of process parameters.$p30e$, $p30n$Name: Salesh Kumar Designation$p30n$, $p30d$DGM (P)$p30d$, $p30k$105027$p30k$, $p30m$9969220971$p30m$, $p30r$Name: Salesh Kumar Designation: DGM (P) CPF No: 105027 Mobile No: 9969220971$p30r$, $p30y$D1-02$p30y$);
INSERT INTO pack_proj VALUES ($p31f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p31f$, $p31w$SB$p31w$, TIMESTAMPTZ $p31t$2025-12-17T13:17:09+00$p31t$, $p31c$95810$p31c$, 6, $p31ti$Measures required to maintain injection rates for prolonged period in the water injectors of Geleky area$p31ti$, $p31b$/ Reasons for sponsoring / Challenges Observed the injection rates reduces drastically within few days after acid jobs in the injector wells, required frequent acid jobs to maintain the injection rates. Frequent acid jobs can damage the tubing and casing of the injectors.$p31b$, $p31s$& expected deliverables To reduce the frequency of acid jobs and to achieve the water injection targets,$p31s$, $p31e$Increasing the life of injectors, preventing damaging to the well bore, WSS resources optimisation.$p31e$, $p31n$Name: A. L. Pavazhavendan Designation$p31n$, $p31d$GM (P)$p31d$, $p31k$95653$p31k$, $p31m$9969221913$p31m$, $p31r$Name: A. L. Pavazhavendan Designation: GM (P) CPF No: 95653 Mobile No: 9969221913$p31r$, NULL);
INSERT INTO pack_proj VALUES ($p32f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p32f$, $p32w$SB$p32w$, TIMESTAMPTZ $p32t$2025-12-17T13:17:09+00$p32t$, $p32c$95810$p32c$, 7, $p32ti$Flow assurance for Wells in TS-2 sand of Lakwa field, TS-3A & TS-5A sands of Geleki field, TS-1, TS-2 & TS-4B sands of Lakhmani field and LBS-2 & LBS-5 sands of Kuargaon field$p32ti$, $p32b$/ Reasons for sponsoring / Challenges Frequent scrapping/ HOC job is being carried out in the wells of the mentioned sands which is impacting the well productivity. Accordingly, suitable technology for mitigating flow assurance issues needs to be designed.$p32b$, $p32s$& expected deliverables Review & analysis of problem Laboratory studies Suitable technology/formulation for flow assurance issue$p32s$, $p32e$Optimisation/ enhancement of production from the wells flowing from the aforementioned sands in Lakwa, Geleki, Lakhmani and Kuargaon$p32e$, $p32n$Name: Bhaskar J Saikia, Designation$p32n$, $p32d$Manager (Res)$p32d$, $p32k$123485$p32k$, $p32m$9969223075$p32m$, $p32r$Name: Bhaskar J Saikia, Designation: Manager (Reservoir) CPF No.123485, Mobile No: 9969223075$p32r$, $p32y$D2-09$p32y$);
INSERT INTO pack_proj VALUES ($p33f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p33f$, $p33w$SB$p33w$, TIMESTAMPTZ $p33t$2025-12-17T13:17:09+00$p33t$, $p33c$95810$p33c$, 8, $p33ti$Designing of suitable sand incursion inhibition job for Tipam sand of Geleki Field and BMS sand of Rudrasagar Field$p33ti$, $p33b$/ Reasons for sponsoring / Challenges Recent incidence of high incursion of fine sands has been reported in wells G-77, G-47, G-62, G-382 during regular monitoring and during WOJ. Similar occurrence is seen in wells producing from BMS sand in Rudrasagar field which necessitates sand incursion inhibition techniques (chemical) to be implemented.$p33b$, $p33s$& expected deliverables Candidate selection Lab Study PSD Analysis Sand agglomeration test Suitable technology/ formulation design for arresting fine sand ingression (other than Gravel Pack design) for field implementation$p33s$, $p33e$Improvement in production, avoiding TAC, and well and bean housing choking.$p33e$, $p33n$Name: Kunal Saha, Designation$p33n$, $p33d$Manager (Res)$p33d$, $p33k$126122$p33k$, $p33m$9429894051$p33m$, $p33r$Name: Kunal Saha, Designation: Manager (Reservoir) CPF No: 126122, Mobile No: 9429894051$p33r$, $p33y$D1-02$p33y$);
INSERT INTO pack_proj VALUES ($p34f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p34f$, $p34w$SB$p34w$, TIMESTAMPTZ $p34t$2025-12-17T13:17:09+00$p34t$, $p34c$95810$p34c$, 9, $p34ti$Feasibility of Installation of Sand Catchers in well fluid lines in LKH#64, LKH#388 etc.$p34ti$, $p34b$/ Reasons for sponsoring / Challenges Crude oil production is often accompanied by varying quantities of sand. The presence of sand in produced fluids accelerates erosion of flow lines and causes damage to downstream equipment and accessories installed in production facilities. This leads to frequent maintenance requirements, unplanned shutdowns, and increased operational costs.$p34b$, $p34s$and expected deliverables Installation of sand catchers in selected crude oil flow lines. Effective separation and removal of sand from produced crude oil prior to downstream processing. Minimization of sand-induced erosion in pipelines and plant equipment.$p34s$, $p34e$Significant reduction in pipeline erosion and extension of flow line service life. Lower frequency of equipment breakdowns and maintenance activities. Reduction in pipeline replacement and equipment maintenance costs. Improved operational reliability and safety of production facilities.$p34e$, $p34n$Name: Krishna Gopal Das Designation$p34n$, $p34d$GM (P)$p34d$, $p34k$82325$p34k$, $p34m$7710091182$p34m$, $p34r$Name: Krishna Gopal Das Designation: GM (P) CPF No: 82325 Mobile No: 7710091182$p34r$, NULL);
INSERT INTO pack_proj VALUES ($p35f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p35f$, $p35w$SB$p35w$, TIMESTAMPTZ $p35t$2025-12-17T13:17:09+00$p35t$, $p35c$95810$p35c$, 10, $p35ti$Advanced Scrapping for Wax Removal in Tubing$p35ti$, $p35b$/ Reasons for sponsoring / Challenges Conventional scrapping methods often fail to remove hard wax deposits from the inner surface of tubing, leading to additional interventions such as HOC or CTU and increased operational cost.$p35b$, $p35s$and expected deliverables Identification and deployment of advanced scrapping techniques capable of effectively removing hard wax deposits from tubing.$p35s$, $p35e$Lower expenditure on HOC, CTU, and associated remedial jobs. Reduced downtime and faster restoration of well productivity. Improved flow efficiency and sustained production.$p35e$, $p35n$Name: Krishna Gopal Das Designation$p35n$, $p35d$GM (P)$p35d$, $p35k$82325$p35k$, $p35m$7710091182$p35m$, $p35r$Name: Krishna Gopal Das Designation: GM (P) CPF No: 82325 Mobile No: 7710091182$p35r$, NULL);
INSERT INTO pack_proj VALUES ($p36f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p36f$, $p36w$SB$p36w$, TIMESTAMPTZ $p36t$2025-12-17T13:17:09+00$p36t$, $p36c$95810$p36c$, 11, $p36ti$Plunger lift for intermittent gas-lift wells of Assam Asset$p36ti$, $p36b$/ Reasons for sponsoring / Challenges In Assam Asset, there are several intermittent wells with the lowermost gas-lift valve in operation. Due to the operation of this lower gas-lift valve, the IGLR is high and there is severe liquid fallback. To minimize fallback in such wells, a suitable plunger-lift system could be explored.$p36b$, $p36s$& expected deliverables Candidate well(s) selection Technical specifications of the plunger-lift system based on the candidate well(s) selection$p36s$, $p36e$Improvement in liquid production by minimizing liquid fallback.$p36e$, $p36n$Name: N P Alda Designation$p36n$, $p36d$GM (P)$p36d$, $p36k$82083$p36k$, $p36m$9491069115$p36m$, $p36r$Name: N P Alda Designation: GM (P) CPF No: 82083 Mobile No: 9491069115$p36r$, $p36y$D4-06$p36y$);
INSERT INTO pack_proj VALUES ($p37f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p37f$, $p37w$SB$p37w$, TIMESTAMPTZ $p37t$2025-12-17T13:17:09+00$p37t$, $p37c$95810$p37c$, 12, $p37ti$Suitable measures to address GLV passing issues in gas lift wells$p37ti$, $p37b$/ Reasons for sponsoring / Challenges It has been observed in few cases of GLV passing in normal flowing wells. After retrieving the faulty GLVs by work over rig ,it was found that GLV port is choked with foreign particles/wax in most of the cases. Currently there is no well defined procedure to prevent and correct the passing of GLV while in operation as GLVs are not wire line retrievable. So workover operation by Rig is the only option available, which causes significant well downtime and cost associated with rig deployment.$p37b$, $p37s$& expected deliverables Designing of suitable solvent solution to clear out solidified/semisolid wax and other foreign materials Any other solution to remove foreign solidified particles from operating conventional GLV$p37s$, $p37e$Reduction in OPEX$p37e$, $p37n$Name: N P Alda Designation$p37n$, $p37d$GM (P)$p37d$, $p37k$82083$p37k$, $p37m$9491069115$p37m$, $p37r$Name: N P Alda Designation: GM (P) CPF No: 82083 Mobile No: 9491069115$p37r$, $p37y$D4-01$p37y$);
INSERT INTO pack_proj VALUES ($p38f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p38f$, $p38w$SB$p38w$, TIMESTAMPTZ $p38t$2025-12-17T13:17:09+00$p38t$, $p38c$95810$p38c$, 13, $p38ti$Determination of cause of corrosion & its mitigation in N-80 Grade water injection strings of GLK#214 & GLK#153 and in 2-7/8 EUE tubings of BNM#7.$p38ti$, $p38b$/ Reasons for sponsoring / Challenges During workover job in water injection well Geleki GLK#214 & GLK#153, it was found that the grade N80, 2-7/8 " EUE tubing were badly corroded with cracks and pitting observed which started showing at much shallower depth. The high stress area i.e. the threaded coupling is the most damaged section with vertical splits observed in GLK#153. 2-7/8 EUE production tubing of oil producer BNM#07 got sheared during initial pull out for workover job. The failure apparently is ductile, but the tubing has also shown substantial thickness reduction internally reflecting corrosion.$p38b$, $p38s$& expected deliverables The type of corrosion and its intensity is unprecedented and hence seek support of our esteemed institutes in identifying the primary cause and help us mitigate future such occurrence. Identifying the primary cause, WF composition analysis if found different than typical of Assam Asset. Recommendation to mitigate future such occurrence.$p38s$, $p38e$The recommendation shall be helpful to our operational team for better management of such type corrosion. Flow assurance and establishing degraded mechanical strength on continuous exposure to well fluid.$p38e$, $p38n$Name: Asif Masood Designation$p38n$, $p38d$GM (P)$p38d$, $p38k$95665$p38k$, $p38m$9897249402$p38m$, $p38r$Name: Asif Masood Designation, GM(P) CPF No 95665 Mobile No.9897249402$p38r$, $p38y$CA$p38y$);
INSERT INTO pack_proj VALUES ($p39f$Assam Asset Proposals_IPEOT AWP 2026-27 - 17.12.2025.pptx$p39f$, $p39w$SB$p39w$, TIMESTAMPTZ $p39t$2025-12-17T13:17:09+00$p39t$, $p39c$95810$p39c$, 14, $p39ti$Feasibility of permanent downhole injection of drag reducing/solvent and intermittent exothermic treatment of tubing for wax removal$p39ti$, $p39b$/ Reasons for sponsoring / Challenges Failures of Sucker Rods are observed in SRPs due to depositions of high WAT / viscous crude oil compounds in the tubing and at pump suction.$p39b$, $p39s$and expected deliverables Feasibility of permanent drag reducing chemical dosing in annulus or tubing along with suggestion of infrastructure and use of exothermic chemicals for dewaxing.$p39s$, $p39e$Flow assurance and reduction in OPEX.$p39e$, $p39n$Name: Asif Masood Designation$p39n$, $p39d$GM (P)$p39d$, $p39k$95665$p39k$, $p39m$9897249402$p39m$, $p39r$Name: Asif Masood Designation, GM(P) CPF No 95665 Mobile No.9897249402$p39r$, NULL);
INSERT INTO pack_proj VALUES ($p40f$CBM_Project proposals for AWP 2026-27- CBM Asset.pptx$p40f$, $p40w$CM$p40w$, TIMESTAMPTZ $p40t$2025-12-15T15:59:08+00$p40t$, $p40c$135450$p40c$, 2, $p40ti$Design of suitable Gas Corrosion Inhibition System for maintaining health of CS Trunk-Pipelines from Well Sites to GCS-Bokaro$p40ti$, $p40b$/ Reasons for sponsoring / Challenges Gas produced from wells of GCS-Bokaro is rich in CO2 (up to 22% (% v/v)), which flows from well sites to GCS through 8” CS trunk pipelines. The gas is un-dehydrated and it also carried free water along with it. The facilities in the field including CS trunk pipelines are designed for 4% CO2 only and presence of high CO2 content has come as an off-late development and treatment system for CO2 to make CBM gas, sales compliant has been installed at GCS. However, presence of high CO2 along with free water in gas from wells, may pose significant risk to the health of 8” CS trunk-pipelines (13 nos.) through which the gas flows from wells to GCS and it is felt that the current juncture is high time for designing and implementing suitable internal corrosion inhibition measures to protect the trunk pipelines from corrosion due to high CO2 content in gas along with free water as mentioned above.$p40b$, $p40s$& expected deliverables Study the existing metallurgy of CS trunk-pipelines and based on other input parameters including CO2 content in gas from wells, length of trunk-pipelines, etc. assess requirement of corrosion inhibition system and if required, design a suitable internal corrosion inhibition system including it’s formulation, dosing rates, injection system design including number & location of injection points along with complete paraphernalia of equipment / facilities required, etc. Cost estimates (both CAPEX & OPEX) Cost benefit analysis for implementing the system in terms of increment in useful life of the trunk-pipeline, cost towards repair & replacement of the corroded trunk-pipeline, possible production loss eliminations, etc. that will be helpful in obtaining approvals for implementing the solution$p40s$, $p40e$Enhance the useful life of trunk-pipelines from well sites to GCS Eliminate chances of pipeline leakages due to internal corrosion Reduction in possible production disruptions / production losses due to trunk-pipeline damages resulting from internal corrosion of gas trunk-pipelines despite presence of significant CO2 along with free water$p40e$, $p40n$Amrith M$p40n$, $p40d$EE (P)$p40d$, $p40k$134668$p40k$, $p40m$9486380664$p40m$, $p40r$Name, Designation, CPF No., Mobile No.: Shri Amrith M, EE(P), 134668 & 9486380664 Ms. Rekha Gorai, EE(P), 135450 & 7085051017$p40r$, $p40y$CA$p40y$);
INSERT INTO pack_proj VALUES ($p41f$CBM_Project proposals for AWP 2026-27- CBM Asset.pptx$p41f$, $p41w$CM$p41w$, TIMESTAMPTZ $p41t$2025-12-15T15:59:08+00$p41t$, $p41c$135450$p41c$, 4, $p41ti$Designing Well Completion Strategy for Low-Sump CBM Wells to Mitigate Sand Incursion and Gas Interference$p41ti$, $p41b$/ Reasons for sponsoring / Challenges Few wells in Bokaro Asset such as BK#55 (~25 m), BK#88 (~20 m) and BK#90 (~20 m) have very low sump availability , which poses significant challenges in well completion and artificial lift design. Adequate sump depth is essential to accommodate sand and coal fines settlement, protect downhole pumps, and ensure stable production; however, in low-sump wells, limited settling volume leads to rapid sand incursion, increasing the risk of tubing getting stuck and frequent pump failures. Raising the tubing above the sump to mitigate sand ingression often results in severe gas interference at the pump intake, adversely affecting pump efficiency and reliability, while the use of conventional gas anchors has also proven ineffective due to space constraints and unfavorable gas–liquid flow regimes. These operational issues collectively result in higher workover frequency, increased operating costs, and production deferment, thereby necessitating a fundamental re-evaluation and redesign of completion strategies tailored specifically for low-sump CBM wells.$p41b$, $p41s$& expected deliverables Detailed Diagnosis of Low-Sump Wells Evaluation of Alternative Completion Concepts Design Optimization & Simulation Completion Design$p41s$, $p41e$Optimized Completion Design Guidelines for low-sump CBM wells Reduction in workover frequency Increase in producing life of wells between two workovers$p41e$, $p41n$Pranay Krishna$p41n$, $p41d$EE (P)$p41d$, $p41k$135958$p41k$, $p41m$7543994111$p41m$, $p41r$Shri Pranay Krishna, EE (P), 135958, 7543994111 Shri Prabhakar Pandit, DGM(P), 105031, 9428330579$p41r$, $p41y$D1-02$p41y$);
INSERT INTO pack_proj VALUES ($p42f$CBM_Project proposals for AWP 2026-27- CBM Asset.pptx$p42f$, $p42w$CM$p42w$, TIMESTAMPTZ $p42t$2025-12-15T15:59:08+00$p42t$, $p42c$135450$p42c$, 6, $p42ti$Development and Deployment of Alternate Mechanical Sand Cleanout System for Low-Pressure CBM Wells$p42ti$, $p42b$/ Reasons for sponsoring / Challenges Sand incursion during the production phase is a common phenomenon in Coal Bed Methane (CBM) well. During workover operations, accumulated sand is normally cleaned by circulation and sand bailing. However, producing CBM wells usually exhibit low reservoir pressure, resulting in low to negligible returns during circulation, thereby limiting its effectiveness. In such wells, sand bailing becomes the primary cleanout method; nevertheless, sand bailing is inherently time-consuming and often leads to failed or partial bailing trips, increasing non-productive time and operational cost. Based on recommendations of IPEOT Report No. 3163 (Identification of suitable loss control gel for workover operations in CBM), an HEC-PLA fluid system was pilot tested in well BK#58; however, the outcome was not successful, highlighting the limitations of chemical-based solutions under low-pressure CBM conditions. (Contd.) / Reasons for sponsoring / Challenges (contd.) In view of these challenges, there is a clear need to develop and deploy an alternate mechanical-based sand cleanout system that can effectively clean the wellbore independent of reservoir support, while being techno-commercially viable for routine CBM workover operations.$p42b$, $p42s$and expected deliverables Review of Existing Sand Cleanout Practices Literature Survey for Mechanical Sand Cleanout Systems Techno-Commercial Evaluation Pilot implementation$p42s$, $p42e$The envisaged profit from successful implementation of the proposed mechanical sand cleanout system includes significant reduction in workover time and non-productive time, leading to lower overall workover costs and improved rig utilization. Faster and more reliable wellbore cleanout will enable quicker restoration of wells to production, thereby minimizing gas production deferment and enhancing cumulative recovery.$p42e$, $p42n$Jitendra Bhatt$p42n$, $p42d$EE (P)$p42d$, $p42k$134262$p42k$, $p42m$9470591610$p42m$, $p42r$1. Shri Jitendra Bhatt, EE (P), 134262, 9470591610$p42r$, NULL);
INSERT INTO pack_proj VALUES ($p43f$Cambay_IPEOT AWP 2025-26.pptx$p43f$, $p43w$CA$p43w$, TIMESTAMPTZ $p43t$2025-12-09T06:50:15+00$p43t$, $p43c$137117$p43c$, 2, $p43ti$Review of Surge Analysis of 10” Crude dispatch line from Akholjuni to Laxmipura T point, Cambay Asset$p43ti$, $p43b$/ Reasons for sponsoring / Challenges The 10” crude oil pipeline from Akholjuni to Laxmipura is a critical transportation line that carries crude from multiple fields of the Cambay Asset, including Akholjuni, Anklav, Kathana, and Padra, to KT, IOCL facilities. This 10-inch, 65 km pipeline is supported by several intermediate pumping stations located at Kathana GGS, Anklav EPS, and Padra GGS. Anklav EPS, a newly established installation commissioned in December 2023, handles a liquid production of approximately 280 m³/day and crude production of about 70 m³/day. Crude from Anklav EPS is fed into the main crude dispatch line through a tapping point situated between Kathana GGS and Padra GGS$p43b$, $p43s$& expected deliverables Surge analysis as per OISD guidelines Pressure gradient for entire length of pipeline Surge and water hammer simulation under sudden blockage Simulation Studies for envisaged and existing facilities.$p43s$, $p43e$Improved safety and prevention of failures like leaks and rupture, equipment damage, accidents, etc. Regulatory compliance$p43e$, $p43n$Manav Agarwal$p43n$, $p43d$EE (P)$p43d$, $p43k$137117$p43k$, NULL, $p43r$Manav Agarwal, EE(P), 137117 Agarwal_manav@ongc.co.in$p43r$, $p43y$D5-02$p43y$);
INSERT INTO pack_proj VALUES ($p44f$Cambay_IPEOT AWP 2025-26.pptx$p44f$, $p44w$CA$p44w$, TIMESTAMPTZ $p44t$2025-12-09T06:50:15+00$p44t$, $p44c$137117$p44c$, 3, $p44ti$Throughput Estimation of 10” crude Oil Trunk line from Nawagam CTF to KT, IOCL after tapping of Vadatal GGS at Akhdol Pumping station$p44ti$, $p44b$/ Reasons for sponsoring / Challenges The crude oil pipeline from Nawagam CTF to Koyali Terminal (KT) is a critical trunkline that transports the entire crude oil production from the Ahmedabad and Mehsana Assets to KT, IOCL. Vadatal, a field under the Cambay Asset, currently produces approximately 180 m³/day of liquid and 153 m³/day of crude oil. At present, the entire liquid production from the NELP fields (Vadatal and Nadiad) is transported via tankers to Kathana GGS for processing, after which the crude is dispatched to KT, IOCL. Plan:Commissioning of a new GGS at Vadatal is proposed, along with the integration of crude from the NELP fields (Nadiad and Vadatal) into the main trunkline by pumping it through the intermediate pumping station at Akhdol on the Nawagam CTF–KT, IOCL pipeline.$p44b$, $p44s$& expected deliverables Throughput Estimation of 10” crude Oil Trunk line from Nawagam CTF to KT, IOCL after tapping of Vadatal GGS at Akhdol Pumping station .$p44s$, $p44e$Improved safety for transportation of crude via pipeline instead of tankers Reduce operating cost Operational ease$p44e$, $p44n$Manav Agarwal$p44n$, $p44d$EE (P)$p44d$, $p44k$137117$p44k$, NULL, $p44r$Manav Agarwal, EE(P), 137117 Agarwal_manav@ongc.co.in$p44r$, NULL);
INSERT INTO pack_proj VALUES ($p45f$Dahej Plant_R&D project to IPEOT from Dahej Plant_ AWP 2026-27.pptx$p45f$, $p45w$DP$p45w$, TIMESTAMPTZ $p45t$2025-12-15T06:16:16+00$p45t$, $p45c$105025$p45c$, 2, $p45ti$Commercially Viable Alternative Products from Lean LNG feed at Dahej Plant$p45ti$, $p45b$/ Reasons for sponsoring / Challenges Currently, rich LNG supply to Dahej Plant is ensured through LNG Supply Agreement between PLL & Qatar and Extraction Agreement between ONGC & PLL. Both these agreements expire on 30th Apr’2028. The new Agreement between PLL & Qatar for subsequent LNG supply does not guarantee supply of rich LNG. Hence, for future utilization of Dahej Plant facility, viable alternative products from Lean LNG feed at Dahej Plant needs to be explored.$p45b$, $p45s$& expected deliverables Commercially viable potential product slate from feed Lean LNG Comparative value analysis of various alternative products Conceptualisation of the viable scheme(s) and expected deliverables$p45s$, $p45e$To enable future utilisation of Dahej Plant facility & generate revenue on a sustained basis$p45e$, $p45n$Sunil Salame$p45n$, NULL, $p45k$105025$p45k$, $p45m$9427504530$p45m$, $p45r$Name Designation CPF No. Mobile No. Sunil Salame, DGM(P 105025 9427504530 Name,Designation, CPF No., Mobile No.$p45r$, NULL);
INSERT INTO pack_proj VALUES ($p46f$EOA_IPEOT AWP 2026-27 (1) (1).pptx$p46f$, $p46w$KA$p46w$, TIMESTAMPTZ $p46t$2025-12-17T10:29:16+00$p46t$, $p46c$106001$p46c$, 2, $p46ti$Feasibility Study for Flare Gas recovery$p46ti$, $p46b$/ Reasons for sponsoring / Challenges The OGT is designed to process 4.83 MMSCMD of HPHT gas and 11.5 MMSCMD of 98/2 project gas. The combined unstabilized condensate from these systems is processed at the CSU. At present, the OGT flare volume is approximately 15,000 SCMD.$p46b$, $p46s$& expected deliverables To achieve Zero Routine Flaring (ZRF), recommendations are required for modifications to the existing flare system and for implementing an appropriate flare gas recovery system aligned with current operating conditions$p46s$, $p46e$The recovered gas will be monetized by diverting it to the sales stream, thereby reducing routine flaring and significantly minimizing carbon emission to the environment.$p46e$, $p46n$Name: OGT Shift In-charge$p46n$, $p46d$CE (P)$p46d$, $p46k$106894$p46k$, $p46m$7799938713$p46m$, $p46r$(i) Name: OGT Shift In-charge, Mobile No: 7799938713 (ii) Name: Manoranjan Kumar, CE (P), 106894, Mobile No: 7710091666$p46r$, $p46y$D2-01$p46y$);
INSERT INTO pack_proj VALUES ($p47f$EOA_IPEOT AWP 2026-27 (1) (1).pptx$p47f$, $p47w$KA$p47w$, TIMESTAMPTZ $p47t$2025-12-17T10:29:16+00$p47t$, $p47c$106001$p47c$, 3, $p47ti$Recovery & Removal of Methanol from Produced Water$p47ti$, $p47b$/ Reasons for sponsoring / Challenges OOT also receives well fluids containing Methanol, MEG, and other components. While MEG is recovered through the MEG Regeneration Unit (MRU), Methanol remains dissolved in the produced water, which is ultimately injected into Effluent Disposal Wells. This practice results in two major concerns: Environmental Hazard & Economic Loss$p47b$, $p47s$& expected deliverables A feasible and practical methodology/process to recover or regenerate Methanol from produced water, enabling its reuse for well injection$p47s$, $p47e$The recovered gas will be monetized by diverting it to the sales stream, thereby reducing routine flaring and significantly minimizing carbon emission to the environment.$p47e$, $p47n$Name: Sivaji Adapala$p47n$, $p47d$DGM (P)$p47d$, $p47k$105435$p47k$, $p47m$9442500592$p47m$, $p47r$(i) Name: Sivaji Adapala, DGM (P), 105435, Mobile No: 94425 00592$p47r$, NULL);
INSERT INTO pack_proj VALUES ($p48f$EOA_IPEOT AWP 2026-27 (1) (1).pptx$p48f$, $p48w$KA$p48w$, TIMESTAMPTZ $p48t$2025-12-17T10:29:16+00$p48t$, $p48c$106001$p48c$, 4, $p48ti$Condensate evacuation from PLQ Platform$p48ti$, $p48b$/ Reasons for sponsoring / Challenges Due to leakage in 20” x 24 km trunk line to OGT; gas and condensate dispatch has been stopped since 22.08.2025. Gas is being flared and Condensate inventory is increasing since then at the platform. PLQP platform does not have capacity to store Condensate. Currently, condensate is stored in HP Flare KOD.$p48b$, $p48s$& expected deliverables To provide feasible means of evacuation and detailed SOP for transferring condensate from PLQP to shore.$p48s$, $p48e$To evacuate condensate for keeping PLQP operational and maintaining asset integrity.$p48e$, $p48n$Dinesh Kumar$p48n$, $p48d$DGM (P)$p48d$, $p48k$105005$p48k$, $p48m$8423250122$p48m$, $p48r$Name, Designation, CPF No., Mobile No. 1. Dinesh Kumar, DGM(P) ,105005, 0884-2325012 2. Amit Kumar Singh, CE(P),106108, 0884-2325012$p48r$, NULL);
INSERT INTO pack_proj VALUES ($p49f$EOA_IPEOT AWP 2026-27 (1) (1).pptx$p49f$, $p49w$KA$p49w$, TIMESTAMPTZ $p49t$2025-12-17T10:29:16+00$p49t$, $p49c$106001$p49c$, 5, $p49ti$Root Cause Analysis of leakage in the 20" sub-sea export pipeline from PLQP to OGT Mallavaram$p49ti$, $p49b$/ Reasons for sponsoring / Challenges Dehydrated gas along with un-stabilized condensate is being dispatched to OGT (Onshore Gas Terminal) from PLQP Platform through a 20’’ x24.2 km subsea pipeline. First Leakage was observed on 30.07.2024 around the submerged section of pipe segment at river mouth in upstream of Land Fall Point (LFP) towards OGT. Line was repaired via clamping with the line again taken into production on 09.04.2025. Second Leakage was observed on 22.08.2025 around the same region of pipe segment at river mouth in upstream of Land Fall Point (LFP) towards OGT. Currently line is depressurized and isolated.$p49b$, $p49s$and expected deliverables Root Cause Analysis for leakage in the 20” Subsea Export Pipeline from PLQP to OGT Mallavaram$p49s$, $p49e$To maintain the health/integrity of the pipeline$p49e$, $p49n$N.Chaitanya$p49n$, $p49d$CE (P)$p49d$, $p49k$105205$p49k$, $p49m$7710091118$p49m$, $p49r$N.Chaitanya, CE (P) , CPF # 105205, Mob : 7710091118 Email : neethipudi_chaitanya@ongc.co.in$p49r$, NULL);
INSERT INTO pack_proj VALUES ($p50f$Hazira_Projects IPEOT AWP 2026-27 19.12.2025.pptx$p50f$, $p50w$HZ$p50w$, TIMESTAMPTZ $p50t$2025-12-19T11:12:25+00$p50t$, $p50c$105893$p50c$, 2, $p50ti$Assessment for Using New Water-Cooled Exchanger as a Pre-Cooler for Sour Gas Temperature Control in GSU in Summer season$p50ti$, $p50b$/ Reasons for sponsoring / Challenges Higher H₂S loading in treated gas due to higher inlet temp. of sour gas in summertime. Increased tendency for Operational instability$p50b$, $p50s$and expected deliverables Evaluate tie-in points, required modifications, and control strategy. Cooling duty calculations.$p50s$, $p50e$Improved H₂S Absorption Efficiency. Increased operational Stability.$p50e$, $p50n$Arpan Das$p50n$, $p50d$GM (P)$p50d$, $p50k$94273$p50k$, NULL, $p50r$Arpan Das, GM(P) CPF- 94273 Swati Singh, EE(P) CPF- 134581 Manish Sarva, EE(P) CPF- 135305$p50r$, NULL);
INSERT INTO pack_proj VALUES ($p51f$Hazira_Projects IPEOT AWP 2026-27 19.12.2025.pptx$p51f$, $p51w$HZ$p51w$, TIMESTAMPTZ $p51t$2025-12-19T11:12:25+00$p51t$, $p51c$105893$p51c$, 4, $p51ti$Feasibility Study for Enhancement of Turndown Capability of NFU, Hazira Plant$p51ti$, $p51b$/ Reasons for sponsoring / Challenges NFU is designed for 40% turndown; however, low-load operation is constrained by fired heater and other equipment limitations, leading to operational inflexibility and reliance on feed reprocessing. A systematic assessment is required to identify true turndown-limiting bottlenecks and enable safe, stable and economical low-load operation.$p51b$, $p51s$& expected deliverables Assessment and debottlenecking study of NFU to identify turndown-limiting constraints across heaters, columns, pumps, piping and controls; preparation of a ranked Turndown Limitation Register; evaluation of operational and minimal-modification solutions, including feasibility of modular electric heater banks and recommendation of the most feasible option with CAPEX/OPEX implications.$p51s$, $p51e$Enhanced operational flexibility and operability of NFU at lower feed rates; improved plant safety through elimination of open flame in Zone-2 area; reduction in Scope-1 emissions; minimized OPEX by reducing dependence on routine feed reprocessing.$p51e$, $p51n$Kamran Ashraf$p51n$, NULL, $p51k$134636$p51k$, NULL, $p51r$Kamran Ashraf, CPF No 134636, Mobile No 94275046978, email id: Ashraf_Kamran@ongc.co.in$p51r$, NULL);
INSERT INTO pack_proj VALUES ($p52f$IMR_IPEOT AWP 2026-27.pptx$p52f$, $p52w$IMR$p52w$, TIMESTAMPTZ $p52t$2025-12-04T09:26:44+00$p52t$, $p52c$123546$p52c$, 2, $p52ti$Life extension study of 30 numbers of platforms$p52ti$, $p52b$/ Reasons for sponsoring / Challenges Statutory Requirement for re-certification of jackets$p52b$, $p52s$& expected deliverables Life Extension Study & identification of High stress low fatigue welds (Type-III joints) of following offshore installations:- SCA, NP, NLM-4, GS-15-1, NLW, R-12A, SJ, BB, N-3, N-5, N-6, N-8, HR, WN-2, SR, WI-10, HD, NI, IP, IT, SD, ZA, NK, BE, NH, ST, NLM-1, NLM-6, GS-15-4, NW$p52s$, $p52e$Necessary for obtaining Fit for Use (FFU) certificate from Certifying agency post underwater inspection$p52e$, $p52n$Lakshya Chauhan$p52n$, $p52d$EE (P)$p52d$, $p52k$134322$p52k$, $p52m$7085030222$p52m$, $p52r$Name & Designation: Lakshya Chauhan EE(P) CPF No. 134322, Mobile No.7085030222, email id: chauhan_lakshya@ongc.co.in$p52r$, $p52y$D6-02$p52y$);
INSERT INTO pack_proj VALUES ($p53f$Jorhat Asset_IPEOT AWP 2026-27 -final.pptx$p53f$, $p53w$DV$p53w$, TIMESTAMPTZ $p53t$2025-12-17T10:43:44+00$p53t$, $p53c$132407$p53c$, 2, $p53ti$Surge Analysis of 4” × 14 km Crude Dispatch Pipeline from Kasomarigaon EPS to Khoraghat–Borholla Trunk Line$p53ti$, $p53b$/ Reasons for sponsoring / Challenges Under AWP 2024–25, IPEOT completed a pipeline sizing study for transporting crude from Kasomarigaon EPS to the Khoraghat–Borholla trunk pipeline at Adarshnagar T-point. The study recommended a 4-inch diameter pipeline. As per OISD-141, transient analysis is mandatory for crude pipelines to assess surge pressures and ensure pipeline integrity.$p53b$, $p53s$& expected deliverables Conduct detailed transient surge analysis for the proposed 4” × 14 km crude pipeline. Evaluate surge pressures, pump trip scenarios, valve closure effects, and pipeline start-up/shutdown conditions. Recommend surge relief measures, if required (e.g., PSV sizing, air vessels, operational controls). Provide compliance documentation aligned with OISD-141 and other relevant design codes.$p53s$, $p53e$Ensures safe operation and protection of the proposed pipeline. Prevents potential pipeline failures due to surge pressures. Facilitates timely execution of the crude evacuation plan from Kasomarigaon EPS. Supports regulatory compliance under OISD standards.$p53e$, NULL, NULL, NULL, NULL, $p53r$Name, Designation, CPF No., Mobile No.$p53r$, $p53y$D5-02$p53y$);
INSERT INTO pack_proj VALUES ($p54f$Jorhat Asset_IPEOT AWP 2026-27 -final.pptx$p54f$, $p54w$DV$p54w$, TIMESTAMPTZ $p54t$2025-12-17T10:43:44+00$p54t$, $p54c$132407$p54c$, 3, $p54ti$QRA Study of Kasomarigaon EPS Considering the Upcoming Facilities$p54ti$, $p54b$/ Reasons for sponsoring / Challenges Kasomarigaon EPS was commissioned in October 2024 under the GAGD project and currently houses production separators, gas-injection compressors, crude storage tanks, IDBH, and associated utilities. To utilise full gas production potential, including that from new well KSAH, plans are underway to dispatch gas to the IGGL network. Proposed future facilities include 03 booster compressors, GDU, DPD system, Pipeline launcher/receiver facilities, and utilities like Gas Gensets and Air Compressors. These additional installations will modify the risk envelope of the EPS, hence a QRA study is essential.$p54b$, $p54s$& expected deliverables Complete QRA Report covering existing + upcoming facilities. Hazard identification (HAZID) and risk matrix. Consequence modelling outputs and risk contour maps. List of mitigation measures.$p54s$, $p54e$Ensures safe expansion of facilities in compliance with OISD and regulatory norms. Enhances emergency preparedness and onsite risk management. Supports approval processes for additional facilities. Optimizes safety design for future gas dispatch to the IGGL network.$p54e$, NULL, NULL, NULL, NULL, $p54r$Name, Designation, CPF No., Mobile No.$p54r$, $p54y$D2-13$p54y$);
INSERT INTO pack_proj VALUES ($p55f$MH Asset_R&D project by workcentres_IPEOT AWP_MH  ASSET_ Combined_2026-27.pptx$p55f$, $p55w$MU$p55w$, TIMESTAMPTZ $p55t$2026-01-08T09:54:33+00$p55t$, $p55c$81575$p55c$, 2, $p55ti$Determination of Helium in natural gas$p55ti$, $p55b$/ Reasons for sponsoring / Challenges ONGC Energy Centre has given contract to L&T for developing top side facility to extract Helium from natural gas of KG Basin. Hence to find the same in MH field we proposed this project.$p55b$, $p55s$& expected deliverables Determination of % of Helium present in natural gas in MH field. Gas sample from all platform will be provided.$p55s$, $p55e$Based on the data feasibility study can be done for extracting Helium from Natural gas.$p55e$, $p55n$Sanglap Das, Sr. Exe(Chemistry), 135778, 9930972495$p55n$, $p55d$Sr. Exe (Chemistry)$p55d$, $p55k$135778$p55k$, $p55m$9930972495$p55m$, $p55r$Sanglap Das, Sr. Exe(Chemistry), 135778, 9930972495$p55r$, NULL);
INSERT INTO pack_proj VALUES ($p56f$MH Asset_R&D project by workcentres_IPEOT AWP_MH  ASSET_ Combined_2026-27.pptx$p56f$, $p56w$MU$p56w$, TIMESTAMPTZ $p56t$2026-01-08T09:54:33+00$p56t$, $p56c$81575$p56c$, 3, $p56ti$Finding for the requirement of OGCI/WCI dosing in the internally coated pipelines for maintaining the pipeline health$p56ti$, $p56b$/ Reasons for sponsoring / Challenges In the last few pipeline review meeting with D(P) it was decided that in future all the newly installed line will be Internally coated$p56b$, $p56s$and expected deliverables Is the dosing of OGCI or WCI is required for these pipelines, if so the dose optimization study is required.$p56s$, $p56e$For feasibility study and for maintaining pipeline health$p56e$, $p56n$Sanglap Das, Sr. Exe(Chemistry), 135778, 9930972495$p56n$, $p56d$Sr. Exe (Chemistry)$p56d$, $p56k$135778$p56k$, $p56m$9930972495$p56m$, $p56r$Sanglap Das, Sr. Exe(Chemistry), 135778, 9930972495$p56r$, NULL);
INSERT INTO pack_proj VALUES ($p57f$MH Asset_R&D project by workcentres_IPEOT AWP_MH  ASSET_ Combined_2026-27.pptx$p57f$, $p57w$MU$p57w$, TIMESTAMPTZ $p57t$2026-01-08T09:54:33+00$p57t$, $p57c$81575$p57c$, 4, $p57ti$Crude oil analysis and Gas analysis upto C12$p57ti$, $p57b$/ Reasons for sponsoring / Challenges To see the change of crude oil and gas characteristics over the years details analysis have to be performed for each platform once in a year.$p57b$, $p57s$and expected deliverables Complete oil analysis including SARA and carbon profiling Gas analysis up to C12 Sample from each platform will be given,(Total 7 oil sample and 7 samples)$p57s$, $p57e$Routine analysis to monitor the change of oil parameters.$p57e$, $p57n$Sanglap Das, Sr. Exe(Chemistry), 135778, 9930972495$p57n$, $p57d$Sr. Exe (Chemistry)$p57d$, $p57k$135778$p57k$, $p57m$9930972495$p57m$, $p57r$Sanglap Das, Sr. Exe(Chemistry), 135778, 9930972495$p57r$, $p57y$D2-10$p57y$);
INSERT INTO pack_proj VALUES ($p58f$MH Asset_R&D project by workcentres_IPEOT AWP_MH  ASSET_ Combined_2026-27.pptx$p58f$, $p58w$MU$p58w$, TIMESTAMPTZ $p58t$2026-01-08T09:54:33+00$p58t$, $p58c$81575$p58c$, 5, $p58ti$Sizing of a Knock-Out Drum (KOD) of capacity 2,00,000 m3/day to be installed in the upstream of Fuel Gas Skid of WIN Platform.$p58ti$, $p58b$/ Reasons for sponsoring / Challenges Presence of liquid in incoming gas at Fuel Gas Skid of WIN Platform. No existing KOD in Place to remove the liquid from Gas prior to feed in FG Skid.$p58b$, $p58s$& expected deliverables Sizing of KOD to handle 200000 m3/day gas to be installed in the upstream of Fuel Gas Skid of WIN Platform. Removing liquid content in incoming gas from MHN Platform ensuring dry gas to feed in FG Skid.$p58s$, $p58e$Removing liquid content in incoming gas from MHN Platform will ensure dry gas to feed in FG Skid.$p58e$, $p58n$Name: Nabankur Barman, Designation$p58n$, $p58d$SE (P)$p58d$, $p58k$124463$p58k$, $p58m$9435716051$p58m$, $p58r$Name: Nabankur Barman, Designation: SE (P), CPF No: 124463, Mobile No.9435716051.$p58r$, NULL);
INSERT INTO pack_proj VALUES ($p59f$MH Asset_R&D project by workcentres_IPEOT AWP_MH  ASSET_ Combined_2026-27.pptx$p59f$, $p59w$MU$p59w$, TIMESTAMPTZ $p59t$2026-01-08T09:54:33+00$p59t$, $p59c$81575$p59c$, 6, $p59ti$Study of gas dehydration facility at MHN with addition of new MNP PGC-E.$p59ti$, $p59b$/ Reasons for sponsoring / Challenges In view of upcoming BGC(2.3 MMSCMD) and PGC (2.3 MMSCMD) under the ongoing MHN Tapti BGC and PGC (MTBP) Project, gas dehydration facility for additional 2.3 MMSCMD of compressed gas will be required.$p59b$, $p59s$& expected deliverables A feasibility assessment for capacity enhancement (either by changing design of existing GDU-A/B/C of capacity 8.8 MMSCMD or by adding separate GDU train) to ensure reliable handling of projected additional compressed gas to be dehydrated, while maintaining process efficiency and system integrity.$p59s$, $p59e$Supplying fully dehydrated gas to WHPs will sustain well performance and avoid production losses, while dehydrated gas to the MUT line will safeguard pipeline integrity and reliability.$p59e$, $p59n$Name: Rishav Goyal, Designation$p59n$, $p59d$EE (P)$p59d$, $p59k$136287$p59k$, $p59m$9078072473$p59m$, $p59r$Name: Rishav Goyal, Designation: EE (P), CPF No: 136287, Mobile No.9078072473.$p59r$, NULL);
INSERT INTO pack_proj VALUES ($p60f$MH Asset_R&D project by workcentres_IPEOT AWP_MH  ASSET_ Combined_2026-27.pptx$p60f$, $p60w$MU$p60w$, TIMESTAMPTZ $p60t$2026-01-08T09:54:33+00$p60t$, $p60c$81575$p60c$, 7, $p60ti$Review of the metallurgy of well casing/ downhole tubulars of wells of WO16A cluster of Marginal field of MH Asset based on the present production parameters and fluid properties$p60ti$, $p60b$/ Reasons for sponsoring / Challenges Following safety concerns/issues are frequently observed in the wells of WO16A PF-- Pressure charging in A, B , C annulus of wells (high CO2/H2S content in produced gas) Tubing Annulus communication Upward movement of entire wellhead in wells with high gas production Addressing these safety concerns require frequent rig deployment resulting in production losses and higher opex. The above safety issues have been observed even in newly completed wells, thus necessitating review of casing/downhole tubular metallurgy considering the present production parameters and fluid properties$p60b$, $p60s$& expected deliverables Root cause analysis of the safety concerns observed Review of the present completion strategy, metallurgy of casing/downhole tubulars in the context of present following parameters and fluid properties$p60s$, $p60e$The above study will help in addressing the safety concerns at WO16A PF (Manned) thus ensuring sustained production from the field through healthy well completion which will also help in reducing OPEX and ensuring optimum rig resource utilization.$p60e$, $p60n$Name:-Sunil Kumar Mulchandani, Designation$p60n$, $p60d$Mgr. (Res)$p60d$, NULL, NULL, $p60r$Name:-Sunil Kumar Mulchandani, Designation:-Mgr.(Res)$p60r$, NULL);
INSERT INTO pack_proj VALUES ($p61f$Marine Survey_IPEOT AWP 2026-27.pptx$p61f$, $p61w$MRS$p61w$, TIMESTAMPTZ $p61t$2025-12-22T10:01:00+00$p61t$, $p61c$106026$p61c$, 2, $p61ti$Soil Coring work load for 10 platforms location$p61ti$, $p61b$/ Reasons for sponsoring / Challenges$p61b$, $p61s$& expected deliverables Recommend soil design parameters, ultimate axial pile capacity and load-deformation data for steel tubular piles, mudmat bearing capacity curves and jack-up leg penetration analysis curve for standard ONGC rig.$p61s$, NULL, $p61n$Abhinav Kota$p61n$, $p61d$CE (E)$p61d$, $p61k$106362$p61k$, $p61m$9442500864$p61m$, $p61r$Abhinav Kota, CE (E), CPF: 106362, Mob: 9442500864$p61r$, $p61y$D6-03$p61y$);
INSERT INTO pack_proj VALUES ($p62f$Mehsana_R&D project _IPEOT AWP 2026-27 with AL Projects 22.12.2025.pptx$p62f$, $p62w$MH$p62w$, TIMESTAMPTZ $p62t$2025-12-22T09:30:19+00$p62t$, $p62c$125103$p62c$, 2, $p62ti$Combined QRA of MHN CTF, NK ETP & NK PWTP Complex$p62ti$, $p62b$/ Reasons for sponsoring / Challenges With reference to OISD-206, HAZOP & QRA are to be carried out every 5 years or whenever there is addition/modifications in facilities. NK PWTP is a recently commissioned addition to the MHN CTF Campus. Additionally, DGMS during a recent visit has advised that there should be a combined QRA of the entire processing complex. Also to be addressed in the QRA: - NK ETP Wash Tank vicinity to MHN CTF Control Room – propose for dismantling - Line re-routing from within dyked enclosures of MHN CTF Tanks$p62b$, $p62s$& expected deliverables QRA Study Recommendations$p62s$, $p62e$Statutory Compliance$p62e$, $p62n$Rishabh Uniyal$p62n$, $p62d$SE (P)$p62d$, $p62k$125103$p62k$, $p62m$9969229057$p62m$, $p62r$Rishabh Uniyal SE(P), 125103, 9969229057 FEG, Surface Team, Mehsana Asset$p62r$, $p62y$D2-13$p62y$);
INSERT INTO pack_proj VALUES ($p63f$Mehsana_R&D project _IPEOT AWP 2026-27 with AL Projects 22.12.2025.pptx$p63f$, $p63w$MH$p63w$, TIMESTAMPTZ $p63t$2025-12-22T09:30:19+00$p63t$, $p63c$125103$p63c$, 3, $p63ti$Scheme Conceptualization for Utilization of Crude Oil Storage tank vented gas$p63ti$, $p63b$/ Reasons for sponsoring / Challenges Observation from Internal Safety Audit “Vent from oil storage tanks connected to high vent point. Scientific study is proposed for installation of tank vapor recovery system.”$p63b$, $p63s$and expected deliverables Viability Analysis Scheme Conceptualisation Cost Benefit Analysis$p63s$, $p63e$Statutory Compliance, Revenue Generation & Emission Control$p63e$, $p63n$Rishabh Uniyal$p63n$, $p63d$SE (P)$p63d$, $p63k$125103$p63k$, $p63m$9969229057$p63m$, $p63r$Rishabh Uniyal SE(P), 125103, 9969229057 FEG, Surface Team, Mehsana Asset$p63r$, NULL);
INSERT INTO pack_proj VALUES ($p64f$Mehsana_R&D project _IPEOT AWP 2026-27 with AL Projects 22.12.2025.pptx$p64f$, $p64w$MH$p64w$, TIMESTAMPTZ $p64t$2025-12-22T09:30:19+00$p64t$, $p64c$125103$p64c$, 4, $p64ti$Scheme conceptualization of Mitigation of Acid Gases in HP Injection Network of Sobhasan Field of Mehsana$p64ti$, $p64b$/ Reasons for sponsoring / Challenges The project aims to implement an effective CO₂ mitigation solution for a natural gas stream containing approximately 8–10% CO₂, with the objective of reducing the CO₂ concentration to below 1% to address corrosion issues in pipelines and well tubing. The treated gas will be used as lift gas and routed to the existing gas-lift header supplying gas-lift wells.$p64b$, $p64s$and expected deliverables The scope includes the identification and design of an optimized solution for CO₂ removal and corrosion prevention, along with detailed process description, utility requirements, cost element and footprint considerations.$p64s$, $p64e$Material Integrity Preventing Leakages$p64e$, $p64n$Rishabh Uniyal$p64n$, $p64d$SE (P)$p64d$, $p64k$125103$p64k$, $p64m$9969229057$p64m$, $p64r$Rishabh Uniyal SE(P), 125103, 9969229057 FEG, Surface Team, Mehsana Asset$p64r$, NULL);
INSERT INTO pack_proj VALUES ($p65f$Mehsana_R&D project _IPEOT AWP 2026-27 with AL Projects 22.12.2025.pptx$p65f$, $p65w$MH$p65w$, TIMESTAMPTZ $p65t$2025-12-22T09:30:19+00$p65t$, $p65c$125103$p65c$, 5, $p65ti$Feasibility of Deploying Turboexpanders for depressurizing HP Gas to Fuel Gas$p65ti$, $p65b$/ Reasons for sponsoring / Challenges In Mehsana Asset, HP gas in the range of 25 - 47 kcs is stepped down to around 3.5-4 kcs for use as fuel gas. This study aims to explore feasibility of using Turboexpanders for power generation or other such avenues with techno-economic feasibility.$p65b$, $p65s$and expected deliverables Viability Analysis Scheme Conceptualisation Cost Benefit Analysis$p65s$, $p65e$Process Optimisation, Revenue Generation & Emission Control$p65e$, $p65n$Rishabh Uniyal$p65n$, $p65d$SE (P)$p65d$, $p65k$125103$p65k$, $p65m$9969229057$p65m$, $p65r$Rishabh Uniyal SE(P), 125103, 9969229057 FEG, Surface Team, Mehsana Asset$p65r$, NULL);
INSERT INTO pack_proj VALUES ($p66f$Mehsana_R&D project _IPEOT AWP 2026-27 with AL Projects 22.12.2025.pptx$p66f$, $p66w$MH$p66w$, TIMESTAMPTZ $p66t$2025-12-22T09:30:19+00$p66t$, $p66c$125103$p66c$, 6, $p66ti$Investigation of High Peak load in Rod Pump Wells of Sobhasan Field post Hydraulic Fracturing$p66ti$, $p66b$/ Reasons for sponsoring / Challenges Wells were flowing in self/installed with rod pump lift post Hydraulic Fracturing in Sobhasan field where gas injection network is not available. Rod pump handle wide range of fluid properties, but sudden spike in polished rod load is observed in wells installed with rod lift post Hydraulic Fracturing. Rod pumps were installed with depth of 950 to 1650m. Peak polished rod load ranges upto 22,000 lbf. This high load causes premature rod/tubing failure. Wells with recent diagnostic details are attached for reference.$p66b$, $p66s$& expected deliverables Root Cause Analysis for high load in rod pumped wells Remedial Measures$p66s$, $p66e$Increasing MTBR; Reducing Downtime, Reducing WOJs$p66e$, $p66n$Rishabh Uniyal$p66n$, $p66d$SE (P)$p66d$, $p66k$125103$p66k$, $p66m$9969229057$p66m$, $p66r$Rishabh Uniyal SE(P), 125103, 9969229057 FEG, Surface Team, Mehsana Asset$p66r$, NULL);
INSERT INTO pack_proj VALUES ($p67f$Mehsana_R&D project _IPEOT AWP 2026-27 with AL Projects 22.12.2025.pptx$p67f$, $p67w$MH$p67w$, TIMESTAMPTZ $p67t$2025-12-22T09:30:19+00$p67t$, $p67c$125103$p67c$, 7, $p67ti$Investigation of tubing string integrity issues in Gas Lift wells of Linch, Nandasan and Sobhasan fields$p67ti$, $p67b$/ Reasons for sponsoring / Challenges It has been observed that tubing string integrity issues are prevalent in gas lift wells. Tubing string integrity not OK, punctures, and pinholes are observed in wells. Linch tubing string integrity issues wells: LNC#34, 5(Frequent failures), 155, 84(Frequent failures), 149, 198, 217, 152, 199, 215, 224, 125, 170, 105; Recent sick wells due to Two way communication: LNC#96, 234z, 21, 183, 247, 187. Nandasan tubing string integrity issues wells: NDN#135, 130, 145, 153, 175, 56, 47, 173 Sobhasan tubing string integrity issues wells: SBN#209, 45, 85_A, 365, 328 These are some examples of wells which were sick due to Tubing string integrity issues. The issues were identified during WO Rig. In some of the wells, Repetitive workover was taken. It is important to analyze the reasons of integrity issues in gas lift wells as it is semi-closed completion.$p67b$, $p67s$and expected deliverables Root Cause Analysis for repeated issues of Tubing String Integrity Remedial Measures$p67s$, $p67e$Increasing MTBR; Reducing Downtime, Reducing WOJs$p67e$, $p67n$Rishabh Uniyal$p67n$, $p67d$SE (P)$p67d$, $p67k$125103$p67k$, $p67m$9969229057$p67m$, $p67r$Rishabh Uniyal SE(P), 125103, 9969229057 FEG, Surface Team, Mehsana Asset$p67r$, $p67y$D4-01$p67y$);
INSERT INTO pack_proj VALUES ($p68f$Mehsana_R&D project _IPEOT AWP 2026-27 with AL Projects 22.12.2025.pptx$p68f$, $p68w$MH$p68w$, TIMESTAMPTZ $p68t$2025-12-22T09:30:19+00$p68t$, $p68c$125103$p68c$, 8, $p68ti$Identification and Mitigation of Iron Build-Up in Polymer Injection Wells of North Kadi from Pump Discharge to downhole$p68ti$, $p68b$/ Reasons for sponsoring / Challenges High Iron Content Beyond Permissible Limits Iron concentration at multiple sampling points particularly at the wellhead and downhole exceeds the tolerance limit of <0.5 ppm, with downhole iron levels reaching as high as 16 ppm (in one plant) and 3.5 ppm (in other plant), indicating a serious operational concern. Uncertainty in measurement methods. Although iron levels at the polymer plant and pump outlet are relatively low, a sharp increase is observed at the wellhead and further downhole inspite of new P-110 tubings and SS pipelines. Elevated iron levels pose risks of:Polymer degradation Plugging of near-wellbore region, Reduced injectivity and long-term injector performance.$p68b$, $p68s$& expected deliverables Measurement method of iron concentration in polymer solution with good repeatability. Root Cause Identification for Increment in iron in SS pipelines with time. Evaluation of SS pipelines Mitigation methods to limit iron in the polymer injectors.$p68s$, $p68e$Schmoo formation prevention, better injection quality, prevention of injectivity issues and less number of preventive jobs in the wells.$p68e$, $p68n$Hitisha Dadlani$p68n$, $p68d$EE (Res)$p68d$, $p68k$134020$p68k$, $p68m$7434064546$p68m$, $p68r$Hitisha Dadlani,EE(Reservoir), 134020, 7434064546. Himanshu Shekar Jha, EE(Reservoir), 133603, 9435718763.$p68r$, NULL);
INSERT INTO pack_proj VALUES ($p69f$Mehsana_R&D project _IPEOT AWP 2026-27 with AL Projects 22.12.2025.pptx$p69f$, $p69w$MH$p69w$, TIMESTAMPTZ $p69t$2025-12-22T09:30:19+00$p69t$, $p69c$125103$p69c$, 9, $p69ti$Identification and Mitigation of SRB (Sulfur reducing bacteria) and other microbes in Polymer Flooding of North Kadi$p69ti$, $p69b$/ Reasons for sponsoring / Challenges In pattern producers 200-500 ppm H2S is observed. Schmoo content also indicates sulphur presence. In lab test, it indicates nil content in injection side, still reservoir souring is taking place with polymer flooding.$p69b$, $p69s$& expected deliverables Reason for souring with time in polymer flooding. Measurement method of microbes (SRBs) with good repeatability. Biocide quality control. Mitigation method to limit H2S in producers. Biocide dosage optimisation.$p69s$, $p69e$Schmoo formation prevention, better injection quality and productivity.$p69e$, $p69n$Hitisha Dadlani$p69n$, $p69d$EE (Res)$p69d$, $p69k$134020$p69k$, $p69m$7434064546$p69m$, $p69r$Hitisha Dadlani,EE(Reservoir), 134020, 7434064546. Himanshu Shekar Jha, EE(Reservoir), 133603, 9435718763.$p69r$, NULL);
INSERT INTO pack_proj VALUES ($p70f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p70f$, $p70w$NH$p70w$, TIMESTAMPTZ $p70t$2026-01-12T09:55:30+00$p70t$, $p70c$105442$p70c$, 2, $p70ti$Adequacy of gas coolers of all PGCs at Heera$p70ti$, $p70b$/ Reasons for sponsoring / Challenges Condensate recovery is important as it adds incremental value to crude dispatched and reduce downtime due to frequent well deoptimization$p70b$, $p70s$and expected deliverables To conduct study using Heera PGC’s process parameters and equipment data of Heera and suggest measures for effective condensate recovery$p70s$, $p70e$To achieve enhance condensate recovery$p70e$, $p70n$Madhuri Patil$p70n$, $p70d$EE (Elec.)$p70d$, $p70k$135006$p70k$, $p70m$7710092620$p70m$, $p70r$Madhuri Patil, EE(Elec.) CPF- 135006 , 7710092620$p70r$, $p70y$D2-15$p70y$);
INSERT INTO pack_proj VALUES ($p71f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p71f$, $p71w$NH$p71w$, TIMESTAMPTZ $p71t$2026-01-12T09:55:30+00$p71t$, $p71c$105442$p71c$, 3, $p71ti$Feasibility of installation supersonic separator to substitute existing GDU at Heera to mitigate condensate accumulation in GL lines$p71ti$, $p71b$/ Reasons for sponsoring / Challenges The gas lift system at the Heera Process complex experiences regular issues stemming from condensate accumulation in the gas injection lines. This issue is often misinterpreted as a GDU performance problem. However, it is observed that gas from the GDU outlet when transported to WHP observed significant pressure and temp drop is fed to unmanned platforms causing condensate accumulation.$p71b$, $p71s$and expected deliverables Feasibility of installation of a supersonic separator at the GDU outlet. Pros and Cons$p71s$, $p71e$It will eliminate the need for frequent well optimizations and line drain-outs, leading to increased uptime and a reduction in operational expenses.$p71e$, $p71n$Pulin Talukdar$p71n$, $p71d$CE (P)$p71d$, $p71k$94296$p71k$, $p71m$9435718286$p71m$, $p71r$Pulin Talukdar, CE(P),CPF- 94296, 09435718286$p71r$, $p71y$D2-15$p71y$);
INSERT INTO pack_proj VALUES ($p72f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p72f$, $p72w$NH$p72w$, TIMESTAMPTZ $p72t$2026-01-12T09:55:30+00$p72t$, $p72c$105442$p72c$, 4, $p72ti$EERA (Escape, Evacuation, and Rescue Analysis) of Heera Process Complex including HRD platform$p72ti$, $p72b$/ Reasons for sponsoring / Challenges EERA (Escape, Evacuation, and Rescue Analysis) need to be carried out after the inclusion of new platform HRD and HRP –III modifications . EERA study was last carried out in the year 2013.$p72b$, $p72s$& expected deliverables The objective of the EERA is identification of various events which could give rise to: i. major accident involving fire and explosion leading to blockage or impairment of EER Systems, ii. the need for evacuation, escape or rescue to avoid or minimize exposure to a major accident, and iii. The evaluation of likelihood and consequences of such events, iv. ensuring effective escape, evacuation, recovery and rescue to avoid or minimize a major incident and protecting persons from a major accident involving fire or explosion, and the selection of appropriate measures for Escape, Evacuation and Rescue.$p72s$, $p72e$A comprehensive EERA study will be a way forward for platform personnel to review an emergency preparedness, evacuation & Escape plan. Also help to comply with regulatory standards.$p72e$, $p72n$Pulin Talukdar$p72n$, $p72d$CE (P)$p72d$, $p72k$94296$p72k$, $p72m$9435718286$p72m$, $p72r$Pulin Talukdar, CE(P),CPF- 94296, 09435718286$p72r$, $p72y$D2-15$p72y$);
INSERT INTO pack_proj VALUES ($p73f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p73f$, $p73w$NH$p73w$, TIMESTAMPTZ $p73t$2026-01-12T09:55:30+00$p73t$, $p73c$105442$p73c$, 5, $p73ti$OGCI /OCI optimization for Heera Well Head platforms$p73ti$, $p73b$/ Reasons for sponsoring / Challenges Chemical dosing in well fluid lines are mainly to protect the pipelines and maintain flow, and meet production targets. With ageing of pipelines , the problems of line leakage are becoming quite alarming . This will result in loss of oil production . Therefore an effective OGCI/OCI is required for improving the performance of the pipelines$p73b$, $p73s$and expected deliverables The scope of the project is to bring out the optimized rate of OGCI/ OCI required in different well head platforms of Heera process complex considering the various factor such as crude composition, pipeline size, distance etc.$p73s$, $p73e$To prevent corrosion and maintain the health of the well fluid pipelines$p73e$, $p73n$Pulin Talukdar$p73n$, $p73d$CE (P)$p73d$, $p73k$94296$p73k$, NULL, $p73r$Mr. Pulin Talukdar , CE(P), 94296$p73r$, $p73y$D2-15$p73y$);
INSERT INTO pack_proj VALUES ($p74f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p74f$, $p74w$NH$p74w$, TIMESTAMPTZ $p74t$2026-01-12T09:55:30+00$p74t$, $p74c$105442$p74c$, 6, $p74ti$Suitable wellbore scale treatment design to mitigate Carbonate Scale deposition inside tubular – B-173 fields ( through wire line intervention)$p74ti$, $p74b$/ Reasons for sponsoring / Challenges Carbonate scaling is a common phenomenon observed in wells of B-173A and NW-B-173A fields. This leads to decreased tubing i.d. , reduced flow and in-effective lifting. IPEOT carried out scale mitigation study for B-173A fields in Feb’22 (Project No: IO.21I.CE_ NH.065S Acc No. 2952) for dosing in gas lift networks.$p74b$, $p74s$& expected deliverables Suitable chemical formulation design & Job optimization for in-situ well bore-treatment design (similar to wellbore stimulation) to dissolve carbonate scales inside tubulars , Scale sample analysis in lab, treatment methodology, soaking time and frequency of treatment shall be covered.$p74s$, $p74e$Production enhancement through scale mitigation , Improved well and equipment life , Improved Operation efficiency etc.$p74e$, $p74n$Name: Shivank Saroj, Neelam Area-SST Designation$p74n$, $p74d$EE (Res)$p74d$, $p74k$135328$p74k$, $p74m$7710092461$p74m$, $p74r$Name: Shivank Saroj, Neelam Area-SST Designation: EE (Reservoir) CPF No.: 135328 Mobile No.: 7710092461$p74r$, $p74y$SM$p74y$);
INSERT INTO pack_proj VALUES ($p75f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p75f$, $p75w$NH$p75w$, TIMESTAMPTZ $p75t$2026-01-12T09:55:30+00$p75t$, $p75c$105442$p75c$, 7, $p75ti$Stimulation/WSO technique employing Nanotechnology- Nano Silica Gel (combined with biochemical) in Karstified Bassein limestone reservoir , Neelam field$p75ti$, $p75b$/ Reasons for sponsoring / Challenges Most of wells in Neelam fields are flowing with high water cut (>95%). In mature field, water handling becomes an operational challenge and therefore suitable techniques for reducing water cut needs to be employed for better techno-economic production$p75b$, $p75s$and expected deliverables Collaborative R&D project seeking expertise from IIT Bombay/IIT-ISM Dhanbad for durable WSO job- Micro Silica to control high WC in karstified reservoir ( Bassein Pay) , Methodology of treatment , Resource/infrastructure, chemicals, treatment time and treatment methodology.$p75s$, $p75e$Enhanced Oil production, Reduction in water cut through wettability reversal , Reservoir Management in Mature field to enhance recovery and field life$p75e$, $p75n$Name: Shivank Saroj-Neelam Area -SST Designation$p75n$, $p75d$EE (Res)$p75d$, $p75k$135328$p75k$, $p75m$7710092461$p75m$, $p75r$Name: Shivank Saroj-Neelam Area -SST Designation: EE (Reservoir) CPF No.: 135328 Mobile No.: 7710092461$p75r$, $p75y$D1-01$p75y$);
INSERT INTO pack_proj VALUES ($p76f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p76f$, $p76w$NH$p76w$, TIMESTAMPTZ $p76t$2026-01-12T09:55:30+00$p76t$, $p76c$105442$p76c$, 8, $p76ti$Identification of Chemical treatment for extended Drain-hole cleaning in horizontal wells of Neelam & B-173A fields$p76ti$, $p76b$/ Reasons for sponsoring / Challenges Most of wells in Neelam and NW & B-173A fields are completed as horizontal drain holes. With time, the drain hole undergoes formation damage, positive skin and leading to reduced influx due to productivity impairment$p76b$, $p76s$and expected deliverables Effective method of CTU-conveyed drain hole cleaning with suitable chemical circulation to clear accumulated debris/ drain hole choking / positive Skin , there by address well bore impairment/productivity issues Requirement of infrastructure, chemicals, treatment time, treatment methodology & frequency etc shall be covered$p76s$, $p76e$Oil & Gas production enhancement through increased well bore connectivity and formation . Recovery enhancement & field life.$p76e$, $p76n$Name: Shivank Saroj-Neelam Area -SST Designation$p76n$, $p76d$EE (Res)$p76d$, $p76k$135328$p76k$, $p76m$7710092461$p76m$, $p76r$Name: Shivank Saroj-Neelam Area -SST Designation: EE (Reservoir) CPF No.: 135328 Mobile No.: 7710092461$p76r$, NULL);
INSERT INTO pack_proj VALUES ($p77f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p77f$, $p77w$NH$p77w$, TIMESTAMPTZ $p77t$2026-01-12T09:55:30+00$p77t$, $p77c$105442$p77c$, 9, $p77ti$Compressor Surge Mitigation and Gas Lift Impact Assessment in Neelam Process Platform$p77ti$, $p77b$/ Reasons for sponsoring / Challenges A/B/C PGCs at NLP complex are experiencing frequent surge issues while operating near the surge limit at maximum speed. M/s Siemens studied gas composition and operating conditions, confirming that current discharge pressure causes instability. Based on this, Siemens recommended reducing discharge pressure from 83 Kg/cm² to 75 Kg/cm² to improve compressor stability. However, Lower header pressure will impact existing GLV designs, new GLV designs, reservoir deliverability and liquid/ oil production.$p77b$, $p77s$& expected deliverables To study surge behavior in PGCs under varying discharge pressures, identify and recommend the optimum range for compressor stability while ensuring minimal adverse impact on gas lift designs and/ or oil production. To study and work out impact of reduced gas lift headers pressure at unmanned platforms by ~8 Kg/cm2 on currently installed gas lift systems and their performance/ production. Impact on future gas lift system designs and on reservoir deliverability.$p77s$, $p77e$The project will enhance compressor reliability by mitigating surge issues, optimize discharge pressure through iterative trials, and evaluate the impact of reduced gas injection pressure on gas lift operability and oil production to recommend balanced operating conditions.$p77e$, $p77n$Name: Amrit Sarkar Designation$p77n$, $p77d$EE (P)$p77d$, $p77k$134179$p77k$, $p77m$7993358994$p77m$, $p77r$Name: Amrit Sarkar Designation: EE (Production) CPF No.: 134179 Mobile No.: 7993358994$p77r$, $p77y$D4-01$p77y$);
INSERT INTO pack_proj VALUES ($p78f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p78f$, $p78w$NH$p78w$, TIMESTAMPTZ $p78t$2026-01-12T09:55:30+00$p78t$, $p78c$105442$p78c$, 10, $p78ti$Stimulation design for the tight Heera Pay reservoirs in North and Mid Heera wells$p78ti$, $p78b$/ Reasons for sponsoring / Challenges Low permeability causes rapid production declines and failure to restore initial liquid rates post stimulation job$p78b$, $p78s$& expected deliverables To analyze the sustained production of Heera Pay wells in North and Mid Heera, addressing rapid declines due to low permeability and failure to restore initial liquid rates post-stimulation. To design a suitable stimulation program for the tight Heera Pay reservoirs in North and Mid Heera wells to improve oil production.$p78s$, $p78e$The stimulation program for tight Heera Pay reservoirs in North and Mid Heera wells will restore initial liquid rates and will be used for Heera pay wells.$p78e$, $p78n$Name: Aruna Kumar Sahu Designation$p78n$, $p78d$DGM (Res)$p78d$, $p78k$91996$p78k$, $p78m$9445005203$p78m$, $p78r$Name: Aruna Kumar Sahu Designation: DGM (Res) CPF No: 91996 Mobile No: 944500-5203$p78r$, $p78y$D2-15$p78y$);
INSERT INTO pack_proj VALUES ($p79f$NH__AWP 2026-27 NH Asset AWP 2026-2027.pptx$p79f$, $p79w$NH$p79w$, TIMESTAMPTZ $p79t$2026-01-12T09:55:30+00$p79t$, $p79c$105442$p79c$, 11, $p79ti$Design a brine/completion fluid or scouring methodology (loss control) for mature field workover jobs, followed by tailored stimulation and activation techniques to restore production$p79ti$, $p79b$/ Reasons for sponsoring / Challenges In the mature Heera field, North and Mid Heera wells experience fluid losses during workover jobs, leading to high water cut post-completion and production below pre-workover levels.$p79b$, $p79s$& expected deliverables Develop and implement a brine/completion fluid or scouring methodology for loss control during workover jobs in the mature Heera field's North and Mid wells to minimize fluid losses, prevent formation damage, and reduce post-completion water cut. Integrate tailored stimulation and activation techniques to restore production to or above pre-workover levels.$p79s$, $p79e$Implementing a brine/completion fluid or scouring methodology (loss control) during workover jobs in the mature Heera field minimizes fluid losses, preventing formation damage and reducing post-completion water cut. This, combined with tailored stimulation and activation techniques, restores production to or above pre-workover levels$p79e$, $p79n$Name: Aruna Kumar Sahu Designation$p79n$, $p79d$DGM (Res)$p79d$, $p79k$91996$p79k$, $p79m$9445005203$p79m$, $p79r$Name: Aruna Kumar Sahu Designation: DGM (Res) CPF No: 91996 Mobile No: 944500-5203$p79r$, $p79y$D1-01$p79y$);
INSERT INTO pack_proj VALUES ($p80f$Pipeline Group_IPEOT AWP 2026-27.pptx$p80f$, $p80w$PIP$p80w$, TIMESTAMPTZ $p80t$2026-01-09T11:43:26+00$p80t$, $p80c$95811$p80c$, 2, $p80ti$Sectoral Study of Subsea Pipeline Leakages in Western Offshore: Trends, Risks and Mitigation Framework$p80ti$, $p80b$/ Reasons for sponsoring / Challenges Carry out an in-depth sector-wise assessment of subsea pipeline leakages in Western Offshore fields to identify trends, root causes, and sector-specific operational issues.$p80b$, $p80s$& expected deliverables Analyse primary causes of pipeline leaks such as internal corrosion, operational abnormalities. Identify field/sector-specific risk parameter like water depth, temperature, pressure, bathymetry, reservoir change etc and support corrosion mapping of critical sectors. Compare sector-wise risk profiles to identify factors contributing to higher or lower leakage occurrences. Assess the influence of sector-specific operational practices, maintenance strategies, and environmental exposure conditions. Develop a semi-quantitative internal corrosion prediction and risk ranking model based on corrosion parameters Sector-wise recommendations based on risk severity, operational constraints, and cost-effectiveness etc. Propose best practices for leak prevention, detection, and prioritizing cost-effective measures.$p80s$, $p80e$Evaluate the effectiveness of current mitigation technologies and practices to reduce the pipeline leakages$p80e$, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO pack_proj VALUES ($p81f$Pipeline Group_IPEOT AWP 2026-27.pptx$p81f$, $p81w$PIP$p81w$, TIMESTAMPTZ $p81t$2026-01-09T11:43:26+00$p81t$, $p81c$95811$p81c$, 3, $p81ti$Surge (Transient) Analysis of Trunk Oil Pipelines – MUT, HUT & BUT$p81ti$, $p81b$/ Reasons for sponsoring / Challenges Evaluate the hydraulic safety of critical trunk oil pipelines under transient operating conditions in compliance with OISD Audit observations.$p81b$, $p81s$and expected deliverables Development of transient hydraulic models for MUT, HUT, and BUT pipelines Simulation of credible surge scenarios as per OISD Standard Assessment of surge pressures against MAOP and design limits; identification of overpressure-prone locations.$p81s$, $p81e$Surge analysis reports with recommended operational and system-based surge mitigation measures.$p81e$, NULL, NULL, NULL, NULL, NULL, $p81y$D5-02$p81y$);
INSERT INTO pack_proj VALUES ($p82f$Pipeline Group_IPEOT AWP 2026-27.pptx$p82f$, $p82w$PIP$p82w$, TIMESTAMPTZ $p82t$2026-01-09T11:43:26+00$p82t$, $p82c$95811$p82c$, 4, $p82ti$Wax Deposition Behaviour in FBE-Coated Pipelines$p82ti$, $p82b$/ Reasons for sponsoring / Challenges Evaluate the influence of internal Fusion Bond Epoxy (FBE) coating on wax deposition and pigging performance in oil pipelines.$p82b$, $p82s$and expected deliverables Comparative assessment of wax adhesion, deposition rate, and removal efficiency in FBE-coated and uncoated pipelines Suitable pigging strategy for FBE coated pipelines Tendency of formation of biofilms Evaluation of coating impact on pigging effectiveness Analysis of long-term operational implications for wax management$p82s$, $p82e$Optimized pigging philosophy and wax management guidelines for FBE-coated oil pipelines to support lifecycle flow assurance and cost optimization.$p82e$, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO pack_proj VALUES ($p83f$Pipeline Group_IPEOT AWP 2026-27.pptx$p83f$, $p83w$PIP$p83w$, TIMESTAMPTZ $p83t$2026-01-09T11:43:26+00$p83t$, $p83c$95811$p83c$, 5, $p83ti$To develop and standardize in-house gel pigging formulations for cleaning pipelines of Western Offshore$p83ti$, $p83b$/ Reasons for sponsoring / Challenges Many pipelines are not being pigged due to design and operational constraints, leading to deposits and integrity risks; gel pigging offers a proven cleaning solution, necessitating development of standardized in-house gel formulations for varied operating condition$p83b$, $p83s$and expected deliverables Develop soft, medium, and hard inhouse gel formulations for removal of water, wax, and solids Ensure compatibility with pipeline materials, coatings, and operating conditions Define application methodology for offshore deployment$p83s$, $p83e$Standardized in-house gel pigging formulations with validated technical datasheets, application guidelines, and pilot deployment recommendations for pipelines of Western Offshore.$p83e$, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO pack_proj VALUES ($p84f$Rajahmundry_IPEOT AWP 2026 27.pptx$p84f$, $p84w$RJ$p84w$, TIMESTAMPTZ $p84t$2025-12-13T07:47:39+00$p84t$, $p84c$83122$p84c$, 2, $p84ti$Comprehensive Feasibility and techno economic assessment for a Coalescer Separator Before the Gas Injection Header at Kesanapalli GGS.$p84ti$, $p84b$/ Reasons for sponsoring / Challenges Frequent carryover of condensate in Gas Injection line from Compressor outlet to Well Clusters resulting in choking of ETCC/DMV. Leakages due to corrosion in GI pipeline$p84b$, $p84s$& expected deliverables Assess existing process conditions and evaluate the technical feasibility of installing a coalescer separator for handling ~ 2 LSCMD of gas . Perform detailed engineering inputs including equipment sizing, design parameters, and required updates to PFDs/P&IDs. Prepare preliminary CAPEX and OPEX cost estimates for the proposed installation. Evaluate alternative solutions used in other assets/ (e.g., demister, filter-separator, cyclonic separator) for comparison. Provide a final techno-economic recommendation based on performance, cost, and operational impact$p84s$, $p84e$Higher condensate recovery, Improved integrity of pipeline, Less downtime of wells.$p84e$, $p84n$Vangaru Sreenu$p84n$, $p84d$GM (P)$p84d$, $p84k$95885$p84k$, $p84m$9969221792$p84m$, $p84r$Mr. Vangaru Sreenu, GM (P) ID: 95885, 9969221792$p84r$, NULL);
INSERT INTO pack_proj VALUES ($p85f$Rajahmundry_IPEOT AWP 2026 27.pptx$p85f$, $p85w$RJ$p85w$, TIMESTAMPTZ $p85t$2025-12-13T07:47:39+00$p85t$, $p85c$83122$p85c$, 3, $p85ti$Adequacy check and redesigning of liquid handling system at Mandapeta GCS$p85ti$, $p85b$/ Reasons for sponsoring / Challenges In Intermediate blowdown vessel (IBD), Liquid is separated into condensate and water and Condensate goes to liquid separator, water to produced water collection vessel (PWCV). Subsequently, condensate from liquid separator and water from PWCV going to tank area in 2” lines and combined into 4” header and then entering into storage tanks. In view of envisaged peak liquid production of 200m3/d, liquid handling system at Mandapeta GCS require optimization and necessary augmentation.$p85b$, $p85s$and expected deliverables Assess the liquid handling capacity and separation efficiency of IBD with respect to handling liquid from both HP separator/ 6atm separator and LP production separator. Evaluate pressure and temperature profile across the system. Whether current flow pattern mentioned in point A of Background/ Reasons for sponsoring / Challenges is advisable or Separate tanks to be used for condensate and water lines Study if the liquid from HP and LP production separators can be combinedly sent to IBD or the HP and LP systems are to be separated and taken to tanks separately. Suggest suitable model for optimization & augmentation.$p85s$, $p85e$1.Improved understanding of liquid behaviour from both HP and LP streams and its combined flow impact on IBD and liquid separator 2.Optimised 2 phase separation and reduced vapor losses in storage tanks.$p85e$, $p85n$BSS SIVA KUMAR$p85n$, $p85d$DGM (P)$p85d$, $p85k$105445$p85k$, $p85m$6900174753$p85m$, $p85r$Mr. BSS SIVA KUMAR, DGM(P), CPF No. 105445, Mobile No. 6900174753$p85r$, NULL);
INSERT INTO pack_proj VALUES ($p86f$Rajahmundry_IPEOT AWP 2026 27.pptx$p86f$, $p86w$RJ$p86w$, TIMESTAMPTZ $p86t$2025-12-13T07:47:39+00$p86t$, $p86c$83122$p86c$, 4, $p86ti$Nodal analysis of well fluid network – Mandapeta GCS$p86ti$, $p86b$/ Reasons for sponsoring / Challenges Mandapeta GCS has currently 48 flowing wells connected to GCS via 27 flowlines. Due to varying FTHPs and flowrates wells are suspected to be flowing below their full potential.$p86b$, $p86s$and expected deliverables Development of flowline network model. Identifying bottlenecks and suggest suitable modifications. Action plan for flow optimization.$p86s$, $p86e$Longer flowline health and optimal flowrates from wells. Reduced liquid loading in the wells.$p86e$, $p86n$MICHAEL PEGU$p86n$, $p86d$SE (P)$p86d$, $p86k$123296$p86k$, $p86m$9435744113$p86m$, $p86r$Mr. MICHAEL PEGU, SE(P), CPF No. 123296, Mobile No. 9435744113$p86r$, NULL);
INSERT INTO pack_proj VALUES ($p87f$Rajahmundry_IPEOT AWP 2026 27.pptx$p87f$, $p87w$RJ$p87w$, TIMESTAMPTZ $p87t$2025-12-13T07:47:39+00$p87t$, $p87c$83122$p87c$, 5, $p87ti$Gas Lift Optimization Study for Malleswaram Field$p87ti$, $p87b$/ Reasons for sponsoring / Challenges Malleswaram field completed with gas lift in 15 wells. Requires optimization of gas lift network for enhancing production.$p87b$, $p87s$and expected deliverables Development of Gas lift model for carrying out well wise optimization. Depth of injection valves considering field performance. Well wise gas injection quantity Recommendation for minimising liquid fall back.$p87s$, $p87e$Enhancement of production from the Malleswaram Field$p87e$, $p87n$SVR Sivakumar$p87n$, $p87d$GM (P)$p87d$, $p87k$81128$p87k$, $p87m$8332997328$p87m$, $p87r$SVR Sivakumar, GM (P), CPF No 81128, Mobile No. 8332997328$p87r$, $p87y$D4-01$p87y$);
INSERT INTO pack_proj VALUES ($p88f$Rajahmundry_IPEOT AWP 2026 27.pptx$p88f$, $p88w$RJ$p88w$, TIMESTAMPTZ $p88t$2025-12-13T07:47:39+00$p88t$, $p88c$83122$p88c$, 6, $p88ti$Characterization of Malleswaram Crude and Flow Assurance$p88ti$, $p88b$/ Reasons for sponsoring / Challenges Chocking observed in tubing’s, requiring frequent scrapping to be carried out to remove Wax. WAT assessment to plan for lowering chemical injection mandrels as part of wax prevention strategy.$p88b$, $p88s$and expected deliverables Crude characterization Identification of Wax appearance temperature (WAT). Identification of Wax Dissolution Temperature (WDT) Suitable formulation for chemical dozing$p88s$, $p88e$Production sustenance from Malleswaram Wells Minimizing scrapping jobs.$p88e$, $p88n$SVR Sivakumar$p88n$, $p88d$GM (P)$p88d$, $p88k$81128$p88k$, $p88m$8332997328$p88m$, $p88r$SVR Sivakumar, GM (P), CPF No 81128, Mobile No. 8332997328$p88r$, $p88y$D2-09$p88y$);
INSERT INTO pack_proj VALUES ($p89f$Rajahmundry_IPEOT AWP 2026 27.pptx$p89f$, $p89w$RJ$p89w$, TIMESTAMPTZ $p89t$2025-12-13T07:47:39+00$p89t$, $p89c$83122$p89c$, 7, $p89ti$Study for Improving the Efficiency of Water-Cooled Heat Exchangers & Cooling Water Circuit – Tatipaka Refinery$p89ti$, $p89b$/ Reasons for sponsoring / Challenges Frequent hardness build-up, scaling, biofouling, inadequate cooling-water flow, and uneven hydraulic distribution are reducing heat-exchanger efficiency, increasing maintenance/cleaning frequency, causing tube failures, flaring, downtime, and costly dependence on tanker water.$p89b$, $p89s$& expected deliverables Assessment of existing cooling water system adequacy and evaluation of flow enhancement, including feasibility of installing a VFD on a new enhanced LP cooling water pump. Hydraulic analysis of the cooling water network, covering flow distribution, pressure drops, and tube-side velocities across all heat exchangers. Identification of hydraulic bottlenecks, including the HSD product cooler, where inadequate cooling results in HSD outlet temperature approaching its flash point. Evaluation of scaling control and mitigation strategies, including the feasibility of introducing new chemical treatments such as polymeric dispersants. Feasibility study for modification of the existing cooling tower, including advanced options such as a closed-loop DM-water cooling system, if required. Preparation and submission of hydraulic model, flow/velocity matrix, techno-economic analysis, and final recommendations for implementation.$p89s$, $p89e$Improved cooling efficiency, higher and uniform flow, reduced scaling/fouling, lower downtime, stable heat-exchanger performance, significant water/chemical/OPEX savings, and elimination of tanker-water dependence through a cleaner, reliable DM-water loop.$p89e$, $p89n$Ch Ramakrishna Rao$p89n$, $p89d$GM (P)$p89d$, $p89k$95801$p89k$, $p89m$9969221806$p89m$, $p89r$Mr. Ch Ramakrishna Rao, GM (P) ID: 95801, 9969221806$p89r$, NULL);
INSERT INTO pack_proj VALUES ($p90f$Rajahmundry_IPEOT AWP 2026 27.pptx$p90f$, $p90w$RJ$p90w$, TIMESTAMPTZ $p90t$2025-12-13T07:47:39+00$p90t$, $p90c$83122$p90c$, 8, $p90ti$Study of Vapour Losses & Vapour Recovery Options – Tatipaka Refinery$p90ti$, $p90b$/ Reasons for sponsoring / Challenges Tatipaka Refinery handles highly volatile petroleum products in fixed-roof and floating-roof tanks and at loading gantries, resulting in breathing, standing, rim-seal, and operational vapour losses that cause hydrocarbon loss, VOC emissions, fire risk, and non-compliance with MoEF&CC (2008/2012) and OISD-224 requirements.$p90b$, $p90s$& expected deliverables Comprehensive tank-wise vapour loss quantification, including standing and working losses. Field inspection of tank vents, seals, and roof condition, Assessment of the impact of product cooler inefficiencies, wherein elevated product temperatures entering storage tanks may lead to increased vapour generation and vapour losses. VOC measurements and regulatory compliance assessment with applicable environmental norms. Evaluation of viable vapour loss mitigation solutions, considering the existing roof integrity and operating constraints, including: VRU technologies such as carbon adsorption and condensation,PV valve optimisation and nitrogen blanketing, Conversion of fixed roof tanks to internal floating roof tanks, as earlier proposed by M/s CTS Global, subject to technical feasibility. Preparation and submission of vapour loss calculations, financial loss/gain estimates, and techno-economic comparison of shortlisted options.$p90s$, $p90e$Regulatory compliance, reduced hydrocarbon evaporation losses direct revenue savings, lowered VOC emissions with improved fire safety and environmental performance, and identification of the optimum Vapour-recovery solution$p90e$, $p90n$Ch Ramakrishna Rao$p90n$, $p90d$GM (P)$p90d$, $p90k$95801$p90k$, $p90m$9969221806$p90m$, $p90r$Mr. Ch Ramakrishna Rao, GM (P) ID: 95801, 9969221806$p90r$, NULL);
INSERT INTO pack_proj VALUES ($p91f$Rajahmundry_IPEOT AWP 2026 27.pptx$p91f$, $p91w$RJ$p91w$, TIMESTAMPTZ $p91t$2025-12-13T07:47:39+00$p91t$, $p91c$83122$p91c$, 9, $p91ti$Feasibility study for Booster compressor installation at TPK GCS to reduce backpressure on gas wells.$p91ti$, $p91b$/ Reasons for sponsoring / Challenges Tatipaka GCS processes gas from depleted Tatipaka and Parsalapudi fields, where falling bottom-hole pressures and declining well deliverability are causing many wells to shift from continuous to intermittent flow. The current production header pressure (4–5 kg/cm²), limited by the minimum suction requirement of the existing compressor package (≈4.3 kg/cm²), imposes high backpressure on already weak wells. To sustain production and improve flow from low-pressure wells, the refinery is exploring ways to reduce the header pressure to 0–1 kg/cm².$p91b$, $p91s$& expected deliverables Develop a full simulation model of the Tatipaka GCS flowline and process network. Assess technical feasibility of installing a booster compressor upstream of the existing compressor package to reduce header pressure from 5 kg/cm² to 1 kg/cm². Evaluate economic viability of the proposed booster compressor installation. Analyze well productivity and flow assurance impacts,$p91s$, $p91e$Reduced downtime of the intermittent wells. Reduced backpressure on the entire upstream system.$p91e$, $p91n$Ch Ramakrishna Rao$p91n$, $p91d$GM (P)$p91d$, $p91k$95801$p91k$, $p91m$9969221806$p91m$, $p91r$Mr. Ch Ramakrishna Rao, GM (P) ID: 95801, 9969221806$p91r$, NULL);
INSERT INTO pack_proj VALUES ($p92f$Rajahmundry_IPEOT AWP 2026 27.pptx$p92f$, $p92w$RJ$p92w$, TIMESTAMPTZ $p92t$2025-12-13T07:47:39+00$p92t$, $p92c$83122$p92c$, 10, $p92ti$Feasibility Study of Linear Electrical Submersible Pump (LESP) deployment for Low-Flow rate Wells in Malleswaram, Rajahmundry Asset$p92ti$, $p92b$/ Reasons for sponsoring / Challenges Malleswaram wells are depleting, with rising liquid loading and low reservoir pressure. Existing gas-lift lands too shallow (~2600 m vs. ~3500 m perforation top), leaving ~1000 m un-lifted and causing poor lift efficiency and high compressor dependence. The field needs an automated, energy-efficient, high-drawdown lift system (e.g., LESP) suitable for HPHT, deviated wells.$p92b$, $p92s$& expected deliverables Evaluation of LESP technology to establish operational feasibility, technical compatibility, and applicability for three identified low-flow wells by SST-Rajahmundry Asset. Prepare a Feasibility Report which will include well-specific performance expectations, installation requirements, surface and subsurface integration needs, material compatibility with Malleswaram crude and reservoir conditions, and anticipated production gains. It will also outline practical, field-ready solutions and provide the technical justification, design envelopes, and procurement specifications required to proceed with LESP acquisition for the Malleswaram field.$p92s$, $p92e$Deeper drawdown by placing pump intake near perforations, recovering liquid presently trapped below GLV depth. 10–20% incremental oil gain and improved recovery factor from marginal / tail-end Malleswaram wells. Reduced dependence on gas compressors and freed-up gas for other GL wells, improving overall field utilization.$p92e$, $p92n$Sanjeev Prasad Mazoomdar$p92n$, $p92d$GM (P)$p92d$, $p92k$81794$p92k$, $p92m$9427504732$p92m$, $p92r$Sanjeev Prasad Mazoomdar, GM(P)-I/c Artificial Lift Group, CPF: 81794, Mobile No: 9427504732$p92r$, $p92y$D4-04$p92y$);
INSERT INTO pack_proj VALUES ($p93f$Rajahmundry_IPEOT AWP 2026 27.pptx$p93f$, $p93w$RJ$p93w$, TIMESTAMPTZ $p93t$2025-12-13T07:47:39+00$p93t$, $p93c$83122$p93c$, 11, $p93ti$Corrosion Studies and dose optimization of CI / Bactericide n oil/gas/effluent pipelines of Rajahmundry Asset$p93ti$, $p93b$/ Reasons for sponsoring / Challenges Currently, OGCI/ Bactericide is being dosed in oil/ gas/ effluent pipelines of Rajahmundry Asset. OGCI & Bactericide, batch dosing is being carried out once every 3 days & once in week respectively.$p93b$, $p93s$& expected deliverables Dose optimization of OGCI/Bactericide. Frequency of dosing of OGCI & Bactericide to minimize corrosion rate less than 1MPY.$p93s$, $p93e$Increase integrity of pipelines. Decrease the leakage of pipelines due to pitting corrosion.$p93e$, $p93n$Pundla Sreenivasulu$p93n$, $p93d$GM (Chemistry)$p93d$, $p93k$46737$p93k$, $p93m$9490168836$p93m$, $p93r$Pundla Sreenivasulu, GM (Chemistry), CPF No. 46737, Mobile No.: 9490168836$p93r$, $p93y$CA$p93y$);
INSERT INTO pack_proj VALUES ($p94f$Rajahmundry_IPEOT AWP 2026 27.pptx$p94f$, $p94w$RJ$p94w$, TIMESTAMPTZ $p94t$2025-12-13T07:47:39+00$p94t$, $p94c$83122$p94c$, 12, $p94ti$Suitable pre-treatment facilities for Nagayalanka Gas$p94ti$, $p94b$/ Reasons for sponsoring / Challenges Nagayalanka gas is rich with methane content of ~55%. Need for removal of C2-C5 components to make the gas meet CNG specification (Methane>~90%).$p94b$, $p94s$and expected deliverables Identify suitable Pre-treatment / gas stripping facilities for handling ~ 50,000 scmd of gas required to make Methane content more than 90% before diverting gas to Compressor + GDU +DPD Simulation studies and techno –economic analysis required pre-stripping facilities$p94s$, $p94e$Making gas CNG compliant suitable for injection into gas grid.$p94e$, $p94n$Yashwant Jagan$p94n$, $p94d$SE (P)$p94d$, NULL, $p94m$7995002825$p94m$, $p94r$Yashwant Jagan SE (P) Mob: 7995002825$p94r$, NULL);
INSERT INTO pack_proj VALUES ($p95f$Tripura_IPEOT AWP 2026-27.pptx$p95f$, $p95w$AG$p95w$, TIMESTAMPTZ $p95t$2025-12-16T11:37:00+00$p95t$, $p95c$106109$p95c$, 2, $p95ti$Modular ETP with zero Liquid discharge for GCS$p95ti$, $p95b$/ Reasons for sponsoring / Challenges Effluent from Gojalia and other similar GCSs, which lack Effluent Treatment Plant (ETP ) & Effluent Disposal (ED) wells, is transported to a GCS equipped with an Effluent Treatment Plant (ETP) and ED wells. Alternative ETP solutions may be explored where effluent can be treated economically, with minimal transportation requirements and efficient handling of residues—such as through thermal evaporators or other comparable technologies having zero liquid discharge.$p95b$, $p95s$& expected deliverables ETP with zero Liquid discharge. Modular ETP of 50 M3/100 M3 which can be relocated.$p95s$, $p95e$Cost of effluent transport , disposal can be saved.$p95e$, $p95n$Sandhyarani Sahoo$p95n$, $p95d$CE (P)$p95d$, $p95k$106003$p95k$, $p95m$9969221447$p95m$, $p95r$Sandhyarani Sahoo, CE (P), CPF: 106003, Mob: 9969221447$p95r$, NULL);
INSERT INTO pack_proj VALUES ($p96f$Tripura_IPEOT AWP 2026-27.pptx$p96f$, $p96w$AG$p96w$, TIMESTAMPTZ $p96t$2025-12-16T11:37:00+00$p96t$, $p96c$106109$p96c$, 3, $p96ti$Study of ED wells for all fields for optimization of effluent water disposal treated at all GCS of Tripura Asset$p96ti$, $p96b$/ Reasons for sponsoring / Challenges Effluent disposal in higher capacity GCS like ADB, Konaban & Sonamura GCS has become a challenge as fewer ED wells exists with minimal injectivity at each of these GCS.$p96b$, $p96s$& expected deliverables Optimisation of number of ED wells required along with Pumping methodology is also to be studied$p96s$, $p96e$Systematic disposal of effluent water with good injectivity wells and new pumping / disposal methods$p96e$, $p96n$Sandhyarani Sahoo$p96n$, $p96d$CE (P)$p96d$, $p96k$106003$p96k$, $p96m$9969221447$p96m$, $p96r$Sandhyarani Sahoo, CE (P), CPF: 106003, Mob: 9969221447$p96r$, NULL);
INSERT INTO pack_proj VALUES ($p97f$Tripura_IPEOT AWP 2026-27.pptx$p97f$, $p97w$AG$p97w$, TIMESTAMPTZ $p97t$2025-12-16T11:37:00+00$p97t$, $p97c$106109$p97c$, 4, $p97ti$Installation of Leak Detection System (LDS) in 02 nos. more than 50 km lines and 01 no. PNGRB monitored trunk lines of Tripura Asset$p97ti$, $p97b$/ Reasons for sponsoring / Challenges LDS is required for all 50 Km above length pipeline in accordance to OISD guidelines. Hence this is mandatory compliance.$p97b$, $p97s$and expected deliverables Installation of Leak Detection System (LDS) on the following lines: 20” ADB GCS- Palatana GMS – 53 Km 10” Gojalia GCS- Palatana GMS – 58 Km 8” Tichna EPS – Monarchak GMS – 8.5 Km$p97s$, $p97e$Compliance with OISD std.$p97e$, $p97n$Sandhyarani Sahoo$p97n$, $p97d$CE (P)$p97d$, $p97k$106003$p97k$, $p97m$9969221447$p97m$, $p97r$Sandhyarani Sahoo, CE (P), CPF: 106003, Mob: 9969221447$p97r$, NULL);
INSERT INTO pack_proj VALUES ($p98f$URAN_PROJECTS TO IPEOT 26-27.pptx$p98f$, $p98w$UR$p98w$, TIMESTAMPTZ $p98t$2026-01-07T12:17:09+00$p98t$, $p98c$70328$p98c$, 2, $p98ti$Feasibility study of Enhancing LPG extraction in LPG1/II Units$p98ti$, $p98b$/ Reasons for sponsoring / Challenges Currently LPG I/II Units at ONGC Uran are operating on only Propane refrigeration with separators resulting in incomplete Extraction of LPG/LAN components and not fully separable from lean gas. A new scheme may be devised for maximizing LPG/LAN Extraction with choice of an expander compressor (EK1502A/B & EK-1501A/B, SB in EPRU), along with other suitable options$p98b$, $p98s$and expected deliverables Simulation study and suggestion of suitable options for maximizing LPG Extraction in LPG I/II Units at ONGC Uran$p98s$, $p98e$Enhanced Extraction of LPG/LAN.$p98e$, $p98n$Rajsekhar Komarraju$p98n$, NULL, $p98k$70328$p98k$, $p98m$9136205799$p98m$, $p98r$Rajsekhar Komarraju, CPF No.70328, Mobile No. 9136205799$p98r$, NULL);
INSERT INTO pack_proj VALUES ($p99f$URAN_PROJECTS TO IPEOT 26-27.pptx$p99f$, $p99w$UR$p99w$, TIMESTAMPTZ $p99t$2026-01-07T12:17:09+00$p99t$, $p99c$70328$p99c$, 3, $p99ti$Corrosion study of 36” Uran TT-JD, 30” SSV to JNPA crude oil line and 20” Uran Trombay Gas line$p99ti$, $p99b$/ Reasons for sponsoring / Challenges Last corrosion audit was done on February 2018. To access the vulnerability of pipelines towards corrosion and adequacy of existing corrosion monitoring & mitigation practise and further recommendation for preventive/remedial measurement for corrosion control.$p99b$, $p99s$and expected deliverables Assessment of water/moisture content and its impact on corrosion. Identify various factors responsible for corrosion of the lines.Check the adequacy of the existing monitoring & mitigation schemes Recommendation suitable preventive and remedial measures to strengthen the corrosion mitigation measurements$p99s$, $p99e$Better protection of pipelines from corrosion$p99e$, $p99n$Rajsekhar Komarraju$p99n$, NULL, $p99k$70328$p99k$, $p99m$9136205799$p99m$, $p99r$Rajsekhar Komarraju, CPF No.70328, Mobile No. 9136205799$p99r$, $p99y$CA$p99y$);

INSERT INTO core.user_account (
  cpf_no, full_name, designation, mobile_no, org_unit_name, work_centre_id, home_institute_id
)
SELECT DISTINCT ON (p.officer_cpf)
  p.officer_cpf, p.officer_name,
  trim(regexp_replace(p.officer_desig, '([A-Za-z.])\(', '\1 (', 'g')),
  p.officer_mobile, w.work_centre_name, w.work_centre_id, i.institute_id
FROM pack_proj p
JOIN master.work_centre w ON w.work_centre_code = p.wc_code
CROSS JOIN core.institute i
WHERE i.institute_code = 'IPEOT'
  AND p.officer_cpf IS NOT NULL
  AND p.officer_name IS NOT NULL
ORDER BY p.officer_cpf, p.slide_no
ON CONFLICT (cpf_no) DO NOTHING;

INSERT INTO core.user_institute_membership (user_id, institute_id, is_default, status)
SELECT u.user_id, i.institute_id, true, 'ACTIVE'
FROM core.user_account u
JOIN core.institute i ON i.institute_code = 'IPEOT'
WHERE u.cpf_no IN (SELECT officer_cpf FROM pack_proj WHERE officer_cpf IS NOT NULL)
ON CONFLICT (user_id, institute_id) DO NOTHING;

INSERT INTO pragati.awp_cycle_work_centre (institute_id, cycle_id, work_centre_id, coordinator_user_id)
SELECT DISTINCT i.institute_id, c.cycle_id, w.work_centre_id, u.user_id
FROM pack_proj p
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN pragati.awp_cycle c ON c.institute_id = i.institute_id AND c.cycle_code = 'AWP-2026-27'
JOIN master.work_centre w ON w.work_centre_code = p.wc_code
JOIN core.user_account u ON u.cpf_no = p.pack_cpf
WHERE NOT EXISTS (
  SELECT 1 FROM pragati.awp_cycle_work_centre x
  WHERE x.cycle_id = c.cycle_id AND x.work_centre_id = w.work_centre_id
);

DO $packs$
DECLARE
  rec record;
  v_iid bigint;
  v_cycle bigint;
  v_wc bigint;
  v_user bigint;
  v_role bigint;
  v_cat bigint;
  v_sub bigint;
  v_prop bigint;
  v_ver bigint;
  v_matches int;
  v_no text;
  v_new int := 0;
  v_linked int := 0;
BEGIN
  SELECT institute_id INTO v_iid FROM core.institute WHERE institute_code = 'IPEOT';
  SELECT cycle_id INTO v_cycle FROM pragati.awp_cycle WHERE institute_id = v_iid AND cycle_code = 'AWP-2026-27';
  SELECT role_id INTO v_role FROM core.role WHERE role_code = 'WC_COORDINATOR' AND (institute_id IS NULL OR institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'));
  SELECT category_id INTO v_cat FROM master.project_category WHERE category_code = 'SCHEDULED' AND institute_id = v_iid;

  FOR rec IN SELECT * FROM pack_proj ORDER BY wc_code, slide_no LOOP
    SELECT work_centre_id INTO v_wc FROM master.work_centre WHERE work_centre_code = rec.wc_code;
    SELECT user_id INTO v_user FROM core.user_account WHERE cpf_no = rec.pack_cpf;
    SELECT submission_id INTO v_sub FROM pragati.awp_submission
    WHERE cycle_id = v_cycle AND work_centre_id = v_wc;

    IF v_sub IS NOT NULL AND EXISTS (
      SELECT 1 FROM pragati.submission_import_row r
      WHERE r.submission_id = v_sub
        AND r.slide_no = rec.slide_no
        AND r.parsed_fields->>'source_file' = rec.source_file
    ) THEN
      CONTINUE;
    END IF;

    IF v_sub IS NULL THEN
      INSERT INTO pragati.awp_submission (
        institute_id, cycle_id, work_centre_id, cover_details, total_projects,
        submitted_by, submitted_at, status
      ) VALUES (
        v_iid, v_cycle, v_wc,
        jsonb_build_object('source_file', rec.source_file, 'awp', '2026-27'),
        0, v_user, rec.submitted_at, 'SUBMITTED'
      ) RETURNING submission_id INTO v_sub;
    ELSIF (SELECT cover_details->>'source_file' FROM pragati.awp_submission WHERE submission_id = v_sub) IS DISTINCT FROM rec.source_file
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(
          COALESCE((SELECT cover_details->'also_files' FROM pragati.awp_submission WHERE submission_id = v_sub), '[]'::jsonb)
        ) f
        WHERE f = rec.source_file
      )
      AND (SELECT cover_details->>'source_file' FROM pragati.awp_submission WHERE submission_id = v_sub) IS NOT NULL THEN
      UPDATE pragati.awp_submission
      SET cover_details = cover_details || jsonb_build_object(
            'also_files', COALESCE(cover_details->'also_files', '[]'::jsonb) || jsonb_build_array(rec.source_file)
          ),
          updated_at = now()
      WHERE submission_id = v_sub;
    END IF;

    SELECT count(*) INTO v_matches
    FROM pragati.proposal p
    JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
    WHERE p.cycle_id = v_cycle
      AND (p.work_centre_id = v_wc OR p.work_centre_id IS NULL)
      AND regexp_replace(lower(v.title), '[^a-z0-9]', '', 'g')
        = regexp_replace(lower(rec.title), '[^a-z0-9]', '', 'g')
      AND NOT EXISTS (
        SELECT 1 FROM pragati.submission_import_row ir
        WHERE ir.proposal_id = p.proposal_id
          AND ir.parsed_fields->>'source_file' = rec.source_file
          AND ir.slide_no <> rec.slide_no
      );

    IF v_matches = 1 THEN
      SELECT p.proposal_id INTO v_prop
      FROM pragati.proposal p
      JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
      WHERE p.cycle_id = v_cycle
        AND (p.work_centre_id = v_wc OR p.work_centre_id IS NULL)
        AND regexp_replace(lower(v.title), '[^a-z0-9]', '', 'g')
          = regexp_replace(lower(rec.title), '[^a-z0-9]', '', 'g')
        AND NOT EXISTS (
          SELECT 1 FROM pragati.submission_import_row ir
          WHERE ir.proposal_id = p.proposal_id
            AND ir.parsed_fields->>'source_file' = rec.source_file
            AND ir.slide_no <> rec.slide_no
        );
      UPDATE pragati.proposal
      SET submission_id = COALESCE(submission_id, v_sub),
          work_centre_id = COALESCE(work_centre_id, v_wc),
          submitted_by = COALESCE(submitted_by, v_user),
          wc_coordinator_user_id = COALESCE(wc_coordinator_user_id, v_user),
          department_id = COALESCE(department_id, (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = rec.type_code AND pt.institute_id = v_iid LIMIT 1)),
          project_type_id = COALESCE(project_type_id, (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = rec.type_code AND pt.institute_id = v_iid LIMIT 1)),
          updated_at = now()
      WHERE proposal_id = v_prop;
      UPDATE pragati.proposal_version
      SET background_reasons = COALESCE(background_reasons, rec.background),
          scope_of_work = COALESCE(scope_of_work, rec.scope_text),
          envisaged_benefit = COALESCE(envisaged_benefit, rec.benefit),
          source_slide_no = COALESCE(source_slide_no, rec.slide_no),
          custom_data = custom_data || jsonb_build_object('source_file', rec.source_file, 'slide_coordinators', rec.officer_raw)
      WHERE proposal_id = v_prop AND version_no = 1;
      v_linked := v_linked + 1;
    ELSIF v_matches > 1 THEN
      RAISE NOTICE 'skipped ambiguous title %', left(rec.title, 120);
      CONTINUE;
    ELSE
      v_no := core.next_document_no(v_iid, 'AWP', '26-27');
      INSERT INTO pragati.proposal (
        institute_id, proposal_no, cycle_id, category_id, original_category_id,
        department_id, project_type_id, work_centre_id, submitted_by, submitted_role_id,
        wc_coordinator_user_id, status, submission_id, first_submitted_at, last_submitted_at, created_by
      ) VALUES (
        v_iid, v_no, v_cycle, v_cat, v_cat,
        (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = rec.type_code AND pt.institute_id = v_iid LIMIT 1),
        (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = rec.type_code AND pt.institute_id = v_iid LIMIT 1),
        v_wc, v_user, v_role, v_user, 'SUBMITTED', v_sub, rec.submitted_at, rec.submitted_at, v_user
      ) RETURNING proposal_id INTO v_prop;
      INSERT INTO pragati.proposal_version (
        institute_id, proposal_id, version_no, title, background_reasons, scope_of_work,
        envisaged_benefit, is_submitted, submitted_at, created_by, source_slide_no, custom_data
      ) VALUES (
        v_iid, v_prop, 1, rec.title, rec.background, rec.scope_text, rec.benefit,
        true, rec.submitted_at, v_user, rec.slide_no,
        jsonb_build_object('source_file', rec.source_file, 'slide_coordinators', rec.officer_raw)
      ) RETURNING version_id INTO v_ver;
      UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
      INSERT INTO pragati.proposal_submission (
        institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
      ) VALUES (
        v_iid, v_prop, v_ver, rec.submitted_at, v_user, 'SUBMITTED'
      );
      v_new := v_new + 1;
    END IF;

    IF rec.officer_name IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pragati.proposal_officer o WHERE o.proposal_id = v_prop AND o.is_primary
    ) THEN
      INSERT INTO pragati.proposal_officer (
        institute_id, proposal_id, user_id, cpf_no, officer_level, is_primary, name, designation, mobile_no
      )
      SELECT v_iid, v_prop, u.user_id, rec.officer_cpf, 'PROJECT_COORDINATOR', true,
             COALESCE(u.full_name, rec.officer_name),
             COALESCE(NULLIF(u.designation, ''), rec.officer_desig),
             COALESCE(rec.officer_mobile, u.mobile_no)
      FROM (SELECT 1) s
      LEFT JOIN core.user_account u ON u.cpf_no = rec.officer_cpf;
    END IF;

    INSERT INTO pragati.submission_import_row (
      institute_id, submission_id, slide_no, parsed_title, parsed_fields, fields_found, parse_status,
      department_id, project_type_id, proposal_id
    ) VALUES (
      v_iid, v_sub, rec.slide_no, rec.title,
      jsonb_build_object('source_file', rec.source_file, 'coordinators', rec.officer_raw),
      CASE WHEN rec.background IS NOT NULL AND rec.scope_text IS NOT NULL THEN 4 ELSE 2 END,
      'OK',
      (SELECT pt.department_id FROM master.project_type pt WHERE pt.type_code = rec.type_code AND pt.institute_id = v_iid LIMIT 1),
      (SELECT pt.project_type_id FROM master.project_type pt WHERE pt.type_code = rec.type_code AND pt.institute_id = v_iid LIMIT 1),
      v_prop
    );
  END LOOP;

  UPDATE pragati.awp_submission s
  SET total_projects = (SELECT count(*) FROM pragati.proposal p WHERE p.submission_id = s.submission_id),
      updated_at = now()
  WHERE s.cycle_id = v_cycle
    AND s.work_centre_id IN (
      SELECT w.work_centre_id FROM pack_proj p
      JOIN master.work_centre w ON w.work_centre_code = p.wc_code
    );

  RAISE NOTICE 'pack proposals new %, linked to existing %', v_new, v_linked;
END
$packs$;
COMMIT;

-- Ahmedabad slides 7 and 10 use the same title for two different studies.
-- Slide 10 is remote operation of critical equipment, not the level-indicator study on slide 7.
BEGIN;
DO $split$
DECLARE
  v_iid bigint;
  v_cycle bigint;
  v_wc bigint;
  v_user bigint;
  v_role bigint;
  v_cat bigint;
  v_sub bigint;
  v_old bigint;
  v_prop bigint;
  v_ver bigint;
  v_no text;
  v_scope text := 'Remote operation control for critical equipment. (HAZOP and QRA can be carried out to assess the significance of this up-gradation)';
BEGIN
  IF EXISTS (
    SELECT 1 FROM pragati.proposal_version WHERE scope_of_work = v_scope
  ) THEN
    RETURN;
  END IF;
  SELECT institute_id INTO v_iid FROM core.institute WHERE institute_code = 'IPEOT';
  SELECT cycle_id INTO v_cycle FROM pragati.awp_cycle WHERE institute_id = v_iid AND cycle_code = 'AWP-2026-27';
  SELECT work_centre_id INTO v_wc FROM master.work_centre WHERE work_centre_code = 'AM';
  SELECT user_id INTO v_user FROM core.user_account WHERE cpf_no = '125668';
  SELECT role_id INTO v_role FROM core.role WHERE role_code = 'WC_COORDINATOR' AND (institute_id IS NULL OR institute_id = (SELECT ip.institute_id FROM core.institute ip WHERE ip.institute_code = 'IPEOT'));
  SELECT category_id INTO v_cat FROM master.project_category WHERE category_code = 'SCHEDULED' AND institute_id = v_iid;
  SELECT submission_id INTO v_sub FROM pragati.awp_submission WHERE cycle_id = v_cycle AND work_centre_id = v_wc;
  SELECT proposal_id INTO v_old FROM pragati.submission_import_row
  WHERE submission_id = v_sub AND slide_no = 10
    AND parsed_fields->>'source_file' = 'Ahmedabad_IPEOT AWP 2026-27.pptx';
  v_no := core.next_document_no(v_iid, 'AWP', '26-27');
  INSERT INTO pragati.proposal (
    institute_id, proposal_no, cycle_id, category_id, original_category_id,
    work_centre_id, submitted_by, submitted_role_id, wc_coordinator_user_id,
    status, submission_id, first_submitted_at, last_submitted_at, created_by
  ) VALUES (
    v_iid, v_no, v_cycle, v_cat, v_cat, v_wc, v_user, v_role, v_user,
    'SUBMITTED', v_sub, TIMESTAMPTZ '2025-12-22 06:28:35+00', TIMESTAMPTZ '2025-12-22 06:28:35+00', v_user
  ) RETURNING proposal_id INTO v_prop;
  INSERT INTO pragati.proposal_version (
    institute_id, proposal_id, version_no, title, scope_of_work, envisaged_benefit,
    is_submitted, submitted_at, created_by, source_slide_no, custom_data
  ) VALUES (
    v_iid, v_prop, 1, 'Up gradation of Surface (process) facility',
    v_scope,
    'Various critical equipment: heater treater, separator and dispatch pump require manual intervention to perform operations (valve operation, drain valve operation, ON-OFF system). The mentioned operations could be controlled remotely to prevent hazard and maintain safe operation during emergency conditions.',
    true, TIMESTAMPTZ '2025-12-22 06:28:35+00', v_user, 10,
    jsonb_build_object('source_file', 'Ahmedabad_IPEOT AWP 2026-27.pptx')
  ) RETURNING version_id INTO v_ver;
  UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
  INSERT INTO pragati.proposal_submission (
    institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
  ) VALUES (
    v_iid, v_prop, v_ver, TIMESTAMPTZ '2025-12-22 06:28:35+00', v_user, 'SUBMITTED'
  );
  UPDATE pragati.submission_import_row
  SET proposal_id = v_prop
  WHERE submission_id = v_sub AND slide_no = 10 AND proposal_id = v_old
    AND parsed_fields->>'source_file' = 'Ahmedabad_IPEOT AWP 2026-27.pptx';
  UPDATE pragati.awp_submission
  SET total_projects = (SELECT count(*) FROM pragati.proposal p WHERE p.submission_id = v_sub),
      updated_at = now()
  WHERE submission_id = v_sub;
END
$split$;

-- A heading that shared its paragraph with the label left the tail of the label on the answer.
UPDATE pragati.proposal_version
SET background_reasons = regexp_replace(background_reasons, '^/ Reasons for sponsoring / Challenges\s*', ''),
    scope_of_work = regexp_replace(scope_of_work, '^(and|&) expected deliverables\s*', '')
WHERE background_reasons ~ '^/ Reasons for sponsoring / Challenges'
   OR scope_of_work ~* '^(and|&) expected deliverables';
COMMIT;


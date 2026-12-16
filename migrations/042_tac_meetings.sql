-- Real IPEOT master data from somya-dev commit 21697d9 (028_tac_meetings.sql).
-- Numbered from 036 so it does not replace the D&T migrations 022-034.
-- Loaded after 035 has removed the IPEOT demo rows. DNT is not updated.

-- TAC meetings from Unified IPEOT Portal/TAC.
-- 21 Mar 2025: agenda and the six studies dropped in the record.
-- 18 Apr 2026: asset-wise accepted lists (186) and the titled studies the final sheet marks N.
-- A line is attached to the proposal with the same title on that year's cycle.
-- A second run does not add a second decision for the same proposal.

BEGIN;

INSERT INTO master.committee (institute_id, committee_code, committee_name)
SELECT i.institute_id, 'TAC', 'Technical Advisory Committee'
FROM core.institute i
WHERE i.institute_code = 'IPEOT'
  AND NOT EXISTS (
    SELECT 1 FROM master.committee c
    WHERE c.institute_id = i.institute_id AND c.committee_code = 'TAC'
  );

INSERT INTO pragati.tac_meeting (
  institute_id, committee_id, cycle_id, meeting_no, meeting_date, venue, status
)
SELECT i.institute_id, c.committee_id, y.cycle_id, v.meeting_no, v.meeting_date, v.venue, 'COMPLETED'
FROM (VALUES
  ('TAC-2025-26', DATE '2025-03-21', 'Main Conference Hall, IPEOT Building - A', 'AWP-2025-26'),
  ('TAC-2026-27', DATE '2026-04-18', 'IPEOT, Panvel', 'AWP-2026-27')
) AS v(meeting_no, meeting_date, venue, cycle_code)
JOIN core.institute i ON i.institute_code = 'IPEOT'
JOIN master.committee c ON c.institute_id = i.institute_id AND c.committee_code = 'TAC'
JOIN pragati.awp_cycle y ON y.institute_id = i.institute_id AND y.cycle_code = v.cycle_code
WHERE NOT EXISTS (
  SELECT 1 FROM pragati.tac_meeting m
  WHERE m.institute_id = i.institute_id AND m.meeting_no = v.meeting_no
);

CREATE TEMP TABLE tac_line (
  line_id serial,
  meeting_no text NOT NULL,
  seq int NOT NULL,
  asset_name text,
  title text NOT NULL,
  wc_code text,
  decision text NOT NULL,
  remarks text,
  category_code text
) ON COMMIT DROP;

INSERT INTO tac_line (meeting_no, seq, asset_name, title, wc_code, decision, remarks, category_code) VALUES
($q$TAC-2026-27$q$, 1, $q$AAFBEA$q$, $q$Adequacy study of flare system of South Banaskandi GCS$q$, $q$AA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 2, $q$AAFBEA$q$, $q$QRA of South Banaskandi GCS$q$, $q$AA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 3, $q$AAFBEA$q$, $q$Hazop study of Adamtilla GCS$q$, $q$AA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 4, $q$Ahmedabad$q$, $q$HAZOP Study of Nawagam Desalter Plant$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 5, $q$Ahmedabad$q$, $q$QRA Study of Nawagam Desalter Plant$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 6, $q$Ahmedabad$q$, $q$Corrosion Monitoring strategy for Process Piping of Nawagam Desalter Plant$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 7, $q$Ahmedabad$q$, $q$Nodal Analysis of well fluid network of Kalol GGS 9$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 8, $q$Ahmedabad$q$, $q$Flow assurance Study for High Paraffin/wax (low pour point) content well fluid of Kalol field$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 9, $q$Ahmedabad$q$, $q$Alternate Chemical Formulation for effective annulus dozing in SRP Wells$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 10, $q$Ahmedabad$q$, $q$Flow assurance of crude oil of Wasna & Sanand field$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 11, $q$Ahmedabad$q$, $q$Flow assurance study of crude oil from Chhatral Pays of Gamij field, K-VIII Pay of Limbodra field$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 12, $q$Ahmedabad$q$, $q$Mitigation of organic deposit of Ahmedabad, Wasna and Nawagam field using green solvent as an alternative to conventional solvents$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 13, $q$Ahmedabad$q$, $q$Designing of Workover fluid for Wasna field$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 14, $q$Ahmedabad$q$, $q$Designing of chemical formulation and dosing system for heavier crude oil in Ahmedabad field,and peripheral wells of Nawagam upper pay of Nawagam field$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 15, $q$Ahmedabad$q$, $q$Adequacy Study of surface facilities of Wadu GGS$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 16, $q$Ahmedabad$q$, $q$Nodal Analysis of Gas Lift Network of Kalol GGS- IV$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 17, $q$Ahmedabad$q$, $q$Nodal Analysis of Gas Lift Network of Nawagam GGS - I$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 18, $q$Ahmedabad$q$, $q$Identification of suitable chemical formulations for emulsified crude of North Gujarat$q$, $q$AM$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 19, $q$Ahmedabad$q$, $q$Feasibility Study for Installation of Multiphase Pump$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 20, $q$Ahmedabad$q$, $q$HAZOP study of Fire water network at CTF Kalol$q$, $q$AM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 21, $q$Ankleshwar$q$, $q$QRA study of EPS NADA of Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 22, $q$Ankleshwar$q$, $q$QRA study of GGS JAMBUSAR of Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 23, $q$Ankleshwar$q$, $q$QRA study of EPS 3 ANK of Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 24, $q$Ankleshwar$q$, $q$QRA study of GGS 4 ANK of Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 25, $q$Ankleshwar$q$, $q$QRA study of GGS 4 GDR of Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 26, $q$Ankleshwar$q$, $q$QRA study of GCS MOTWAN of Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 27, $q$Ankleshwar$q$, $q$HAZOP Study of CTF ANK Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 28, $q$Ankleshwar$q$, $q$HAZOP Study of GGS 4 ANK Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 29, $q$Ankleshwar$q$, $q$HAZOP Study of GGS 4 GDR Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 30, $q$Ankleshwar$q$, $q$HAZOP Study of GGS 253 Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 31, $q$Ankleshwar$q$, $q$HAZOP Study of CPF GDR Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 32, $q$Ankleshwar$q$, $q$HAZOP Study of EPS MOTWAN Ankleshwar Asset.$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 33, $q$Ankleshwar$q$, $q$Root Cause Analysis of Tubing failures in well ANOR#1$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 34, $q$Ankleshwar$q$, $q$Feasibility study of merging of GGS-253 with CPF Gandhar$q$, $q$AN$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 35, $q$Assam$q$, $q$Feasibility Study for Installation of Multiphase Pump at Lakwa and RDS$q$, $q$SB$q$, $q$approve$q$, $q$scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 36, $q$Assam$q$, $q$Review of existing sand control measures in BCS-1 sand in RDS field$q$, $q$SB$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 37, $q$Assam$q$, $q$Flow assurance for Wells in selected sand of Lakwa, Geleki and Kuargaon field$q$, $q$SB$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 38, $q$Assam$q$, $q$Suitable Sand Control Technique (Chemical) for Tipam sand of Geleki Field$q$, $q$SB$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 39, $q$Assam$q$, $q$Feasibility study of suitable Sand Catchers in well fluid lines of LKH#64, LKH#388$q$, $q$SB$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 40, $q$Assam$q$, $q$Feasibility study for Plunger Lift installation in intermittent gas-lift wells of Laiplingaon Field$q$, $q$SB$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$);
INSERT INTO tac_line (meeting_no, seq, asset_name, title, wc_code, decision, remarks, category_code) VALUES
($q$TAC-2026-27$q$, 41, $q$Assam$q$, $q$Failure Analysis of N-80 Grade water injection strings of GLK#214/GLK#153$q$, $q$SB$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 42, $q$Assam$q$, $q$Failure Analysis of 2-7/8” L-80 EUE tubings of BNM#7$q$, $q$SB$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 43, $q$Assam$q$, $q$Drag reducing formulation for permanent downhole injection in SRP wells of Rudrasagar & Charali fields$q$, $q$SB$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 44, $q$B&S Asset$q$, $q$Adequacy check of surface facilities of B-193 Process Platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 45, $q$B&S Asset$q$, $q$Feasibility Study for Installation of Well Head Pre-heater at B-193 Process$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 46, $q$B&S Asset$q$, $q$Structural Integrity Assessment of B-193AQ Platform Jacket structure$q$, $q$BS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 47, $q$B&S Asset$q$, $q$Flow assurance study of wells flowing from Panna formation of SB-14 & Bassein field$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 48, $q$B&S Asset$q$, $q$Feasibility study of surface facilities for Suction pressure reduction of BPA platform$q$, $q$BS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 49, $q$B&S Asset$q$, $q$Material balance of BPA platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 50, $q$B&S Asset$q$, $q$Material balance of BPB platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 51, $q$B&S Asset$q$, $q$Material balance of Panna platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 52, $q$B&S Asset$q$, $q$Material balance of Tapti platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 53, $q$B&S Asset$q$, $q$Stimulation design for selected sick wells of B&S Asset$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 54, $q$B&S Asset$q$, $q$Adequacy check of existing Gas Lift network for Activation of wells of PH Platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 55, $q$B&S Asset$q$, $q$Integrated Gas Lift Network Optimization for PD, PE and PF Platforms in Panna–Mukta Field$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 56, $q$B&S Asset$q$, $q$Feasibility study of LP flare gas recovery at Panna platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 57, $q$B&S Asset$q$, $q$Feasibility study to explore various options to start PGCs at PPA platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 58, $q$B&S Asset$q$, $q$Revalidation of Structural Integrity Assessment of PQ Jacket structure$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 59, $q$B&S Asset$q$, $q$QRA study of BPB process complex$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 60, $q$B&S Asset$q$, $q$QRA study of Panna process complex$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 61, $q$B&S Asset$q$, $q$Optimization of cooling water requirement in Heat Exchangers for energy efficiency at BPB Platform$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 62, $q$B&S Asset$q$, $q$Flow assurance study for Evacuation of Oil Well SB#21 to BPA Process Complex$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 63, $q$B&S Asset$q$, $q$Corrosion assessment study for BS13A flowline$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 64, $q$B&S Asset$q$, $q$Development of Oil Pools in Tapti Daman Area$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 65, $q$B&S Asset$q$, $q$Feasibility study for Produced water knock out at unmanned platform of BPA (Vasai and SB-14)$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 66, $q$B&S Asset$q$, $q$Feasibility Study for Implementation of Progressive Cavity Pump (PCP) in Waxy Crude Wells (SB21, BSE11A, BH-8)$q$, $q$BS$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 67, $q$CBM Bokaro$q$, $q$Corrosion assessment study for the Trunk lines of CBM Asset$q$, $q$CM$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 68, $q$CBM Bokaro$q$, $q$Well Completion Strategy for fines producing Low-Sump CBM Wells$q$, $q$CM$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 69, $q$Cambay Asset$q$, $q$Surge Analysis of 10” Crude dispatch line from Akholjuni to Laxmipura T point$q$, $q$CA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 70, $q$Cambay Asset$q$, $q$Adequacy Study of 18” Crude Oil Trunk Line (Nawagam CTF–KT, IOCL)$q$, $q$CA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 71, $q$Cambay Asset$q$, $q$HAZOP study of 10" trunk line from Akhol Juni EPS to Laxmipura Tap Point$q$, $q$CA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 72, $q$Cambay Asset$q$, $q$QRA study of 10" trunk line from Akhol Juni EPS to Laxmipura Tap Point$q$, $q$CA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 73, $q$Cauvery Asset$q$, $q$HAZOP STUDY FOR NARIMANAM - GGS$q$, $q$KK$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 74, $q$Cauvery Asset$q$, $q$HAZOP study of NRM-ETP$q$, $q$KK$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 75, $q$Cauvery Asset$q$, $q$Injectivity Improvement in Effluent Disposal wells of Narimanam-ETP$q$, $q$KK$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 76, $q$Cauvery Asset$q$, $q$Corrosion Assessment study of WI lines of Cauvery asset$q$, $q$KK$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 77, $q$Cauvery Asset$q$, $q$HAZOP study of TVR - EPS$q$, $q$KK$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 78, $q$Cauvery Asset$q$, $q$QRA study of TVR - EPS$q$, $q$KK$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 79, $q$Cauvery Asset$q$, $q$Feasibility study for processing well fluid of TVR- 6 at Narimanam GGS$q$, $q$KK$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 80, $q$Cauvery Asset$q$, $q$QRA study of Ramnad -GCS$q$, $q$KK$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$);
INSERT INTO tac_line (meeting_no, seq, asset_name, title, wc_code, decision, remarks, category_code) VALUES
($q$TAC-2026-27$q$, 81, $q$Cauvery Asset$q$, $q$Adequacy check of Ramnad GCS for handling low pressure well fluid of KJ,PE,PPM and PBS fields.$q$, $q$KK$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 82, $q$Corporate Well services$q$, $q$Comparative Study of Corrosion in Seamless vs. ERW API 5CT Tubulars$q$, $q$CW$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 83, $q$Dahej Plant$q$, $q$Value Added Products (VAP) estimation from lean LNG feed$q$, $q$DP$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 84, $q$Dahej Plant$q$, $q$QRA of Dahej Plant$q$, $q$DP$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 85, $q$EOA$q$, $q$Feasibility Study for Flare Gas recovery of OGT terminal$q$, $q$KA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 86, $q$EOA$q$, $q$Field Development scheme for cluster-1 and GS-29$q$, $q$KA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 87, $q$EOA$q$, $q$Post startup transient simulations for A field$q$, $q$KA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 88, $q$EOA$q$, $q$Post startup transient simulations for P field$q$, $q$KA$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 89, $q$Hazira$q$, $q$Feasibility study for optimisation of temperature at inlet of GSU$q$, $q$HZ$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 90, $q$Hazira$q$, $q$Adequacy check of NFU at minimum design turndown capacity$q$, $q$HZ$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 91, $q$IMR$q$, $q$Life extension study of SCA platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 92, $q$IMR$q$, $q$Life extension study of NP platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 93, $q$IMR$q$, $q$Life extension study of NLM4 platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 94, $q$IMR$q$, $q$Life extension study of GS-15-1 platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 95, $q$IMR$q$, $q$Life extension study of NLW platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 96, $q$IMR$q$, $q$Life extension study of R-12A platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 97, $q$IMR$q$, $q$Life extension study of SJ platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 98, $q$IMR$q$, $q$Life extension study of BB platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 99, $q$IMR$q$, $q$Life extension study of N-3 platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 100, $q$IMR$q$, $q$Life extension study of N-6 platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 101, $q$IMR$q$, $q$Life extension study of N-8 platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 102, $q$IMR$q$, $q$Life extension study of HR platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 103, $q$IMR$q$, $q$Life extension study of WN-2 platform$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 104, $q$IMR$q$, $q$Life extension study of SR platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 105, $q$IMR$q$, $q$Life extension study of WI-10 platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 106, $q$IMR$q$, $q$Life extension study of HD platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 107, $q$IMR$q$, $q$Life extension study of NI platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 108, $q$IMR$q$, $q$Life extension study of IP platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 109, $q$IMR$q$, $q$Life extension study of IT platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 110, $q$IMR$q$, $q$Life extension study of SD platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 111, $q$IMR$q$, $q$Life extension study of ZA platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 112, $q$IMR$q$, $q$Life extension study of NK platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 113, $q$IMR$q$, $q$Life extension study of BE platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 114, $q$IMR$q$, $q$Life extension study of NH platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 115, $q$IMR$q$, $q$Life extension study of ST platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 116, $q$IMR$q$, $q$Life extension study of NLM1 platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 117, $q$IMR$q$, $q$Life extension study of NLM6 platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 118, $q$IMR$q$, $q$Life extension study of NW platforms$q$, $q$IMR$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 119, $q$Jorhat Asset$q$, $q$QRA Study of Kasomarigaon EPS$q$, $q$DV$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 120, $q$Jorhat Asset$q$, $q$HAZOP study of Kasomarigaon EPS$q$, $q$DV$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$);
INSERT INTO tac_line (meeting_no, seq, asset_name, title, wc_code, decision, remarks, category_code) VALUES
($q$TAC-2026-27$q$, 121, $q$Jorhat Asset$q$, $q$Gas Lift network optimization of Borholla GGS$q$, $q$DV$q$, $q$approve$q$, $q$Schedule$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 122, $q$MH Asset$q$, $q$Development scheme for WO-24 area, MH Asset$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 123, $q$MH Asset$q$, $q$Development scheme for B-45 area, MH Asset$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 124, $q$MH Asset$q$, $q$Feasibility Study for capacity enhancement of GDUs at MHN platform$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 125, $q$MH Asset$q$, $q$Detection and Determination of Helium in natural gas of MH Asset$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 126, $q$MH Asset$q$, $q$Detailed analysis of crude oil from MH Asset$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 127, $q$MH Asset$q$, $q$Failure analysis of downhole tubulars of WO16 cluster of MH asset$q$, $q$MU$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 128, $q$MH Asset$q$, $q$Feasibility Study for Hot oil network interconnection between SHG & SHP$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 129, $q$MH Asset$q$, $q$H₂S Impact and Mitigation Study in SHG Platform$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 130, $q$MH Asset$q$, $q$HAZOP study of SHP Complex$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 131, $q$MH Asset$q$, $q$Study for alternate well fluid heating at SHG Platform$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 132, $q$MH Asset$q$, $q$Adequacy study of the Existing 8” SHP–IJ Main Gas Injection Line to Meet Gas Injection Demand of IJ Network Un-manned platforms$q$, $q$MU$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 133, $q$MH Asset$q$, $q$HAZOP study of ICP Platform$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 134, $q$MH Asset$q$, $q$QRA study of ICP Platform$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 135, $q$MH Asset$q$, $q$EERA study of ICP Platform$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 136, $q$MH Asset$q$, $q$Feasibility study for remote opening of Wells through Remote Process Monitoring and Control (RPMC)$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 137, $q$MH Asset$q$, $q$Feasibility Study for capacity enhancement of GDUs at NQG platform$q$, $q$MU$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 138, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 1$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 139, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 2$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 140, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 3$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 141, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 4$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 142, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 5$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 143, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 6$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 144, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 7$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 145, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 8$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 146, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 9$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 147, $q$Marine Survey$q$, $q$Report on soil investigation for platform/mooring buoy/ jackup location 10$q$, $q$MRS$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 148, $q$Mehsana Asset$q$, $q$Combined QRA of MHN CTF, NK ETP & NK PWTP Complex$q$, $q$MH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 149, $q$Mehsana Asset$q$, $q$Feasibility study of tank Vapour recovery at North Kadi CTF, Mehsana Asset$q$, $q$MH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 150, $q$Mehsana Asset$q$, $q$Feasibility study for mitigation of acid gas in HP lift gas injection network of Shobhasan field$q$, $q$MH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 151, $q$Mehsana Asset$q$, $q$Review of MOC for Gas Lift Well tubings of Linch fields$q$, $q$MH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 152, $q$Mehsana Asset$q$, $q$Review of MOC for Gas Lift Well tubings of Nandasan fields$q$, $q$MH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 153, $q$Mehsana Asset$q$, $q$Review of MOC for Gas Lift Well tubings of Sobhasan fields$q$, $q$MH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 154, $q$Mehsana Asset$q$, $q$Analysis of gradual souring of Northkadi block due to polymer flooding$q$, $q$MH$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 155, $q$Mehsana Asset$q$, $q$Flow assurance Study of crude of Lanwa Field$q$, $q$MH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 156, $q$Mehsana Asset$q$, $q$Failure Analysis of 8" combined group header line connecting NK#288 Header and NK#242 of NK GGS 3$q$, $q$MH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 157, $q$NH Asset$q$, $q$Adequacy check of PGC coolers at Heera platform$q$, $q$NH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 158, $q$NH Asset$q$, $q$Feasibility study of installation of Supersonic Separator at Heera Platform$q$, $q$NH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 159, $q$NH Asset$q$, $q$EERA (Escape, Evacuation, and Rescue Analysis) of Heera Process Complex$q$, $q$NH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 160, $q$NH Asset$q$, $q$Design of Carboante scale mitigation in selected wells of B-173 fields$q$, $q$NH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$);
INSERT INTO tac_line (meeting_no, seq, asset_name, title, wc_code, decision, remarks, category_code) VALUES
($q$TAC-2026-27$q$, 161, $q$NH Asset$q$, $q$Nanotechnology based WSO technique for Karstified Bassein limestone reservoir, Neelam field$q$, $q$NH$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 162, $q$NH Asset$q$, $q$Impact Assessment of Reduced Gas Lift Header Pressure on Well Performance in selected wells of Neelam Process Platform$q$, $q$NH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 163, $q$NH Asset$q$, $q$Stimulation design for selected wells completed in tight Heera Pay reservoir in North and Mid Heera wells$q$, $q$NH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 164, $q$NH Asset$q$, $q$Fluid loss control during workover for mature Heera field, North and Mid Heera wells$q$, $q$NH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 165, $q$NH Asset$q$, $q$QRA study of Neelam Process Complex$q$, $q$NH$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 166, $q$Pipeline Group$q$, $q$Review of Surge (Transient) Analysis of Trunk Oil Pipeline – MUT$q$, $q$PIP$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 167, $q$Pipeline Group$q$, $q$Review of Surge (Transient) Analysis of Trunk Oil Pipeline – BUT$q$, $q$PIP$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 168, $q$Pipeline Group$q$, $q$Review of Surge (Transient) Analysis of Trunk Oil Pipeline – HUT$q$, $q$PIP$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 169, $q$Pipeline Group$q$, $q$Literature study on Wax Deposition Behaviour in FBE-Coated Pipelines$q$, $q$PIP$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 170, $q$Pipeline Group$q$, $q$Inhouse Development of gel pigging formulation for Western Offshore Pipelines$q$, $q$PIP$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 171, $q$Pipeline Group$q$, $q$Chemical Dosing Strategy for Prevention of Internal Corrosion in FBE Coated Pipelines$q$, $q$PIP$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 172, $q$P&DD$q$, $q$Concept paper on flare gas recovery for offshore and onshore installations$q$, $q$DD$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 173, $q$RKOEA$q$, $q$Feasibility study for mitigation of Nitrogen from gas produced from Chinnewala Tibba$q$, $q$GV$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 174, $q$Rajamundry$q$, $q$Feasibility study for condesate mitigation in gas injection line at Kesanapalli GGS.$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 175, $q$Rajamundry$q$, $q$Adequacy check of liquid handling system at Mandapeta GCS$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 176, $q$Rajamundry$q$, $q$Nodal analysis of well fluid network – Mandapeta GCS$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 177, $q$Rajamundry$q$, $q$Gas Lift Optimization Study for Malleswaram Field$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 178, $q$Rajamundry$q$, $q$Flow assurance study for wells of Malleshwaram field, Rajahmundry Asset$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 179, $q$Rajamundry$q$, $q$Feasibility study of tank Vapour Recovery at Tatipaka Refinery$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 180, $q$Rajamundry$q$, $q$Oil Gain Estimation and Feasibility Analysis of Booster Compressor Installation at Tatipaka GCS$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 181, $q$Rajamundry$q$, $q$Feasibility Study of Linear Electrical Submersible Pump (LESP) deployment in Malleswaram field$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 182, $q$Rajamundry$q$, $q$Conceptualization of gas processing scheme for CNG compliant sales gas at Nagayalanka GGS$q$, NULL, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 183, $q$Tripura Asset$q$, $q$Injectivity improvement in Effluent Disposal wells of Tripura Asset$q$, $q$AG$q$, $q$approve$q$, $q$Scheduled$q$, $q$SCHEDULED$q$),
($q$TAC-2026-27$q$, 184, $q$Tripura Asset$q$, $q$Installation of Leak Detection System (LDS) gas trunk lines of Tripura Asset$q$, $q$AG$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 185, $q$Uran Plant$q$, $q$Feasibility study for Enhancing LPG extraction in LPG I/II Units$q$, $q$UR$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 186, $q$Uran Plant$q$, $q$Corrosion assessment study of 36” Uran TT-JD, 30” SSV to JNPA crude oil line and 20” Uran Trombay Gas line$q$, $q$UR$q$, $q$approve$q$, $q$Unscheduled$q$, $q$UNSCHEDULED$q$),
($q$TAC-2026-27$q$, 187, $q$Ahmedabad$q$, $q$Failure Analysis of process pipeline of Kalol GGS 9.$q$, $q$AM$q$, $q$reject$q$, $q$Dropped by Asset(Not shown in CM)$q$, NULL),
($q$TAC-2026-27$q$, 188, $q$Assam$q$, $q$Feasibility study for installation of velocity string in TAC (tubing annulus communication).$q$, $q$SB$q$, $q$reject$q$, $q$Not accepted by TAC$q$, NULL),
($q$TAC-2026-27$q$, 189, $q$Assam$q$, $q$Suitable measures to address GLV passing issues in gas lift wells$q$, $q$SB$q$, $q$reject$q$, $q$Not accepted by TAC$q$, NULL),
($q$TAC-2026-27$q$, 190, $q$Jorhat Asset$q$, $q$Surge Analysis of 4” × 14 km Crude Dispatch Pipeline from Kasomarigaon EPS to Khoraghat–Borholla Trunk Line$q$, $q$DV$q$, $q$reject$q$, $q$Not accepted by TAC$q$, NULL),
($q$TAC-2026-27$q$, 191, $q$Rajamundry$q$, $q$Study for Improving the Efficiency of Water-Cooled Heat Exchangers at Tatipaka Refinery$q$, NULL, $q$reject$q$, $q$Not accepted by TAC$q$, NULL),
($q$TAC-2026-27$q$, 192, $q$Ahmedabad$q$, $q$Study of optimal gas injection pressure to lift the liquid of Nawagam Field$q$, $q$AM$q$, $q$modify$q$, $q$Merged into another study$q$, NULL),
($q$TAC-2026-27$q$, 193, $q$Ahmedabad$q$, $q$HAZOP study of Nawagam GGS-1$q$, $q$AM$q$, $q$reject$q$, $q$Not accepted by TAC$q$, NULL),
($q$TAC-2026-27$q$, 194, $q$Cauvery Asset$q$, $q$QRA study of NRM-ETP$q$, $q$KK$q$, $q$reject$q$, $q$Not accepted by TAC$q$, NULL),
($q$TAC-2026-27$q$, 195, $q$Ahmedabad$q$, $q$Feasibility of Merging of installations of Ahmedabad area-I$q$, $q$AM$q$, $q$reject$q$, $q$Dropped by Asset$q$, NULL),
($q$TAC-2026-27$q$, 196, $q$Ahmedabad$q$, $q$Feasibility of Merging of installations of Ahmedabad area-III$q$, $q$AM$q$, $q$reject$q$, $q$Dropped by Asset$q$, NULL),
($q$TAC-2026-27$q$, 197, $q$B&S Asset$q$, $q$Adequacy study of fire water pumping facilities at BPA platform$q$, $q$BS$q$, $q$reject$q$, $q$Not accepted by TAC$q$, NULL),
($q$TAC-2025-26$q$, 1, $q$MH$q$, $q$Feasibility Study of GDU at 1st stage of compression of Process Gas Compressor at MNP Platform.$q$, $q$MU$q$, $q$reject$q$, $q$TAC committee advised to check Process compressors at Tapti platform. After detailed deliberations, study was dropped.$q$, NULL),
($q$TAC-2025-26$q$, 2, $q$MH$q$, $q$Feasibility study of Multiphase Pumps at NQO Separator Manifold$q$, $q$MU$q$, $q$reject$q$, $q$After detailed deliberations, TAC Committee advised to drop the study.$q$, NULL),
($q$TAC-2025-26$q$, 3, $q$B&S$q$, $q$Prevention of External Corrosion of structure and process equipment at TCPP platform$q$, $q$BS$q$, $q$reject$q$, $q$Study pertains to Painting of structures. After detailed deliberations, study was dropped.$q$, NULL);
INSERT INTO tac_line (meeting_no, seq, asset_name, title, wc_code, decision, remarks, category_code) VALUES
($q$TAC-2025-26$q$, 4, $q$B&S$q$, $q$Efficacy Study of OGCI Dosing System in 20" TCPP-SBHT lateral.$q$, $q$BS$q$, $q$reject$q$, $q$Study may be referred to RGL. After detailed deliberations, study was dropped.$q$, NULL),
($q$TAC-2025-26$q$, 5, $q$EOA & HP-HT$q$, $q$Corrosion Vulnerability Study of 20" sub-sea export pipeline from PLQP to OGT Mallavaram$q$, $q$KA$q$, $q$reject$q$, $q$It was informed that the leakage was due to mechanical damage. After detailed deliberations, study was dropped.$q$, NULL),
($q$TAC-2025-26$q$, 6, $q$Assam$q$, $q$Performance analysis and optimization of selected under-performing wells of Geleky GGS-III after increase of lift gas pressure from 55ksc to 75ksc$q$, $q$SB$q$, $q$reject$q$, $q$Study may be referred to IRS. After detailed deliberations, study was dropped.$q$, NULL);

DO $load$
DECLARE
  rec tac_line%ROWTYPE;
  v_iid bigint;
  v_cycle bigint;
  v_meeting bigint;
  v_wc bigint;
  v_cat bigint;
  v_prop bigint;
  v_ver bigint;
  v_agenda bigint;
  v_matches int;
  v_linked int := 0;
  v_created int := 0;
  v_decisions int := 0;
  v_meeting_no text := '';
BEGIN
  SELECT institute_id INTO v_iid FROM core.institute WHERE institute_code = 'IPEOT';

  FOR rec IN SELECT * FROM tac_line ORDER BY meeting_no, line_id LOOP
    IF rec.meeting_no IS DISTINCT FROM v_meeting_no THEN
      v_meeting_no := rec.meeting_no;
      SELECT m.meeting_id, m.cycle_id INTO v_meeting, v_cycle
      FROM pragati.tac_meeting m
      WHERE m.institute_id = v_iid AND m.meeting_no = rec.meeting_no;
    END IF;

    v_wc := NULL;
    SELECT w.work_centre_id INTO v_wc FROM master.work_centre w WHERE w.work_centre_code = rec.wc_code;
    v_cat := NULL;
    IF rec.category_code IS NOT NULL THEN
      SELECT category_id INTO v_cat FROM master.project_category
      WHERE institute_id = v_iid AND category_code = rec.category_code;
    END IF;

    v_prop := NULL;
    v_ver := NULL;
    SELECT count(*) INTO v_matches
    FROM pragati.proposal p
    JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
    WHERE p.cycle_id = v_cycle
      AND regexp_replace(lower(v.title), '[^a-z0-9]', '', 'g')
        = regexp_replace(lower(rec.title), '[^a-z0-9]', '', 'g');

    IF v_matches = 1 THEN
      SELECT p.proposal_id, p.current_version_id INTO v_prop, v_ver
      FROM pragati.proposal p
      JOIN pragati.proposal_version v ON v.version_id = p.current_version_id
      WHERE p.cycle_id = v_cycle
        AND regexp_replace(lower(v.title), '[^a-z0-9]', '', 'g')
          = regexp_replace(lower(rec.title), '[^a-z0-9]', '', 'g');
      IF rec.decision = 'reject' THEN
        UPDATE pragati.proposal SET
          status = 'REJECTED',
          final_outcome_remarks = COALESCE(final_outcome_remarks, rec.remarks),
          updated_at = now()
        WHERE proposal_id = v_prop AND status <> 'REJECTED';
      ELSIF rec.decision = 'approve' THEN
        UPDATE pragati.proposal SET
          status = 'APPROVED',
          updated_at = now()
        WHERE proposal_id = v_prop AND status = 'SUBMITTED';
      END IF;
      v_linked := v_linked + 1;
    ELSIF v_matches > 1 THEN
      RAISE NOTICE 'skipped ambiguous title %', rec.title;
      CONTINUE;
    ELSE
      INSERT INTO pragati.proposal (
        institute_id, cycle_id, category_id, original_category_id,
        work_centre_id, status, final_outcome_remarks, created_at, updated_at
      ) VALUES (
        v_iid, v_cycle, v_cat, v_cat, v_wc,
        CASE WHEN rec.decision = 'reject' THEN 'REJECTED' ELSE 'APPROVED' END,
        CASE WHEN rec.decision = 'approve' THEN NULL ELSE rec.remarks END,
        now(), now()
      ) RETURNING proposal_id INTO v_prop;
      INSERT INTO pragati.proposal_version (
        institute_id, proposal_id, version_no, title, is_submitted, custom_data
      ) VALUES (
        v_iid, v_prop, 1, rec.title, true,
        jsonb_strip_nulls(jsonb_build_object(
          'asset', rec.asset_name, 'source_file', 'TAC', 'tac_decision', rec.decision
        ))
      ) RETURNING version_id INTO v_ver;
      UPDATE pragati.proposal SET current_version_id = v_ver WHERE proposal_id = v_prop;
      v_created := v_created + 1;
    END IF;

    SELECT a.agenda_item_id INTO v_agenda
    FROM pragati.tac_agenda_item a
    WHERE a.meeting_id = v_meeting AND a.proposal_id = v_prop;
    IF v_agenda IS NULL THEN
      INSERT INTO pragati.tac_agenda_item (
        institute_id, meeting_id, proposal_id, version_id, seq_no, notes
      ) VALUES (
        v_iid, v_meeting, v_prop, v_ver, rec.seq,
        rec.asset_name
      ) RETURNING agenda_item_id INTO v_agenda;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pragati.tac_decision d WHERE d.agenda_item_id = v_agenda) THEN
      INSERT INTO pragati.tac_decision (institute_id, agenda_item_id, decision, remarks, recorded_at)
      VALUES (
        v_iid, v_agenda,
        CASE lower(rec.decision)
          WHEN 'approve' THEN 'APPROVED'
          WHEN 'reject' THEN 'REJECTED'
          WHEN 'modify' THEN 'APPROVED_WITH_MODIFICATION'
          ELSE upper(rec.decision)
        END,
        rec.remarks, CASE rec.meeting_no
        WHEN 'TAC-2025-26' THEN TIMESTAMPTZ '2025-03-21 00:00:00+00'
        ELSE TIMESTAMPTZ '2026-04-18 00:00:00+00' END);
      v_decisions := v_decisions + 1;
    END IF;
  END LOOP;

  RAISE NOTICE 'linked %, new proposals %, decisions %', v_linked, v_created, v_decisions;
END
$load$;

COMMIT;

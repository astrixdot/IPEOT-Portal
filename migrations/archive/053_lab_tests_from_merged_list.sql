-- 053: laboratory tests from Unified IPEOT Portal/IPEOT Labs Tests Merged.xlsx.
-- The Laboratories register already holds the five labs and their in-charges.
-- This adds the tests those labs run. Each TEST_NAME is one test.
-- Parameters and hours from the workbook are kept in method_standard.
-- TEST_COST is blank throughout the workbook, so no cost is stored.
-- Study types are not in the workbook, so project_type_id stays empty.
-- Test codes are generated (PROD-01 and so on); the workbook has no codes.
-- Artificial Lift Lab stays; the workbook lists no tests for it.
-- Safe to run more than once.

BEGIN;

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

COMMIT;

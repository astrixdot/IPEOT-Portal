-- Demo LIMS masters and sample queue for Phase 1 UAT (idempotent).

INSERT INTO ipeot.lab_locations (code, name, department_id)
SELECT v.code, v.name, d.id
FROM (VALUES
  ('LAB-PE', 'Production Engineering Lab'),
  ('LAB-CCSM', 'Corrosion & Materials Lab'),
  ('LAB-SFPE', 'Process Engineering Lab')
) AS v(code, name)
LEFT JOIN ipeot.departments d ON d.code = CASE v.code
  WHEN 'LAB-PE' THEN 'PE'
  WHEN 'LAB-CCSM' THEN 'CCSM'
  ELSE 'SFPE'
END
ON CONFLICT (code) DO NOTHING;

INSERT INTO ipeot.test_methods (code, name, description)
VALUES
  ('ASTM-D97', 'Pour point of petroleum products', 'ASTM D97'),
  ('ASTM-G31', 'Laboratory immersion corrosion testing', 'ASTM G31'),
  ('ISO-6892', 'Tensile testing of metallic materials', 'ISO 6892-1'),
  ('API-RP-13B', 'Drilling fluid testing', 'API RP 13B-1'),
  ('ONGC-SC-01', 'Scale coupon evaluation', 'IPEOT in-house')
ON CONFLICT (code) DO NOTHING;

INSERT INTO ipeot.instruments (code, name, lab_location_id, active)
SELECT v.code, v.name, l.id, true
FROM (VALUES
  ('PP-01', 'Pour Point Apparatus', 'LAB-PE'),
  ('UTM-01', 'Universal Testing Machine', 'LAB-CCSM'),
  ('CORR-02', 'Corrosion Autoclave', 'LAB-CCSM'),
  ('RHEO-01', 'Rheometer', 'LAB-SFPE')
) AS v(code, name, lab)
JOIN ipeot.lab_locations l ON l.code = v.lab
ON CONFLICT (code) DO NOTHING;

INSERT INTO ipeot.calibrations (instrument_id, calibrated_at, valid_until, notes)
SELECT i.id, now() - interval '90 days', now() + interval '180 days', 'Annual calibration'
FROM ipeot.instruments i
WHERE i.code IN ('PP-01', 'CORR-02', 'RHEO-01')
  AND NOT EXISTS (SELECT 1 FROM ipeot.calibrations c WHERE c.instrument_id = i.id);

INSERT INTO ipeot.calibrations (instrument_id, calibrated_at, valid_until, notes)
SELECT i.id, now() - interval '400 days', now() - interval '30 days', 'Overdue — schedule recalibration'
FROM ipeot.instruments i
WHERE i.code = 'UTM-01'
  AND NOT EXISTS (SELECT 1 FROM ipeot.calibrations c WHERE c.instrument_id = i.id);

INSERT INTO ipeot.maintenance_tickets (instrument_id, title, status, opened_by)
SELECT i.id, 'Hydraulic leak under maintenance', 'open', u.id
FROM ipeot.instruments i
CROSS JOIN LATERAL (SELECT id FROM ipeot.users ORDER BY id LIMIT 1) u
WHERE i.code = 'UTM-01'
  AND NOT EXISTS (SELECT 1 FROM ipeot.maintenance_tickets t WHERE t.instrument_id = i.id AND t.status = 'open');

INSERT INTO ipeot.consumables (name, sku, quantity, unit, lab_location_id)
SELECT v.name, v.sku, v.qty, v.unit, l.id
FROM (VALUES
  ('Acetone AR', 'CHEM-ACE-01', 4, 'L', 'LAB-CCSM'),
  ('Tensile grips set', 'MECH-GRIP-02', 2, 'set', 'LAB-CCSM'),
  ('Scale coupons', 'MET-SC-10', 35, 'pcs', 'LAB-PE'),
  ('pH buffer 7.0', 'CHEM-PH7', 8, 'bottle', 'LAB-SFPE'),
  ('Nitrile gloves L', 'PPE-NGL', 120, 'box', 'LAB-PE')
) AS v(name, sku, qty, unit, lab)
JOIN ipeot.lab_locations l ON l.code = v.lab
WHERE NOT EXISTS (SELECT 1 FROM ipeot.consumables c WHERE c.sku = v.sku);

-- Seed samples against the newest projects when the lab is empty.
DO $$
DECLARE
  sample_count int;
  project_rec record;
  method_id bigint;
  sample_id bigint;
  request_id bigint;
  analyst_id bigint;
  idx int := 0;
BEGIN
  SELECT count(*) INTO sample_count FROM ipeot.samples;
  IF sample_count > 0 THEN
    RETURN;
  END IF;

  SELECT id INTO method_id FROM ipeot.test_methods ORDER BY id LIMIT 1;
  SELECT id INTO analyst_id FROM ipeot.users ORDER BY id LIMIT 1;

  FOR project_rec IN
    SELECT id FROM ipeot.projects ORDER BY id DESC LIMIT 6
  LOOP
    idx := idx + 1;
    INSERT INTO ipeot.samples (sample_code, barcode, project_id, received_at, status)
    VALUES (
      'IPEOT-S-2026-' || lpad(idx::text, 4, '0'),
      'IPEOT-S-2026-' || lpad(idx::text, 4, '0'),
      project_rec.id,
      now() - (idx || ' days')::interval,
      CASE idx % 4
        WHEN 0 THEN 'received'
        WHEN 1 THEN 'testing'
        WHEN 2 THEN 'released'
        ELSE 'in_lab'
      END
    )
    RETURNING id INTO sample_id;

    INSERT INTO ipeot.test_requests (sample_id, method_id, requested_by, status)
    VALUES (
      sample_id,
      method_id,
      analyst_id,
      CASE idx % 4
        WHEN 0 THEN 'requested'
        WHEN 1 THEN 'testing'
        WHEN 2 THEN 'completed'
        ELSE 'assigned'
      END
    )
    RETURNING id INTO request_id;

    IF idx % 4 = 2 THEN
      INSERT INTO ipeot.test_results (request_id, analyst_id, result, approval_state, approved_by)
      VALUES (request_id, analyst_id, '{"summary":"Within specification"}'::jsonb, 'approved', analyst_id);
    ELSIF idx % 4 = 1 THEN
      INSERT INTO ipeot.test_results (request_id, analyst_id, result, approval_state)
      VALUES (request_id, analyst_id, '{"summary":"Awaiting review"}'::jsonb, 'pending');
    END IF;
  END LOOP;
END $$;

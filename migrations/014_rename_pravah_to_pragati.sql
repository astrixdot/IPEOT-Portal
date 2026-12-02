-- Rename business schema pravah → pragati (PRAGATI portal branding)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'pravah')
     AND NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'pragati') THEN
    EXECUTE 'ALTER SCHEMA pravah RENAME TO pragati';
  END IF;
END $$;

-- Recreate views that referenced pravah
CREATE OR REPLACE VIEW rpt.v_wc_proposals AS
SELECT
  p.proposal_id,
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
FROM pragati.proposal p
LEFT JOIN master.project_category oc ON oc.category_id = p.original_category_id
LEFT JOIN master.project_category fc ON fc.category_id = p.category_id
LEFT JOIN master.department d ON d.department_id = p.department_id
LEFT JOIN master.project_type pt ON pt.project_type_id = p.project_type_id
LEFT JOIN pragati.proposal_version pv ON pv.version_id = p.current_version_id
LEFT JOIN wf.workflow_instance wi ON wi.instance_id = p.workflow_instance_id
LEFT JOIN wf.workflow_stage ws ON ws.stage_id = wi.current_stage_id;

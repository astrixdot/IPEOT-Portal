-- 048: AWP cycles as recorded in the PCC's files, and the approval route for short-term projects.
-- Scheduled proposal numbers take the cycle financial year. A number already issued
-- with a different year is rewritten, keeping the serial. The sequencers then start
-- after the highest serial so the next submit cannot reuse one of these numbers.
-- Safe to run more than once.
--
-- Sources (folder "Unified IPEOT Portal"):
--   AWP 2026-27: letter ONGC/IPEOT/AWP 2026-27/01 of 12.11.2025 asked for proposals by 15.12.2025.
--                TAC met on 18.04.2026; the Director (Production) approved 186 projects.
--   AWP 2027-28: letter ONGC/IPEOT/AWP 2027-28/01 of 23.11.2026 asks for proposals by 22.12.2026.
--   AWP 2024-25 and 2025-26: no letter with the window dates was found, so their dates are left as they are.
BEGIN;

-- AWP 2024-25, 2025-26 and 2026-27 are finished: each has had its TAC (21.03.2025 for 2025-26, 18.04.2026 for 2026-27).
-- Only one cycle may be open, and that is AWP 2027-28.
UPDATE pragati.awp_cycle
SET status = 'CLOSED', closed_at = COALESCE(closed_at, submission_close_at, now()), updated_at = now()
WHERE cycle_code IN ('AWP-2024-25', 'AWP-2025-26', 'AWP-2026-27') AND status <> 'CLOSED';

-- AWP 2026-27: window 12 Nov to 15 Dec 2025, closed. A window already saved is left as saved.
UPDATE pragati.awp_cycle
SET submission_open_at = COALESCE(submission_open_at, '2025-11-12 10:00+05:30'),
    submission_close_at = COALESCE(submission_close_at, '2025-12-15 17:30+05:30'),
    opened_at = COALESCE(opened_at, '2025-11-12 10:00+05:30'),
    status = 'CLOSED',
    closed_at = COALESCE(closed_at, '2025-12-15 17:30+05:30'),
    updated_at = now()
WHERE cycle_code = 'AWP-2026-27'
  AND (submission_open_at IS NULL OR submission_close_at IS NULL OR opened_at IS NULL OR status <> 'CLOSED');

UPDATE pragati.awp_cycle_window w SET starts_at = c.submission_open_at, ends_at = c.submission_close_at
FROM pragati.awp_cycle c WHERE c.cycle_id = w.cycle_id AND c.cycle_code = 'AWP-2026-27' AND w.window_type = 'SUBMISSION';

INSERT INTO pragati.awp_cycle_window (institute_id, cycle_id, window_type, starts_at, ends_at)
SELECT c.institute_id, c.cycle_id, 'SUBMISSION', c.submission_open_at, c.submission_close_at
FROM pragati.awp_cycle c
WHERE c.cycle_code = 'AWP-2026-27'
  AND NOT EXISTS (SELECT 1 FROM pragati.awp_cycle_window w WHERE w.cycle_id = c.cycle_id AND w.window_type = 'SUBMISSION');

-- AWP 2027-28: opened 23 Nov 2026, proposals due 22 Dec 2026.
INSERT INTO master.financial_year (fy_label, start_date, end_date)
VALUES ('2027-28', '2027-04-01', '2028-03-31')
ON CONFLICT (fy_label) DO NOTHING;

INSERT INTO pragati.awp_cycle (institute_id, cycle_code, fy_id, title, status, submission_open_at, submission_close_at, opened_at, instructions)
SELECT c.institute_id, 'AWP-2027-28', fy.fy_id, 'IPEOT AWP 2027-28',
       CASE WHEN EXISTS (SELECT 1 FROM pragati.awp_cycle o WHERE o.institute_id = c.institute_id AND o.status = 'OPEN') THEN 'DRAFT' ELSE 'OPEN' END,
       '2026-11-23 10:00+05:30', '2026-12-22 17:30+05:30', '2026-11-23 10:00+05:30',
       'Letter ONGC/IPEOT/AWP 2027-28/01 dated 23.11.2026. Coordinators'' meet planned for 20-21 January 2027.'
FROM pragati.awp_cycle c
JOIN master.financial_year fy ON fy.fy_label = '2027-28'
WHERE c.cycle_code = 'AWP-2026-27'
  AND NOT EXISTS (SELECT 1 FROM pragati.awp_cycle x WHERE x.institute_id = c.institute_id AND x.cycle_code = 'AWP-2027-28');

-- An earlier copy of this script left AWP 2027-28 as a draft when another cycle was still open. Open it now,
-- with the letter's dates where none are set. A cycle the PCC has since closed stays closed.
UPDATE pragati.awp_cycle
SET status = 'OPEN',
    submission_open_at = COALESCE(submission_open_at, '2026-11-23 10:00+05:30'),
    submission_close_at = COALESCE(submission_close_at, '2026-12-22 17:30+05:30'),
    opened_at = COALESCE(opened_at, '2026-11-23 10:00+05:30'),
    closed_at = NULL,
    updated_at = now()
WHERE cycle_code = 'AWP-2027-28' AND status = 'DRAFT'
  AND NOT EXISTS (SELECT 1 FROM pragati.awp_cycle o WHERE o.status = 'OPEN' AND o.cycle_code <> 'AWP-2027-28');

INSERT INTO pragati.awp_cycle_window (institute_id, cycle_id, window_type, starts_at, ends_at)
SELECT c.institute_id, c.cycle_id, 'SUBMISSION', c.submission_open_at, c.submission_close_at
FROM pragati.awp_cycle c
WHERE c.cycle_code = 'AWP-2027-28'
  AND NOT EXISTS (SELECT 1 FROM pragati.awp_cycle_window w WHERE w.cycle_id = c.cycle_id AND w.window_type = 'SUBMISSION');

-- Every work centre with a coordinator is invited, as when the PCC opens a cycle on the portal.
INSERT INTO pragati.awp_cycle_work_centre (institute_id, cycle_id, work_centre_id, coordinator_user_id)
SELECT c.institute_id, c.cycle_id, a.work_centre_id, a.user_id
FROM pragati.awp_cycle c
JOIN core.user_role_assignment a ON a.institute_id = c.institute_id AND a.is_active AND a.work_centre_id IS NOT NULL
  AND a.role_id = core.role_id_for('WC_COORDINATOR', c.institute_id)
WHERE c.cycle_code = 'AWP-2027-28'
ON CONFLICT (cycle_id, work_centre_id) DO NOTHING;

-- Short-term projects (BRD Annexure 2): work centre coordinator, PCC, I/C review, then the HOD authorises. No HOI, TAC or Director.
INSERT INTO wf.workflow_definition (institute_id, workflow_code, workflow_name, entity_type)
SELECT d.institute_id, 'AWP_SHORT_TERM', 'Short-term proposal approval', 'PROPOSAL'
FROM wf.workflow_definition d
WHERE d.workflow_code = 'AWP_UNSCHEDULED'
  AND NOT EXISTS (SELECT 1 FROM wf.workflow_definition x WHERE x.institute_id = d.institute_id AND x.workflow_code = 'AWP_SHORT_TERM');

INSERT INTO wf.workflow_stage (institute_id, workflow_id, stage_code, stage_name, seq_no, approver_role_id, tat_hours, reminder_before_hours, escalate_to_role_id, is_final_authority, wc_display_label, wc_progress_step)
SELECT st.institute_id, st.workflow_id, v.code, v.name, v.seq, u.approver_role_id, u.tat_hours, u.reminder_before_hours, u.escalate_to_role_id, v.final, COALESCE(u.wc_display_label, v.name), v.step
FROM wf.workflow_definition st
JOIN wf.workflow_definition un ON un.institute_id = st.institute_id AND un.workflow_code = 'AWP_UNSCHEDULED'
CROSS JOIN (VALUES
  ('SUBMITTED', 'Submitted', 1, false, 1),
  ('PCC_ROUTE', 'PCC routing', 2, false, 2),
  ('IC_REVIEW', 'I/C review', 3, false, 3),
  ('HOD_ENDORSE', 'HOD authorisation', 4, true, 4)
) AS v(code, name, seq, final, step)
LEFT JOIN wf.workflow_stage u ON u.workflow_id = un.workflow_id AND u.stage_code = v.code
WHERE st.workflow_code = 'AWP_SHORT_TERM'
ON CONFLICT (workflow_id, stage_code) DO NOTHING;

-- A scheduled number follows the cycle year, not the calendar year of the submit.
UPDATE pragati.proposal p
   SET proposal_no = overlay(p.proposal_no placing core.period_key(fy.fy_label) from 11 for 5),
       acknowledgement_no = CASE
         WHEN p.acknowledgement_no IS NULL THEN NULL
         WHEN split_part(p.acknowledgement_no, '/', 3) = core.period_key(fy.fy_label) THEN p.acknowledgement_no
         ELSE overlay(p.acknowledgement_no placing core.period_key(fy.fy_label) from 11 for 5)
       END,
       updated_at = now()
  FROM pragati.awp_cycle c
  JOIN master.financial_year fy ON fy.fy_id = c.fy_id
 WHERE p.cycle_id = c.cycle_id
   AND p.proposal_no ~ '^[^/]+/AWP/[0-9]{2}-[0-9]{2}/[0-9]+$'
   AND split_part(p.proposal_no, '/', 3) IS DISTINCT FROM core.period_key(fy.fy_label);

INSERT INTO core.number_series (institute_id, series_code, period_key, last_value, pad_width)
SELECT p.institute_id,
       split_part(p.proposal_no, '/', 2),
       split_part(p.proposal_no, '/', 3),
       max(split_part(p.proposal_no, '/', 4)::int),
       4
  FROM pragati.proposal p
 WHERE p.proposal_no ~ '^[^/]+/(AWP|UNS)/[0-9]{2}-[0-9]{2}/[0-9]+$'
 GROUP BY 1, 2, 3
ON CONFLICT (institute_id, series_code, period_key)
DO UPDATE SET last_value = GREATEST(core.number_series.last_value, EXCLUDED.last_value);

INSERT INTO core.number_series (institute_id, series_code, period_key, last_value, pad_width)
SELECT p.institute_id,
       'ACK',
       split_part(p.acknowledgement_no, '/', 3),
       max(split_part(p.acknowledgement_no, '/', 4)::int),
       4
  FROM pragati.proposal p
 WHERE p.acknowledgement_no ~ '^[^/]+/ACK/[0-9]{2}-[0-9]{2}/[0-9]+$'
 GROUP BY 1, 3
ON CONFLICT (institute_id, series_code, period_key)
DO UPDATE SET last_value = GREATEST(core.number_series.last_value, EXCLUDED.last_value);

COMMIT;

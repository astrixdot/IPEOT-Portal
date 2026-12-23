-- 052: scheduled proposal numbers take the cycle financial year.
-- Four Mehsana proposals on AWP 2027-28 were issued on 23–26 Nov 2026, when the
-- year still came from the calendar financial year 2026-27. Those numbers become
-- 27-28, keeping the serials already issued. The 27-28 sequencers then start
-- after the highest serial so the next submit cannot reuse one of these numbers.
-- Safe to run more than once.

BEGIN;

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

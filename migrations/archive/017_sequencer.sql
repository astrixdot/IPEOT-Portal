-- Document sequencer. core.sequencer defines each series and its format.
-- core.number_series remains the gap-free counter, one row per institute, series and period.
-- A short-term mark does not take a new number; AWP and UNS are the proposal series.
-- ACK is the acknowledgement series.

BEGIN;

CREATE TABLE IF NOT EXISTS core.sequencer (
  sequencer_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institute_id bigint NOT NULL REFERENCES core.institute (institute_id) ON DELETE CASCADE,
  series_code text NOT NULL,
  series_name text NOT NULL,
  number_format text NOT NULL,
  pad_width int NOT NULL DEFAULT 4,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, series_code)
);

INSERT INTO core.sequencer (institute_id, series_code, series_name, number_format, pad_width)
SELECT i.institute_id, v.series_code, v.series_name, '{institute}/{series}/{period}/{n}', 4
FROM core.institute i
CROSS JOIN (VALUES
  ('AWP', 'Scheduled AWP proposal'),
  ('UNS', 'Unscheduled proposal'),
  ('ACK', 'Submission acknowledgement')
) AS v(series_code, series_name)
WHERE NOT EXISTS (
  SELECT 1 FROM core.sequencer s
  WHERE s.institute_id = i.institute_id AND s.series_code = v.series_code
);

CREATE OR REPLACE FUNCTION core.period_key(p_fy_label text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_fy_label ~ '^[0-9]{4}-[0-9]{2}$'
      THEN right(split_part(p_fy_label, '-', 1), 2) || '-' || split_part(p_fy_label, '-', 2)
    ELSE p_fy_label
  END;
$$;

CREATE OR REPLACE FUNCTION core.current_period_key(
  p_institute_id bigint,
  p_on date DEFAULT CURRENT_DATE
) RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_key text;
  v_start int;
  v_year int;
BEGIN
  SELECT core.period_key(fy.fy_label)
    INTO v_key
  FROM master.financial_year fy
  WHERE p_on BETWEEN fy.start_date AND fy.end_date
  ORDER BY fy.start_date
  LIMIT 1;
  IF v_key IS NOT NULL THEN
    RETURN v_key;
  END IF;

  SELECT fiscal_year_start_month INTO v_start
  FROM core.institute
  WHERE institute_id = p_institute_id;
  v_start := COALESCE(v_start, 4);
  v_year := EXTRACT(YEAR FROM p_on)::int;
  IF EXTRACT(MONTH FROM p_on)::int < v_start THEN
    v_year := v_year - 1;
  END IF;
  RETURN lpad((v_year % 100)::text, 2, '0') || '-' || lpad(((v_year + 1) % 100)::text, 2, '0');
END;
$$;

CREATE OR REPLACE FUNCTION core.next_document_no(
  p_institute_id bigint,
  p_series_code text,
  p_period_key text
) RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_format text;
  v_pad int;
  v_code text;
  v_n int;
BEGIN
  SELECT s.number_format, s.pad_width, i.institute_code
    INTO v_format, v_pad, v_code
  FROM core.sequencer s
  JOIN core.institute i ON i.institute_id = s.institute_id
  WHERE s.institute_id = p_institute_id
    AND s.series_code = p_series_code
    AND s.is_active
  FOR UPDATE OF s;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active sequencer % for institute %', p_series_code, p_institute_id
      USING ERRCODE = '23503';
  END IF;

  INSERT INTO core.number_series (institute_id, series_code, period_key, last_value, pad_width)
  VALUES (p_institute_id, p_series_code, p_period_key, 1, v_pad)
  ON CONFLICT (institute_id, series_code, period_key)
  DO UPDATE SET last_value = core.number_series.last_value + 1,
                pad_width = EXCLUDED.pad_width
  RETURNING last_value INTO v_n;

  RETURN replace(
    replace(
      replace(
        replace(v_format, '{institute}', v_code),
        '{series}', p_series_code),
      '{period}', p_period_key),
    '{n}', lpad(v_n::text, v_pad, '0'));
END;
$$;

CREATE OR REPLACE FUNCTION core.next_number(
  p_institute_id bigint,
  p_series_code text,
  p_period_key text,
  p_pad int DEFAULT 4
) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v int;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM core.sequencer s
    WHERE s.institute_id = p_institute_id
      AND s.series_code = p_series_code
      AND s.is_active
  ) THEN
    RAISE EXCEPTION 'No active sequencer % for institute %', p_series_code, p_institute_id
      USING ERRCODE = '23503';
  END IF;

  INSERT INTO core.number_series (institute_id, series_code, period_key, last_value, pad_width)
  VALUES (p_institute_id, p_series_code, p_period_key, 1, p_pad)
  ON CONFLICT (institute_id, series_code, period_key)
  DO UPDATE SET last_value = core.number_series.last_value + 1
  RETURNING last_value INTO v;
  RETURN lpad(v::text, p_pad, '0');
END;
$$;

-- Sit the counters on the highest number already stored, so the next issue does not reuse 0001.
INSERT INTO core.number_series (institute_id, series_code, period_key, last_value, pad_width)
SELECT p.institute_id,
       split_part(p.proposal_no, '/', 2),
       split_part(p.proposal_no, '/', 3),
       max(split_part(p.proposal_no, '/', 4)::int),
       4
FROM pragati.proposal p
WHERE p.proposal_no ~ '^[^/]+/(AWP|UNS)/[^/]+/[0-9]+$'
GROUP BY p.institute_id, split_part(p.proposal_no, '/', 2), split_part(p.proposal_no, '/', 3)
ON CONFLICT (institute_id, series_code, period_key)
DO UPDATE SET last_value = GREATEST(core.number_series.last_value, EXCLUDED.last_value);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'number_series_sequencer_fkey'
  ) THEN
    ALTER TABLE core.number_series
      ADD CONSTRAINT number_series_sequencer_fkey
      FOREIGN KEY (institute_id, series_code)
      REFERENCES core.sequencer (institute_id, series_code);
  END IF;
END $$;

-- Acknowledgements for proposals that were already submitted.
DO $ack$
DECLARE
  r record;
  v_period text;
BEGIN
  FOR r IN
    SELECT proposal_id, institute_id, first_submitted_at::date AS submitted_on
    FROM pragati.proposal
    WHERE acknowledgement_no IS NULL
      AND status <> 'DRAFT'
      AND first_submitted_at IS NOT NULL
    ORDER BY first_submitted_at, proposal_id
  LOOP
    v_period := core.current_period_key(r.institute_id, r.submitted_on);
    UPDATE pragati.proposal
       SET acknowledgement_no = core.next_document_no(r.institute_id, 'ACK', v_period)
     WHERE proposal_id = r.proposal_id
       AND acknowledgement_no IS NULL;
  END LOOP;
END
$ack$;

COMMIT;

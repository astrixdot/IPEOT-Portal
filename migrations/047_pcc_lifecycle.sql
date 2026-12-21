-- 047: the date the Director (Production) approved what a TAC meeting cleared.
-- Safe to run more than once.
BEGIN;
ALTER TABLE pragati.tac_meeting ADD COLUMN IF NOT EXISTS director_approved_on date;

-- An earlier draft of this file also added project closure and accession numbers. They belong to Phase 2.
-- They are taken out only where nothing was recorded in them.
DO $$
DECLARE used boolean := false;
BEGIN
  IF to_regclass('proj.closure_step') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM proj.closure_step)' INTO used;
    IF NOT used THEN DROP TABLE proj.closure_step; END IF;
  END IF;
  DELETE FROM core.sequencer s WHERE s.series_code = 'ACC'
    AND NOT EXISTS (SELECT 1 FROM core.number_series n WHERE n.institute_id = s.institute_id AND n.series_code = 'ACC');
END $$;
COMMIT;

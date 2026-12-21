-- Reverses 047. The Director's approval dates are lost.
BEGIN;
ALTER TABLE pragati.tac_meeting DROP COLUMN IF EXISTS director_approved_on;
COMMIT;

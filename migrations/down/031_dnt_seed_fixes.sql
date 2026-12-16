-- Reverses 031. Restores the Phase 2 role check, which does not count a shared role.

BEGIN;

DROP TABLE IF EXISTS wf.action_receipt;

DELETE FROM wf.workflow_transition t
USING wf.workflow_definition d, core.institute i
WHERE t.workflow_id = d.workflow_id
  AND d.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND (
    d.workflow_code IN ('DNT_CIS_DETAILED', 'DNT_CISO_DETAILED')
    OR t.action_code IN (
      'UNFREEZE', 'ON_HOLD', 'RESUME', 'REQUEST_CIS_DETAILED', 'REQUEST_CISO_DETAILED'
    )
  );

DELETE FROM wf.workflow_stage s
USING wf.workflow_definition d, core.institute i
WHERE s.workflow_id = d.workflow_id
  AND d.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND (
    d.workflow_code IN ('DNT_CIS_DETAILED', 'DNT_CISO_DETAILED')
    OR s.stage_code IN ('EXECUTION_HOLD', 'UAT_HOLD')
  );

DELETE FROM wf.workflow_definition d
USING core.institute i
WHERE d.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND d.workflow_code IN ('DNT_CIS_DETAILED', 'DNT_CISO_DETAILED');

DELETE FROM master.committee_member m
USING master.committee c, core.institute i
WHERE m.committee_id = c.committee_id
  AND c.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND c.committee_code = 'DGC'
  AND NOT EXISTS (SELECT 1 FROM pragati.tac_meeting t WHERE t.committee_id = c.committee_id);

DELETE FROM master.committee c
USING core.institute i
WHERE c.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND c.committee_code = 'DGC'
  AND NOT EXISTS (SELECT 1 FROM pragati.tac_meeting t WHERE t.committee_id = c.committee_id);

UPDATE master.form_field f
SET field_type = 'text', options = NULL
FROM core.institute i
WHERE f.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND f.field_key = 'priority';

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
JOIN core.institute i ON i.institute_id = r.institute_id AND i.institute_code = 'DNT'
JOIN core.permission p ON p.permission_code = 'CHANGE_REQUEST_DECIDE'
WHERE r.role_code = 'WC_COORDINATOR'
ON CONFLICT DO NOTHING;

DROP TRIGGER IF EXISTS p3_user_role_assignment_own_role ON core.user_role_assignment;
DROP FUNCTION IF EXISTS core.refuse_shared_role_when_institute_has_own();

CREATE OR REPLACE FUNCTION core.user_has_role(p_role_code text, p_department_id bigint DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE a.user_id = NULLIF(pg_catalog.current_setting('app.user_id', true), '')::bigint
      AND a.institute_id = NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint
      AND r.institute_id = a.institute_id
      AND r.role_code = p_role_code
      AND a.is_active
      AND a.revoked_at IS NULL
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
      AND (p_department_id IS NULL OR a.department_id = p_department_id)
  );
$fn$;

REVOKE ALL ON FUNCTION core.user_has_role(text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.user_has_role(text, bigint) FROM digi_user;
GRANT EXECUTE ON FUNCTION core.user_has_role(text, bigint) TO pragati_app;

ALTER TABLE pragati.initiative_plan DROP CONSTRAINT IF EXISTS p3_initiative_plan_status_check;
ALTER TABLE pragati.initiative_plan
  ADD CONSTRAINT p1_initiative_plan_status_check
  CHECK (status IN ('INDICATIVE', 'AGREED', 'SUPERSEDED'));

ALTER TABLE master.department DROP CONSTRAINT IF EXISTS p3_department_kind_check;
ALTER TABLE pragati.proposal DROP CONSTRAINT IF EXISTS p3_proposal_priority_check;

COMMIT;

-- 050: login reads the grant that was saved, L-2 can submit unscheduled work,
-- and coordinator handover can be applied only after the named approvals.
-- A privilege an administrator takes away from one assignment is left out of
-- that assignment only. The same permission from another role still counts.
-- Safe to run more than once.

BEGIN;

INSERT INTO core.role_permission (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM core.role r
JOIN core.permission p ON p.permission_code IN ('PROPOSAL_READ', 'PROPOSAL_SUBMIT_UNSCHEDULED', 'NOTIF_READ')
WHERE r.role_code = 'WC_L2'
  AND r.is_active
  AND NOT EXISTS (
    SELECT 1 FROM core.role_permission rp
    WHERE rp.role_id = r.role_id AND rp.permission_id = p.permission_id
  );

CREATE OR REPLACE FUNCTION core.session_principal(p_user_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_home bigint;
  v_hint bigint;
  v_chosen bigint;
  v_count int;
BEGIN
  SELECT u.home_institute_id INTO v_home
  FROM core.user_account u
  WHERE u.user_id = p_user_id AND u.is_active;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  BEGIN
    v_hint := NULLIF(pg_catalog.current_setting('app.institute_id', true), '')::bigint;
  EXCEPTION WHEN OTHERS THEN
    v_hint := NULL;
  END;

  SELECT pg_catalog.count(*)::int INTO v_count
  FROM core.user_institute_membership m
  WHERE m.user_id = p_user_id AND m.status = 'ACTIVE';

  IF v_hint IS NOT NULL AND EXISTS (
    SELECT 1 FROM core.user_institute_membership m
    WHERE m.user_id = p_user_id AND m.institute_id = v_hint AND m.status = 'ACTIVE'
  ) THEN
    v_chosen := v_hint;
  ELSIF v_count = 1 THEN
    SELECT m.institute_id INTO v_chosen
    FROM core.user_institute_membership m
    WHERE m.user_id = p_user_id AND m.status = 'ACTIVE';
  ELSIF v_count = 0 THEN
    v_chosen := v_home;
  ELSE
    v_chosen := NULL;
  END IF;

  RETURN (
    WITH roles AS (
      SELECT r.role_id, r.role_code AS code, r.role_name AS name,
             COALESCE(r.role_scope, 'INSTITUTE') AS scope,
             a.department_id, a.work_centre_id,
             a.is_delegation AS delegated,
             a.delegated_from_assignment_id AS delegated_from,
             a.assignment_id, a.institute_id,
             a.permission_codes, a.scope_installation_ids
      FROM core.user_role_assignment a
      JOIN core.role r ON r.role_id = a.role_id
      WHERE a.user_id = p_user_id
        AND a.is_active
        AND (a.valid_from IS NULL OR a.valid_from <= CURRENT_DATE)
        AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND a.revoked_at IS NULL
        AND (v_chosen IS NULL OR a.institute_id = v_chosen)
    ),
    perms AS (
      SELECT DISTINCT p.permission_code
      FROM roles ro
      JOIN core.role_permission rp ON rp.role_id = ro.role_id
      JOIN core.permission p ON p.permission_id = rp.permission_id
      WHERE (ro.code NOT IN ('L3_PROPOSER', 'WC_L2', 'WC_VIEWER')
         OR COALESCE(pg_catalog.cardinality(ro.permission_codes), 0) = 0
         OR (
           (p.permission_code <> 'PROPOSAL_SUBMIT_UNSCHEDULED' OR 'SUBMIT_UNSCHEDULED' = ANY (ro.permission_codes))
           AND (p.permission_code <> 'HISTORY_READ' OR 'VIEW_REPORTS' = ANY (ro.permission_codes))
           AND (p.permission_code <> 'FEEDBACK_SUBMIT' OR 'GIVE_FEEDBACK' = ANY (ro.permission_codes))
         )
        )
        AND NOT EXISTS (
          SELECT 1 FROM core.assignment_permission_override deny
          WHERE deny.assignment_id = ro.assignment_id
            AND deny.permission_id = p.permission_id
            AND NOT deny.is_granted
        )
      UNION
      SELECT p.permission_code
      FROM roles ro
      JOIN core.assignment_permission_override o ON o.assignment_id = ro.assignment_id AND o.is_granted
      JOIN core.permission p ON p.permission_id = o.permission_id
    )
    SELECT pg_catalog.jsonb_build_object(
      'id', u.user_id,
      'cpf', u.cpf_no,
      'name', u.full_name,
      'email', u.email,
      'departmentId', NULL,
      'workCentreId', u.work_centre_id,
      'instituteId', v_chosen,
      'instituteCode', (SELECT i.institute_code FROM core.institute i WHERE i.institute_id = v_chosen),
      'instituteName', (SELECT i.institute_name FROM core.institute i WHERE i.institute_id = v_chosen),
      'mustChooseInstitute', v_chosen IS NULL AND v_count > 1,
      'memberships', COALESCE((
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'instituteId', m.institute_id,
          'instituteCode', i.institute_code,
          'instituteName', i.institute_name,
          'isDefault', m.is_default
        ) ORDER BY m.is_default DESC, i.institute_code)
        FROM core.user_institute_membership m
        JOIN core.institute i ON i.institute_id = m.institute_id
        WHERE m.user_id = p_user_id
          AND m.status = 'ACTIVE'
      ), '[]'::jsonb),
      'designation', u.designation,
      'orgUnitName', u.org_unit_name,
      'persona', (
        SELECT pe.persona_code FROM roles ro
        JOIN core.role r ON r.role_id = ro.role_id
        JOIN core.persona pe ON pe.persona_id = r.persona_id
        LIMIT 1
      ),
      'roles', COALESCE((
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'code', roles.code, 'name', roles.name, 'scope', roles.scope,
          'departmentId', roles.department_id, 'workCentreId', roles.work_centre_id,
          'delegated', roles.delegated, 'delegatedFrom', roles.delegated_from,
          'installationIds', COALESCE(roles.scope_installation_ids, '{}'::bigint[]),
          'permissionCodes', COALESCE(roles.permission_codes, '{}'::text[])
        ) ORDER BY roles.code)
        FROM roles
      ), '[]'::jsonb),
      'permissions', COALESCE((SELECT pg_catalog.jsonb_agg(permission_code ORDER BY permission_code) FROM perms), '[]'::jsonb)
    )
    FROM core.user_account u
    WHERE u.user_id = p_user_id AND u.is_active
  );
END;
$fn$;

REVOKE ALL ON FUNCTION core.session_principal(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.session_principal(bigint) TO pragati_app;

CREATE OR REPLACE FUNCTION core.apply_handover(p_handover_id bigint, p_actor_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  h core.coordinator_handover%ROWTYPE;
  v_role bigint;
  v_viewer bigint;
  v_outgoing_assignment bigint;
BEGIN
  SELECT * INTO h FROM core.coordinator_handover WHERE handover_id = p_handover_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'handover_not_found';
  END IF;
  IF h.status = 'EFFECTIVE' THEN
    RETURN;
  END IF;
  IF h.status <> 'PENDING_EFFECTIVE' THEN
    RAISE EXCEPTION 'handover_not_ready';
  END IF;
  IF h.effective_from IS NOT NULL AND h.effective_from > CURRENT_DATE THEN
    RETURN;
  END IF;

  v_role := core.role_id_for('WC_COORDINATOR', h.institute_id);
  v_viewer := core.role_id_for('WC_VIEWER', h.institute_id);

  SELECT a.assignment_id INTO v_outgoing_assignment
  FROM core.user_role_assignment a
  WHERE a.institute_id = h.institute_id
    AND a.work_centre_id = h.work_centre_id
    AND a.user_id = h.outgoing_user_id
    AND a.role_id = v_role
    AND a.is_active
    AND a.revoked_at IS NULL
  ORDER BY a.assignment_id DESC
  LIMIT 1;

  IF h.remove_rights_on_effective THEN
    UPDATE core.user_role_assignment
       SET is_active = false,
           valid_to = COALESCE(h.effective_from, CURRENT_DATE),
           updated_at = now(),
           updated_by = p_actor_id
     WHERE assignment_id = v_outgoing_assignment;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM core.user_role_assignment a
    WHERE a.institute_id = h.institute_id
      AND a.work_centre_id = h.work_centre_id
      AND a.user_id = h.incoming_user_id
      AND a.role_id = v_role
      AND a.is_active
      AND a.revoked_at IS NULL
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
  ) THEN
    INSERT INTO core.user_role_assignment (
      institute_id, user_id, role_id, work_centre_id, valid_from, valid_to,
      is_delegation, delegated_from_assignment_id, granted_by_user_id, is_active
    ) VALUES (
      h.institute_id, h.incoming_user_id, v_role, h.work_centre_id,
      COALESCE(h.effective_from, CURRENT_DATE),
      CASE WHEN h.handover_type = 'TEMPORARY' THEN h.temporary_end_date ELSE NULL END,
      h.handover_type = 'TEMPORARY',
      CASE WHEN h.handover_type = 'TEMPORARY' THEN v_outgoing_assignment ELSE NULL END,
      p_actor_id, true
    );
  END IF;

  IF h.remove_rights_on_effective AND COALESCE(h.retain_viewer_days, 0) > 0 AND v_viewer IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM core.user_role_assignment a
      WHERE a.institute_id = h.institute_id
        AND a.work_centre_id = h.work_centre_id
        AND a.user_id = h.outgoing_user_id
        AND a.role_id = v_viewer
        AND a.is_active
        AND a.revoked_at IS NULL
    ) THEN
      INSERT INTO core.user_role_assignment (
        institute_id, user_id, role_id, work_centre_id, valid_from, valid_to,
        granted_by_user_id, is_active, scope_label, permission_codes
      ) VALUES (
        h.institute_id, h.outgoing_user_id, v_viewer, h.work_centre_id,
        COALESCE(h.effective_from, CURRENT_DATE),
        COALESCE(h.effective_from, CURRENT_DATE) + h.retain_viewer_days,
        p_actor_id, true, 'Whole work centre', ARRAY['VIEW_REPORTS']
      );
    END IF;
  END IF;

  UPDATE pragati.awp_cycle_work_centre
     SET coordinator_user_id = h.incoming_user_id
   WHERE work_centre_id = h.work_centre_id
     AND cycle_id IN (SELECT cycle_id FROM pragati.awp_cycle WHERE status = 'OPEN' AND institute_id = h.institute_id);

  UPDATE core.coordinator_handover
     SET status = 'EFFECTIVE', updated_at = now(), updated_by = p_actor_id
   WHERE handover_id = h.handover_id;

  IF h.workflow_instance_id IS NOT NULL THEN
    UPDATE wf.workflow_instance wi
       SET current_stage_id = s.stage_id, status = 'COMPLETED', completed_at = now()
      FROM wf.workflow_stage s
     WHERE wi.instance_id = h.workflow_instance_id
       AND s.workflow_id = wi.workflow_id
       AND s.stage_code = 'EFFECTIVE';
  END IF;

  INSERT INTO audit.audit_log (institute_id, actor_user_id, action, schema_name, entity_type, entity_id, new_values)
  VALUES (h.institute_id, p_actor_id, 'HANDOVER_EFFECTIVE', 'core', 'coordinator_handover', h.handover_id::text,
          pg_catalog.jsonb_build_object('incomingUserId', h.incoming_user_id, 'type', h.handover_type));
END;
$fn$;

CREATE OR REPLACE FUNCTION core.return_temporary_handover(p_handover_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  h core.coordinator_handover%ROWTYPE;
  v_role bigint;
BEGIN
  SELECT * INTO h FROM core.coordinator_handover WHERE handover_id = p_handover_id FOR UPDATE;
  IF NOT FOUND OR h.status <> 'EFFECTIVE' OR h.handover_type <> 'TEMPORARY' THEN
    RETURN;
  END IF;
  IF h.temporary_end_date IS NULL OR h.temporary_end_date >= CURRENT_DATE THEN
    RETURN;
  END IF;

  v_role := core.role_id_for('WC_COORDINATOR', h.institute_id);

  UPDATE core.user_role_assignment
     SET is_active = false, valid_to = h.temporary_end_date, updated_at = now()
   WHERE institute_id = h.institute_id
     AND work_centre_id = h.work_centre_id
     AND user_id = h.incoming_user_id
     AND role_id = v_role
     AND is_delegation
     AND is_active
     AND revoked_at IS NULL;

  UPDATE core.user_role_assignment
     SET is_active = true, valid_to = NULL, revoked_at = NULL, updated_at = now()
   WHERE institute_id = h.institute_id
     AND work_centre_id = h.work_centre_id
     AND user_id = h.outgoing_user_id
     AND role_id = v_role
     AND assignment_id = (
       SELECT a.assignment_id FROM core.user_role_assignment a
       WHERE a.institute_id = h.institute_id AND a.work_centre_id = h.work_centre_id
         AND a.user_id = h.outgoing_user_id AND a.role_id = v_role
       ORDER BY a.assignment_id DESC LIMIT 1
     );

  UPDATE pragati.awp_cycle_work_centre
     SET coordinator_user_id = h.outgoing_user_id
   WHERE work_centre_id = h.work_centre_id
     AND cycle_id IN (SELECT cycle_id FROM pragati.awp_cycle WHERE status = 'OPEN' AND institute_id = h.institute_id);

  UPDATE core.coordinator_handover
     SET status = 'RETURNED', updated_at = now()
   WHERE handover_id = h.handover_id;

  INSERT INTO audit.audit_log (institute_id, actor_user_id, action, schema_name, entity_type, entity_id, new_values)
  VALUES (h.institute_id, h.outgoing_user_id, 'HANDOVER_RETURNED', 'core', 'coordinator_handover', h.handover_id::text,
          pg_catalog.jsonb_build_object('temporaryEnd', h.temporary_end_date));
END;
$fn$;

CREATE OR REPLACE FUNCTION core.apply_due_handovers()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT handover_id, updated_by
    FROM core.coordinator_handover
    WHERE status = 'PENDING_EFFECTIVE'
      AND (effective_from IS NULL OR effective_from <= CURRENT_DATE)
  LOOP
    PERFORM core.apply_handover(r.handover_id, r.updated_by);
    n := n + 1;
  END LOOP;

  FOR r IN
    SELECT handover_id
    FROM core.coordinator_handover
    WHERE status = 'EFFECTIVE'
      AND handover_type = 'TEMPORARY'
      AND temporary_end_date IS NOT NULL
      AND temporary_end_date < CURRENT_DATE
  LOOP
    PERFORM core.return_temporary_handover(r.handover_id);
    n := n + 1;
  END LOOP;

  RETURN n;
END;
$fn$;

REVOKE ALL ON FUNCTION core.apply_handover(bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.return_temporary_handover(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.apply_due_handovers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.apply_handover(bigint, bigint) TO pragati_app;
GRANT EXECUTE ON FUNCTION core.return_temporary_handover(bigint) TO pragati_app;
GRANT EXECUTE ON FUNCTION core.apply_due_handovers() TO pragati_app;

COMMIT;

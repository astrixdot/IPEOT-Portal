-- 049: a PCC return was notified only to the coordinator id stored on the proposal.
-- That id can be an earlier coordinator, so the person who submitted the proposal
-- never saw the return or the PCC comment in Workspace.
-- Safe to run more than once.

BEGIN;

INSERT INTO notif.notification (
  institute_id, user_id, event_code, channel, subject, body, entity_type, entity_id, status, notification_type
)
SELECT DISTINCT
  p.institute_id,
  recipient.user_id,
  'RETURNED',
  'IN_APP',
  'Proposal returned',
  e.remarks,
  'PROPOSAL',
  p.proposal_id,
  'UNREAD',
  'Review'
FROM pragati.proposal p
JOIN wf.workflow_event_log e
  ON e.instance_id = p.workflow_instance_id
 AND e.action_code = 'RETURN'
JOIN LATERAL (
  SELECT a.user_id
  FROM core.user_role_assignment a
  JOIN core.role r ON r.role_id = a.role_id
  WHERE a.institute_id = p.institute_id
    AND r.role_code = 'WC_COORDINATOR'
    AND a.work_centre_id = p.work_centre_id
    AND a.is_active
    AND a.revoked_at IS NULL
    AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
  UNION
  SELECT p.submitted_by
  WHERE p.submitted_by IS NOT NULL
  UNION
  SELECT p.wc_coordinator_user_id
  WHERE p.wc_coordinator_user_id IS NOT NULL
) recipient ON true
WHERE p.status = 'RETURNED'
  AND p.institute_id = 100068
  AND e.remarks IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM notif.notification n
    WHERE n.user_id = recipient.user_id
      AND n.entity_type = 'PROPOSAL'
      AND n.entity_id = p.proposal_id
      AND n.event_code = 'RETURNED'
      AND n.body IS NOT DISTINCT FROM e.remarks
  );

COMMIT;

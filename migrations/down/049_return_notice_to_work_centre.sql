-- Removes the return notices that 049 copied to coordinators who were not the
-- coordinator id stored on the proposal. The original notice to that coordinator stays.
BEGIN;

DELETE FROM notif.notification n
USING pragati.proposal p
WHERE n.entity_type = 'PROPOSAL'
  AND n.entity_id = p.proposal_id
  AND n.event_code = 'RETURNED'
  AND n.subject = 'Proposal returned'
  AND p.institute_id = 100068
  AND n.user_id IS DISTINCT FROM p.wc_coordinator_user_id
  AND EXISTS (
    SELECT 1
    FROM wf.workflow_event_log e
    WHERE e.instance_id = p.workflow_instance_id
      AND e.action_code = 'RETURN'
      AND e.remarks IS NOT DISTINCT FROM n.body
  );

COMMIT;

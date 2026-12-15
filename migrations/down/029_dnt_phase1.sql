-- Reverse 029. Drops the D&T tables, the portfolio view, the confidentiality
-- rule, and the checks added to existing tables. Does not touch IPEOT rows
-- beyond removing the new columns and constraints.
BEGIN;

DROP INDEX IF EXISTS p1_user_role_assignment_active_user_role;

DROP VIEW IF EXISTS rpt.v_dgc_portfolio;

DROP TABLE IF EXISTS pragati.plan_milestone;
ALTER TABLE pragati.initiative_plan DROP CONSTRAINT IF EXISTS p1_initiative_plan_change_request_fkey;
DROP TABLE IF EXISTS pragati.schedule_change_request;
DROP TABLE IF EXISTS pragati.initiative_review;
DROP TABLE IF EXISTS pragati.initiative_workstream;
DROP TABLE IF EXISTS pragati.initiative_plan;

DROP FUNCTION IF EXISTS pragati.initiative_review_set_confidentiality();

DROP POLICY IF EXISTS p1_document_restricted ON doc.document;
ALTER TABLE doc.document DROP CONSTRAINT IF EXISTS p1_document_confidentiality_check;
ALTER TABLE doc.document DROP COLUMN IF EXISTS confidentiality;

ALTER TABLE pragati.tac_decision DROP CONSTRAINT IF EXISTS p1_tac_decision_decision_check;
ALTER TABLE pragati.tac_decision DROP CONSTRAINT IF EXISTS p1_tac_decision_inst_pk;
ALTER TABLE pragati.tac_decision DROP CONSTRAINT IF EXISTS tac_decision_agenda_item_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS p0_tac_decision_agenda_key ON pragati.tac_decision (agenda_item_id);

ALTER TABLE pragati.tac_agenda_item DROP CONSTRAINT IF EXISTS p1_tac_agenda_item_carried_from_fkey;
ALTER TABLE pragati.tac_agenda_item DROP COLUMN IF EXISTS carried_from_agenda_item_id;

ALTER TABLE pragati.proposal_officer DROP CONSTRAINT IF EXISTS p1_proposal_officer_officer_level_check;

ALTER TABLE pragati.proposal DROP CONSTRAINT IF EXISTS p1_proposal_implementation_mode_check;
ALTER TABLE pragati.proposal DROP COLUMN IF EXISTS implementation_mode;
ALTER TABLE pragati.proposal DROP COLUMN IF EXISTS priority;

ALTER TABLE wf.workflow_stage DROP CONSTRAINT IF EXISTS p1_workflow_stage_stage_type_check;

ALTER TABLE wf.workflow_instance DROP CONSTRAINT IF EXISTS p1_workflow_instance_parent_fkey;
ALTER TABLE wf.workflow_instance DROP COLUMN IF EXISTS parent_instance_id;
ALTER TABLE wf.workflow_instance DROP COLUMN IF EXISTS branch_code;

DROP FUNCTION IF EXISTS core.user_has_role(text, bigint);

COMMIT;

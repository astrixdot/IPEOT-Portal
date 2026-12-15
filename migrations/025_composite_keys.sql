-- Phase 0 composite foreign keys and missing unique keys.
-- Each new foreign key is added NOT VALID and then validated.
-- A failed validation is recorded in audit.phase0_constraint_report and the constraint stays NOT VALID.
-- No rows are updated or deleted. Row-level security is not enabled.
BEGIN;

CREATE TABLE IF NOT EXISTS audit.phase0_constraint_report (
  report_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item text NOT NULL,
  status text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  noted_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON audit.phase0_constraint_report TO pragati_app;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_core_user_role_assignment_inst_pk') THEN
    ALTER TABLE core.user_role_assignment ADD CONSTRAINT p0_core_user_role_assignment_inst_pk UNIQUE (institute_id, assignment_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_doc_document_inst_pk') THEN
    ALTER TABLE doc.document ADD CONSTRAINT p0_doc_document_inst_pk UNIQUE (institute_id, document_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_integ_external_system_inst_pk') THEN
    ALTER TABLE integ.external_system ADD CONSTRAINT p0_integ_external_system_inst_pk UNIQUE (institute_id, system_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_committee_inst_pk') THEN
    ALTER TABLE master.committee ADD CONSTRAINT p0_master_committee_inst_pk UNIQUE (institute_id, committee_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_department_inst_pk') THEN
    ALTER TABLE master.department ADD CONSTRAINT p0_master_department_inst_pk UNIQUE (institute_id, department_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_project_category_inst_pk') THEN
    ALTER TABLE master.project_category ADD CONSTRAINT p0_master_project_category_inst_pk UNIQUE (institute_id, category_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_project_type_inst_pk') THEN
    ALTER TABLE master.project_type ADD CONSTRAINT p0_master_project_type_inst_pk UNIQUE (institute_id, project_type_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_notif_notification_inst_pk') THEN
    ALTER TABLE notif.notification ADD CONSTRAINT p0_notif_notification_inst_pk UNIQUE (institute_id, notification_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_pragati_awp_consolidation_inst_pk') THEN
    ALTER TABLE pragati.awp_consolidation ADD CONSTRAINT p0_pragati_awp_consolidation_inst_pk UNIQUE (institute_id, awp_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_pragati_awp_cycle_inst_pk') THEN
    ALTER TABLE pragati.awp_cycle ADD CONSTRAINT p0_pragati_awp_cycle_inst_pk UNIQUE (institute_id, cycle_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_pragati_awp_submission_inst_pk') THEN
    ALTER TABLE pragati.awp_submission ADD CONSTRAINT p0_pragati_awp_submission_inst_pk UNIQUE (institute_id, submission_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_pragati_proposal_inst_pk') THEN
    ALTER TABLE pragati.proposal ADD CONSTRAINT p0_pragati_proposal_inst_pk UNIQUE (institute_id, proposal_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_pragati_proposal_version_inst_pk') THEN
    ALTER TABLE pragati.proposal_version ADD CONSTRAINT p0_pragati_proposal_version_inst_pk UNIQUE (institute_id, version_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_pragati_tac_agenda_item_inst_pk') THEN
    ALTER TABLE pragati.tac_agenda_item ADD CONSTRAINT p0_pragati_tac_agenda_item_inst_pk UNIQUE (institute_id, agenda_item_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_pragati_tac_meeting_inst_pk') THEN
    ALTER TABLE pragati.tac_meeting ADD CONSTRAINT p0_pragati_tac_meeting_inst_pk UNIQUE (institute_id, meeting_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_wf_workflow_definition_inst_pk') THEN
    ALTER TABLE wf.workflow_definition ADD CONSTRAINT p0_wf_workflow_definition_inst_pk UNIQUE (institute_id, workflow_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_wf_workflow_instance_inst_pk') THEN
    ALTER TABLE wf.workflow_instance ADD CONSTRAINT p0_wf_workflow_instance_inst_pk UNIQUE (institute_id, instance_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_wf_workflow_stage_inst_pk') THEN
    ALTER TABLE wf.workflow_stage ADD CONSTRAINT p0_wf_workflow_stage_inst_pk UNIQUE (institute_id, stage_id);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'assignment_permission_override_assignment_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE core.assignment_permission_override DROP CONSTRAINT assignment_permission_override_assignment_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assignment_permission_override_assignment_id_fkey') THEN
    ALTER TABLE core.assignment_permission_override
      ADD CONSTRAINT assignment_permission_override_assignment_id_fkey
      FOREIGN KEY (institute_id, assignment_id)
      REFERENCES core.user_role_assignment (institute_id, assignment_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_role_assignment_delegated_from_assignment_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE core.user_role_assignment DROP CONSTRAINT user_role_assignment_delegated_from_assignment_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_role_assignment_delegated_from_assignment_id_fkey') THEN
    ALTER TABLE core.user_role_assignment
      ADD CONSTRAINT user_role_assignment_delegated_from_assignment_id_fkey
      FOREIGN KEY (institute_id, delegated_from_assignment_id)
      REFERENCES core.user_role_assignment (institute_id, assignment_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_role_assignment_department_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE core.user_role_assignment DROP CONSTRAINT user_role_assignment_department_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_role_assignment_department_id_fkey') THEN
    ALTER TABLE core.user_role_assignment
      ADD CONSTRAINT user_role_assignment_department_id_fkey
      FOREIGN KEY (institute_id, department_id)
      REFERENCES master.department (institute_id, department_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'document_version_document_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE doc.document_version DROP CONSTRAINT document_version_document_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'document_version_document_id_fkey') THEN
    ALTER TABLE doc.document_version
      ADD CONSTRAINT document_version_document_id_fkey
      FOREIGN KEY (institute_id, document_id)
      REFERENCES doc.document (institute_id, document_id)
      ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'entity_document_document_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE doc.entity_document DROP CONSTRAINT entity_document_document_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'entity_document_document_id_fkey') THEN
    ALTER TABLE doc.entity_document
      ADD CONSTRAINT entity_document_document_id_fkey
      FOREIGN KEY (institute_id, document_id)
      REFERENCES doc.document (institute_id, document_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'outbox_message_system_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE integ.outbox_message DROP CONSTRAINT outbox_message_system_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outbox_message_system_id_fkey') THEN
    ALTER TABLE integ.outbox_message
      ADD CONSTRAINT outbox_message_system_id_fkey
      FOREIGN KEY (institute_id, system_id)
      REFERENCES integ.external_system (institute_id, system_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'category_submitter_role_category_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE master.category_submitter_role DROP CONSTRAINT category_submitter_role_category_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'category_submitter_role_category_id_fkey') THEN
    ALTER TABLE master.category_submitter_role
      ADD CONSTRAINT category_submitter_role_category_id_fkey
      FOREIGN KEY (institute_id, category_id)
      REFERENCES master.project_category (institute_id, category_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'committee_member_committee_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE master.committee_member DROP CONSTRAINT committee_member_committee_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'committee_member_committee_id_fkey') THEN
    ALTER TABLE master.committee_member
      ADD CONSTRAINT committee_member_committee_id_fkey
      FOREIGN KEY (institute_id, committee_id)
      REFERENCES master.committee (institute_id, committee_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'department_parent_department_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE master.department DROP CONSTRAINT department_parent_department_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'department_parent_department_id_fkey') THEN
    ALTER TABLE master.department
      ADD CONSTRAINT department_parent_department_id_fkey
      FOREIGN KEY (institute_id, parent_department_id)
      REFERENCES master.department (institute_id, department_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_type_department_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE master.project_type DROP CONSTRAINT project_type_department_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_type_department_id_fkey') THEN
    ALTER TABLE master.project_type
      ADD CONSTRAINT project_type_department_id_fkey
      FOREIGN KEY (institute_id, department_id)
      REFERENCES master.department (institute_id, department_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_form_field_project_type_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE master.proposal_form_field DROP CONSTRAINT proposal_form_field_project_type_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_form_field_project_type_id_fkey') THEN
    ALTER TABLE master.proposal_form_field
      ADD CONSTRAINT proposal_form_field_project_type_id_fkey
      FOREIGN KEY (institute_id, project_type_id)
      REFERENCES master.project_type (institute_id, project_type_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'notification_action_document_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE notif.notification_action DROP CONSTRAINT notification_action_document_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_action_document_id_fkey') THEN
    ALTER TABLE notif.notification_action
      ADD CONSTRAINT notification_action_document_id_fkey
      FOREIGN KEY (institute_id, document_id)
      REFERENCES doc.document (institute_id, document_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'notification_action_notification_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE notif.notification_action DROP CONSTRAINT notification_action_notification_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_action_notification_id_fkey') THEN
    ALTER TABLE notif.notification_action
      ADD CONSTRAINT notification_action_notification_id_fkey
      FOREIGN KEY (institute_id, notification_id)
      REFERENCES notif.notification (institute_id, notification_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_consolidation_cycle_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_consolidation DROP CONSTRAINT awp_consolidation_cycle_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_consolidation_cycle_id_fkey') THEN
    ALTER TABLE pragati.awp_consolidation
      ADD CONSTRAINT awp_consolidation_cycle_id_fkey
      FOREIGN KEY (institute_id, cycle_id)
      REFERENCES pragati.awp_cycle (institute_id, cycle_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_consolidation_pdf_document_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_consolidation DROP CONSTRAINT awp_consolidation_pdf_document_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_consolidation_pdf_document_id_fkey') THEN
    ALTER TABLE pragati.awp_consolidation
      ADD CONSTRAINT awp_consolidation_pdf_document_id_fkey
      FOREIGN KEY (institute_id, pdf_document_id)
      REFERENCES doc.document (institute_id, document_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_cycle_template_document_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_cycle DROP CONSTRAINT awp_cycle_template_document_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_cycle_template_document_id_fkey') THEN
    ALTER TABLE pragati.awp_cycle
      ADD CONSTRAINT awp_cycle_template_document_id_fkey
      FOREIGN KEY (institute_id, template_document_id)
      REFERENCES doc.document (institute_id, document_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_cycle_window_cycle_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_cycle_window DROP CONSTRAINT awp_cycle_window_cycle_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_cycle_window_cycle_id_fkey') THEN
    ALTER TABLE pragati.awp_cycle_window
      ADD CONSTRAINT awp_cycle_window_cycle_id_fkey
      FOREIGN KEY (institute_id, cycle_id)
      REFERENCES pragati.awp_cycle (institute_id, cycle_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_cycle_window_department_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_cycle_window DROP CONSTRAINT awp_cycle_window_department_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_cycle_window_department_id_fkey') THEN
    ALTER TABLE pragati.awp_cycle_window
      ADD CONSTRAINT awp_cycle_window_department_id_fkey
      FOREIGN KEY (institute_id, department_id)
      REFERENCES master.department (institute_id, department_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_cycle_work_centre_cycle_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_cycle_work_centre DROP CONSTRAINT awp_cycle_work_centre_cycle_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_cycle_work_centre_cycle_id_fkey') THEN
    ALTER TABLE pragati.awp_cycle_work_centre
      ADD CONSTRAINT awp_cycle_work_centre_cycle_id_fkey
      FOREIGN KEY (institute_id, cycle_id)
      REFERENCES pragati.awp_cycle (institute_id, cycle_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_item_awp_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_item DROP CONSTRAINT awp_item_awp_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_item_awp_id_fkey') THEN
    ALTER TABLE pragati.awp_item
      ADD CONSTRAINT awp_item_awp_id_fkey
      FOREIGN KEY (institute_id, awp_id)
      REFERENCES pragati.awp_consolidation (institute_id, awp_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_item_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_item DROP CONSTRAINT awp_item_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_item_proposal_id_fkey') THEN
    ALTER TABLE pragati.awp_item
      ADD CONSTRAINT awp_item_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_item_version_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_item DROP CONSTRAINT awp_item_version_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_item_version_id_fkey') THEN
    ALTER TABLE pragati.awp_item
      ADD CONSTRAINT awp_item_version_id_fkey
      FOREIGN KEY (institute_id, version_id)
      REFERENCES pragati.proposal_version (institute_id, version_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_publication_awp_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_publication DROP CONSTRAINT awp_publication_awp_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_publication_awp_id_fkey') THEN
    ALTER TABLE pragati.awp_publication
      ADD CONSTRAINT awp_publication_awp_id_fkey
      FOREIGN KEY (institute_id, awp_id)
      REFERENCES pragati.awp_consolidation (institute_id, awp_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_submission_cycle_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_submission DROP CONSTRAINT awp_submission_cycle_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_submission_cycle_id_fkey') THEN
    ALTER TABLE pragati.awp_submission
      ADD CONSTRAINT awp_submission_cycle_id_fkey
      FOREIGN KEY (institute_id, cycle_id)
      REFERENCES pragati.awp_cycle (institute_id, cycle_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'awp_submission_source_document_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.awp_submission DROP CONSTRAINT awp_submission_source_document_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'awp_submission_source_document_id_fkey') THEN
    ALTER TABLE pragati.awp_submission
      ADD CONSTRAINT awp_submission_source_document_id_fkey
      FOREIGN KEY (institute_id, source_document_id)
      REFERENCES doc.document (institute_id, document_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_category_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal DROP CONSTRAINT proposal_category_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_category_id_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT proposal_category_id_fkey
      FOREIGN KEY (institute_id, category_id)
      REFERENCES master.project_category (institute_id, category_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_clarification_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_clarification DROP CONSTRAINT proposal_clarification_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_clarification_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal_clarification
      ADD CONSTRAINT proposal_clarification_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_clarification_version_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_clarification DROP CONSTRAINT proposal_clarification_version_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_clarification_version_id_fkey') THEN
    ALTER TABLE pragati.proposal_clarification
      ADD CONSTRAINT proposal_clarification_version_id_fkey
      FOREIGN KEY (institute_id, version_id)
      REFERENCES pragati.proposal_version (institute_id, version_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_cycle_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal DROP CONSTRAINT proposal_cycle_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_cycle_id_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT proposal_cycle_id_fkey
      FOREIGN KEY (institute_id, cycle_id)
      REFERENCES pragati.awp_cycle (institute_id, cycle_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_department_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal DROP CONSTRAINT proposal_department_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_department_id_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT proposal_department_id_fkey
      FOREIGN KEY (institute_id, department_id)
      REFERENCES master.department (institute_id, department_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_equipment_version_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_equipment DROP CONSTRAINT proposal_equipment_version_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_equipment_version_id_fkey') THEN
    ALTER TABLE pragati.proposal_equipment
      ADD CONSTRAINT proposal_equipment_version_id_fkey
      FOREIGN KEY (institute_id, version_id)
      REFERENCES pragati.proposal_version (institute_id, version_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_follow_up_of_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal DROP CONSTRAINT proposal_follow_up_of_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_follow_up_of_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT proposal_follow_up_of_proposal_id_fkey
      FOREIGN KEY (institute_id, follow_up_of_proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_officer_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_officer DROP CONSTRAINT proposal_officer_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_officer_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal_officer
      ADD CONSTRAINT proposal_officer_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_original_category_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal DROP CONSTRAINT proposal_original_category_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_original_category_id_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT proposal_original_category_id_fkey
      FOREIGN KEY (institute_id, original_category_id)
      REFERENCES master.project_category (institute_id, category_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_project_type_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal DROP CONSTRAINT proposal_project_type_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_project_type_id_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT proposal_project_type_id_fkey
      FOREIGN KEY (institute_id, project_type_id)
      REFERENCES master.project_type (institute_id, project_type_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_schedule_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_schedule DROP CONSTRAINT proposal_schedule_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_schedule_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal_schedule
      ADD CONSTRAINT proposal_schedule_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_section_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_section DROP CONSTRAINT proposal_section_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_section_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal_section
      ADD CONSTRAINT proposal_section_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_section_snapshot_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_section_snapshot DROP CONSTRAINT proposal_section_snapshot_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_section_snapshot_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal_section_snapshot
      ADD CONSTRAINT proposal_section_snapshot_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_section_snapshot_version_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_section_snapshot DROP CONSTRAINT proposal_section_snapshot_version_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_section_snapshot_version_id_fkey') THEN
    ALTER TABLE pragati.proposal_section_snapshot
      ADD CONSTRAINT proposal_section_snapshot_version_id_fkey
      FOREIGN KEY (institute_id, version_id)
      REFERENCES pragati.proposal_version (institute_id, version_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_section_version_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_section DROP CONSTRAINT proposal_section_version_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_section_version_id_fkey') THEN
    ALTER TABLE pragati.proposal_section
      ADD CONSTRAINT proposal_section_version_id_fkey
      FOREIGN KEY (institute_id, version_id)
      REFERENCES pragati.proposal_version (institute_id, version_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_submission_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal DROP CONSTRAINT proposal_submission_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_submission_id_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT proposal_submission_id_fkey
      FOREIGN KEY (institute_id, submission_id)
      REFERENCES pragati.awp_submission (institute_id, submission_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_submission_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_submission DROP CONSTRAINT proposal_submission_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_submission_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal_submission
      ADD CONSTRAINT proposal_submission_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_submission_version_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_submission DROP CONSTRAINT proposal_submission_version_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_submission_version_id_fkey') THEN
    ALTER TABLE pragati.proposal_submission
      ADD CONSTRAINT proposal_submission_version_id_fkey
      FOREIGN KEY (institute_id, version_id)
      REFERENCES pragati.proposal_version (institute_id, version_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_team_member_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_team_member DROP CONSTRAINT proposal_team_member_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_team_member_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal_team_member
      ADD CONSTRAINT proposal_team_member_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_version_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_version DROP CONSTRAINT proposal_version_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_version_proposal_id_fkey') THEN
    ALTER TABLE pragati.proposal_version
      ADD CONSTRAINT proposal_version_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposal_version_source_document_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_version DROP CONSTRAINT proposal_version_source_document_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_version_source_document_id_fkey') THEN
    ALTER TABLE pragati.proposal_version
      ADD CONSTRAINT proposal_version_source_document_id_fkey
      FOREIGN KEY (institute_id, source_document_id)
      REFERENCES doc.document (institute_id, document_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'submission_import_row_department_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.submission_import_row DROP CONSTRAINT submission_import_row_department_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'submission_import_row_department_id_fkey') THEN
    ALTER TABLE pragati.submission_import_row
      ADD CONSTRAINT submission_import_row_department_id_fkey
      FOREIGN KEY (institute_id, department_id)
      REFERENCES master.department (institute_id, department_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'submission_import_row_project_type_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.submission_import_row DROP CONSTRAINT submission_import_row_project_type_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'submission_import_row_project_type_id_fkey') THEN
    ALTER TABLE pragati.submission_import_row
      ADD CONSTRAINT submission_import_row_project_type_id_fkey
      FOREIGN KEY (institute_id, project_type_id)
      REFERENCES master.project_type (institute_id, project_type_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'submission_import_row_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.submission_import_row DROP CONSTRAINT submission_import_row_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'submission_import_row_proposal_id_fkey') THEN
    ALTER TABLE pragati.submission_import_row
      ADD CONSTRAINT submission_import_row_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'submission_import_row_submission_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.submission_import_row DROP CONSTRAINT submission_import_row_submission_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'submission_import_row_submission_id_fkey') THEN
    ALTER TABLE pragati.submission_import_row
      ADD CONSTRAINT submission_import_row_submission_id_fkey
      FOREIGN KEY (institute_id, submission_id)
      REFERENCES pragati.awp_submission (institute_id, submission_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tac_agenda_item_meeting_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.tac_agenda_item DROP CONSTRAINT tac_agenda_item_meeting_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tac_agenda_item_meeting_id_fkey') THEN
    ALTER TABLE pragati.tac_agenda_item
      ADD CONSTRAINT tac_agenda_item_meeting_id_fkey
      FOREIGN KEY (institute_id, meeting_id)
      REFERENCES pragati.tac_meeting (institute_id, meeting_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tac_agenda_item_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.tac_agenda_item DROP CONSTRAINT tac_agenda_item_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tac_agenda_item_proposal_id_fkey') THEN
    ALTER TABLE pragati.tac_agenda_item
      ADD CONSTRAINT tac_agenda_item_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tac_agenda_item_version_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.tac_agenda_item DROP CONSTRAINT tac_agenda_item_version_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tac_agenda_item_version_id_fkey') THEN
    ALTER TABLE pragati.tac_agenda_item
      ADD CONSTRAINT tac_agenda_item_version_id_fkey
      FOREIGN KEY (institute_id, version_id)
      REFERENCES pragati.proposal_version (institute_id, version_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tac_decision_agenda_item_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.tac_decision DROP CONSTRAINT tac_decision_agenda_item_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tac_decision_agenda_item_id_fkey') THEN
    ALTER TABLE pragati.tac_decision
      ADD CONSTRAINT tac_decision_agenda_item_id_fkey
      FOREIGN KEY (institute_id, agenda_item_id)
      REFERENCES pragati.tac_agenda_item (institute_id, agenda_item_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tac_meeting_attendee_meeting_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.tac_meeting_attendee DROP CONSTRAINT tac_meeting_attendee_meeting_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tac_meeting_attendee_meeting_id_fkey') THEN
    ALTER TABLE pragati.tac_meeting_attendee
      ADD CONSTRAINT tac_meeting_attendee_meeting_id_fkey
      FOREIGN KEY (institute_id, meeting_id)
      REFERENCES pragati.tac_meeting (institute_id, meeting_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tac_meeting_committee_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.tac_meeting DROP CONSTRAINT tac_meeting_committee_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tac_meeting_committee_id_fkey') THEN
    ALTER TABLE pragati.tac_meeting
      ADD CONSTRAINT tac_meeting_committee_id_fkey
      FOREIGN KEY (institute_id, committee_id)
      REFERENCES master.committee (institute_id, committee_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tac_meeting_cycle_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.tac_meeting DROP CONSTRAINT tac_meeting_cycle_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tac_meeting_cycle_id_fkey') THEN
    ALTER TABLE pragati.tac_meeting
      ADD CONSTRAINT tac_meeting_cycle_id_fkey
      FOREIGN KEY (institute_id, cycle_id)
      REFERENCES pragati.awp_cycle (institute_id, cycle_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tac_meeting_minutes_document_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.tac_meeting DROP CONSTRAINT tac_meeting_minutes_document_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tac_meeting_minutes_document_id_fkey') THEN
    ALTER TABLE pragati.tac_meeting
      ADD CONSTRAINT tac_meeting_minutes_document_id_fkey
      FOREIGN KEY (institute_id, minutes_document_id)
      REFERENCES doc.document (institute_id, document_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_category_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE proj.project DROP CONSTRAINT project_category_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_category_id_fkey') THEN
    ALTER TABLE proj.project
      ADD CONSTRAINT project_category_id_fkey
      FOREIGN KEY (institute_id, category_id)
      REFERENCES master.project_category (institute_id, category_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_department_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE proj.project DROP CONSTRAINT project_department_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_department_id_fkey') THEN
    ALTER TABLE proj.project
      ADD CONSTRAINT project_department_id_fkey
      FOREIGN KEY (institute_id, department_id)
      REFERENCES master.department (institute_id, department_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_project_type_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE proj.project DROP CONSTRAINT project_project_type_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_project_type_id_fkey') THEN
    ALTER TABLE proj.project
      ADD CONSTRAINT project_project_type_id_fkey
      FOREIGN KEY (institute_id, project_type_id)
      REFERENCES master.project_type (institute_id, project_type_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_proposal_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE proj.project DROP CONSTRAINT project_proposal_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_proposal_id_fkey') THEN
    ALTER TABLE proj.project
      ADD CONSTRAINT project_proposal_id_fkey
      FOREIGN KEY (institute_id, proposal_id)
      REFERENCES pragati.proposal (institute_id, proposal_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_matrix_category_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.approval_matrix DROP CONSTRAINT approval_matrix_category_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_matrix_category_id_fkey') THEN
    ALTER TABLE wf.approval_matrix
      ADD CONSTRAINT approval_matrix_category_id_fkey
      FOREIGN KEY (institute_id, category_id)
      REFERENCES master.project_category (institute_id, category_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_matrix_department_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.approval_matrix DROP CONSTRAINT approval_matrix_department_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_matrix_department_id_fkey') THEN
    ALTER TABLE wf.approval_matrix
      ADD CONSTRAINT approval_matrix_department_id_fkey
      FOREIGN KEY (institute_id, department_id)
      REFERENCES master.department (institute_id, department_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_matrix_project_type_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.approval_matrix DROP CONSTRAINT approval_matrix_project_type_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_matrix_project_type_id_fkey') THEN
    ALTER TABLE wf.approval_matrix
      ADD CONSTRAINT approval_matrix_project_type_id_fkey
      FOREIGN KEY (institute_id, project_type_id)
      REFERENCES master.project_type (institute_id, project_type_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_matrix_workflow_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.approval_matrix DROP CONSTRAINT approval_matrix_workflow_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_matrix_workflow_id_fkey') THEN
    ALTER TABLE wf.approval_matrix
      ADD CONSTRAINT approval_matrix_workflow_id_fkey
      FOREIGN KEY (institute_id, workflow_id)
      REFERENCES wf.workflow_definition (institute_id, workflow_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_event_log_instance_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_event_log DROP CONSTRAINT workflow_event_log_instance_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_event_log_instance_id_fkey') THEN
    ALTER TABLE wf.workflow_event_log
      ADD CONSTRAINT workflow_event_log_instance_id_fkey
      FOREIGN KEY (institute_id, instance_id)
      REFERENCES wf.workflow_instance (institute_id, instance_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_instance_current_stage_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_instance DROP CONSTRAINT workflow_instance_current_stage_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_instance_current_stage_id_fkey') THEN
    ALTER TABLE wf.workflow_instance
      ADD CONSTRAINT workflow_instance_current_stage_id_fkey
      FOREIGN KEY (institute_id, current_stage_id)
      REFERENCES wf.workflow_stage (institute_id, stage_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_instance_workflow_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_instance DROP CONSTRAINT workflow_instance_workflow_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_instance_workflow_id_fkey') THEN
    ALTER TABLE wf.workflow_instance
      ADD CONSTRAINT workflow_instance_workflow_id_fkey
      FOREIGN KEY (institute_id, workflow_id)
      REFERENCES wf.workflow_definition (institute_id, workflow_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_stage_workflow_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_stage DROP CONSTRAINT workflow_stage_workflow_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_stage_workflow_id_fkey') THEN
    ALTER TABLE wf.workflow_stage
      ADD CONSTRAINT workflow_stage_workflow_id_fkey
      FOREIGN KEY (institute_id, workflow_id)
      REFERENCES wf.workflow_definition (institute_id, workflow_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_task_instance_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_task DROP CONSTRAINT workflow_task_instance_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_task_instance_id_fkey') THEN
    ALTER TABLE wf.workflow_task
      ADD CONSTRAINT workflow_task_instance_id_fkey
      FOREIGN KEY (institute_id, instance_id)
      REFERENCES wf.workflow_instance (institute_id, instance_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_task_stage_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_task DROP CONSTRAINT workflow_task_stage_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_task_stage_id_fkey') THEN
    ALTER TABLE wf.workflow_task
      ADD CONSTRAINT workflow_task_stage_id_fkey
      FOREIGN KEY (institute_id, stage_id)
      REFERENCES wf.workflow_stage (institute_id, stage_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_transition_from_stage_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_transition DROP CONSTRAINT workflow_transition_from_stage_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_transition_from_stage_id_fkey') THEN
    ALTER TABLE wf.workflow_transition
      ADD CONSTRAINT workflow_transition_from_stage_id_fkey
      FOREIGN KEY (institute_id, from_stage_id)
      REFERENCES wf.workflow_stage (institute_id, stage_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_transition_to_stage_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_transition DROP CONSTRAINT workflow_transition_to_stage_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_transition_to_stage_id_fkey') THEN
    ALTER TABLE wf.workflow_transition
      ADD CONSTRAINT workflow_transition_to_stage_id_fkey
      FOREIGN KEY (institute_id, to_stage_id)
      REFERENCES wf.workflow_stage (institute_id, stage_id)
      ON DELETE NO ACTION
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workflow_transition_workflow_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE wf.workflow_transition DROP CONSTRAINT workflow_transition_workflow_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_transition_workflow_id_fkey') THEN
    ALTER TABLE wf.workflow_transition
      ADD CONSTRAINT workflow_transition_workflow_id_fkey
      FOREIGN KEY (institute_id, workflow_id)
      REFERENCES wf.workflow_definition (institute_id, workflow_id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_master_form_section_inst_pk') THEN
    ALTER TABLE master.form_section ADD CONSTRAINT p0_master_form_section_inst_pk UNIQUE (institute_id, section_id);
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'proposal_section_section_id_fkey' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE pragati.proposal_section DROP CONSTRAINT proposal_section_section_id_fkey;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_section_section_id_fkey') THEN
    ALTER TABLE pragati.proposal_section
      ADD CONSTRAINT proposal_section_section_id_fkey
      FOREIGN KEY (institute_id, section_id)
      REFERENCES master.form_section (institute_id, section_id)
      NOT VALID;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_doc_document_version_inst_pk') THEN
    ALTER TABLE doc.document_version ADD CONSTRAINT p0_doc_document_version_inst_pk UNIQUE (institute_id, version_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_core_access_request_inst_pk') THEN
    ALTER TABLE core.access_request ADD CONSTRAINT p0_core_access_request_inst_pk UNIQUE (institute_id, access_request_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_wf_workflow_task_inst_pk') THEN
    ALTER TABLE wf.workflow_task ADD CONSTRAINT p0_wf_workflow_task_inst_pk UNIQUE (institute_id, task_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_pragati_proposal_section_inst_pk') THEN
    ALTER TABLE pragati.proposal_section ADD CONSTRAINT p0_pragati_proposal_section_inst_pk UNIQUE (institute_id, ps_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_proposal_current_version_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT p0_proposal_current_version_fkey
      FOREIGN KEY (institute_id, current_version_id)
      REFERENCES pragati.proposal_version (institute_id, version_id) DEFERRABLE INITIALLY DEFERRED
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_proposal_workflow_instance_fkey') THEN
    ALTER TABLE pragati.proposal
      ADD CONSTRAINT p0_proposal_workflow_instance_fkey
      FOREIGN KEY (institute_id, workflow_instance_id)
      REFERENCES wf.workflow_instance (institute_id, instance_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_document_current_version_fkey') THEN
    ALTER TABLE doc.document
      ADD CONSTRAINT p0_document_current_version_fkey
      FOREIGN KEY (institute_id, current_version_id)
      REFERENCES doc.document_version (institute_id, version_id) DEFERRABLE INITIALLY DEFERRED
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_assignment_granted_via_request_fkey') THEN
    ALTER TABLE core.user_role_assignment
      ADD CONSTRAINT p0_assignment_granted_via_request_fkey
      FOREIGN KEY (institute_id, granted_via_request_id)
      REFERENCES core.access_request (institute_id, access_request_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_handover_workflow_instance_fkey') THEN
    ALTER TABLE core.coordinator_handover
      ADD CONSTRAINT p0_handover_workflow_instance_fkey
      FOREIGN KEY (institute_id, workflow_instance_id)
      REFERENCES wf.workflow_instance (institute_id, instance_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_handover_summary_document_fkey') THEN
    ALTER TABLE core.coordinator_handover
      ADD CONSTRAINT p0_handover_summary_document_fkey
      FOREIGN KEY (institute_id, summary_document_id)
      REFERENCES doc.document (institute_id, document_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_tac_decision_workflow_task_fkey') THEN
    ALTER TABLE pragati.tac_decision
      ADD CONSTRAINT p0_tac_decision_workflow_task_fkey
      FOREIGN KEY (institute_id, workflow_task_id)
      REFERENCES wf.workflow_task (institute_id, task_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_awp_item_department_fkey') THEN
    ALTER TABLE pragati.awp_item
      ADD CONSTRAINT p0_awp_item_department_fkey
      FOREIGN KEY (institute_id, department_id)
      REFERENCES master.department (institute_id, department_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_awp_item_category_fkey') THEN
    ALTER TABLE pragati.awp_item
      ADD CONSTRAINT p0_awp_item_category_fkey
      FOREIGN KEY (institute_id, category_id)
      REFERENCES master.project_category (institute_id, category_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_awp_item_project_type_fkey') THEN
    ALTER TABLE pragati.awp_item
      ADD CONSTRAINT p0_awp_item_project_type_fkey
      FOREIGN KEY (institute_id, project_type_id)
      REFERENCES master.project_type (institute_id, project_type_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_snapshot_source_ps_fkey') THEN
    ALTER TABLE pragati.proposal_section_snapshot
      ADD CONSTRAINT p0_snapshot_source_ps_fkey
      FOREIGN KEY (institute_id, source_ps_id)
      REFERENCES pragati.proposal_section (institute_id, ps_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_snapshot_section_fkey') THEN
    ALTER TABLE pragati.proposal_section_snapshot
      ADD CONSTRAINT p0_snapshot_section_fkey
      FOREIGN KEY (institute_id, section_id)
      REFERENCES master.form_section (institute_id, section_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_event_from_stage_fkey') THEN
    ALTER TABLE wf.workflow_event_log
      ADD CONSTRAINT p0_event_from_stage_fkey
      FOREIGN KEY (institute_id, from_stage_id)
      REFERENCES wf.workflow_stage (institute_id, stage_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_event_to_stage_fkey') THEN
    ALTER TABLE wf.workflow_event_log
      ADD CONSTRAINT p0_event_to_stage_fkey
      FOREIGN KEY (institute_id, to_stage_id)
      REFERENCES wf.workflow_stage (institute_id, stage_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_awp_item_work_centre_fkey') THEN
    ALTER TABLE pragati.awp_item
      ADD CONSTRAINT p0_awp_item_work_centre_fkey
      FOREIGN KEY (work_centre_id) REFERENCES master.work_centre (work_centre_id)
      NOT VALID;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'p0_awp_item_ci_user_fkey') THEN
    ALTER TABLE pragati.awp_item
      ADD CONSTRAINT p0_awp_item_ci_user_fkey
      FOREIGN KEY (ci_user_id) REFERENCES core.user_account (user_id)
      NOT VALID;
  END IF;
END $$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n.nspname AS sch, c.relname AS tab, con.conname
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.contype = 'f' AND NOT con.convalidated
      AND (con.conname LIKE 'p0_%' OR con.conname = 'proposal_section_section_id_fkey' OR con.conname IN ('assignment_permission_override_assignment_id_fkey', 'user_role_assignment_delegated_from_assignment_id_fkey', 'user_role_assignment_department_id_fkey', 'document_version_document_id_fkey', 'entity_document_document_id_fkey', 'outbox_message_system_id_fkey', 'category_submitter_role_category_id_fkey', 'committee_member_committee_id_fkey', 'department_parent_department_id_fkey', 'project_type_department_id_fkey', 'proposal_form_field_project_type_id_fkey', 'notification_action_document_id_fkey', 'notification_action_notification_id_fkey', 'awp_consolidation_cycle_id_fkey', 'awp_consolidation_pdf_document_id_fkey', 'awp_cycle_template_document_id_fkey', 'awp_cycle_window_cycle_id_fkey', 'awp_cycle_window_department_id_fkey', 'awp_cycle_work_centre_cycle_id_fkey', 'awp_item_awp_id_fkey', 'awp_item_proposal_id_fkey', 'awp_item_version_id_fkey', 'awp_publication_awp_id_fkey', 'awp_submission_cycle_id_fkey', 'awp_submission_source_document_id_fkey', 'proposal_category_id_fkey', 'proposal_clarification_proposal_id_fkey', 'proposal_clarification_version_id_fkey', 'proposal_cycle_id_fkey', 'proposal_department_id_fkey', 'proposal_equipment_version_id_fkey', 'proposal_follow_up_of_proposal_id_fkey', 'proposal_officer_proposal_id_fkey', 'proposal_original_category_id_fkey', 'proposal_project_type_id_fkey', 'proposal_schedule_proposal_id_fkey', 'proposal_section_proposal_id_fkey', 'proposal_section_snapshot_proposal_id_fkey', 'proposal_section_snapshot_version_id_fkey', 'proposal_section_version_id_fkey', 'proposal_submission_id_fkey', 'proposal_submission_proposal_id_fkey', 'proposal_submission_version_id_fkey', 'proposal_team_member_proposal_id_fkey', 'proposal_version_proposal_id_fkey', 'proposal_version_source_document_id_fkey', 'submission_import_row_department_id_fkey', 'submission_import_row_project_type_id_fkey', 'submission_import_row_proposal_id_fkey', 'submission_import_row_submission_id_fkey', 'tac_agenda_item_meeting_id_fkey', 'tac_agenda_item_proposal_id_fkey', 'tac_agenda_item_version_id_fkey', 'tac_decision_agenda_item_id_fkey', 'tac_meeting_attendee_meeting_id_fkey', 'tac_meeting_committee_id_fkey', 'tac_meeting_cycle_id_fkey', 'tac_meeting_minutes_document_id_fkey', 'project_category_id_fkey', 'project_department_id_fkey', 'project_project_type_id_fkey', 'project_proposal_id_fkey', 'approval_matrix_category_id_fkey', 'approval_matrix_department_id_fkey', 'approval_matrix_project_type_id_fkey', 'approval_matrix_workflow_id_fkey', 'workflow_event_log_instance_id_fkey', 'workflow_instance_current_stage_id_fkey', 'workflow_instance_workflow_id_fkey', 'workflow_stage_workflow_id_fkey', 'workflow_task_instance_id_fkey', 'workflow_task_stage_id_fkey', 'workflow_transition_from_stage_id_fkey', 'workflow_transition_to_stage_id_fkey', 'workflow_transition_workflow_id_fkey'))
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %I.%I VALIDATE CONSTRAINT %I', r.sch, r.tab, r.conname);
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO audit.phase0_constraint_report (item, status, detail)
      VALUES (r.sch || '.' || r.tab || '.' || r.conname, 'not_valid',
              jsonb_build_object('sqlstate', SQLSTATE, 'message', SQLERRM));
    END;
  END LOOP;
END $$;

DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT proposal_id, version_no, count(*) AS n FROM pragati.proposal_version GROUP BY 1, 2 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('proposal_version (proposal_id, version_no)', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_proposal_version_no_key ON pragati.proposal_version (proposal_id, version_no)';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT document_id, version_no, count(*) AS n FROM doc.document_version GROUP BY 1, 2 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('document_version (document_id, version_no)', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_document_version_no_key ON doc.document_version (document_id, version_no)';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT proposal_id, revision_no, count(*) AS n FROM pragati.proposal_schedule GROUP BY 1, 2 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('proposal_schedule (proposal_id, revision_no)', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_proposal_schedule_rev_key ON pragati.proposal_schedule (proposal_id, revision_no)';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT proposal_id, count(*) AS n FROM pragati.proposal_schedule WHERE is_current GROUP BY 1 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('proposal_schedule one is_current', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_proposal_schedule_current_key ON pragati.proposal_schedule (proposal_id) WHERE is_current';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT cycle_id, version_no, count(*) AS n FROM pragati.awp_consolidation GROUP BY 1, 2 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('awp_consolidation (cycle_id, version_no)', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_awp_consolidation_ver_key ON pragati.awp_consolidation (cycle_id, version_no)';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT cycle_id, count(*) AS n FROM pragati.awp_consolidation WHERE status = 'PUBLISHED' GROUP BY 1 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('awp_consolidation one PUBLISHED per cycle', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_awp_consolidation_published_key ON pragati.awp_consolidation (cycle_id) WHERE status = ''PUBLISHED''';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT COALESCE(institute_id, 0) AS institute_key, lookup_type_code, value_code, count(*) AS n FROM master.lookup_value GROUP BY 1, 2, 3 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('lookup_value (COALESCE(institute_id,0), lookup_type_code, value_code)', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_lookup_value_code_key ON master.lookup_value ((COALESCE(institute_id, 0)), lookup_type_code, value_code)';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT proposal_id, count(*) AS n FROM pragati.proposal_team_member WHERE is_active AND team_role = 'CI' GROUP BY 1 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('one active CI per proposal', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_team_member_active_ci_key ON pragati.proposal_team_member (proposal_id) WHERE is_active AND team_role = ''CI''';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT agenda_item_id, count(*) AS n FROM pragati.tac_decision GROUP BY 1 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('tac_decision.agenda_item_id', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_tac_decision_agenda_key ON pragati.tac_decision (agenda_item_id)';
  END IF;
END $$;
DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM (SELECT proposal_id, count(*) AS n FROM pragati.submission_import_row WHERE proposal_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('submission_import_row.proposal_id where not null', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS p0_import_row_proposal_key ON pragati.submission_import_row (proposal_id) WHERE proposal_id IS NOT NULL';
  END IF;
END $$;

INSERT INTO audit.phase0_constraint_report (item, status, detail)
SELECT 'draft proposal 100196 already has a number',
       'known',
       COALESCE(jsonb_agg(jsonb_build_object(
         'proposal_id', proposal_id, 'proposal_no', proposal_no, 'status', status, 'acknowledgement_no', acknowledgement_no
       )), '[]'::jsonb)
FROM pragati.proposal
WHERE proposal_id = 100196 AND proposal_no IS NOT NULL;

INSERT INTO audit.phase0_constraint_report (item, status, detail)
SELECT 'AWP-2027-28 proposals numbered 26-27',
       'known',
       COALESCE(jsonb_agg(jsonb_build_object(
         'proposal_id', p.proposal_id, 'proposal_no', p.proposal_no, 'status', p.status,
         'cycle_code', c.cycle_code, 'title', c.title
       )), '[]'::jsonb)
FROM pragati.proposal p
JOIN pragati.awp_cycle c ON c.cycle_id = p.cycle_id
WHERE (c.cycle_code ILIKE '%2027%' OR c.title ILIKE '%2027%')
  AND p.proposal_no LIKE '%26-27%';

COMMIT;

#!/usr/bin/env python3
"""Generate migrations/025_composite_keys.sql from ipeot.sql. Not applied by itself."""
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
text = (root / "ipeot.sql").read_text()

tables = {}
for m in re.finditer(r"CREATE TABLE ([\w.]+) \((.*?)\n\);", text, re.S):
    cols = []
    for line in m.group(2).splitlines():
        line = line.strip().rstrip(",")
        if not line or line.startswith(("CONSTRAINT", "PRIMARY", "UNIQUE", "CHECK", "FOREIGN")):
            continue
        cm = re.match(r'"?([A-Za-z0-9_]+)"?\s+(.+)', line)
        if cm:
            cols.append((cm.group(1), cm.group(2)))
    inst = None
    for c, d in cols:
        if c == "institute_id":
            inst = "NOT NULL" if "NOT NULL" in d else "NULL"
    tables[m.group(1)] = inst

pks = {}
for m in re.finditer(r"ALTER TABLE ONLY ([\w.]+)\n\s+ADD CONSTRAINT \w+ PRIMARY KEY \(([^)]+)\)", text):
    pks[m.group(1)] = [c.strip() for c in m.group(2).split(",")]

fks = []
for m in re.finditer(
    r"ALTER TABLE ONLY ([\w.]+)\n\s+ADD CONSTRAINT (\w+) FOREIGN KEY \(([^)]+)\) REFERENCES ([\w.]+)\(([^)]+)\)([^;]*);",
    text,
):
    child, con, cols, parent, pcols, rest = m.groups()
    fks.append({
        "child": child,
        "con": con,
        "cols": [c.strip() for c in cols.split(",")],
        "parent": parent,
        "pcols": [c.strip() for c in pcols.split(",")],
        "ondelete": "CASCADE" if "ON DELETE CASCADE" in rest else "NO ACTION",
    })

EXEMPT = {
    "core.institute", "core.user_account", "core.persona", "core.permission", "core.module",
    "master.work_centre", "master.installation", "master.financial_year", "master.lookup_type",
    "core.role", "master.lookup_value", "notif.notification_template", "audit.audit_log", "core.role_grant_rule",
}
FORM = {"master.form_section", "master.form_field", "master.form_field_column"}
DEFERRED = {("pragati.proposal_version", "proposal_id"), ("doc.document_version", "document_id")}

convert = []
for fk in fks:
    if len(fk["cols"]) != 1 or fk["cols"][0] == "institute_id":
        continue
    if fk["child"] in FORM:
        continue
    if tables.get(fk["child"]) != "NOT NULL":
        continue
    if tables.get(fk["parent"]) != "NOT NULL" or fk["parent"] in EXEMPT:
        continue
    pk = pks.get(fk["parent"])
    if not pk or pk != fk["pcols"]:
        raise SystemExit(f"pk mismatch {fk}")
    convert.append(fk)

parents = sorted({fk["parent"] for fk in convert})
up = []
down = []
w = up.append
d = down.append

w("-- Phase 0 composite foreign keys and missing unique keys.")
w("-- Each new foreign key is added NOT VALID and then validated.")
w("-- A failed validation is recorded in audit.phase0_constraint_report and the constraint stays NOT VALID.")
w("-- No rows are updated or deleted. Row-level security is not enabled.")
w("BEGIN;")
w("")
w("""CREATE TABLE IF NOT EXISTS audit.phase0_constraint_report (
  report_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item text NOT NULL,
  status text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  noted_at timestamptz NOT NULL DEFAULT now()
);""")
w("GRANT SELECT ON audit.phase0_constraint_report TO pragati_app;")
w("")

for parent in parents:
    pk = pks[parent][0]
    sch, tab = parent.split(".")
    cname = f"p0_{sch}_{tab}_inst_pk"
    w(f"""DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '{cname}') THEN
    ALTER TABLE {parent} ADD CONSTRAINT {cname} UNIQUE (institute_id, {pk});
  END IF;
END $$;""")
    d(f"ALTER TABLE {parent} DROP CONSTRAINT IF EXISTS {cname};")

w("")
for fk in convert:
    pk = pks[fk["parent"]][0]
    col = fk["cols"][0]
    extra = " DEFERRABLE INITIALLY DEFERRED" if (fk["child"], col) in DEFERRED else ""
    w(f"""DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = '{fk["con"]}' AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE {fk["child"]} DROP CONSTRAINT {fk["con"]};
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '{fk["con"]}') THEN
    ALTER TABLE {fk["child"]}
      ADD CONSTRAINT {fk["con"]}
      FOREIGN KEY (institute_id, {col})
      REFERENCES {fk["parent"]} (institute_id, {pk})
      ON DELETE {fk["ondelete"]}{extra}
      NOT VALID;
  END IF;
END $$;""")
    d(f"ALTER TABLE {fk['child']} DROP CONSTRAINT IF EXISTS {fk['con']};")
    d(
        f"ALTER TABLE {fk['child']} ADD CONSTRAINT {fk['con']} "
        f"FOREIGN KEY ({col}) REFERENCES {fk['parent']} ({pk}) ON DELETE {fk['ondelete']};"
    )

# proposal_section.section_id points at form_section, which gains institute_id in 023.
w("""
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
""")
d("ALTER TABLE pragati.proposal_section DROP CONSTRAINT IF EXISTS proposal_section_section_id_fkey;")
d("ALTER TABLE pragati.proposal_section ADD CONSTRAINT proposal_section_section_id_fkey FOREIGN KEY (section_id) REFERENCES master.form_section (section_id);")

new = [
    ("pragati.proposal", "p0_proposal_current_version_fkey", "current_version_id", "pragati.proposal_version", "version_id", True),
    ("pragati.proposal", "p0_proposal_workflow_instance_fkey", "workflow_instance_id", "wf.workflow_instance", "instance_id", False),
    ("doc.document", "p0_document_current_version_fkey", "current_version_id", "doc.document_version", "version_id", True),
    ("core.user_role_assignment", "p0_assignment_granted_via_request_fkey", "granted_via_request_id", "core.access_request", "access_request_id", False),
    ("core.coordinator_handover", "p0_handover_workflow_instance_fkey", "workflow_instance_id", "wf.workflow_instance", "instance_id", False),
    ("core.coordinator_handover", "p0_handover_summary_document_fkey", "summary_document_id", "doc.document", "document_id", False),
    ("pragati.tac_decision", "p0_tac_decision_workflow_task_fkey", "workflow_task_id", "wf.workflow_task", "task_id", False),
    ("pragati.awp_item", "p0_awp_item_department_fkey", "department_id", "master.department", "department_id", False),
    ("pragati.awp_item", "p0_awp_item_category_fkey", "category_id", "master.project_category", "category_id", False),
    ("pragati.awp_item", "p0_awp_item_project_type_fkey", "project_type_id", "master.project_type", "project_type_id", False),
    ("pragati.proposal_section_snapshot", "p0_snapshot_source_ps_fkey", "source_ps_id", "pragati.proposal_section", "ps_id", False),
    ("pragati.proposal_section_snapshot", "p0_snapshot_section_fkey", "section_id", "master.form_section", "section_id", False),
    ("wf.workflow_event_log", "p0_event_from_stage_fkey", "from_stage_id", "wf.workflow_stage", "stage_id", False),
    ("wf.workflow_event_log", "p0_event_to_stage_fkey", "to_stage_id", "wf.workflow_stage", "stage_id", False),
]
for child, con, col, parent, pk, deferred in new:
    extra = " DEFERRABLE INITIALLY DEFERRED" if deferred else ""
    w(f"""DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '{con}') THEN
    ALTER TABLE {child}
      ADD CONSTRAINT {con}
      FOREIGN KEY (institute_id, {col})
      REFERENCES {parent} (institute_id, {pk}){extra}
      NOT VALID;
  END IF;
END $$;""")
    d(f"ALTER TABLE {child} DROP CONSTRAINT IF EXISTS {con};")

for child, con, col, parent, pk in [
    ("pragati.awp_item", "p0_awp_item_work_centre_fkey", "work_centre_id", "master.work_centre", "work_centre_id"),
    ("pragati.awp_item", "p0_awp_item_ci_user_fkey", "ci_user_id", "core.user_account", "user_id"),
]:
    w(f"""DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '{con}') THEN
    ALTER TABLE {child}
      ADD CONSTRAINT {con}
      FOREIGN KEY ({col}) REFERENCES {parent} ({pk})
      NOT VALID;
  END IF;
END $$;""")
    d(f"ALTER TABLE {child} DROP CONSTRAINT IF EXISTS {con};")

names = ", ".join(f"'{fk['con']}'" for fk in convert)
w(f"""
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n.nspname AS sch, c.relname AS tab, con.conname
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.contype = 'f' AND NOT con.convalidated
      AND (con.conname LIKE 'p0_%' OR con.conname = 'proposal_section_section_id_fkey' OR con.conname IN ({names}))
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
""")

uniques = [
    ("proposal_version (proposal_id, version_no)",
     "SELECT proposal_id, version_no, count(*) AS n FROM pragati.proposal_version GROUP BY 1, 2 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_proposal_version_no_key ON pragati.proposal_version (proposal_id, version_no)",
     "p0_proposal_version_no_key"),
    ("document_version (document_id, version_no)",
     "SELECT document_id, version_no, count(*) AS n FROM doc.document_version GROUP BY 1, 2 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_document_version_no_key ON doc.document_version (document_id, version_no)",
     "p0_document_version_no_key"),
    ("proposal_schedule (proposal_id, revision_no)",
     "SELECT proposal_id, revision_no, count(*) AS n FROM pragati.proposal_schedule GROUP BY 1, 2 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_proposal_schedule_rev_key ON pragati.proposal_schedule (proposal_id, revision_no)",
     "p0_proposal_schedule_rev_key"),
    ("proposal_schedule one is_current",
     "SELECT proposal_id, count(*) AS n FROM pragati.proposal_schedule WHERE is_current GROUP BY 1 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_proposal_schedule_current_key ON pragati.proposal_schedule (proposal_id) WHERE is_current",
     "p0_proposal_schedule_current_key"),
    ("awp_consolidation (cycle_id, version_no)",
     "SELECT cycle_id, version_no, count(*) AS n FROM pragati.awp_consolidation GROUP BY 1, 2 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_awp_consolidation_ver_key ON pragati.awp_consolidation (cycle_id, version_no)",
     "p0_awp_consolidation_ver_key"),
    ("awp_consolidation one PUBLISHED per cycle",
     "SELECT cycle_id, count(*) AS n FROM pragati.awp_consolidation WHERE status = 'PUBLISHED' GROUP BY 1 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_awp_consolidation_published_key ON pragati.awp_consolidation (cycle_id) WHERE status = 'PUBLISHED'",
     "p0_awp_consolidation_published_key"),
    ("lookup_value (COALESCE(institute_id,0), lookup_type_code, value_code)",
     "SELECT COALESCE(institute_id, 0) AS institute_key, lookup_type_code, value_code, count(*) AS n FROM master.lookup_value GROUP BY 1, 2, 3 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_lookup_value_code_key ON master.lookup_value ((COALESCE(institute_id, 0)), lookup_type_code, value_code)",
     "p0_lookup_value_code_key"),
    ("one active CI per proposal",
     "SELECT proposal_id, count(*) AS n FROM pragati.proposal_team_member WHERE is_active AND team_role = 'CI' GROUP BY 1 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_team_member_active_ci_key ON pragati.proposal_team_member (proposal_id) WHERE is_active AND team_role = 'CI'",
     "p0_team_member_active_ci_key"),
    ("tac_decision.agenda_item_id",
     "SELECT agenda_item_id, count(*) AS n FROM pragati.tac_decision GROUP BY 1 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_tac_decision_agenda_key ON pragati.tac_decision (agenda_item_id)",
     "p0_tac_decision_agenda_key"),
    ("submission_import_row.proposal_id where not null",
     "SELECT proposal_id, count(*) AS n FROM pragati.submission_import_row WHERE proposal_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1",
     "CREATE UNIQUE INDEX IF NOT EXISTS p0_import_row_proposal_key ON pragati.submission_import_row (proposal_id) WHERE proposal_id IS NOT NULL",
     "p0_import_row_proposal_key"),
]
for label, dup, ddl, index in uniques:
    label_sql = label.replace("'", "''")
    dup_sql = dup.replace("'", "''")
    ddl_sql = ddl.replace("'", "''")
    w(f"""DO $$
DECLARE d jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO d FROM ({dup}) x;
  IF d <> '[]'::jsonb THEN
    INSERT INTO audit.phase0_constraint_report (item, status, detail)
    VALUES ('{label_sql}', 'unique_skipped', jsonb_build_object('rows', d));
  ELSE
    EXECUTE '{ddl_sql}';
  END IF;
END $$;""")
    d(f"DROP INDEX IF EXISTS {index};")

w("""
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
""")
w("COMMIT;")

d_sql = ["-- Rollback composite keys added by 025. Form-catalogue keys belong to 023.", "BEGIN;"]
# drop fks before parent uniques: down list currently drops uniques first because they were appended first.
# Rebuild: drop constraints (already at end of d from fks) then uniques. The parent unique drops were appended first.
# Split: we'll just drop indexes and new constraints; parent uniques last.
# Current `down` order is parent uniques, then fk drops+recreates, then indexes.
# Parent unique drop BEFORE fk drop would fail. Reverse the parent unique drops to the end.
parent_drops = [line for line in down if line.startswith("ALTER TABLE") and "DROP CONSTRAINT IF EXISTS p0_" in line and line.endswith("_inst_pk;")]
rest = [line for line in down if line not in parent_drops]
d_sql.extend(rest)
d_sql.extend(parent_drops)
d_sql.append("DROP TABLE IF EXISTS audit.phase0_constraint_report;")
d_sql.append("COMMIT;")

(root / "migrations" / "025_composite_keys.sql").write_text("\n".join(up) + "\n")
(root / "migrations" / "down" / "025_composite_keys.sql").write_text("\n".join(d_sql) + "\n")
print(f"converted {len(convert)} foreign keys, parents {len(parents)}")

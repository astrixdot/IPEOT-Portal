-- Move ids that were issued before core.id_seq onto that sequence.
-- Document numbers in core.sequencer / core.number_series are not ids and stay as they are.
-- Safe to re-run: only values below 100000 are renumbered.

BEGIN;

CREATE TEMP TABLE id_remap (
  src_schema text NOT NULL,
  src_table text NOT NULL,
  src_column text NOT NULL,
  old_id bigint NOT NULL,
  new_id bigint NOT NULL,
  PRIMARY KEY (src_schema, src_table, src_column, old_id)
) ON COMMIT DROP;

CREATE TEMP TABLE fk_save (
  conname text NOT NULL,
  table_sql text NOT NULL,
  def text NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE fk_col (
  child_schema text NOT NULL,
  child_table text NOT NULL,
  child_column text NOT NULL,
  parent_schema text NOT NULL,
  parent_table text NOT NULL,
  parent_column text NOT NULL
) ON COMMIT DROP;

INSERT INTO fk_col (child_schema, child_table, child_column, parent_schema, parent_table, parent_column)
SELECT cn.nspname, cc.relname, ca.attname, pn.nspname, pc.relname, pa.attname
FROM pg_constraint fk
JOIN pg_class cc ON cc.oid = fk.conrelid
JOIN pg_namespace cn ON cn.oid = cc.relnamespace
JOIN pg_class pc ON pc.oid = fk.confrelid
JOIN pg_namespace pn ON pn.oid = pc.relnamespace
JOIN unnest(fk.conkey) WITH ORDINALITY AS ck(attnum, ord) ON true
JOIN unnest(fk.confkey) WITH ORDINALITY AS pk(attnum, ord) ON pk.ord = ck.ord
JOIN pg_attribute ca ON ca.attrelid = cc.oid AND ca.attnum = ck.attnum
JOIN pg_attribute pa ON pa.attrelid = pc.oid AND pa.attnum = pk.attnum
WHERE fk.contype = 'f'
  AND cn.nspname IN ('core', 'master', 'pragati', 'wf', 'doc', 'notif', 'audit', 'integ', 'rpt', 'proj');

INSERT INTO fk_save (conname, table_sql, def)
SELECT fk.conname, fk.conrelid::regclass::text, pg_get_constraintdef(fk.oid)
FROM pg_constraint fk
JOIN pg_class cc ON cc.oid = fk.conrelid
JOIN pg_namespace cn ON cn.oid = cc.relnamespace
WHERE fk.contype = 'f'
  AND cn.nspname IN ('core', 'master', 'pragati', 'wf', 'doc', 'notif', 'audit', 'integ', 'rpt', 'proj');

DO $renumber$
DECLARE
  r record;
  v_next bigint;
  v_count bigint;
  v_called boolean;
  v_left text;
  n int;
  j jsonb;
  role jsonb;
  roles jsonb;
  nid bigint;
  v_sid text;
BEGIN
  SELECT last_value, is_called INTO v_next, v_called FROM core.id_seq;
  IF v_called THEN
    v_next := v_next + 1;
  END IF;

  CREATE TEMP TABLE id_key (
    src_schema text,
    src_table text,
    src_column text,
    old_id bigint
  ) ON COMMIT DROP;

  FOR r IN
    SELECT nsp.nspname AS schema_name, cls.relname AS table_name, att.attname AS column_name
    FROM pg_attribute att
    JOIN pg_class cls ON cls.oid = att.attrelid
    JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
    JOIN pg_attrdef def ON def.adrelid = att.attrelid AND def.adnum = att.attnum
    WHERE pg_get_expr(def.adbin, def.adrelid) LIKE '%core.id_seq%'
      AND NOT att.attisdropped
      AND cls.relkind = 'r'
    ORDER BY 1, 2, 3
  LOOP
    EXECUTE format(
      'INSERT INTO id_key SELECT %L, %L, %L, t.%I FROM %I.%I t WHERE t.%I IS NOT NULL AND t.%I < 100000',
      r.schema_name, r.table_name, r.column_name,
      r.column_name, r.schema_name, r.table_name, r.column_name, r.column_name
    );
  END LOOP;

  INSERT INTO id_remap (src_schema, src_table, src_column, old_id, new_id)
  SELECT src_schema, src_table, src_column, old_id,
         v_next + row_number() OVER (ORDER BY src_schema, src_table, src_column, old_id) - 1
  FROM id_key;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN
    RETURN;
  END IF;

  FOR r IN SELECT conname, table_sql FROM fk_save LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.table_sql, r.conname);
  END LOOP;

  FOR r IN
    SELECT DISTINCT child_schema, child_table, child_column, parent_schema, parent_table, parent_column
    FROM fk_col
    WHERE EXISTS (
      SELECT 1 FROM id_remap m
      WHERE m.src_schema = fk_col.parent_schema
        AND m.src_table = fk_col.parent_table
        AND m.src_column = fk_col.parent_column
    )
  LOOP
    EXECUTE format(
      'UPDATE %I.%I c SET %I = m.new_id
       FROM id_remap m
       WHERE m.src_schema = %L AND m.src_table = %L AND m.src_column = %L
         AND c.%I = m.old_id',
      r.child_schema, r.child_table, r.child_column,
      r.parent_schema, r.parent_table, r.parent_column,
      r.child_column
    );
  END LOOP;

  -- Columns that store an id without a foreign key.
  FOR r IN
    SELECT * FROM (VALUES
      ('audit', 'audit_log', 'institute_id', 'core', 'institute', 'institute_id'),
      ('audit', 'audit_log', 'actor_user_id', 'core', 'user_account', 'user_id'),
      ('core', 'coordinator_handover', 'summary_document_id', 'doc', 'document', 'document_id'),
      ('core', 'coordinator_handover', 'workflow_instance_id', 'wf', 'workflow_instance', 'instance_id'),
      ('core', 'user_role_assignment', 'granted_via_request_id', 'core', 'access_request', 'access_request_id'),
      ('doc', 'document', 'current_version_id', 'doc', 'document_version', 'version_id'),
      ('pragati', 'awp_item', 'category_id', 'master', 'project_category', 'category_id'),
      ('pragati', 'awp_item', 'department_id', 'master', 'department', 'department_id'),
      ('pragati', 'awp_item', 'project_id', 'proj', 'project', 'project_id'),
      ('pragati', 'awp_item', 'project_type_id', 'master', 'project_type', 'project_type_id'),
      ('pragati', 'awp_item', 'work_centre_id', 'master', 'work_centre', 'work_centre_id'),
      ('pragati', 'proposal', 'current_version_id', 'pragati', 'proposal_version', 'version_id'),
      ('pragati', 'proposal', 'workflow_instance_id', 'wf', 'workflow_instance', 'instance_id'),
      ('pragati', 'proposal_section_snapshot', 'section_id', 'master', 'form_section', 'section_id'),
      ('pragati', 'proposal_section_snapshot', 'source_ps_id', 'pragati', 'proposal_section', 'ps_id'),
      ('pragati', 'tac_decision', 'workflow_task_id', 'wf', 'workflow_task', 'task_id'),
      ('wf', 'workflow_event_log', 'entity_version_id', 'pragati', 'proposal_version', 'version_id'),
      ('wf', 'workflow_event_log', 'from_stage_id', 'wf', 'workflow_stage', 'stage_id'),
      ('wf', 'workflow_event_log', 'to_stage_id', 'wf', 'workflow_stage', 'stage_id'),
      ('wf', 'workflow_task', 'entity_version_id', 'pragati', 'proposal_version', 'version_id')
    ) AS v(child_schema, child_table, child_column, parent_schema, parent_table, parent_column)
  LOOP
    EXECUTE format(
      'UPDATE %I.%I c SET %I = m.new_id
       FROM id_remap m
       WHERE m.src_schema = %L AND m.src_table = %L AND m.src_column = %L
         AND c.%I = m.old_id',
      r.child_schema, r.child_table, r.child_column,
      r.parent_schema, r.parent_table, r.parent_column,
      r.child_column
    );
  END LOOP;

  FOR r IN
    SELECT nsp.nspname AS schema_name, cls.relname AS table_name, att.attname AS column_name
    FROM pg_attribute att
    JOIN pg_class cls ON cls.oid = att.attrelid
    JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
    WHERE NOT att.attisdropped
      AND att.attnum > 0
      AND cls.relkind = 'r'
      AND nsp.nspname IN ('core', 'master', 'pragati', 'wf', 'doc', 'notif', 'audit', 'integ', 'rpt', 'proj')
      AND (att.attname ~ '_by$' OR att.attname ~ '_user_id$' OR att.attname = 'user_id')
      AND NOT EXISTS (
        SELECT 1 FROM pg_attrdef def
        WHERE def.adrelid = att.attrelid AND def.adnum = att.attnum
          AND pg_get_expr(def.adbin, def.adrelid) LIKE '%core.id_seq%'
      )
  LOOP
    EXECUTE format(
      'UPDATE %I.%I c SET %I = m.new_id
       FROM id_remap m
       WHERE m.src_schema = ''core'' AND m.src_table = ''user_account'' AND m.src_column = ''user_id''
         AND c.%I = m.old_id',
      r.schema_name, r.table_name, r.column_name, r.column_name
    );
  END LOOP;

  UPDATE wf.workflow_instance w
     SET entity_id = m.new_id
    FROM id_remap m
   WHERE w.entity_type = 'PROPOSAL'
     AND m.src_schema = 'pragati' AND m.src_table = 'proposal' AND m.src_column = 'proposal_id'
     AND w.entity_id = m.old_id;

  UPDATE notif.notification n
     SET entity_id = m.new_id
    FROM id_remap m
   WHERE n.entity_type = 'PROPOSAL'
     AND m.src_schema = 'pragati' AND m.src_table = 'proposal' AND m.src_column = 'proposal_id'
     AND n.entity_id = m.old_id;

  UPDATE audit.audit_log a
     SET entity_id = m.new_id::text
    FROM id_remap m
   WHERE a.entity_type = 'user'
     AND a.entity_id ~ '^[0-9]+$'
     AND m.src_schema = 'core' AND m.src_table = 'user_account' AND m.src_column = 'user_id'
     AND a.entity_id::bigint = m.old_id;

  UPDATE pragati.proposal_section s
     SET data = jsonb_set(
       s.data,
       '{contents}',
       COALESCE((
         SELECT jsonb_agg(
           CASE
             WHEN m.new_id IS NOT NULL THEN jsonb_set(elem, '{id}', to_jsonb(m.new_id))
             ELSE elem
           END
           ORDER BY ord
         )
         FROM jsonb_array_elements(s.data -> 'contents') WITH ORDINALITY AS e(elem, ord)
         LEFT JOIN id_remap m
           ON m.src_schema = 'master' AND m.src_table = 'form_field' AND m.src_column = 'field_id'
          AND (elem ->> 'id') ~ '^[0-9]+$'
          AND m.old_id = (elem ->> 'id')::bigint
       ), '[]'::jsonb)
     )
   WHERE jsonb_typeof(s.data -> 'contents') = 'array';

  FOR v_sid, j IN SELECT sessions.sid, sessions.sess::jsonb FROM public.sessions LOOP
    SELECT new_id INTO nid FROM id_remap
     WHERE src_schema = 'core' AND src_table = 'user_account' AND src_column = 'user_id'
       AND old_id = NULLIF(j #>> '{user,id}', '')::bigint;
    IF nid IS NOT NULL THEN
      j := jsonb_set(j, '{user,id}', to_jsonb(nid));
    END IF;

    SELECT new_id INTO nid FROM id_remap
     WHERE src_schema = 'core' AND src_table = 'institute' AND src_column = 'institute_id'
       AND old_id = NULLIF(j #>> '{user,instituteId}', '')::bigint;
    IF nid IS NOT NULL THEN
      j := jsonb_set(j, '{user,instituteId}', to_jsonb(nid));
    END IF;

    SELECT new_id INTO nid FROM id_remap
     WHERE src_schema = 'master' AND src_table = 'work_centre' AND src_column = 'work_centre_id'
       AND old_id = NULLIF(j #>> '{user,workCentreId}', '')::bigint;
    IF nid IS NOT NULL THEN
      j := jsonb_set(j, '{user,workCentreId}', to_jsonb(nid));
    END IF;

    SELECT new_id INTO nid FROM id_remap
     WHERE src_schema = 'master' AND src_table = 'department' AND src_column = 'department_id'
       AND old_id = NULLIF(j #>> '{user,departmentId}', '')::bigint;
    IF nid IS NOT NULL THEN
      j := jsonb_set(j, '{user,departmentId}', to_jsonb(nid));
    END IF;

    roles := '[]'::jsonb;
    FOR role IN SELECT value FROM jsonb_array_elements(COALESCE(j #> '{user,roles}', '[]'::jsonb)) LOOP
      SELECT new_id INTO nid FROM id_remap
       WHERE src_schema = 'master' AND src_table = 'work_centre' AND src_column = 'work_centre_id'
         AND old_id = NULLIF(role #>> '{workCentreId}', '')::bigint;
      IF nid IS NOT NULL THEN
        role := jsonb_set(role, '{workCentreId}', to_jsonb(nid));
      END IF;
      SELECT new_id INTO nid FROM id_remap
       WHERE src_schema = 'master' AND src_table = 'department' AND src_column = 'department_id'
         AND old_id = NULLIF(role #>> '{departmentId}', '')::bigint;
      IF nid IS NOT NULL THEN
        role := jsonb_set(role, '{departmentId}', to_jsonb(nid));
      END IF;
      roles := roles || jsonb_build_array(role);
    END LOOP;
    j := jsonb_set(j, '{user,roles}', roles);
    UPDATE public.sessions SET sess = j::json WHERE sessions.sid = v_sid;
  END LOOP;

  FOR r IN
    SELECT DISTINCT src_schema, src_table, src_column FROM id_remap
  LOOP
    EXECUTE format(
      'UPDATE %I.%I t SET %I = m.new_id
       FROM id_remap m
       WHERE m.src_schema = %L AND m.src_table = %L AND m.src_column = %L
         AND t.%I = m.old_id',
      r.src_schema, r.src_table, r.src_column,
      r.src_schema, r.src_table, r.src_column,
      r.src_column
    );
  END LOOP;

  v_left := '';
  FOR r IN
    SELECT nsp.nspname AS schema_name, cls.relname AS table_name, att.attname AS column_name
    FROM pg_attribute att
    JOIN pg_class cls ON cls.oid = att.attrelid
    JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
    WHERE NOT att.attisdropped
      AND att.attnum > 0
      AND cls.relkind = 'r'
      AND att.atttypid = 'bigint'::regtype
      AND nsp.nspname IN ('core', 'master', 'pragati', 'wf', 'doc', 'notif', 'audit', 'integ', 'rpt', 'proj')
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM %I.%I WHERE %I IS NOT NULL AND %I < 100000',
      r.schema_name, r.table_name, r.column_name, r.column_name
    ) INTO n;
    IF n > 0 THEN
      v_left := v_left || format('%s.%s.%s (%s); ', r.schema_name, r.table_name, r.column_name, n);
    END IF;
  END LOOP;
  IF v_left <> '' THEN
    RAISE EXCEPTION 'Ids below 100000 remain: %', v_left;
  END IF;

  FOR r IN SELECT conname, table_sql, def FROM fk_save LOOP
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', r.table_sql, r.conname, r.def);
  END LOOP;

  PERFORM setval('core.id_seq', (SELECT max(new_id) FROM id_remap), true);
END
$renumber$;

COMMIT;

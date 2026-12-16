// Writes and reads a proposal body in the ADB shape:
// one pragati.proposal_section row per form section, data.contents[] holding the fields.

const VALUE_KEYS = {
  title: "title",
  backgroundReasons: "backgroundReasons",
  installationText: "installationText",
  scopeOfWork: "scopeOfWork",
  expectedDeliverables: "expectedDeliverables",
  envisagedBenefit: "envisagedBenefit",
  urgencyJustification: "urgencyJustification",
  requiredByDate: "requiredByDate",
  samplesToSend: "samplesToSend",
  sampleDescription: "sampleDescription",
};

export async function loadForm(client, instituteId, categoryCode) {
  const { rows } = await client.query(
    `SELECT pg.page_id, pg.page_key, pg.name AS page_name, pg.required AS page_required, pg.position AS page_position,
            s.section_id, s.prefix, s.name AS section_name, s.roles, s.position AS section_position,
            f.field_id, f.field_key, f.name AS field_name, f.label, f.field_type, f.placeholder,
            f.required AS field_required, f.default_value, f.options, f.position AS field_position, f.version_column
     FROM master.form_page pg
     JOIN master.form_section s ON s.page_id = pg.page_id AND s.institute_id = pg.institute_id
     JOIN master.form_field f ON f.section_id = s.section_id AND f.institute_id = pg.institute_id
     WHERE pg.institute_id = $1
       AND ($2::text IS NULL OR $2 = ANY (pg.applies_to))
     ORDER BY pg.position, s.position, f.position`,
    [instituteId, categoryCode || null],
  );
  const fieldIds = [...new Set(rows.filter((r) => r.field_type === "table").map((r) => r.field_id))];
  const columns = fieldIds.length
    ? (await client.query(
        `SELECT field_id, column_key, name, label, column_type, placeholder, required, default_value,
                options, position, formula, width, alignment, validation_rules, notes
         FROM master.form_field_column
         WHERE institute_id = $2 AND field_id = ANY ($1::bigint[])
         ORDER BY position`,
        [fieldIds, instituteId],
      )).rows
    : [];
  return { fields: rows, columns };
}

const VERSION_COLUMNS = new Set([
  "title",
  "problem_statement",
  "scope_of_work",
  "expected_deliverables",
  "background_reasons",
  "envisaged_benefit",
  "urgency_justification",
  "required_by_date",
  "samples_to_send",
  "sample_description",
  "installation_text",
]);

function fieldValue(field, values, equipment) {
  if (field.field_type === "table") return Array.isArray(equipment) ? equipment : [];
  const key = VALUE_KEYS[field.field_name] || field.field_name;
  const raw = values?.[key];
  if (raw == null || raw === "") return null;
  return raw;
}

function columnMeta(columns) {
  return columns.map((column) => ({
    key: column.name,
    name: column.name,
    type: column.column_type,
    label: column.label,
    notes: column.notes,
    width: column.width,
    formula: column.formula,
    options: column.options,
    position: column.position,
    required: column.required,
    alignment: column.alignment,
    placeholder: column.placeholder,
    default_value: column.default_value,
    validation_rules: column.validation_rules,
  }));
}

export function versionMirrorAssignments(fields, values, equipment) {
  const assigned = {};
  for (const field of fields) {
    const column = field.version_column;
    if (!column || !VERSION_COLUMNS.has(column)) continue;
    const value = fieldValue(field, values, equipment);
    if (column === "title" && !String(value ?? "").trim()) continue;
    assigned[column] = value;
  }
  return assigned;
}

async function copyVersionColumns(client, versionId, fields, values, equipment) {
  const assigned = versionMirrorAssignments(fields, values, equipment);
  const columns = Object.keys(assigned);
  if (!columns.length) return;
  const params = [versionId];
  const sets = columns.map((column) => {
    params.push(assigned[column]);
    return `${column} = $${params.length}`;
  });
  await client.query(`UPDATE pragati.proposal_version SET ${sets.join(", ")} WHERE version_id = $1`, params);
}

export async function saveProposalSections(client, { instituteId, proposalId, versionId, userId, categoryCode, values, equipment }) {
  const form = await loadForm(client, instituteId, categoryCode);
  const bySection = new Map();
  for (const field of form.fields) {
    const list = bySection.get(field.section_id) || [];
    list.push(field);
    bySection.set(field.section_id, list);
  }
  for (const [sectionId, fields] of bySection) {
    const contents = fields.map((field) => {
      const item = {
        id: Number(field.field_id),
        name: field.field_name,
        type: field.field_type,
        label: field.label,
        value: fieldValue(field, values, equipment),
        required: field.field_required,
        placeholder: field.placeholder,
      };
      if (field.field_type === "table") {
        item.metadata = {
          columns: columnMeta(form.columns.filter((column) => String(column.field_id) === String(field.field_id))),
        };
      }
      return item;
    });
    await client.query(
      `INSERT INTO pragati.proposal_section (institute_id, proposal_id, version_id, section_id, data, user_id)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6)
       ON CONFLICT (version_id, section_id) DO UPDATE
         SET data = EXCLUDED.data, updated_at = now(), user_id = EXCLUDED.user_id`,
      [instituteId, proposalId, versionId, sectionId, JSON.stringify({ contents }), userId],
    );
  }
  await copyVersionColumns(client, versionId, form.fields, values, equipment);
  if (Array.isArray(equipment)) {
    await client.query(`DELETE FROM pragati.proposal_equipment WHERE version_id = $1`, [versionId]);
    for (const row of equipment) {
      if (!row?.equipment_name && !row?.name) continue;
      await client.query(
        `INSERT INTO pragati.proposal_equipment (institute_id, version_id, equipment_name, make, model, tag_no, details)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          instituteId,
          versionId,
          row.equipment_name || row.name,
          row.make || null,
          row.model || null,
          row.tag_no || row.tagNo || null,
          row.details || null,
        ],
      );
    }
  }
}

export async function loadProposalSections(client, versionId) {
  if (!versionId) return [];
  const { rows } = await client.query(
    `SELECT ps.ps_id, ps.section_id, ps.data, ps.metadata, ps.updated_at,
            s.prefix, s.name AS section_name, pg.page_key, pg.name AS page_name, pg.position AS page_position, s.position
     FROM pragati.proposal_section ps
     JOIN master.form_section s ON s.section_id = ps.section_id
     JOIN master.form_page pg ON pg.page_id = s.page_id
     WHERE ps.version_id = $1
     ORDER BY pg.position, s.position`,
    [versionId],
  );
  return rows;
}

export async function recordProposalSubmission(client, { instituteId, proposalId, versionId, userId, finalStatus }) {
  await client.query(
    `INSERT INTO pragati.proposal_submission (
       institute_id, proposal_id, version_id, submitted_at, submitted_by, final_status
     ) VALUES ($1,$2,$3,now(),$4,$5)`,
    [instituteId, proposalId, versionId, userId, finalStatus || "SUBMITTED"],
  );
}

export async function snapshotProposalSections(client, { instituteId, proposalId, versionId, versionNo, userId }) {
  await client.query(
    `INSERT INTO pragati.proposal_section_snapshot (
       institute_id, proposal_id, version_id, source_ps_id, section_id, version_no, data, metadata, user_id
     )
     SELECT institute_id, proposal_id, version_id, ps_id, section_id, $4, data, metadata, $5
     FROM pragati.proposal_section
     WHERE version_id = $3 AND proposal_id = $2 AND institute_id = $1`,
    [instituteId, proposalId, versionId, versionNo, userId],
  );
}

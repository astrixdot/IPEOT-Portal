// The registers behind the master data page.
//
// Each register describes its columns once. Single add, edit and bulk upload all
// read that description, so a value is checked the same way on every path.
// `load` returns the rows as they are stored now, `insert` and `update` write one row.
import { pool } from "./db.js";
import { httpError } from "./http.js";

const YES = new Set(["yes", "y", "true", "1"]);
const NO = new Set(["no", "n", "false", "0"]);
const CENTRE_TYPES = ["ASSET", "BASIN", "PLANT", "SERVICES", "INSTITUTE"];
const blank = (value) => value == null || String(value).trim() === "";
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function isoDate(value) {
  const text = String(value).trim();
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  let parts = match ? [match[1], match[2], match[3]] : null;
  if (!parts) {
    // Excel saves dates day first in an Indian locale.
    match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
    if (match) parts = [match[3], match[2].padStart(2, "0"), match[1].padStart(2, "0")];
  }
  if (!parts) return null;
  const iso = parts.join("-");
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** Reads one cell by its column kind. Returns { value } or { error }. */
export function readCell(column, raw) {
  const text = Array.isArray(raw) ? raw.join(";") : String(raw).trim();
  switch (column.kind) {
    case "code": {
      const code = text.toUpperCase();
      return /^[A-Z0-9][A-Z0-9_-]{0,31}$/.test(code) ? { value: code } : { error: `${column.label} can use only letters, numbers, hyphens and underscores` };
    }
    case "cpf":
      return /^\d{4,12}$/.test(text) ? { value: text } : { error: `${column.label} must be a CPF number` };
    case "bool": {
      const word = text.toLowerCase();
      if (YES.has(word)) return { value: true };
      if (NO.has(word)) return { value: false };
      return { error: `${column.label} must be Yes or No` };
    }
    case "int": {
      const number = Number(text);
      const min = column.min ?? 0;
      return Number.isInteger(number) && number >= min && number <= (column.max ?? 100000) ? { value: number } : { error: `${column.label} must be a whole number from ${min}` };
    }
    case "date": {
      const iso = isoDate(text);
      return iso ? { value: iso } : { error: `"${text}" is not a valid date. Write it as 26-01-2027` };
    }
    case "enum": {
      const word = text.toUpperCase();
      return column.options.includes(word) ? { value: word } : { error: `${column.label} must be one of ${column.options.join(", ")}` };
    }
    case "codes": {
      const codes = text.split(/[;,]/).map((item) => item.trim().toUpperCase()).filter(Boolean);
      return { value: [...new Set(codes)].sort() };
    }
    default: {
      const max = column.max || 200;
      return text.length <= max ? { value: text } : { error: `${column.label} is longer than ${max} characters` };
    }
  }
}

/**
 * Checks one submitted row against the columns.
 * A key that is absent is left alone; a key sent empty clears an optional value,
 * except in a bulk file, where an empty cell means "leave as it is".
 */
export function readRow(register, raw, { partial = false, emptyKeeps = false } = {}) {
  const value = {};
  const errors = [];
  for (const column of register.columns) {
    if (!(column.key in (raw || {}))) {
      if (column.required && !partial) errors.push(`${column.label} is required`);
      continue;
    }
    const cell = raw[column.key];
    if (blank(cell) || (Array.isArray(cell) && !cell.length)) {
      if (emptyKeeps && !column.required) continue;
      if (column.required) errors.push(`${column.label} is required`);
      else value[column.key] = column.kind === "codes" ? [] : null;
      continue;
    }
    const read = readCell(column, cell);
    if (read.error) errors.push(read.error);
    else value[column.key] = read.value;
  }
  return { value, errors };
}

/** Confirms that every code and CPF in the row exists in this institute. */
async function checkRefs(register, value, refs) {
  const errors = [];
  for (const column of register.columns) {
    if (!column.ref || value[column.key] == null) continue;
    const known = await refs(column.ref);
    for (const code of [].concat(value[column.key])) {
      if (!known.has(code)) errors.push(column.ref === "officer" ? `CPF ${code} is not in the employee master` : `${column.label} ${code} does not exist`);
    }
  }
  return errors;
}

const REF_SQL = {
  department: `SELECT department_code AS code, department_name AS name FROM master.department WHERE institute_id = $1 AND is_active`,
  study: `SELECT type_code AS code, type_name AS name FROM master.project_type WHERE institute_id = $1 AND is_active`,
  lab: `SELECT laboratory_code AS code, laboratory_name AS name FROM master.laboratory WHERE institute_id = $1 AND is_active`,
  committee: `SELECT committee_code AS code, committee_name AS name FROM master.committee WHERE institute_id = $1 AND is_active`,
  centre: `SELECT work_centre_code AS code, work_centre_name AS name FROM master.work_centre WHERE is_active AND $1::bigint IS NOT NULL`,
  role: `SELECT role_code AS code, role_name AS name FROM core.role WHERE is_active AND (institute_id IS NULL OR institute_id = $1)`,
  officer: `SELECT u.cpf_no AS code, u.full_name AS name FROM core.user_account u
            JOIN core.user_institute_membership m ON m.user_id = u.user_id AND m.institute_id = $1 AND m.status = 'ACTIVE'
            WHERE u.is_active`,
};

export function refReader(institute) {
  const cache = new Map();
  return async (kind) => {
    if (!cache.has(kind)) {
      const { rows } = await pool.query(REF_SQL[kind], [institute]);
      cache.set(kind, new Map(rows.map((row) => [row.code, row.name])));
    }
    return cache.get(kind);
  };
}

async function one(sql, params) {
  const { rows } = await pool.query(sql, params);
  if (!rows[0]) throw httpError(400, "invalid_reference");
  return rows[0].id;
}

const ROLE_ID = (param) => `(SELECT r.role_id FROM core.role r
  WHERE r.role_code = ${param} AND r.is_active AND (r.institute_id = $1 OR r.institute_id IS NULL)
  ORDER BY r.institute_id NULLS LAST LIMIT 1)`;
const USER_ID = (param) => `(SELECT u.user_id FROM core.user_account u WHERE u.cpf_no = ${param})`;

const ACTIVE = { key: "active", label: "In use", kind: "bool", bulk: false };

/** Moves the head-of-department role when the head changes. */
async function setHead(institute, departmentId, cpf, actorId) {
  await pool.query(
    `UPDATE core.user_role_assignment a
     SET is_active = false, revoked_at = now(), revoked_by = $3, revoke_reason = 'Head of department changed', updated_at = now()
     WHERE a.institute_id = $1 AND a.department_id = $2 AND a.is_active AND a.revoked_at IS NULL
       AND a.role_id IN (SELECT role_id FROM core.role WHERE role_code = 'DEPT_HOD')
       AND a.user_id IS DISTINCT FROM ${USER_ID("$4")}`,
    [institute, departmentId, actorId, cpf],
  );
  if (!cpf) return;
  await pool.query(
    `INSERT INTO core.user_role_assignment (institute_id, user_id, role_id, department_id, granted_by_user_id)
     SELECT $1, ${USER_ID("$4")}, ${ROLE_ID("'DEPT_HOD'")}, $2, $3
     WHERE NOT EXISTS (
       SELECT 1 FROM core.user_role_assignment a JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'DEPT_HOD'
       WHERE a.institute_id = $1 AND a.department_id = $2 AND a.user_id = ${USER_ID("$4")}
         AND a.is_active AND a.revoked_at IS NULL AND NOT a.is_delegation)`,
    [institute, departmentId, actorId, cpf],
  );
}

async function setSubmitters(institute, categoryId, roleCodes) {
  await pool.query(`DELETE FROM master.category_submitter_role WHERE institute_id = $1 AND category_id = $2`, [institute, categoryId]);
  for (const code of roleCodes || []) {
    await pool.query(`INSERT INTO master.category_submitter_role (institute_id, category_id, role_id) VALUES ($1, $2, ${ROLE_ID("$3")})`, [institute, categoryId, code]);
  }
}

async function newTemplateVersion(institute, id, value, actorId) {
  await pool.query(
    `INSERT INTO master.template_file_version (template_file_id, institute_id, version_no, document_id, approved_by) VALUES ($1, $2, $3, $4, $5)`,
    [id, institute, value.version, value.documentId, actorId],
  );
}

export const REGISTERS = {
  departments: {
    entity: "department",
    noun: "department",
    columns: [
      { key: "code", label: "Code", kind: "code", required: true, fixed: true, sample: "D8" },
      { key: "name", label: "Department", required: true, sample: "Dept-VIII: Digital Engineering" },
      { key: "section", label: "Sections", sample: "Automation · Data" },
      { key: "headCpf", label: "Head CPF", kind: "cpf", ref: "officer", sample: "70108" },
      ACTIVE,
    ],
    keyOf: (value) => value.code,
    load: `SELECT d.department_id AS id, d.department_code AS code, d.department_name AS name, d.section_name AS section, d.is_active AS active,
                  (SELECT u.cpf_no FROM core.user_role_assignment a
                   JOIN core.role r ON r.role_id = a.role_id AND r.role_code = 'DEPT_HOD'
                   JOIN core.user_account u ON u.user_id = a.user_id
                   WHERE a.department_id = d.department_id AND a.institute_id = d.institute_id
                     AND a.is_active AND a.revoked_at IS NULL AND NOT a.is_delegation
                   ORDER BY u.full_name LIMIT 1) AS "headCpf"
           FROM master.department d WHERE d.institute_id = $1`,
    async insert(institute, v, actorId) {
      const id = await one(
        `INSERT INTO master.department (institute_id, department_code, department_name, section_name, department_kind, created_by)
         VALUES ($1, $2, $3, $4, 'TECHNICAL', $5) RETURNING department_id AS id`,
        [institute, v.code, v.name, v.section, actorId],
      );
      await setHead(institute, id, v.headCpf, actorId);
      return id;
    },
    async update(institute, id, v, actorId, changed) {
      await one(
        `UPDATE master.department SET department_name = $3, section_name = $4, is_active = $5, updated_at = now(), updated_by = $6
         WHERE institute_id = $1 AND department_id = $2 RETURNING department_id AS id`,
        [institute, id, v.name, v.section, v.active, actorId],
      );
      if (changed.includes("headCpf")) await setHead(institute, id, v.headCpf, actorId);
    },
  },

  types: {
    entity: "project_type",
    noun: "study type",
    columns: [
      { key: "departmentCode", label: "Department", kind: "code", ref: "department", required: true, fixed: true, sample: "D1" },
      { key: "code", label: "Code", kind: "code", required: true, fixed: true, sample: "D1-07" },
      { key: "name", label: "Study", required: true, sample: "Hydraulic fracturing design" },
      ACTIVE,
    ],
    keyOf: (value) => `${value.departmentCode} ${value.code}`,
    load: `SELECT t.project_type_id AS id, d.department_code AS "departmentCode", t.type_code AS code, t.type_name AS name, t.is_active AS active
           FROM master.project_type t LEFT JOIN master.department d ON d.department_id = t.department_id AND d.institute_id = t.institute_id
           WHERE t.institute_id = $1`,
    insert: (institute, v) =>
      one(
        `INSERT INTO master.project_type (institute_id, department_id, type_code, type_name)
         SELECT $1, d.department_id, $3, $4 FROM master.department d WHERE d.institute_id = $1 AND d.department_code = $2
         RETURNING project_type_id AS id`,
        [institute, v.departmentCode, v.code, v.name],
      ),
    update: (institute, id, v) =>
      one(`UPDATE master.project_type SET type_name = $3, is_active = $4 WHERE institute_id = $1 AND project_type_id = $2 RETURNING project_type_id AS id`, [institute, id, v.name, v.active]),
  },

  labs: {
    entity: "laboratory",
    noun: "laboratory",
    columns: [
      { key: "code", label: "Code", kind: "code", required: true, fixed: true, sample: "LAB-NEW" },
      { key: "name", label: "Laboratory", required: true, sample: "Flow Assurance Lab" },
      { key: "departmentCode", label: "Department", kind: "code", ref: "department", required: true, sample: "D5" },
      { key: "inchargeCpf", label: "In-charge CPF", kind: "cpf", ref: "officer", sample: "104786" },
      ACTIVE,
    ],
    keyOf: (value) => value.code,
    load: `SELECT l.laboratory_id AS id, l.laboratory_code AS code, l.laboratory_name AS name, d.department_code AS "departmentCode",
                  u.cpf_no AS "inchargeCpf", l.is_active AS active
           FROM master.laboratory l
           JOIN master.department d ON d.department_id = l.department_id AND d.institute_id = l.institute_id
           LEFT JOIN core.user_account u ON u.user_id = l.incharge_user_id
           WHERE l.institute_id = $1`,
    insert: (institute, v) =>
      one(
        `INSERT INTO master.laboratory (institute_id, department_id, laboratory_code, laboratory_name, incharge_user_id)
         SELECT $1, d.department_id, $3, $4, ${USER_ID("$5")} FROM master.department d WHERE d.institute_id = $1 AND d.department_code = $2
         RETURNING laboratory_id AS id`,
        [institute, v.departmentCode, v.code, v.name, v.inchargeCpf],
      ),
    update: (institute, id, v) =>
      one(
        `UPDATE master.laboratory l SET department_id = d.department_id, laboratory_name = $4, incharge_user_id = ${USER_ID("$5")}, is_active = $6, updated_at = now()
         FROM master.department d
         WHERE l.institute_id = $1 AND l.laboratory_id = $2 AND d.institute_id = $1 AND d.department_code = $3
         RETURNING l.laboratory_id AS id`,
        [institute, id, v.departmentCode, v.name, v.inchargeCpf, v.active],
      ),
  },

  tests: {
    entity: "lab_test",
    noun: "laboratory test",
    columns: [
      { key: "labCode", label: "Laboratory", kind: "code", ref: "lab", required: true, sample: "LAB-PROC" },
      { key: "code", label: "Code", kind: "code", required: true, fixed: true, sample: "PROC-01" },
      { key: "name", label: "Test", required: true, sample: "Pour point" },
      { key: "standard", label: "Method or standard", sample: "ASTM D97" },
      { key: "studyCode", label: "Study type", kind: "code", ref: "study", sample: "D2-10" },
      ACTIVE,
    ],
    keyOf: (value) => value.code,
    load: `SELECT t.lab_test_id AS id, l.laboratory_code AS "labCode", t.test_code AS code, t.test_name AS name, t.method_standard AS standard,
                  p.type_code AS "studyCode", t.is_active AS active
           FROM master.lab_test t
           JOIN master.laboratory l ON l.laboratory_id = t.laboratory_id AND l.institute_id = t.institute_id
           LEFT JOIN master.project_type p ON p.project_type_id = t.project_type_id AND p.institute_id = t.institute_id
           WHERE t.institute_id = $1`,
    // A study code is unique inside a department, so the laboratory's own department is tried first.
    study: (lab, code) => `(SELECT p.project_type_id FROM master.project_type p WHERE p.institute_id = $1 AND p.type_code = ${code}
                            ORDER BY (p.department_id = ${lab}.department_id) DESC, p.project_type_id LIMIT 1)`,
    insert(institute, v) {
      return one(
        `INSERT INTO master.lab_test (institute_id, laboratory_id, test_code, test_name, method_standard, project_type_id)
         SELECT $1, l.laboratory_id, $3, $4, $5, ${this.study("l", "$6")} FROM master.laboratory l WHERE l.institute_id = $1 AND l.laboratory_code = $2
         RETURNING lab_test_id AS id`,
        [institute, v.labCode, v.code, v.name, v.standard, v.studyCode],
      );
    },
    update(institute, id, v) {
      return one(
        `UPDATE master.lab_test t SET laboratory_id = l.laboratory_id, test_name = $4, method_standard = $5, project_type_id = ${this.study("l", "$6")},
                is_active = $7, updated_at = now()
         FROM master.laboratory l
         WHERE t.institute_id = $1 AND t.lab_test_id = $2 AND l.institute_id = $1 AND l.laboratory_code = $3 RETURNING t.lab_test_id AS id`,
        [institute, id, v.labCode, v.name, v.standard, v.studyCode, v.active],
      );
    },
  },

  categories: {
    entity: "project_category",
    noun: "category",
    columns: [
      { key: "code", label: "Code", kind: "code", required: true, fixed: true, sample: "CONSULTANCY" },
      { key: "name", label: "Category", required: true, sample: "Consultancy" },
      { key: "needsCycle", label: "Needs AWP cycle", kind: "bool", required: true, sample: "No" },
      { key: "selectable", label: "Chosen at submission", kind: "bool", required: true, sample: "Yes" },
      { key: "submitters", label: "Who may submit", kind: "codes", ref: "role", sample: "WC_COORDINATOR;L3_PROPOSER" },
      ACTIVE,
    ],
    keyOf: (value) => value.code,
    load: `SELECT c.category_id AS id, c.category_code AS code, c.category_name AS name, c.requires_awp_cycle AS "needsCycle",
                  c.selectable_at_submission AS selectable, c.is_active AS active,
                  COALESCE((SELECT jsonb_agg(r.role_code ORDER BY r.role_code COLLATE "C") FROM master.category_submitter_role s JOIN core.role r ON r.role_id = s.role_id
                            WHERE s.category_id = c.category_id AND s.institute_id = c.institute_id), '[]'::jsonb) AS submitters
           FROM master.project_category c WHERE c.institute_id = $1`,
    async insert(institute, v) {
      const id = await one(
        `INSERT INTO master.project_category (institute_id, category_code, category_name, requires_awp_cycle, selectable_at_submission)
         VALUES ($1, $2, $3, $4, $5) RETURNING category_id AS id`,
        [institute, v.code, v.name, v.needsCycle, v.selectable],
      );
      await setSubmitters(institute, id, v.submitters);
      return id;
    },
    async update(institute, id, v, _actorId, changed) {
      await one(
        `UPDATE master.project_category SET category_name = $3, requires_awp_cycle = $4, selectable_at_submission = $5, is_active = $6
         WHERE institute_id = $1 AND category_id = $2 RETURNING category_id AS id`,
        [institute, id, v.name, v.needsCycle, v.selectable, v.active],
      );
      if (changed.includes("submitters")) await setSubmitters(institute, id, v.submitters);
    },
  },

  fields: {
    entity: "form_field",
    noun: "form field",
    noCreate: true,
    noBulk: true,
    columns: [
      { key: "code", label: "Field key", required: true, fixed: true },
      { key: "name", label: "Label", required: true },
      { key: "required", label: "Required", kind: "bool", required: true },
      { key: "placeholder", label: "Hint", max: 300 },
    ],
    keyOf: (value) => value.code,
    load: `SELECT field_id AS id, field_key AS code, label AS name, required, placeholder FROM master.form_field WHERE institute_id = $1`,
    update: (institute, id, v) =>
      one(`UPDATE master.form_field SET label = $3, required = $4, placeholder = $5, updated_at = now() WHERE institute_id = $1 AND field_id = $2 RETURNING field_id AS id`, [institute, id, v.name, v.required, v.placeholder]),
  },

  files: {
    entity: "template_file",
    noun: "template",
    noBulk: true,
    columns: [
      { key: "code", label: "Code", kind: "code", required: true, fixed: true },
      { key: "name", label: "Template", required: true },
      { key: "documentId", label: "File", kind: "int", min: 1, max: Number.MAX_SAFE_INTEGER },
      ACTIVE,
    ],
    keyOf: (value) => value.code,
    load: `SELECT template_file_id AS id, template_code AS code, template_name AS name, document_id AS "documentId", version_no AS version, is_active AS active
           FROM master.template_file WHERE institute_id = $1`,
    async check(institute, value) {
      if (!value.documentId) return [];
      const { rows } = await pool.query(`SELECT 1 FROM doc.document WHERE document_id = $1 AND institute_id = $2 AND NOT is_deleted`, [value.documentId, institute]);
      return rows[0] ? [] : ["Upload the file again"];
    },
    async insert(institute, v, actorId) {
      const version = v.documentId ? 1 : 0;
      const id = await one(
        `INSERT INTO master.template_file (institute_id, template_code, template_name, document_id, version_no) VALUES ($1, $2, $3, $4, $5) RETURNING template_file_id AS id`,
        [institute, v.code, v.name, v.documentId, version],
      );
      if (version) await newTemplateVersion(institute, id, { ...v, version }, actorId);
      return id;
    },
    async update(institute, id, v, actorId, changed) {
      const next = changed.includes("documentId") && v.documentId ? v.version + 1 : v.version;
      await one(
        `UPDATE master.template_file SET template_name = $3, document_id = $4, version_no = $5, is_active = $6, updated_at = now()
         WHERE institute_id = $1 AND template_file_id = $2 RETURNING template_file_id AS id`,
        [institute, id, v.name, v.documentId, next, v.active],
      );
      if (next !== v.version) await newTemplateVersion(institute, id, { ...v, version: next }, actorId);
    },
  },

  stages: {
    entity: "workflow_stage",
    noun: "stage",
    noBulk: true,
    columns: [
      { key: "workflow", label: "Route", kind: "code", required: true, fixed: true },
      { key: "code", label: "Code", kind: "code", required: true, fixed: true },
      { key: "name", label: "Stage", required: true },
      { key: "order", label: "Order", kind: "int", min: 1, required: true },
      { key: "roleCode", label: "Who acts", kind: "code", ref: "role" },
      { key: "hours", label: "Time allowed (hours)", kind: "int", min: 1 },
      { key: "remindHours", label: "Reminder before (hours)", kind: "int", min: 1 },
      { key: "escalateRole", label: "Escalates to", kind: "code", ref: "role" },
      ACTIVE,
    ],
    keyOf: (value) => `${value.workflow} ${value.code}`,
    load: `SELECT s.stage_id AS id, w.workflow_code AS workflow, s.stage_code AS code, s.stage_name AS name, s.seq_no AS "order",
                  r.role_code AS "roleCode", s.tat_hours AS hours, s.reminder_before_hours AS "remindHours", e.role_code AS "escalateRole", s.is_active AS active
           FROM wf.workflow_stage s
           JOIN wf.workflow_definition w ON w.workflow_id = s.workflow_id AND w.institute_id = s.institute_id AND w.status = 'ACTIVE'
           LEFT JOIN core.role r ON r.role_id = s.approver_role_id
           LEFT JOIN core.role e ON e.role_id = s.escalate_to_role_id
           WHERE s.institute_id = $1`,
    check(_institute, value) {
      const errors = [];
      if (value.remindHours && !value.hours) errors.push("Set the time allowed before a reminder");
      if (value.remindHours && value.hours && value.remindHours >= value.hours) errors.push("The reminder must fall inside the time allowed");
      if (value.escalateRole && !value.hours) errors.push("Set the time allowed before an escalation");
      // Proposals are routed from the matrix and every route enters at PCC routing.
      if (value.code === "PCC_ROUTE" && value.active === false) errors.push("PCC routing cannot be switched off: every proposal enters the route there");
      return errors;
    },
    insert: (institute, v) =>
      one(
        `INSERT INTO wf.workflow_stage (institute_id, workflow_id, stage_code, stage_name, seq_no, approver_role_id, tat_hours, reminder_before_hours, escalate_to_role_id)
         SELECT $1, w.workflow_id, $3, $4, $5, ${ROLE_ID("$6")}, $7, $8, ${ROLE_ID("$9")}
         FROM wf.workflow_definition w WHERE w.institute_id = $1 AND w.workflow_code = $2 AND w.status = 'ACTIVE'
         RETURNING stage_id AS id`,
        [institute, v.workflow, v.code, v.name, v.order, v.roleCode, v.hours, v.remindHours, v.escalateRole],
      ),
    update: (institute, id, v) =>
      one(
        `UPDATE wf.workflow_stage SET stage_name = $3, seq_no = $4, approver_role_id = ${ROLE_ID("$5")}, tat_hours = $6,
                reminder_before_hours = $7, escalate_to_role_id = ${ROLE_ID("$8")}, is_active = $9
         WHERE institute_id = $1 AND stage_id = $2 RETURNING stage_id AS id`,
        [institute, id, v.name, v.order, v.roleCode, v.hours, v.remindHours, v.escalateRole, v.active],
      ),
  },

  centres: {
    entity: "work_centre",
    noun: "work centre",
    columns: [
      { key: "code", label: "Code", kind: "code", required: true, fixed: true, sample: "NEWWC" },
      { key: "name", label: "Work centre", required: true, sample: "New Asset" },
      { key: "type", label: "Type", kind: "enum", options: CENTRE_TYPES, required: true, sample: "ASSET" },
      ACTIVE,
    ],
    keyOf: (value) => value.code,
    load: `SELECT work_centre_id AS id, work_centre_code AS code, work_centre_name AS name, work_centre_type AS type, is_active AS active
           FROM master.work_centre WHERE $1::bigint IS NOT NULL`,
    insert: (_institute, v) =>
      one(`INSERT INTO master.work_centre (work_centre_code, work_centre_name, work_centre_type) VALUES ($1, $2, $3) RETURNING work_centre_id AS id`, [v.code, v.name, v.type]),
    update: (_institute, id, v, actorId) =>
      one(
        `UPDATE master.work_centre SET work_centre_name = $2, work_centre_type = $3, is_active = $4, updated_at = now(), updated_by = $5 WHERE work_centre_id = $1 RETURNING work_centre_id AS id`,
        [id, v.name, v.type, v.active, actorId],
      ),
  },

  installations: {
    entity: "installation",
    noun: "installation",
    columns: [
      { key: "centreCode", label: "Work centre", kind: "code", ref: "centre", required: true, fixed: true, sample: "MH" },
      { key: "code", label: "Code", kind: "code", required: true, fixed: true, sample: "GGS-01" },
      { key: "name", label: "Installation", required: true, sample: "GGS-I" },
      { key: "kind", label: "Kind", max: 60, sample: "Plant" },
      ACTIVE,
    ],
    keyOf: (value) => `${value.centreCode} ${value.code}`,
    load: `SELECT i.installation_id AS id, w.work_centre_code AS "centreCode", i.installation_code AS code, i.installation_name AS name, i.installation_type AS kind, i.is_active AS active
           FROM master.installation i JOIN master.work_centre w ON w.work_centre_id = i.work_centre_id WHERE $1::bigint IS NOT NULL`,
    insert: (_institute, v) =>
      one(
        `INSERT INTO master.installation (work_centre_id, installation_code, installation_name, installation_type)
         SELECT w.work_centre_id, $2, $3, $4 FROM master.work_centre w WHERE w.work_centre_code = $1 RETURNING installation_id AS id`,
        [v.centreCode, v.code, v.name, v.kind],
      ),
    update: (_institute, id, v) =>
      one(`UPDATE master.installation SET installation_name = $2, installation_type = $3, is_active = $4 WHERE installation_id = $1 RETURNING installation_id AS id`, [id, v.name, v.kind, v.active]),
  },

  holidays: {
    entity: "holiday",
    noun: "holiday",
    columns: [
      { key: "date", label: "Date", kind: "date", required: true, fixed: true, sample: "26-01-2027" },
      { key: "name", label: "Holiday", required: true, sample: "Republic Day" },
    ],
    keyOf: (value) => value.date,
    load: `SELECT holiday_id AS id, to_char(holiday_date, 'YYYY-MM-DD') AS date, description AS name FROM master.holiday WHERE institute_id = $1`,
    insert: (institute, v) => one(`INSERT INTO master.holiday (institute_id, holiday_date, description) VALUES ($1, $2::date, $3) RETURNING holiday_id AS id`, [institute, v.date, v.name]),
    update: (institute, id, v) => one(`UPDATE master.holiday SET description = $3 WHERE institute_id = $1 AND holiday_id = $2 RETURNING holiday_id AS id`, [institute, id, v.name]),
    remove: (institute, id) => one(`DELETE FROM master.holiday WHERE institute_id = $1 AND holiday_id = $2 RETURNING holiday_id AS id`, [institute, id]),
  },

  lookups: {
    entity: "lookup_value",
    noun: "code",
    columns: [
      { key: "group", label: "Code list", kind: "code", required: true, fixed: true, sample: "REJECTION_REASON" },
      { key: "code", label: "Code", kind: "code", required: true, fixed: true, sample: "OUT_OF_SCOPE" },
      { key: "name", label: "Label", required: true, sample: "Outside institute scope" },
      { key: "order", label: "Order", kind: "int", sample: "1" },
      ACTIVE,
    ],
    keyOf: (value) => `${value.group} ${value.code}`,
    // Shared defaults (no institute) cannot be changed here, so they are not loaded.
    load: `SELECT lookup_value_id AS id, lookup_type_code AS "group", value_code AS code, value_label AS name, display_order AS "order", is_active AS active
           FROM master.lookup_value WHERE institute_id = $1`,
    async insert(institute, v) {
      await pool.query(`INSERT INTO master.lookup_type (lookup_type_code) VALUES ($1) ON CONFLICT DO NOTHING`, [v.group]);
      return one(
        `INSERT INTO master.lookup_value (institute_id, lookup_type_code, value_code, value_label, display_order) VALUES ($1, $2, $3, $4, $5) RETURNING lookup_value_id AS id`,
        [institute, v.group, v.code, v.name, v.order ?? 0],
      );
    },
    update: (institute, id, v) =>
      one(`UPDATE master.lookup_value SET value_label = $3, display_order = $4, is_active = $5 WHERE institute_id = $1 AND lookup_value_id = $2 RETURNING lookup_value_id AS id`, [institute, id, v.name, v.order ?? 0, v.active]),
  },

  committees: {
    entity: "committee",
    noun: "committee",
    noBulk: true,
    columns: [{ key: "code", label: "Code", kind: "code", required: true, fixed: true }, { key: "name", label: "Committee", required: true }, ACTIVE],
    keyOf: (value) => value.code,
    load: `SELECT committee_id AS id, committee_code AS code, committee_name AS name, is_active AS active FROM master.committee WHERE institute_id = $1`,
    insert: (institute, v) => one(`INSERT INTO master.committee (institute_id, committee_code, committee_name) VALUES ($1, $2, $3) RETURNING committee_id AS id`, [institute, v.code, v.name]),
    update: (institute, id, v) => one(`UPDATE master.committee SET committee_name = $3, is_active = $4 WHERE institute_id = $1 AND committee_id = $2 RETURNING committee_id AS id`, [institute, id, v.name, v.active]),
  },

  members: {
    entity: "committee_member",
    noun: "committee member",
    columns: [
      { key: "committeeCode", label: "Committee", kind: "code", ref: "committee", required: true, fixed: true, sample: "TAC" },
      { key: "cpf", label: "CPF", kind: "cpf", ref: "officer", required: true, fixed: true, sample: "64806" },
      { key: "role", label: "Member role", kind: "enum", options: ["CHAIR", "MEMBER", "SECRETARY"], sample: "MEMBER" },
      { key: "starts", label: "Valid from", kind: "date", required: true, sample: "01-04-2027" },
      { key: "ends", label: "Valid till", kind: "date", sample: "31-03-2028" },
    ],
    keyOf: (value) => `${value.committeeCode} ${value.cpf}`,
    load: `SELECT m.committee_member_id AS id, c.committee_code AS "committeeCode", u.cpf_no AS cpf, m.member_role AS role,
                  to_char(m.valid_from, 'YYYY-MM-DD') AS starts, to_char(m.valid_to, 'YYYY-MM-DD') AS ends
           FROM master.committee_member m
           JOIN master.committee c ON c.committee_id = m.committee_id AND c.institute_id = m.institute_id
           JOIN core.user_account u ON u.user_id = m.user_id WHERE m.institute_id = $1`,
    check: (_institute, value) => (value.ends && value.starts && value.ends < value.starts ? ["Valid till must be on or after valid from"] : []),
    insert: (institute, v) =>
      one(
        `INSERT INTO master.committee_member (institute_id, committee_id, user_id, member_role, valid_from, valid_to)
         SELECT $1, c.committee_id, ${USER_ID("$3")}, $4, $5::date, $6::date FROM master.committee c WHERE c.institute_id = $1 AND c.committee_code = $2
         RETURNING committee_member_id AS id`,
        [institute, v.committeeCode, v.cpf, v.role || "MEMBER", v.starts, v.ends],
      ),
    update: (institute, id, v) =>
      one(
        `UPDATE master.committee_member SET member_role = $3, valid_from = $4::date, valid_to = $5::date WHERE institute_id = $1 AND committee_member_id = $2 RETURNING committee_member_id AS id`,
        [institute, id, v.role || "MEMBER", v.starts, v.ends],
      ),
  },

  years: {
    entity: "financial_year",
    noun: "financial year",
    noBulk: true,
    noUpdate: true,
    columns: [{ key: "name", label: "Financial year", required: true, fixed: true }],
    keyOf: (value) => value.name,
    load: `SELECT fy_id AS id, fy_label AS name FROM master.financial_year WHERE $1::bigint IS NOT NULL`,
    check(_institute, value) {
      const match = /^(\d{4})-(\d{2})$/.exec(value.name || "");
      return match && (Number(match[1]) + 1) % 100 === Number(match[2]) ? [] : ["Write the year as 2028-29"];
    },
    // The year always runs April to March, so the dates follow from the name.
    insert: (_institute, v) =>
      one(
        `INSERT INTO master.financial_year (fy_label, start_date, end_date) VALUES ($1, make_date($2, 4, 1), make_date($2 + 1, 3, 31)) RETURNING fy_id AS id`,
        [v.name, Number(v.name.slice(0, 4))],
      ),
  },
};

export function registerFor(key) {
  const register = Object.hasOwn(REGISTERS, key) ? REGISTERS[key] : null;
  if (!register) throw httpError(404, "not_found");
  return register;
}

export async function loadRows(register, institute) {
  const { rows } = await pool.query(register.load, [institute]);
  return rows;
}

/** What differs between the stored row and the submitted values. */
export function changedKeys(register, current, value) {
  return register.columns.map((column) => column.key).filter((key) => key in value && !same(value[key], current[key]));
}

const REF_FOR_DISPLAY = new Set(["officer", "department", "lab", "role", "committee", "study", "centre"]);

async function show(column, value, refs) {
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (column.key === "documentId") {
    const { rows } = await pool.query(
      `SELECT v.file_name FROM doc.document d JOIN doc.document_version v ON v.version_id = d.current_version_id WHERE d.document_id = $1`,
      [value],
    );
    return rows[0]?.file_name || "File";
  }
  if (column.ref && REF_FOR_DISPLAY.has(column.ref)) {
    const known = await refs(column.ref);
    return []
      .concat(value)
      .map((code) => (column.ref === "role" ? known.get(code) || code : known.get(code) ? `${known.get(code)} (${code})` : code))
      .join(", ");
  }
  return String(value);
}

async function describe(register, keys, before, value, refs) {
  const detail = [];
  for (const column of register.columns) {
    if (!keys.includes(column.key)) continue;
    detail.push({ key: column.key, label: column.label, from: before ? await show(column, before[column.key], refs) : null, to: await show(column, value[column.key], refs) });
  }
  return detail;
}

/** Turns one submitted row into an item ready to save, or a list of errors. */
export async function planRow(register, { institute, raw, id = null, rows, refs, bulk = false }) {
  const current = id ? rows.find((row) => row.id === id) : null;
  if (id && !current) throw httpError(404, "not_found");
  const { value, errors } = readRow(register, raw, { partial: Boolean(id), emptyKeeps: bulk });
  if (errors.length) return { errors };

  const existing = current || rows.find((row) => register.keyOf(row) === register.keyOf(value));
  if (existing && !id && !bulk) return { errors: [`${register.keyOf(value)} is already in this register`], conflict: true };
  if (existing && register.noUpdate) return { errors: [`${register.keyOf(value)} is already in this register`] };
  if (!existing && register.noCreate) return { errors: ["New rows cannot be added here"] };

  if (existing) {
    for (const column of register.columns) if (column.fixed) delete value[column.key];
    const keys = changedKeys(register, existing, value);
    const full = { ...existing, ...value };
    // Only what changed is checked, so an old row with a retired reference can still be corrected.
    const changes = Object.fromEntries(keys.map((key) => [key, value[key]]));
    const problems = [...(await checkRefs(register, changes, refs)), ...((await register.check?.(institute, full)) || [])];
    if (problems.length) return { errors: problems };
    const before = Object.fromEntries(keys.map((key) => [key, existing[key] ?? null]));
    return { action: keys.length ? "update" : "same", entityId: existing.id, key: register.keyOf(existing), name: full.name || register.keyOf(existing), value: changes, before, detail: await describe(register, keys, before, changes, refs) };
  }

  delete value.active;
  const problems = [...(await checkRefs(register, value, refs)), ...((await register.check?.(institute, value)) || [])];
  if (problems.length) return { errors: problems };
  const full = Object.fromEntries(register.columns.filter((column) => column.key !== "active").map((column) => [column.key, value[column.key] ?? null]));
  const filled = Object.keys(full).filter((key) => full[key] != null);
  return { action: "create", entityId: null, key: register.keyOf(full), name: full.name || register.keyOf(full), value: full, before: null, detail: await describe(register, filled, null, full, refs) };
}

/** Writes the items. The row must still look the way it did when the change was raised. */
export async function applyItems(register, institute, items, actorId) {
  const rows = await loadRows(register, institute);
  const refs = refReader(institute);
  const ids = [];
  for (const item of items) {
    const problems = await checkRefs(register, item.value, refs);
    if (problems.length) throw Object.assign(httpError(409, "reference_gone"), { detail: problems[0] });
    if (item.action === "create") {
      if (rows.some((row) => register.keyOf(row) === item.key)) throw Object.assign(httpError(409, "already_exists"), { detail: `${item.key} was added by someone else in the meantime` });
      ids.push(await register.insert(institute, item.value, actorId));
      continue;
    }
    const current = rows.find((row) => row.id === item.entityId);
    if (!current) throw httpError(404, "not_found");
    const moved = Object.keys(item.before).some((key) => !same(current[key], item.before[key]));
    if (moved) throw Object.assign(httpError(409, "change_outdated"), { detail: `${item.key} has changed since this was requested. Return it so it can be raised again.` });
    await register.update(institute, item.entityId, { ...current, ...item.value }, actorId, Object.keys(item.value));
    ids.push(item.entityId);
  }
  return ids;
}

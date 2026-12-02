const CATEGORIES = ["scheduled", "unscheduled", "short_term"];
const QUARTERS = ["Q1", "Q2", "Q3", "Q4"];

function planningFields(body, category) {
  const raw = body?.priority;
  const priority = raw == null || raw === "" ? null : Number(raw);
  if (priority != null && (!Number.isInteger(priority) || priority < 1 || priority > 5)) return { error: "invalid_priority" };
  const preferredQuarter = textValue(body?.preferredQuarter, 2).toUpperCase();
  if (preferredQuarter && !QUARTERS.includes(preferredQuarter)) return { error: "invalid_quarter" };
  if (category === "scheduled") {
    if (priority == null) return { error: "priority_required" };
    if (!preferredQuarter) return { error: "quarter_required" };
  }
  const intake = category === "scheduled" ? "awp" : "in_year";
  return { priority, preferredQuarter: preferredQuarter || null, intake };
}

function brdFields(body) {
  const problemStatement = textValue(body?.problemStatement, 4000);
  const scopeOfWork = textValue(body?.scopeOfWork, 4000);
  const expectedDeliverables = textValue(body?.expectedDeliverables, 4000);
  const equipmentDetails = textValue(body?.equipmentDetails, 2000);
  if (problemStatement.length < 20) return { error: "problem_statement_required" };
  if (scopeOfWork.length < 20) return { error: "scope_required" };
  if (expectedDeliverables.length < 10) return { error: "deliverables_required" };

  const officers = body?.officers && typeof body.officers === "object" ? body.officers : {};
  const l3Cpf = cleanCpf(officers.l3Cpf ?? body?.l3Cpf);
  const l2Cpf = cleanCpf(officers.l2Cpf ?? body?.l2Cpf);
  const coordinatorCpf = cleanCpf(officers.coordinatorCpf ?? body?.coordinatorCpf);
  if (!l3Cpf) return { error: "l3_cpf_required" };
  if (!l2Cpf) return { error: "l2_cpf_required" };
  if (!coordinatorCpf) return { error: "coordinator_cpf_required" };

  return {
    problemStatement,
    scopeOfWork,
    expectedDeliverables,
    equipmentDetails,
    officers: { l3Cpf, l2Cpf, coordinatorCpf },
  };
}

function cleanCpf(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length < 5 || digits.length > 12) return "";
  return digits;
}

function textValue(value, max = 2000) {
  return String(value ?? "").trim().slice(0, max);
}

function cleanField(field, value) {
  const text = textValue(value, field.maxLength || 2000);
  if (field.type === "select" && text && !(field.options || []).includes(text)) return "";
  return text;
}

export function validateProposal(study, body) {
  const title = textValue(body?.title, 200);
  if (!title) return { error: "title_required" };
  const schema = study.formSchema || null;
  const allowed = schema?.categories || CATEGORIES;
  const category = String(body?.category || "");
  if (!allowed.includes(category)) return { error: "invalid_category" };
  const asset = textValue(body?.asset, 120);
  if (!asset) return { error: "installation_required" };
  const plan = planningFields(body, category);
  if (plan.error) return plan;
  const brd = brdFields(body);
  if (brd.error) return brd;
  const base = { title, category, asset, ...plan, ...brd };
  if (schema?.kind === "structure-sia") return validateSia(schema, body, base);
  if (schema?.kind === "structure-life") return validateLife(schema, body, base);
  const answers = {};
  (study.inputs || []).forEach((_label, index) => {
    answers[String(index)] = textValue(body?.answers?.[index] ?? body?.answers?.[String(index)]);
  });
  const specimens = {};
  (study.specimens || []).forEach((_label, index) => {
    specimens[String(index)] = textValue(body?.specimens?.[index] ?? body?.specimens?.[String(index)]);
  });
  return {
    value: {
      ...base,
      form: {
        asset,
        answers,
        specimens,
        problemStatement: brd.problemStatement,
        scopeOfWork: brd.scopeOfWork,
        expectedDeliverables: brd.expectedDeliverables,
        equipmentDetails: brd.equipmentDetails,
        officers: brd.officers,
      },
    },
  };
}

function platformValue(schema, body) {
  const platform = textValue(body?.platform, 40);
  const pattern = schema.platform?.pattern || schema.fields?.find((field) => field.key === "platform")?.pattern;
  if (!pattern || !new RegExp(pattern).test(platform)) return { error: "invalid_platform" };
  return { platform };
}

function validateLife(schema, body, base) {
  const checked = platformValue(schema, body);
  if (checked.error) return checked;
  const shared = {};
  for (const field of schema.fields || []) {
    if (field.key === "platform") continue;
    shared[field.key] = cleanField(field, body?.[field.key]);
  }
  return {
    value: {
      ...base,
      form: {
        asset: base.asset,
        platform: checked.platform,
        fields: shared,
        problemStatement: base.problemStatement,
        scopeOfWork: base.scopeOfWork,
        expectedDeliverables: base.expectedDeliverables,
        equipmentDetails: base.equipmentDetails,
        officers: base.officers,
      },
    },
  };
}

function validateSia(schema, body, base) {
  const checked = platformValue(schema, body);
  if (checked.error) return checked;
  const chosen = Array.isArray(body?.modifications) ? body.modifications : [];
  if (chosen.length === 0) return { error: "modification_required" };
  const modifications = [];
  for (const entry of chosen) {
    const definition = (schema.modifications || []).find((item) => item.code === entry?.code);
    if (!definition) return { error: "invalid_modification" };
    const repeatField = definition.fields.find((field) => field.repeat);
    let count = 1;
    if (repeatField) {
      count = Number(entry.count);
      if (!Number.isInteger(count) || count < 1 || count > 12) return { error: "invalid_count" };
    }
    const shared = {};
    for (const field of definition.fields) {
      if (field.perItem || field.repeat) continue;
      shared[field.key] = cleanField(field, entry.shared?.[field.key]);
    }
    const perItem = definition.fields.filter((field) => field.perItem);
    const items = [];
    if (perItem.length > 0) {
      const source = Array.isArray(entry.items) ? entry.items : [];
      for (let index = 0; index < count; index += 1) {
        const item = {};
        for (const field of perItem) item[field.key] = cleanField(field, source[index]?.[field.key]);
        items.push(item);
      }
    }
    modifications.push({
      code: definition.code,
      name: definition.name,
      sampleReport: definition.sampleReport,
      count,
      shared,
      items,
    });
  }
  return {
    value: {
      ...base,
      form: {
        asset: base.asset,
        platform: checked.platform,
        modifications,
        problemStatement: base.problemStatement,
        scopeOfWork: base.scopeOfWork,
        expectedDeliverables: base.expectedDeliverables,
        equipmentDetails: base.equipmentDetails,
        officers: base.officers,
      },
    },
  };
}

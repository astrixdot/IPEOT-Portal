import test from "node:test";
import assert from "node:assert/strict";
import { catalogue } from "../catalogue-data.js";
import { validateProposal } from "../proposal-form.js";

const brd = {
  problemStatement: "Production decline observed on the well after workover; need stimulation study.",
  scopeOfWork: "Screen acid systems, recommend treatment volumes and pumping schedule for the candidate wells.",
  expectedDeliverables: "Technical note with recommended acid recipe and job design.",
  equipmentDetails: "Wellhead X-mas tree, tubing details, and recent production tests.",
  officers: { l3Cpf: "100004", l2Cpf: "100010", coordinatorCpf: "100003" },
  priority: 3,
  preferredQuarter: "Q2",
};

test("a production study accepts its input answers", () => {
  const study = catalogue.studies["D1-ACID"];
  const result = validateProposal(study, {
    title: "Acid stimulation for NH",
    category: "scheduled",
    asset: "NH",
    answers: { 0: "Field file attached" },
    ...brd,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.value.form.answers["0"], "Field file attached");
  assert.equal(result.value.form.asset, "NH");
  assert.equal(result.value.form.officers.l3Cpf, "100004");
  assert.equal(result.value.intake, "awp");
});

test("scheduled proposals need priority and quarter", () => {
  const study = catalogue.studies["D1-ACID"];
  assert.equal(validateProposal(study, {
    title: "Acid stimulation for NH",
    category: "scheduled",
    asset: "NH",
    problemStatement: brd.problemStatement,
    scopeOfWork: brd.scopeOfWork,
    expectedDeliverables: brd.expectedDeliverables,
    officers: brd.officers,
  }).error, "priority_required");
});

test("unscheduled and short-term use in-year intake", () => {
  const study = catalogue.studies["D1-ACID"];
  const shortTerm = validateProposal(study, {
    title: "Quick coupon check",
    category: "short_term",
    asset: "MH",
    ...brd,
  });
  assert.equal(shortTerm.error, undefined);
  assert.equal(shortTerm.value.intake, "in_year");
});

test("structural integrity assessment requires a plain platform name and a modification", () => {
  const study = catalogue.studies["D6-SIA"];
  assert.equal(validateProposal(study, {
    title: "SIA of B55",
    category: "short_term",
    asset: "Bassein",
    platform: "B55",
    modifications: [{ code: "scour", shared: { scheme: "IMR" } }],
    ...brd,
  }).error, "invalid_category");
  assert.equal(validateProposal(study, {
    title: "SIA of B55",
    category: "unscheduled",
    asset: "Bassein",
    platform: "B-55",
    modifications: [{ code: "scour", shared: { scheme: "IMR" } }],
    ...brd,
  }).error, "invalid_platform");
  const saved = validateProposal(study, {
    title: "SIA of B55",
    category: "unscheduled",
    asset: "Bassein",
    platform: "B55",
    modifications: [{ code: "new_risers", count: 2, shared: { scheme: "Riser add" }, items: [{ size: "8", face: "South" }, { size: "6", face: "East" }] }],
    ...brd,
  });
  assert.equal(saved.value.form.modifications[0].items.length, 2);
  assert.equal(saved.value.form.modifications[0].sampleReport, "PB");
});

test("the workbook catalogue covers every department sheet", () => {
  const codes = Object.keys(catalogue.studies);
  for (const prefix of ["D1-", "D2-", "D3-", "D4-", "D5-", "D6-"]) {
    assert.ok(codes.some((code) => code.startsWith(prefix)), prefix);
  }
  assert.equal(catalogue.studies["D6-SIA"].formSchema.modifications.length, 15);
  assert.ok(catalogue.studies["D2-HAZOP"].inputs.length >= 10);
  assert.ok(catalogue.studies["D5-LH"].inputs.length >= 5);
});

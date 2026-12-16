import test from "node:test";
import assert from "node:assert/strict";
import { versionMirrorAssignments } from "../proposal-sections.js";

test("form version columns are copied for IPEOT and D&T", () => {
  const fields = [
    { field_name: "title", field_type: "text", version_column: "title" },
    { field_name: "scopeOfWork", field_type: "richtext", version_column: "scope_of_work" },
    { field_name: "business_problem", field_type: "richtext", version_column: "problem_statement" },
    { field_name: "proposed_intervention", field_type: "richtext", version_column: null },
    { field_name: "notes", field_type: "text", version_column: "not_a_column" },
  ];
  assert.deepEqual(
    versionMirrorAssignments(fields, {
      title: "Pump upgrade",
      scopeOfWork: "Replace the panel",
      business_problem: "The panel fails over",
      proposed_intervention: "Install a new controller",
      notes: "kept in the section only",
    }),
    {
      title: "Pump upgrade",
      scope_of_work: "Replace the panel",
      problem_statement: "The panel fails over",
    },
  );
});

test("an empty title is not written over the required version column", () => {
  const fields = [{ field_name: "title", field_type: "text", version_column: "title" }];
  assert.deepEqual(versionMirrorAssignments(fields, { title: "  " }), {});
});

import assert from "node:assert/strict";
import test from "node:test";

process.env.PRAGATI_APP_PASSWORD ||= "unused-in-tests";
const { REGISTERS, changedKeys, isoDate, readRow } = await import("../master-registers.js");
const { canDecide } = await import("../master-changes.js");

test("dates are read day first or as ISO, and impossible dates are refused", () => {
  assert.equal(isoDate("26-01-2027"), "2027-01-26");
  assert.equal(isoDate("2/10/2027"), "2027-10-02");
  assert.equal(isoDate("2027-10-02"), "2027-10-02");
  assert.equal(isoDate("31-02-2027"), null);
  assert.equal(isoDate("soon"), null);
});

test("a row reports every problem at once", () => {
  const { errors } = readRow(REGISTERS.types, { departmentCode: "", code: "bad code!", name: "x".repeat(201) });
  assert.equal(errors.length, 3);
});

test("an empty cell clears a value on the form and keeps it in a bulk file", () => {
  const row = { code: "lab-1", name: "Lab", departmentCode: "d1", inchargeCpf: "" };
  assert.deepEqual(readRow(REGISTERS.labs, row).value, { code: "LAB-1", name: "Lab", departmentCode: "D1", inchargeCpf: null });
  assert.equal("inchargeCpf" in readRow(REGISTERS.labs, row, { emptyKeeps: true }).value, false);
});

test("only the columns that differ count as a change", () => {
  const stored = { code: "D1", name: "Production", section: null, headCpf: "64806", active: true };
  assert.deepEqual(changedKeys(REGISTERS.departments, stored, { name: "Production", section: null, headCpf: "96031" }), ["headCpf"]);
});

test("a stage reminder has to fall inside the time allowed", () => {
  assert.equal(REGISTERS.stages.check(1, { hours: 24, remindHours: 24 }).length, 1);
  assert.equal(REGISTERS.stages.check(1, { hours: null, escalateRole: "HOI" }).length, 1);
  assert.equal(REGISTERS.stages.check(1, { hours: 48, remindHours: 24, escalateRole: "HOI" }).length, 0);
});

test("a request is decided by its approver or a senior, never by the person who raised it", () => {
  const request = { requestedBy: 7, approverRole: "DEPT_IC@PCC", seniorRole: "DEPT_HOD@TSG" };
  const who = (id, key) => { const [code, departmentCode] = key.split("@"); return { id, roles: [{ code, departmentCode }] }; };
  assert.equal(canDecide(who(8, "DEPT_IC@PCC"), request), true);
  assert.equal(canDecide(who(8, "DEPT_HOD@TSG"), request), true);
  assert.equal(canDecide(who(7, "DEPT_IC@PCC"), request), false);
  assert.equal(canDecide(who(8, "SYS_ADMIN"), request), false);
  assert.equal(canDecide(who(8, "DEPT_IC@PCC"), { requestedBy: 7, approverRole: "DEPT_HOD@TSG", seniorRole: null }), false);
});

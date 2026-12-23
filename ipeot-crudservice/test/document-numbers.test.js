import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { keepIssuedNumbers, periodFromCycleFinancialYear } from "../document-numbers.js";

test("a scheduled cycle uses its own financial year", () => {
  assert.equal(periodFromCycleFinancialYear("2027-28"), "27-28");
  assert.equal(periodFromCycleFinancialYear(" 2026-27 "), "26-27");
});

test("a scheduled cycle without a financial year is rejected", () => {
  assert.throws(() => periodFromCycleFinancialYear(null), { code: "cycle_fy_required" });
  assert.throws(() => periodFromCycleFinancialYear("26-27"), { code: "cycle_fy_required" });
});

test("numbers are issued at submit and kept only after the draft is gone", () => {
  assert.equal(keepIssuedNumbers("DRAFT", "IPEOT/AWP/26-27/0003", "IPEOT/ACK/26-27/0003"), false);
  assert.equal(keepIssuedNumbers("DRAFT", null, null), false);
  assert.equal(keepIssuedNumbers("RETURNED", "IPEOT/AWP/27-28/0004", "IPEOT/ACK/27-28/0004"), true);
  assert.equal(keepIssuedNumbers("RETURNED", "IPEOT/AWP/27-28/0004", null), false);
  assert.equal(keepIssuedNumbers("SUBMITTED", "IPEOT/UNS/26-27/0009", "IPEOT/ACK/26-27/0009"), true);
});

test("a kept number must carry the year of this submit", () => {
  assert.equal(keepIssuedNumbers("RETURNED", "IPEOT/AWP/26-27/0004", "IPEOT/ACK/26-27/0001", "27-28"), false);
  assert.equal(keepIssuedNumbers("RETURNED", "IPEOT/AWP/27-28/0004", "IPEOT/ACK/27-28/0001", "27-28"), true);
  assert.equal(keepIssuedNumbers("SUBMITTED", "IPEOT/UNS/26-27/0009", "IPEOT/ACK/26-27/0009", "26-27"), true);
});

test("the submit routes no longer reuse a draft number or today's period for a cycle", () => {
  const src = fs.readFileSync(new URL("../routes/wc.js", import.meta.url), "utf8");
  const scheduled = src.slice(src.indexOf('"/wc/submission/submit"'), src.indexOf('"/wc/submission/export.pptx"'));
  assert.match(scheduled, /periodFromCycleFinancialYear/);
  assert.match(scheduled, /keepIssuedNumbers\(row\.status, proposalNo, ackNo, period\)/);
  assert.doesNotMatch(scheduled, /current_period_key/);
  assert.doesNotMatch(scheduled, /row\.proposal_no \|\|/);
  const unscheduled = src.slice(src.indexOf("async function submitUnscheduled"), src.indexOf("const UNSCHEDULED_EXTRA"));
  assert.match(unscheduled, /keepIssuedNumbers\(row\.status, proposalNo, acknowledgementNo, period\)/);
  assert.doesNotMatch(unscheduled, /COALESCE\(proposal_no/);
});

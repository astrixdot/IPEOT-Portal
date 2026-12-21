import test from "node:test";
import assert from "node:assert/strict";
import { instituteInstant, parseWindow } from "../cycle-dates.js";

test("a datetime-local value is read as India time", () => {
  assert.equal(instituteInstant("2026-12-22T17:30"), "2026-12-22T12:00:00.000Z");
  assert.equal(instituteInstant("2026-11-23T10:00"), "2026-11-23T04:30:00.000Z");
});

test("an instant that already has a zone is not shifted again", () => {
  assert.equal(instituteInstant("2026-12-22T12:00:00.000Z"), "2026-12-22T12:00:00.000Z");
  assert.equal(instituteInstant("2026-12-22T17:30:00+05:30"), "2026-12-22T12:00:00.000Z");
});

test("a window closes after it opens, and a future close reopens the cycle", () => {
  const past = parseWindow("2025-11-12T10:00", "2025-12-15T17:30");
  assert.equal(past.open, "2025-11-12T04:30:00.000Z");
  assert.equal(past.close, "2025-12-15T12:00:00.000Z");
  assert.equal(past.reopen, false);

  const future = parseWindow("2098-11-23T10:00", "2099-12-22T17:30");
  assert.equal(future.reopen, true);

  assert.equal(parseWindow("2026-12-22T17:30", "2026-11-23T10:00").error, "The close date must be after the open date");
  assert.equal(parseWindow("", "2026-12-22T17:30").error, "Enter a valid open date and close date");
});

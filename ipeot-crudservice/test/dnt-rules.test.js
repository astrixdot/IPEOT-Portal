import test from "node:test";
import assert from "node:assert/strict";
import { actionPermission, agreeAction, canReadRestricted, changeRoute, decisionAllowed, portfolioScope } from "../dnt-rules.js";

test("a cumulative delay of 30 stays with the work centre and 31 goes to Chief Digital", () => {
  assert.equal(changeRoute(30, 30), "WITHIN_TOLERANCE");
  assert.equal(changeRoute(31, 30), "CHIEF_DIGITAL");
  assert.equal(agreeAction("WITHIN_TOLERANCE"), "AGREE_WITHIN_TOLERANCE");
  assert.equal(agreeAction("CHIEF_DIGITAL"), "AGREE_ESCALATE");
});

test("DGC and TAC decision values stay on their own committee", () => {
  assert.equal(decisionAllowed("DGC", "CLEARED"), true);
  assert.equal(decisionAllowed("DGC", "APPROVED"), false);
  assert.equal(decisionAllowed("TAC", "CLEARED"), false);
  assert.equal(decisionAllowed("TAC", "REJECTED"), true);
  assert.equal(decisionAllowed("DGC", "REJECTED"), true);
});

test("portfolio scope follows the role", () => {
  assert.equal(portfolioScope([{ code: "DNT_COORDINATOR" }]).kind, "institute");
  assert.deepEqual(portfolioScope([{ code: "VERTICAL_MEMBER", departmentId: 9 }]).departmentIds, [9]);
  assert.deepEqual(portfolioScope([{ code: "CIS_OFFICIAL" }]).reviewTypes, ["CIS"]);
  assert.deepEqual(portfolioScope([{ code: "WC_VIEWER", workCentreId: 4 }]).workCentreIds, [4]);
});

test("restricted findings need the permission and, for a vertical head, that vertical", () => {
  const head = { permissions: ["RESTRICTED_DOC_READ"], roles: [{ code: "VERTICAL_HEAD", departmentId: 9 }] };
  const other = { permissions: ["RESTRICTED_DOC_READ"], roles: [{ code: "VERTICAL_HEAD", departmentId: 8 }] };
  const chief = { permissions: ["RESTRICTED_DOC_READ"], roles: [{ code: "CHIEF_DIGITAL" }] };
  const member = { permissions: ["PLAN_EDIT"], roles: [{ code: "VERTICAL_MEMBER", departmentId: 9 }] };
  assert.equal(canReadRestricted(head, 9), true);
  assert.equal(canReadRestricted(other, 9), false);
  assert.equal(canReadRestricted(chief, 9), true);
  assert.equal(canReadRestricted(member, 9), false);
});

test("the work centre agrees the baseline, and only the vertical head controls execution", () => {
  assert.equal(actionPermission("DNT_INITIATIVE", "BASELINE", "AGREE"), "PLAN_AGREE");
  assert.equal(actionPermission("DNT_INITIATIVE", "EXECUTION", "ON_HOLD"), "DNT_EXECUTION_CONTROL");
  assert.equal(actionPermission("DNT_INITIATIVE", "UAT", "RESUME"), "DNT_EXECUTION_CONTROL");
  assert.equal(actionPermission("DNT_INITIATIVE", "DEPLOYMENT", "COMPLETE"), "DNT_EXECUTION_CONTROL");
  assert.equal(actionPermission("DNT_INITIATIVE", "EXECUTION", "TO_UAT"), "PLAN_EDIT");
  assert.equal(actionPermission("DNT_SCHEDULE_CHANGE", "WC_AGREE", "AGREE_WITHIN_TOLERANCE"), "PLAN_AGREE");
  assert.equal(actionPermission("DNT_SCHEDULE_CHANGE", "CD_APPROVE", "APPROVE"), "CHANGE_REQUEST_DECIDE");
  assert.equal(actionPermission("DNT_INITIATIVE", "AWAITING_DGC", "DECIDE"), null);
});

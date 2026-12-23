import assert from "node:assert/strict";
import test from "node:test";
import { canManagePeople, hasPermission, isApprover, isKeeper, isRestrictedRole, validateAssignment } from "../authz.js";

test("administrators pass every permission check", () => {
  const user = { roles: [{ code: "ADMIN" }], permissions: [] };
  assert.equal(hasPermission(user, "admin.users.write"), true);
  const portalAdmin = { roles: [{ code: "SYS_ADMIN" }], permissions: [] };
  assert.equal(hasPermission(portalAdmin, "admin.masters.read"), true);
});

test("other roles need an explicit permission", () => {
  const user = { roles: [{ code: "L3" }], permissions: ["proposals.read"] };
  assert.equal(hasPermission(user, "proposals.read"), true);
  assert.equal(hasPermission(user, "admin.users.write"), false);
  assert.equal(hasPermission(null, "proposals.read"), false);
});

test("the PCC coordinator keeps master data, and other roles do not", () => {
  assert.equal(isKeeper({ roles: [{ code: "PCC_AWP_CELL" }] }), true);
  assert.equal(isKeeper({ roles: [{ code: "SYS_ADMIN" }] }), true);
  assert.equal(isKeeper({ roles: [{ code: "WC_COORDINATOR" }] }), false);
  assert.equal(isKeeper(null), false);
});

test("the administrator and the PCC coordinator manage people", () => {
  assert.equal(canManagePeople({ roles: [{ code: "SYS_ADMIN" }] }), true);
  assert.equal(canManagePeople({ roles: [{ code: "PCC_AWP_CELL" }] }), true);
  assert.equal(canManagePeople({ roles: [{ code: "WC_COORDINATOR" }] }), false);
  assert.equal(canManagePeople(null), false);
});

test("assignment scope must match the selected unit", () => {
  assert.equal(validateAssignment({ scope: "global", departmentId: null, workCentreId: null }), null);
  assert.equal(validateAssignment({ scope: "department", departmentId: 1, workCentreId: null }), null);
  assert.equal(validateAssignment({ scope: "department", departmentId: null, workCentreId: null }), "department_required");
  assert.equal(validateAssignment({ scope: "work_centre", departmentId: null, workCentreId: 4 }), null);
  assert.equal(validateAssignment({ scope: "global", departmentId: 1, workCentreId: null }), "scope_mismatch");
  assert.equal(validateAssignment({ scope: "site", departmentId: null, workCentreId: null }), "invalid_scope");
});

test("approvers are not keepers, and the coordinator cannot grant the roles that check the coordinator", () => {
  assert.equal(isApprover({ roles: [{ code: "DEPT_IC", departmentCode: "PCC" }] }), true);
  assert.equal(isApprover({ roles: [{ code: "DEPT_IC", departmentCode: "D1" }] }), false);
  assert.equal(isApprover({ roles: [{ code: "DEPT_HOD", departmentCode: "TSG" }] }), true);
  assert.equal(isKeeper({ roles: [{ code: "DEPT_HOD", departmentCode: "TSG" }] }), false);
  assert.equal(isApprover({ roles: [{ code: "SYS_ADMIN" }] }), false);
  for (const code of ["SYS_ADMIN", "ADMIN"]) assert.equal(isRestrictedRole(code), true);
  assert.equal(isRestrictedRole("DEPT_IC", "PCC"), true);
  assert.equal(isRestrictedRole("DEPT_HOD", "TSG"), true);
  assert.equal(isRestrictedRole("DEPT_IC", "D2"), false);
  assert.equal(isRestrictedRole("DEPT_HOD"), false);
});

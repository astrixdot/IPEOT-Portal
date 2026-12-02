import test from "node:test";
import assert from "node:assert/strict";
import { projectScopeClause } from "../scope.js";

test("HOI and PCC see institute-wide projects", () => {
  const scope = projectScopeClause({ roles: [{ code: "HOI", departmentId: 3 }], departmentId: 3 });
  assert.equal(scope.sql, "TRUE");
  assert.deepEqual(scope.params, []);
});

test("HOD is limited to department assignments", () => {
  const scope = projectScopeClause({
    roles: [{ code: "HOD", departmentId: 2 }],
    departmentId: 2,
  });
  assert.match(scope.sql, /department_id = ANY/);
  assert.deepEqual(scope.params, [[2]]);
});

test("work-centre roles filter by work centre", () => {
  const scope = projectScopeClause({
    roles: [{ code: "COORDINATOR", workCentreId: 9 }],
    workCentreId: 9,
  });
  assert.match(scope.sql, /work_centre_id = ANY/);
  assert.deepEqual(scope.params, [[9]]);
});

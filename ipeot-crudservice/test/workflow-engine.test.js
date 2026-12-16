import test from "node:test";
import assert from "node:assert/strict";
import { usesTransitionEngine } from "../workflow-engine.js";

test("IPEOT code routing is not handled by the transition engine", () => {
  assert.equal(usesTransitionEngine({ routing_mode: "CODE", workflow_code: "AWP_SCHEDULED" }), false);
  assert.equal(usesTransitionEngine({ routing_mode: "TRANSITION", workflow_code: "DNT_INITIATIVE" }), true);
  assert.equal(usesTransitionEngine(null), false);
});

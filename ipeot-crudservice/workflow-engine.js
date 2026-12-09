// Phase 3 will route a workflow from wf.workflow_transition only when this is true.
// IPEOT workflows stay on routing_mode CODE and keep their current service path.
export function usesTransitionEngine(workflow) {
  return workflow?.routing_mode === "TRANSITION";
}

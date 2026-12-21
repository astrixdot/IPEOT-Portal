import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../api";
import { can } from "../access";
import { useSession } from "../auth";
import { useToast } from "../lib/toast";
import type { SaveResult } from "./masters/types";
import { Banner, PageHeader, btn, btnGhost, field, statusLabel } from "../ui";
import { Button, Card } from "../components/ui/primitives";

type Stage = {
  id: number;
  projectCategory: string;
  appliesTo: string;
  stageCode: string;
  stageName: string;
  stageOrder: number;
  assigneeRoleCode: string;
  departmentCode: string | null;
  targetDays?: number | null;
  active?: boolean;
};

export function MatrixPage() {
  const session = useSession();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = session.data?.user ? can(session.data.user, "admin.matrix.write") : false;
  const query = useQuery({
    queryKey: ["matrix"],
    queryFn: () => api<{ data: Stage[] }>("/api/crud/v1/admin/matrix"),
  });

  const [draft, setDraft] = useState({
    projectCategory: "scheduled",
    appliesTo: "proposal",
    stageCode: "",
    stageName: "",
    stageOrder: "10",
    assigneeRoleCode: "HOD",
    targetDays: "5",
  });

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<SaveResult>("/api/crud/v1/admin/matrix", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: ({ change }) => {
      toast.push(change.status === "PENDING" ? "Sent for approval" : "Stage added", change.approver || undefined, "success");
      void queryClient.invalidateQueries({ queryKey: ["matrix"] });
      setDraft((current) => ({ ...current, stageCode: "", stageName: "" }));
    },
    onError: (err) => toast.push("Could not add stage", errorText(err), "critical"),
  });

  const patch = useMutation({
    mutationFn: (input: { id: number; body: Record<string, unknown> }) =>
      api<SaveResult>(`/api/crud/v1/admin/matrix/${input.id}`, { method: "PATCH", body: JSON.stringify(input.body) }),
    onSuccess: ({ change }) => {
      toast.push(change.status === "PENDING" ? "Sent for approval" : "Matrix updated", change.approver || undefined, "success");
      void queryClient.invalidateQueries({ queryKey: ["matrix"] });
    },
    onError: (err) => toast.push("Update failed", errorText(err), "critical"),
  });

  const groups = new Map<string, Stage[]>();
  for (const stage of query.data?.data ?? []) {
    const key = `${stage.appliesTo} · ${statusLabel(stage.projectCategory)}`;
    groups.set(key, [...(groups.get(key) ?? []), stage]);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approval matrix"
        detail="Stages, their order, who acts and the time allowed. Proposals are routed by this matrix: a change applies to the next move a proposal makes."
      />
      {query.isError ? <Banner>{errorText(query.error)}</Banner> : null}

      {canWrite ? (
        <Card title="Add stage" subtitle="Logged in the audit trail">
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate({
                ...draft,
                stageOrder: Number(draft.stageOrder),
                targetDays: Number(draft.targetDays),
              });
            }}
          >
            <label className="text-sm">
              <span className="mb-1 block text-ink-3">Category</span>
              <select className={field} value={draft.projectCategory} onChange={(e) => setDraft({ ...draft, projectCategory: e.target.value })}>
                <option value="scheduled">Scheduled</option>
                <option value="unscheduled">Unscheduled</option>
                <option value="short_term">Short-term</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-ink-3">Applies to</span>
              <select className={field} value={draft.appliesTo} onChange={(e) => setDraft({ ...draft, appliesTo: e.target.value })}>
                <option value="proposal">Proposal</option>
                <option value="report">Report</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-ink-3">Order</span>
              <input className={field} value={draft.stageOrder} onChange={(e) => setDraft({ ...draft, stageOrder: e.target.value })} required />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-ink-3">Stage code</span>
              <input className={field} value={draft.stageCode} onChange={(e) => setDraft({ ...draft, stageCode: e.target.value })} required />
            </label>
            <label className="text-sm md:col-span-2">
              <span className="mb-1 block text-ink-3">Stage name</span>
              <input className={field} value={draft.stageName} onChange={(e) => setDraft({ ...draft, stageName: e.target.value })} required />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-ink-3">Assignee role</span>
              <input className={field} value={draft.assigneeRoleCode} onChange={(e) => setDraft({ ...draft, assigneeRoleCode: e.target.value })} required />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-ink-3">Target days</span>
              <input className={field} value={draft.targetDays} onChange={(e) => setDraft({ ...draft, targetDays: e.target.value })} required />
            </label>
            <div className="flex items-end">
              <button className={btn} type="submit" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Add stage"}
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="space-y-6">
        {[...groups.entries()].map(([title, stages]) => (
          <section key={title}>
            <h2 className="mb-2 text-sm font-semibold tracking-wide text-ink-3 uppercase">{title}</h2>
            <ol className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
              {stages.map((stage) => (
                <li key={stage.id} className="flex flex-col gap-3 border-t border-line px-4 py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm text-ink">
                      <span className="mr-3 text-ink-3">{stage.stageOrder}</span>
                      {stage.stageName}
                      <span className="ml-2 font-mono text-[11px] text-ink-3">{stage.stageCode}</span>
                    </p>
                    <p className="mt-1 text-xs text-ink-3">
                      {stage.assigneeRoleCode}
                      {stage.targetDays ? ` · ${stage.targetDays} day target` : ""}
                    </p>
                  </div>
                  {canWrite ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const value = window.prompt("Target days", String(stage.targetDays || 5));
                          if (!value) return;
                          patch.mutate({ id: stage.id, body: { targetDays: Number(value) } });
                        }}
                      >
                        Edit SLA
                      </Button>
                      <button
                        type="button"
                        className={btnGhost}
                        onClick={() => {
                          const value = window.prompt("Stage order", String(stage.stageOrder));
                          if (!value) return;
                          patch.mutate({ id: stage.id, body: { stageOrder: Number(value) } });
                        }}
                      >
                        Reorder
                      </button>
                      <button type="button" className={btnGhost} onClick={() => patch.mutate({ id: stage.id, body: { active: false } })}>
                        Deactivate
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs font-medium text-teal-ink">{stage.assigneeRoleCode}</span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}

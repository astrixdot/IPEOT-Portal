import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";

export function WcProposalDetail() {
  const { id } = useParams();
  const q = useQuery({
    queryKey: ["wc-proposal", id],
    queryFn: () =>
      api<{
        proposal: Record<string, unknown> & {
          proposal_no: string;
          title: string;
          status: string;
          original_category_name: string;
          final_category_name: string;
          department_name: string;
          type_name: string;
          background_reasons: string;
          scope_of_work: string;
          envisaged_benefit: string;
          urgency_justification: string;
          wc_display_label: string;
          wc_progress_step: number;
        };
        events: Array<{ action_code: string; performed_at: string; remarks: string; performed_by_name: string; from_stage: string; to_stage: string }>;
      }>(`/api/crud/v1/wc/proposals/${id}`),
  });
  const p = q.data?.proposal;
  const steps = ["Submitted", "PCC", "HOD / I/C", "Authorization", "Execution", "Report"];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-ink-3"><Link to="/wc" className="text-teal-ink hover:underline">Dashboard</Link> / Project details</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">{p?.title || "Proposal"}</h1>
        <p className="mt-1 font-mono text-sm text-ink-3">{p?.proposal_no || p?.status}</p>
      </div>

      {p ? (
        <>
          <div className="flex flex-wrap gap-1">
            {steps.map((label, i) => (
              <span key={label} className={`rounded px-2.5 py-1 text-[11px] font-semibold ${i + 1 <= (p.wc_progress_step || 1) ? "bg-teal/15 text-teal-ink" : "bg-bg text-ink-3"}`}>
                {label}
              </span>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-line bg-surface p-4 text-sm">
              <p className="text-xs text-ink-3">Submitted as</p>
              <p className="font-medium">{p.original_category_name}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-4 text-sm">
              <p className="text-xs text-ink-3">IPEOT category</p>
              <p className="font-medium">{p.final_category_name}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-4 text-sm">
              <p className="text-xs text-ink-3">Current stage</p>
              <p className="font-medium">{p.wc_display_label || p.status}</p>
            </div>
          </div>

          <section className="rounded-2xl border border-line bg-surface p-5 space-y-3 text-sm">
            <p><span className="text-ink-3">Department · type:</span> {p.department_name} · {p.type_name}</p>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Background</p><p className="mt-1 text-ink-2 whitespace-pre-wrap">{p.background_reasons}</p></div>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Scope</p><p className="mt-1 text-ink-2 whitespace-pre-wrap">{p.scope_of_work}</p></div>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Envisaged benefit</p><p className="mt-1 text-ink-2 whitespace-pre-wrap">{p.envisaged_benefit}</p></div>
            {p.urgency_justification ? (
              <div><p className="text-xs font-semibold uppercase text-ink-3">Urgency</p><p className="mt-1 text-ink-2 whitespace-pre-wrap">{p.urgency_justification}</p></div>
            ) : null}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">Timeline</h2>
            <p className="text-xs text-ink-3 mb-3">Phase 1 workflow events · WBS / report / feedback tabs arrive in Phase 2</p>
            <ol className="space-y-3">
              {(q.data?.events || []).map((e, i) => (
                <li key={i} className="border-l-2 border-teal/30 pl-3 text-sm">
                  <p className="font-medium text-ink">{e.action_code} {e.to_stage ? `→ ${e.to_stage}` : ""}</p>
                  <p className="text-xs text-ink-3">{e.performed_by_name} · {new Date(e.performed_at).toLocaleString("en-IN")}</p>
                  {e.remarks ? <p className="text-ink-2">{e.remarks}</p> : null}
                </li>
              ))}
              {(q.data?.events || []).length === 0 ? <li className="text-sm text-ink-3">No workflow events yet.</li> : null}
            </ol>
          </section>
        </>
      ) : (
        <p className="text-sm text-ink-3">{q.isLoading ? "Loading…" : "Not found"}</p>
      )}
    </div>
  );
}

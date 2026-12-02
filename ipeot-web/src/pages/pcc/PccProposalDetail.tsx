import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";

export function PccProposalDetail() {
  const { id } = useParams();
  const q = useQuery({
    queryKey: ["pcc-proposal", id],
    queryFn: () =>
      api<{
        proposal: Record<string, unknown> & {
          proposal_no: string;
          title: string;
          work_centre_name: string;
          department_name: string;
          type_name: string;
          original_category_name: string;
          final_category_name: string;
          background_reasons: string;
          scope_of_work: string;
          envisaged_benefit: string;
          wc_display_label: string;
          wc_progress_step: number;
          custom_data: { secondaryDepartmentIds?: number[] };
        };
        events: Array<{ action_code: string; performed_at: string; remarks: string; performed_by_name: string; from_stage: string; to_stage: string }>;
      }>(`/api/crud/v1/pcc/proposals/${id}`),
  });
  const p = q.data?.proposal;
  const steps = ["Submitted", "PCC", "HOD / I/C", "Authorization", "Execution", "Report"];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-ink-3">
          <Link to="/pcc/mis" className="text-teal-ink hover:underline">MIS</Link> / {p?.proposal_no || "…"}
        </p>
        <h1 className="mt-1 font-display text-3xl font-semibold">{p?.title || "Project lifecycle"}</h1>
        <p className="mt-1 text-sm text-ink-3">
          {p?.work_centre_name} · {p?.original_category_name} · {p?.department_name} · {p?.type_name}
        </p>
      </div>
      {p ? (
        <>
          <div className="flex flex-wrap gap-1">
            {steps.map((label, i) => (
              <span key={label} className={`rounded px-2.5 py-1 text-[11px] font-semibold ${i + 1 <= (p.wc_progress_step || 1) ? "bg-teal-soft text-teal-ink" : "bg-bg text-ink-3"}`}>
                {label}
              </span>
            ))}
          </div>
          <section className="rounded-2xl border border-line bg-surface p-5 space-y-3 text-sm">
            <p><span className="text-ink-3">IPEOT category:</span> {p.final_category_name}</p>
            <p><span className="text-ink-3">Current:</span> {p.wc_display_label}</p>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Background</p><p className="mt-1 whitespace-pre-wrap text-ink-2">{p.background_reasons}</p></div>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Scope</p><p className="mt-1 whitespace-pre-wrap text-ink-2">{p.scope_of_work}</p></div>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Benefit</p><p className="mt-1 whitespace-pre-wrap text-ink-2">{p.envisaged_benefit}</p></div>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">Every step</h2>
            <ol className="mt-3 space-y-3">
              {(q.data?.events || []).map((e, i) => (
                <li key={i} className="border-l-2 border-teal/30 pl-3 text-sm">
                  <p className="font-medium">{e.action_code} {e.to_stage ? `→ ${e.to_stage}` : ""}</p>
                  <p className="text-xs text-ink-3">{e.performed_by_name} · {new Date(e.performed_at).toLocaleString("en-IN")}</p>
                  {e.remarks ? <p className="text-ink-2">{e.remarks}</p> : null}
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : (
        <p className="text-sm text-ink-3">{q.isLoading ? "Loading…" : "Not found"}</p>
      )}
    </div>
  );
}

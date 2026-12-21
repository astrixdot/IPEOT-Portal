import { Link, useParams } from "react-router";
import { Download, Eye, FileText } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";
import { Sheet, Tag, fmtDate } from "../masters/parts";
import { DECISION, PCC, Page, positionName, span } from "./kit";

type More = {
  levels: Array<{ id: number; stage: string; visits: number; hours: number; target: number | null; here: boolean }>;
  decisions: Array<{ meetingId: number; no: string; date: string | null; decision: string | null; remarks: string | null }>;
};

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
          position: string;
          status: string;
          custom_data: { secondaryDepartmentIds?: number[] };
        };
        events: Array<{ action_code: string; performed_at: string; remarks: string; performed_by_name: string; from_stage: string; to_stage: string }>;
        files: Array<{ id: number; name: string; mime: string | null; size: number | null; uploadedAt: string; purpose: string | null }>;
        route: Array<{ code: string; name: string; here: boolean }>;
      }>(`/api/crud/v1/pcc/proposals/${id}`),
  });
  const more = useQuery({ queryKey: ["pcc-proposal-more", id], queryFn: () => api<More>(`${PCC}/proposals/${id}/more`) });
  const p = q.data?.proposal;
  // The steps of this proposal's own approval route, from the matrix.
  const route = q.data?.route || [];
  const hereAt = route.findIndex((step) => step.here);
  const reached = (i: number) => (p?.status === "APPROVED" ? true : hereAt >= 0 ? i <= hereAt : i === 0);
  const size = (n: number | null) => (n == null ? "" : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const ACTION: Record<string, string> = { SUBMIT: "Submitted", RESUBMIT: "Resubmitted", FORWARD: "Forwarded", FORWARD_HOD: "Forwarded", RETURN: "Returned to work centre", REMIND: "Reminder sent", ESCALATE: "Escalated", APPROVE: "Approved", REJECT: "Not approved" };

  return (
    <Page title={p?.title || "Proposal"} back={{ to: "/pcc/mis", label: "MIS" }} sub={p ? [p.proposal_no, p.work_centre_name, p.original_category_name, p.department_name, p.type_name].filter(Boolean).join(" · ") : undefined}>
      {p ? (
        <>
          {route.length ? (
            <ol className="md-route" aria-label="Approval route">
              {route.map((step, i) => (
                <li key={step.code} className={`${reached(i) ? "done" : ""} ${step.here ? "here" : ""}`} aria-current={step.here ? "step" : undefined}>
                  <i>{i + 1}</i><span>{step.name}</span>
                </li>
              ))}
            </ol>
          ) : null}
          <section className="rounded-2xl border border-line bg-surface p-5 space-y-3 text-sm">
            <p><span className="text-ink-3">IPEOT category:</span> {p.final_category_name}</p>
            <p><span className="text-ink-3">Current:</span> {positionName(p.position) || p.wc_display_label}</p>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Background</p><p className="mt-1 whitespace-pre-wrap text-ink-2">{p.background_reasons}</p></div>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Scope</p><p className="mt-1 whitespace-pre-wrap text-ink-2">{p.scope_of_work}</p></div>
            <div><p className="text-xs font-semibold uppercase text-ink-3">Benefit</p><p className="mt-1 whitespace-pre-wrap text-ink-2">{p.envisaged_benefit}</p></div>
          </section>
          <section className="md-sheet">
            <header><h2>Documents<span className="md-pill">{(q.data?.files || []).length} {(q.data?.files || []).length === 1 ? "file" : "files"}</span></h2></header>
            {(q.data?.files || []).length ? (
              <ul className="md-files">
                {q.data!.files.map((f) => (
                  <li key={f.id}>
                    <span className="md-ico" aria-hidden="true"><FileText size={16} /></span>
                    <div><b>{f.name}</b><small>{[size(f.size), fmtDate(f.uploadedAt)].filter(Boolean).join(" · ")}</small></div>
                    <a className="md-btn sm" href={`/api/crud/v1/wc/files/${f.id}?inline=1`} target="_blank" rel="noreferrer"><Eye size={14} aria-hidden="true" /> Open</a>
                    <a className="md-btn sm" href={`/api/crud/v1/wc/files/${f.id}`}><Download size={14} aria-hidden="true" /> Download</a>
                  </li>
                ))}
              </ul>
            ) : <p className="md-empty">No documents were attached to this proposal.</p>}
          </section>
          {more.data?.decisions.length ? (
            <section className="rounded-2xl border border-line bg-surface p-5">
              <h2 className="font-display text-lg font-semibold">TAC</h2>
              <ul className="mt-3 space-y-3">
                {more.data.decisions.map((d) => (
                  <li key={d.meetingId} className="text-sm">
                    <p><Link to={`/pcc/tac/${d.meetingId}`} className="font-medium text-teal-ink hover:underline">{d.no}</Link> <span className="text-ink-3">{fmtDate(d.date)}</span> {d.decision ? <Tag tone={DECISION[d.decision][1]}>{DECISION[d.decision][0]}</Tag> : <Tag>On the agenda</Tag>}</p>
                    {d.remarks ? <p className="mt-1 text-ink-2">{d.remarks}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {more.data?.levels.length ? (
            <Sheet title="Time at each level" file="time-at-each-level" unit={["level", "levels"]} rows={more.data.levels} sortable={false} empty="" columns={[
              { head: "Level", value: (l) => l.stage, cell: (l) => <span className="name">{l.stage} {l.here ? <Tag tone="gold">Here now</Tag> : null}</span> },
              { head: "Times", value: (l) => l.visits, className: "mono" },
              { head: "Time spent", value: (l) => span(l.hours), cell: (l) => <span className={l.target && l.hours > l.target * l.visits ? "md-late" : ""}>{span(l.hours)}</span> },
              { head: "Target", value: (l) => (l.target ? span(l.target) : "Not set") },
            ]} />
          ) : null}
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">Every step</h2>
            <ol className="mt-3 space-y-3">
              {(q.data?.events || []).map((e, i) => (
                <li key={i} className="border-l-2 border-teal/30 pl-3 text-sm">
                  <p className="font-medium">{ACTION[e.action_code] || e.action_code} {e.to_stage ? `→ ${e.to_stage}` : ""}</p>
                  <p className="text-xs text-ink-3">{[e.performed_by_name, new Date(e.performed_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })].filter(Boolean).join(" · ")}</p>
                  {e.remarks ? <p className="text-ink-2">{e.remarks}</p> : null}
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : (
        <p className="text-sm text-ink-3">{q.isLoading ? "Loading…" : "Not found"}</p>
      )}
    </Page>
  );
}

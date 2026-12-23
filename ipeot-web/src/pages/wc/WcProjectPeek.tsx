import { useEffect, type ReactNode } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange, Download, ExternalLink, FileText, History, Pencil, UserRound, X } from "lucide-react";
import { api, errorText } from "../../api";
import { cx } from "../../lib/format";
import { DeptChip, Loading, Pill, WC_API, btnClass, categoryTone, fmtDate, fmtShort, fmtWhen } from "./wcui";
import type { Detail } from "./WcProposalDetail";

const EVENT_LABEL: Record<string, string> = {
  SUBMIT: "Submitted",
  RESUBMIT: "Resubmitted",
  RETURN: "Returned to work centre",
  FORWARD: "Forwarded",
  APPROVE: "Approved",
  REJECT: "Not accepted",
  ASSIGN: "Assigned",
};

/**
 * A quiet side panel with the essentials of one project, so the coordinator keeps their
 * place in the workspace. The full page stays one click away.
 */
export function WcProjectPeek({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery({ queryKey: ["wc-proposal", String(id)], queryFn: () => api<Detail>(`${WC_API}/proposals/${id}`) });
  const d = q.data;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const p = d?.proposal;
  const pr = d?.project;
  const milestones = pr?.milestones || [];
  const doneMilestones = milestones.filter((m) => m.actual_end).length;
  const events = [...(d?.events || [])].reverse().slice(0, 5);
  const returnNote = [...(d?.events || [])].reverse().find((e) => e.action_code === "RETURN" && e.remarks)?.remarks || p?.return_remarks;
  const start = pr?.planned_start || d?.schedule?.planned_start || null;
  const end = pr?.planned_end || d?.schedule?.planned_end || null;
  const elapsed = start && end ? Math.min(100, Math.max(0, ((Date.now() - Date.parse(start)) / Math.max(1, Date.parse(end) - Date.parse(start))) * 100)) : null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Project details">
      <button type="button" className="absolute inset-0 bg-[#3a2a05]/20 backdrop-blur-[1px]" onClick={onClose} aria-label="Close" />
      <aside className="relative flex h-full w-full max-w-[560px] flex-col bg-[#fffdf8] shadow-2xl">
        <header className="border-b border-wc-line-soft px-6 pt-5 pb-4">
          <button type="button" onClick={onClose} className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg text-wc-ink2 hover:bg-wc-yellow-soft" aria-label="Close">
            <X className="size-5" />
          </button>
          <p className="text-[11.5px] font-semibold tracking-[0.12em] text-wc-ink3 uppercase">Project details</p>
          {p ? (
            <>
              <p className="mt-2 font-mono text-[12.5px] font-semibold text-wc-gold">{p.proposal_no || "Draft"}</p>
              <h2 className="mt-0.5 pr-8 text-[18px] leading-snug font-bold text-wc-ink">{p.title}</h2>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Pill tone={p.stage_tone} dot>
                  {p.stage_label}
                </Pill>
                <Pill tone={p.submitted_as === "AWP" ? "yellow" : "peach"}>{p.submitted_as}</Pill>
                <Pill tone={categoryTone(p.final_category_code, p.final_category)}>{p.final_category}</Pill>
              </div>
            </>
          ) : null}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {!d || !p ? (
            <Loading label={q.isError ? errorText(q.error) : "Loading project…"} />
          ) : (
            <div className="flex flex-col gap-6">
              {p.status === "RETURNED" ? (
                <div className="rounded-[14px] border border-[#f3cf62] bg-wc-yellow-soft/70 px-4 py-3">
                  <p className="text-[13px] font-semibold text-wc-ink">IPEOT returned this proposal for changes</p>
                  <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-line text-wc-ink2">{returnNote || "No comment was recorded with the return."}</p>
                  <Link to={p.submitted_as === "AWP" ? `/wc/awp?edit=${p.proposal_id}` : `/wc/unscheduled?edit=${p.proposal_id}`} className={cx(btnClass("primary"), "mt-3 h-9 no-underline")}>
                    <Pencil className="size-4" /> Revise & resubmit
                  </Link>
                </div>
              ) : null}

              <section>
                <SectionTitle>At a glance</SectionTitle>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 rounded-[14px] bg-white p-4 ring-1 ring-wc-line-soft">
                  <Fact k="Department" v={<DeptChip code={p.department_code} label={p.dept_short || p.department_name || "—"} />} />
                  <Fact k="Type of study" v={p.type_name} />
                  <Fact
                    k="Chief Investigator"
                    v={
                      pr?.chief_investigator_name || p.ci_name ? (
                        <span className="inline-flex items-center gap-1.5">
                          <UserRound className="size-3.5 text-wc-ink3" /> {pr?.chief_investigator_name || p.ci_name}
                        </span>
                      ) : (
                        "To be assigned"
                      )
                    }
                  />
                  <Fact k="In this stage since" v={fmtDate(p.stage_since)} />
                  <Fact k="Submitted" v={`${fmtDate(p.first_submitted_at)} · by ${p.by_coordinator ? "Coordinator" : p.submitter_name || "—"}`} />
                  <Fact k="WBS element" v={pr?.wbs_element || "After authorisation"} />
                </dl>
              </section>

              <section>
                <SectionTitle icon={<CalendarRange className="size-4" />}>Schedule</SectionTitle>
                {start && end ? (
                  <div className="rounded-[14px] bg-white p-4 ring-1 ring-wc-line-soft">
                    <div className="flex justify-between text-[12px] text-wc-ink2">
                      <span>{fmtDate(start)}</span>
                      <span className="font-semibold text-wc-ink">{elapsed !== null ? `${Math.round(elapsed)}% of planned time` : ""}</span>
                      <span>{fmtDate(end)}</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-wc-yellow-soft">
                      <div className="h-full rounded-full bg-gradient-to-r from-wc-yellow to-wc-gold" style={{ width: `${elapsed ?? 0}%` }} />
                    </div>
                    {milestones.length ? (
                      <ul className="mt-4 flex flex-col gap-2">
                        {milestones.map((m) => (
                          <li key={`${m.milestone_id}-${m.seq}`} className="flex items-center gap-2.5 text-[12.5px]">
                            <span className={cx("size-2.5 shrink-0 rounded-full", m.actual_end ? "bg-[#5aa469]" : m.actual_start ? "bg-wc-gold" : "bg-wc-line")} />
                            <span className="flex-1 text-wc-ink">{m.milestone_name}</span>
                            <span className="text-wc-ink3">{m.actual_end ? `done ${fmtShort(m.actual_end)}` : `${fmtShort(m.planned_start)} – ${fmtShort(m.planned_end)}`}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {milestones.length ? <p className="mt-3 text-[11.5px] text-wc-ink3">{doneMilestones} of {milestones.length} milestones done</p> : null}
                    {pr?.report_due_on ? <p className="mt-1 text-[11.5px] text-wc-ink3">Report due {fmtDate(pr.report_due_on)}</p> : null}
                  </div>
                ) : (
                  <Quiet>IPEOT publishes the schedule once the HOD assigns the Chief Investigator.</Quiet>
                )}
              </section>

              <section>
                <SectionTitle icon={<FileText className="size-4" />}>Report</SectionTitle>
                {pr?.report ? (
                  <div className="flex items-center gap-3 rounded-[14px] bg-white p-4 ring-1 ring-wc-line-soft">
                    <span className="grid h-11 w-9 shrink-0 place-items-center rounded-md bg-[#c8102e] text-[10px] font-bold text-white">PDF</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-wc-ink">Final technical report</span>
                      <span className="block text-[11.5px] text-wc-ink3">Published {fmtDate(pr.report.published_at)}{pr.report.accession_no ? ` · ${pr.report.accession_no}` : ""}</span>
                    </span>
                    <a href={`${WC_API}/files/${pr.report.document_id}`} className={cx(btnClass("outline"), "h-9 px-3")}>
                      <Download className="size-4 text-wc-gold" /> Download
                    </a>
                  </div>
                ) : (
                  <Quiet>The report appears here once IPEOT publishes it{pr?.report_due_on ? ` (due ${fmtDate(pr.report_due_on)})` : ""}.</Quiet>
                )}
              </section>

              {events.length ? (
                <section>
                  <SectionTitle icon={<History className="size-4" />}>Recent activity</SectionTitle>
                  <ol className="relative ml-1.5 border-l border-wc-line pl-5">
                    {events.map((e, i) => (
                      <li key={i} className="relative pb-4 last:pb-0">
                        <span className="absolute top-1 -left-[25px] size-2.5 rounded-full bg-wc-gold ring-4 ring-[#fffdf8]" />
                        <p className="text-[13px] font-semibold text-wc-ink">{EVENT_LABEL[e.action_code] || e.action_code.replace(/_/g, " ").toLowerCase()}</p>
                        <p className="text-[11.5px] text-wc-ink3">
                          {fmtWhen(e.performed_at)}
                          {e.performed_by_name ? ` · ${e.performed_by_name}` : ""}
                        </p>
                        {e.remarks ? <p className="mt-1 text-[12.5px] leading-relaxed text-wc-ink2">{e.remarks}</p> : null}
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-wc-line-soft px-6 py-4">
          <button type="button" onClick={onClose} className={btnClass("outline")}>
            Back to workspace
          </button>
          <Link to={`/wc/proposals/${id}`} className={cx(btnClass("ghost"), "no-underline")}>
            Open full page <ExternalLink className="size-4" />
          </Link>
        </footer>
      </aside>
    </div>
  );
}

function SectionTitle({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <h3 className="mb-2.5 flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.08em] text-wc-ink3 uppercase">
      {icon ? <span className="text-wc-gold">{icon}</span> : null}
      {children}
    </h3>
  );
}

function Fact({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11.5px] text-wc-ink3">{k}</dt>
      <dd className="mt-0.5 text-[13px] text-wc-ink">{v || "—"}</dd>
    </div>
  );
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="rounded-[14px] bg-white px-4 py-3.5 text-[12.5px] leading-relaxed text-wc-ink3 ring-1 ring-wc-line-soft">{children}</p>;
}

import { useMemo } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Download, ExternalLink, FileText } from "lucide-react";
import { api, errorText } from "../../api";
import { cx } from "../../lib/format";
import { Card, DeptChip, Empty, Kv, Loading, PageHead, Pill, Tabs, WC_API, btnClass, categoryTone, fmtDate, fmtShort, fmtSize, type Tone } from "./wcui";
import { FeedbackForm, type FeedbackRow } from "./WcHistory";
import type { Attachment } from "./ProposalForm";

type Milestone = { milestone_id: number; seq: number; milestone_name: string; planned_start: string | null; planned_end: string | null; actual_start: string | null; actual_end: string | null; remarks: string | null };

type Detail = {
  proposal: {
    proposal_id: number;
    proposal_no: string | null;
    title: string;
    status: string;
    department_code: string | null;
    department_name: string | null;
    dept_short: string | null;
    section_name: string | null;
    type_name: string | null;
    submitter_name: string | null;
    by_coordinator: boolean;
    submitted_as: string;
    final_category: string;
    final_category_code: string | null;
    stage_label: string;
    stage_tone: Tone;
    stage_since: string | null;
    first_submitted_at: string | null;
    last_submitted_at: string | null;
    version_no: number | null;
    short_term_marked_at: string | null;
    short_term_marked_by: string | null;
    decided_at: string | null;
    ci_name: string | null;
    acknowledgement_no: string | null;
  };
  draft: {
    title: string;
    backgroundReasons: string;
    scopeOfWork: string;
    expectedDeliverables: string;
    envisagedBenefit: string;
    installationText: string;
    urgencyJustification: string;
    equipmentDetails: string;
    requiredByDate: string | null;
    samplesToSend: boolean | null;
    sampleDescription: string;
    coordinator: { name: string; designation: string; cpfNo: string; mobileNo: string };
    attachments: Attachment[];
  };
  schedule: { planned_start: string; planned_end: string; revision_no: number; revision_reason: string | null } | null;
  project:
    | (Record<string, unknown> & {
        project_id: number;
        status: string;
        wbs_element: string | null;
        chief_investigator_name: string | null;
        ci_section: string | null;
        planned_start: string | null;
        planned_end: string | null;
        report_due_on: string | null;
        extension_note: string | null;
        milestones: Milestone[];
        report: { document_id: number; accession_no: string | null; approval_path: string | null; published_at: string; size_bytes: number | null; key_recommendations: string | null; is_signed: boolean } | null;
        feedback: FeedbackRow | null;
      })
    | null;
  switcher: { proposal_id: number; proposal_no: string | null; title: string }[];
};

type TabId = "submission" | "timeline" | "report" | "feedback";

export function WcProposalDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as TabId) || "submission";
  const q = useQuery({ queryKey: ["wc-proposal", id], queryFn: () => api<Detail>(`${WC_API}/proposals/${id}`) });
  const d = q.data;

  if (!d) return <Loading label={q.isError ? errorText(q.error) : "Loading project…"} />;
  const p = d.proposal;
  const pr = d.project;
  const finBy =
    p.final_category === "Pending IPEOT review"
      ? "awaiting IPEOT review"
      : p.short_term_marked_by
        ? `categorised by IPEOT (${p.short_term_marked_by}) on ${fmtDate(p.short_term_marked_at)}`
        : p.decided_at
          ? `decided by IPEOT on ${fmtDate(p.decided_at)}`
          : "as decided by IPEOT";

  return (
    <>
      <PageHead
        crumbs={[{ label: "Dashboard", to: "/wc" }, { label: "Project details" }, { label: p.proposal_no || "Draft" }]}
        title={
          <span>
            <span className="block font-mono text-[13px] font-semibold text-wc-gold">{p.proposal_no || "Draft"}</span>
            {p.title}
          </span>
        }
        sub={
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-wc-ink3">Submitted as</span>
            <Pill tone={p.submitted_as === "AWP" ? "yellow" : "peach"}>{p.submitted_as}</Pill>
            <span className="ml-2 text-wc-ink3">IPEOT category</span>
            <Pill tone={categoryTone(p.final_category_code, p.final_category)}>{p.final_category}</Pill>
            <span className="text-wc-ink3">· {finBy}</span>
          </span>
        }
        right={
          <>
          {p.status === "RETURNED" ? (
            <Link to={p.submitted_as === "AWP" ? `/wc/awp?edit=${p.proposal_id}` : `/wc/unscheduled?edit=${p.proposal_id}`} className={cx(btnClass("primary"), "h-9 no-underline")}>
              Revise & resubmit
            </Link>
          ) : null}
          <label className="flex items-center gap-2 text-[12.5px] text-wc-ink3">
            Switch project
            <select className="h-9 w-[340px] max-w-full rounded-[10px] border border-wc-line bg-white px-2.5 text-[13px] text-wc-ink" value={p.proposal_id} onChange={(e) => navigate(`/wc/proposals/${e.target.value}`)}>
              {!d.switcher.some((s) => s.proposal_id === p.proposal_id) ? <option value={p.proposal_id}>{p.proposal_no || "Draft"}</option> : null}
              {d.switcher.map((s) => (
                <option key={s.proposal_id} value={s.proposal_id}>
                  {(s.proposal_no || "").replace(/^IPEOT\//, "")} · {s.title}
                </option>
              ))}
            </select>
          </label>
          </>
        }
      />

      <Card bodyClass="grid gap-5 p-5 sm:grid-cols-2 xl:grid-cols-5">
        <Kv k="IPEOT department" v={<DeptChip code={p.department_code} label={p.department_name || "—"} />} />
        <Kv k="Type of study" v={p.type_name} />
        <Kv k="Chief Investigator" v={pr?.chief_investigator_name || p.ci_name ? `${pr?.chief_investigator_name || p.ci_name} · ${pr?.ci_section || p.section_name || p.dept_short}` : "To be assigned by HOD"} />
        <Kv k="WBS element" v={pr?.wbs_element || "Created on SAP after authorization"} />
        <Kv
          k="Current stage"
          v={
            <span className="flex flex-col items-start gap-1">
              <Pill tone={p.stage_tone} dot>
                {p.stage_label}
              </Pill>
              <span className="text-[11.5px] text-wc-ink3">since {fmtShort(p.stage_since)}</span>
            </span>
          }
        />
      </Card>

      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
        items={[
          { id: "submission", label: "Submission details" },
          { id: "timeline", label: "IPEOT timeline" },
          { id: "report", label: "Project report" },
          { id: "feedback", label: "Feedback" },
        ]}
      />

      {tab === "submission" ? <SubmissionTab d={d} /> : null}
      {tab === "timeline" ? <TimelineTab d={d} /> : null}
      {tab === "report" ? <ReportTab d={d} /> : null}
      {tab === "feedback" ? (
        <Card title="Feedback to IPEOT on this project">
          {pr?.status === "COMPLETED" ? (
            <FeedbackForm key={pr.project_id} projectId={pr.project_id} initial={pr.feedback} />
          ) : (
            <Empty>Feedback opens once the final report is published.</Empty>
          )}
        </Card>
      ) : null}
    </>
  );
}

function SubmissionTab({ d }: { d: Detail }) {
  const p = d.proposal;
  const f = d.draft;
  const co = f.coordinator;
  const row = (label: string, value: string | null | undefined) => (
    <div className="grid gap-1 border-b border-wc-line-soft py-3 last:border-0 md:grid-cols-[260px_1fr]">
      <dt className="text-[12.5px] font-semibold text-wc-ink2">{label}</dt>
      <dd className="text-[13.5px] leading-relaxed whitespace-pre-line text-wc-ink">{value || "—"}</dd>
    </div>
  );
  return (
    <Card
      title="Details filled during submission"
      right={
        <span>
          Submitted {fmtDate(p.first_submitted_at)} by {p.by_coordinator ? "Coordinator" : p.submitter_name} · version {p.version_no || 1} ·{" "}
          <a href={`${WC_API}/proposals/${p.proposal_id}/slide.pptx`} className="font-semibold text-wc-gold no-underline hover:underline">
            download as template slide (PPTX)
          </a>
        </span>
      }
    >
      <dl>
        {row("Project title", f.title)}
        {row("Background / reasons for sponsoring / challenges", f.backgroundReasons)}
        {f.urgencyJustification ? row("Why it cannot wait for the next AWP", f.urgencyJustification) : null}
        {row("Scope of work and expected deliverables", [f.scopeOfWork, f.expectedDeliverables].filter(Boolean).join("\n"))}
        {row("Envisaged benefit", f.envisagedBenefit)}
        {row("Project coordinator (work centre)", [co.name, co.designation, co.cpfNo && `CPF ${co.cpfNo}`, co.mobileNo].filter(Boolean).join(" · "))}
        {row("Installation · equipment", [f.installationText, f.equipmentDetails].filter(Boolean).join(" · "))}
        {f.requiredByDate || f.samplesToSend !== null
          ? row(
              "Required by · samples",
              [f.requiredByDate ? `Required by ${fmtDate(f.requiredByDate)}` : null, f.samplesToSend ? `Samples: Yes — ${f.sampleDescription || "to be sent"}` : f.samplesToSend === false ? "No samples" : null]
                .filter(Boolean)
                .join(" · "),
            )
          : null}
        <div className="grid gap-1 py-3 md:grid-cols-[260px_1fr]">
          <dt className="text-[12.5px] font-semibold text-wc-ink2">Attachments</dt>
          <dd className="flex flex-wrap gap-2">
            {f.attachments.length ? (
              f.attachments.map((a) => (
                <a key={a.document_id} href={`${WC_API}/files/${a.document_id}`} className="inline-flex items-center gap-1.5 rounded-full bg-wc-tan px-3 py-1 text-[12.5px] text-wc-tan-ink no-underline hover:underline">
                  <FileText className="size-3.5" /> {a.file_name} <span className="text-wc-ink3">{fmtSize(a.size_bytes)}</span>
                </a>
              ))
            ) : (
              <span className="text-[13.5px] text-wc-ink3">—</span>
            )}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function TimelineTab({ d }: { d: Detail }) {
  const pr = d.project;
  const milestones = useMemo<Milestone[]>(() => {
    if (pr?.milestones?.length) return pr.milestones;
    if (pr?.planned_start && pr.planned_end)
      return [{ milestone_id: 0, seq: 1, milestone_name: "Project execution", planned_start: pr.planned_start, planned_end: pr.planned_end, actual_start: null, actual_end: null, remarks: null }];
    if (d.schedule) return [{ milestone_id: 0, seq: 1, milestone_name: "Proposed schedule", planned_start: d.schedule.planned_start, planned_end: d.schedule.planned_end, actual_start: null, actual_end: null, remarks: null }];
    return [];
  }, [pr, d.schedule]);

  if (!milestones.length) {
    return (
      <Card title="Project timeline proposed by IPEOT (as per PAS)">
        <Empty>IPEOT publishes the timeline after the HOD schedules the project and assigns the Chief Investigator.</Empty>
      </Card>
    );
  }

  const dates = milestones.flatMap((m) => [m.planned_start, m.planned_end, m.actual_start, m.actual_end]).filter(Boolean).map((s) => new Date(s as string).getTime());
  const min = new Date(Math.min(...dates));
  const max = new Date(Math.max(...dates));
  const start = new Date(min.getFullYear(), min.getMonth(), 1);
  const end = new Date(max.getFullYear(), max.getMonth() + 1, 1);
  const total = end.getTime() - start.getTime();
  const weekly = total < 1000 * 60 * 60 * 24 * 75;
  const cols: { label: string; at: number }[] = [];
  if (weekly) {
    for (let t = start.getTime(); t < end.getTime(); t += 7 * 864e5) cols.push({ label: fmtShort(new Date(t)), at: t });
  } else {
    for (let dd = new Date(start); dd < end; dd = new Date(dd.getFullYear(), dd.getMonth() + 1, 1)) cols.push({ label: `${MON[dd.getMonth()]}-${String(dd.getFullYear()).slice(2)}`, at: dd.getTime() });
  }
  const pos = (s: string | null) => (s ? ((new Date(s).getTime() - start.getTime()) / total) * 100 : 0);
  const today = Date.now();
  const todayPos = ((today - start.getTime()) / total) * 100;
  const span = `${fmtDate(min)} → ${fmtDate(max)}`;

  return (
    <Card
      title="Project timeline proposed by IPEOT (as per PAS)"
      right={
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <i className="h-2.5 w-5 rounded-sm border border-[#d9a441] bg-wc-yellow-soft" /> Planned
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="h-2.5 w-5 rounded-sm bg-wc-gold" /> Actual
          </span>
          <span>· {span}</span>
        </span>
      }
    >
      <div className="overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[220px_1fr] border-b border-wc-line-soft pb-2 text-[11.5px] font-semibold text-wc-ink3">
            <span>Milestone</span>
            <div className="relative flex">
              {cols.map((c) => (
                <span key={c.at} className="flex-1 text-center">
                  {c.label}
                </span>
              ))}
            </div>
          </div>
          {milestones.map((m) => {
            const late = m.actual_end && m.planned_end && new Date(m.actual_end) > new Date(m.planned_end);
            const actualEnd = m.actual_end || (m.actual_start ? new Date(Math.min(today, end.getTime())).toISOString() : null);
            return (
              <div key={`${m.milestone_id}-${m.seq}`} className="grid grid-cols-[220px_1fr] items-center border-b border-wc-line-soft py-2.5 last:border-0">
                <div className="pr-3">
                  <p className="text-[13px] font-semibold text-wc-ink">{m.milestone_name}</p>
                  <p className="text-[11.5px] text-wc-ink3">
                    {fmtShort(m.planned_start)} – {fmtShort(m.planned_end)}
                    {m.actual_start ? ` · actual ${fmtShort(m.actual_start)} – ${m.actual_end ? fmtShort(m.actual_end) : "ongoing"}` : ""}
                  </p>
                </div>
                <div className="relative h-9">
                  <div className="absolute inset-0 flex">
                    {cols.map((c) => (
                      <span key={c.at} className="flex-1 border-l border-dashed border-wc-line-soft" />
                    ))}
                  </div>
                  {m.planned_start && m.planned_end ? (
                    <span className="absolute top-1 h-3 rounded-full border border-[#d9a441] bg-wc-yellow-soft" style={{ left: `${pos(m.planned_start)}%`, width: `${Math.max(1, pos(m.planned_end) - pos(m.planned_start))}%` }} />
                  ) : null}
                  {m.actual_start && actualEnd ? (
                    <span
                      className={cx("absolute top-5 h-3 rounded-full", late ? "bg-wc-peach-ink" : "bg-wc-gold")}
                      style={{ left: `${pos(m.actual_start)}%`, width: `${Math.max(1, pos(actualEnd) - pos(m.actual_start))}%` }}
                      title={m.remarks || undefined}
                    />
                  ) : null}
                  {todayPos >= 0 && todayPos <= 100 ? <span className="absolute inset-y-0 w-0.5 bg-[#e5372a]/70" style={{ left: `${todayPos}%` }} /> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-4 rounded-xl bg-wc-yellow-soft px-4 py-2.5 text-[12.5px] text-[#6b4c00]">
        {pr?.extension_note ? <b>{pr.extension_note} </b> : null}
        Any time extension approved by IPEOT is shown here with its justification. Today: {fmtDate(new Date())}.
      </p>
    </Card>
  );
}

function ReportTab({ d }: { d: Detail }) {
  const pr = d.project;
  const r = pr?.report;
  if (!r) {
    const due = pr?.report_due_on || pr?.planned_end || d.schedule?.planned_end;
    return (
      <Card title="Project report">
        <Empty>The report will appear here once IPEOT approves and publishes it.{due ? ` Expected by ${fmtDate(due)}.` : ""}</Empty>
      </Card>
    );
  }
  const recs = (r.key_recommendations || "").split(/\s*(?=\d+\.\s)/).filter(Boolean);
  return (
    <Card title="Project report">
      <div className="flex flex-wrap items-center gap-4 rounded-[14px] border border-wc-line bg-wc-panel p-4">
        <span className="grid h-14 w-12 place-items-center rounded-md bg-[#c8102e] text-[11px] font-bold text-white">PDF</span>
        <div className="min-w-0 flex-1">
          <p className="text-[14.5px] font-semibold text-wc-ink">Final technical report</p>
          <p className="text-[12.5px] text-wc-ink2">Accession no. {r.accession_no || (pr?.accession_no as string)}</p>
          <p className="text-[12px] text-wc-ink3">
            {(() => {
              const path = (r.approval_path || "I/C → HOD → HOI").replace(/^Approved\s+/i, "").replace(/\s*·\s*digitally signed\s*$/i, "");
              return `Approved ${path} · ${r.is_signed ? "digitally signed · " : ""}published ${fmtDate(r.published_at)}`;
            })()}
            {r.size_bytes ? ` · ${fmtSize(r.size_bytes)}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <a href={`${WC_API}/files/${r.document_id}?inline=1`} target="_blank" rel="noreferrer" className={btnClass("outline")}>
            <ExternalLink className="size-4 text-wc-gold" /> View in browser
          </a>
          <a href={`${WC_API}/files/${r.document_id}`} className={btnClass("primary")}>
            <Download className="size-4" /> Download PDF
          </a>
        </div>
      </div>
      {recs.length ? (
        <div className="mt-4">
          <p className="text-[12.5px] font-semibold text-wc-ink2">Key recommendations (from report summary)</p>
          <ol className="mt-1.5 space-y-1 text-[13.5px] text-wc-ink">
            {recs.map((t) => (
              <li key={t}>{t.replace(/;\s*$/, "")}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </Card>
  );
}

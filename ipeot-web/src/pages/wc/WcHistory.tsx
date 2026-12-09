import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Printer, Search, Star, X } from "lucide-react";
import { api, errorText } from "../../api";
import { useToast } from "../../lib/toast";
import { cx, downloadCsv } from "../../lib/format";
import { Btn, Card, DeptChip, Empty, Loading, PageHead, Pill, WC_API, categoryTone, fmtDate, useWcContext, wcInput, wcTextarea } from "./wcui";

type HistoryItem = {
  project_id: number;
  accession_no: string;
  title: string;
  completed_on: string;
  installation_text: string | null;
  proposal_id: number | null;
  dept_short: string | null;
  department_name: string | null;
  department_code?: string | null;
  type_name: string | null;
  category_code: string | null;
  fy_label: string | null;
  report_document_id: number | null;
  avg_rating: string | null;
  feedback_count: number;
};

type HistoryData = { items: HistoryItem[]; averageFeedback: number | null; awaitingFeedback: number };

const CAT: Record<string, string> = { SCHEDULED: "Scheduled (AWP)", UNSCHEDULED: "Unscheduled", SHORT_TERM: "Short-term" };
const DEPT_CODE: Record<string, string> = { "Dept-I": "D1", "Dept-II": "D2", "Dept-III": "D3", "Dept-IV": "D4", "Dept-V": "D5", "Dept-VI": "D6", "Dept-VII": "D7" };

export function WcHistory() {
  const ctx = useWcContext();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const q = useQuery({ queryKey: ["wc-history"], queryFn: () => api<HistoryData>(`${WC_API}/history`) });
  const [year, setYear] = useState<string | null>(null);
  const [search, setSearch] = useState(params.get("q") || "");
  const [dept, setDept] = useState("");
  const [cat, setCat] = useState("");
  const [feedbackFor, setFeedbackFor] = useState<HistoryItem | null>(null);

  const items = q.data?.items || [];
  const years = useMemo(() => [...new Set(items.map((i) => i.fy_label).filter(Boolean))].sort().reverse() as string[], [items]);
  const depts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) m.set(i.dept_short || "—", (m.get(i.dept_short || "—") || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);
  const maxDept = Math.max(1, ...depts.map((d) => d[1]));

  const rows = items.filter((i) => {
    if (year && i.fy_label !== year) return false;
    if (dept && i.dept_short !== dept) return false;
    if (cat && i.category_code !== cat) return false;
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      return [i.accession_no, i.title, i.installation_text, i.type_name, i.dept_short].some((v) => (v || "").toLowerCase().includes(s));
    }
    return true;
  });

  function exportCsv() {
    downloadCsv(`IPEOT_projects_${ctx.data?.workCentre?.work_centre_code || "WC"}.csv`, [
      ["Accession no.", "Project title", "Installation", "Department", "Type of study", "IPEOT category", "Completed", "Feedback"],
      ...rows.map((r) => [
        r.accession_no,
        r.title,
        r.installation_text || "",
        r.department_name || "",
        r.type_name || "",
        CAT[r.category_code || ""] || "",
        fmtDate(r.completed_on),
        r.avg_rating ? `${r.avg_rating} / 5` : "Pending",
      ]),
    ]);
  }

  const title = year ? `Completed projects · FY ${year} · ${rows.length}` : `Completed projects · ${rows.length}`;

  return (
    <>
      <PageHead
        crumbs={[{ label: "Dashboard", to: "/wc" }, { label: "IPEOT Project History" }]}
        title={`Projects completed by IPEOT for ${ctx.data?.workCentre?.work_centre_name || "the work centre"} — last 3 years`}
        right={
          <>
            <Btn onClick={exportCsv} className="h-9">
              <FileSpreadsheet className="size-4 text-wc-gold" /> Export list (Excel)
            </Btn>
            <Btn onClick={() => window.print()} className="h-9">
              <Printer className="size-4 text-wc-gold" /> Export (PDF)
            </Btn>
          </>
        }
      />
      {!q.data ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <YearCard label="Last 3 years" n={items.length} sub={`${items.filter((i) => i.category_code === "SCHEDULED").length} AWP · ${items.filter((i) => i.category_code !== "SCHEDULED").length} unscheduled`} on={!year} onClick={() => setYear(null)} />
            {years.slice(0, 3).map((y) => {
              const yi = items.filter((i) => i.fy_label === y);
              return (
                <YearCard
                  key={y}
                  label={`FY ${y}`}
                  n={yi.length}
                  sub={`${yi.filter((i) => i.category_code === "SCHEDULED").length} AWP · ${yi.filter((i) => i.category_code !== "SCHEDULED").length} unscheduled`}
                  on={year === y}
                  onClick={() => setYear(year === y ? null : y)}
                />
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            <Card title="By IPEOT department">
              <ul className="space-y-2.5">
                {depts.map(([d, n]) => (
                  <li key={d}>
                    <button type="button" onClick={() => setDept(dept === d ? "" : d)} className="flex w-full items-center gap-3 text-left">
                      <span className={cx("w-[72px] shrink-0 text-[12.5px] font-semibold", dept === d ? "text-wc-gold" : "text-wc-ink2")}>{d}</span>
                      <span className="h-3 flex-1 overflow-hidden rounded-full bg-wc-line-soft">
                        <span className="block h-full rounded-full bg-gradient-to-r from-[#f2c45a] to-[#b4721f]" style={{ width: `${(n / maxDept) * 100}%` }} />
                      </span>
                      <span className="w-6 text-right text-[12.5px] font-bold text-wc-ink tabular-nums">{n}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <p className="text-[13px] text-wc-ink2">Average feedback given by asset</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-[34px] leading-none font-bold text-wc-gold tabular-nums">{q.data.averageFeedback ?? "—"}</span>
                <span className="text-[14px] text-wc-ink2">/ 5</span>
              </p>
              <Stars value={Number(q.data.averageFeedback || 0)} />
              <p className="mt-4 rounded-xl bg-wc-peach/70 px-3.5 py-2.5 text-[13px] font-medium text-wc-peach-ink">
                {q.data.awaitingFeedback} report{q.data.awaitingFeedback === 1 ? "" : "s"} awaiting your feedback
              </p>
            </Card>
          </div>

          <Card
            title={title}
            right={
              <>
                <label className="flex h-9 items-center gap-2 rounded-[10px] border border-wc-line bg-white px-3">
                  <Search className="size-4 text-wc-ink3" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, accession no., installation" className="w-[230px] bg-transparent text-[13px] text-wc-ink outline-none" />
                </label>
                <select className={cx(wcInput, "h-9! w-[160px]!")} value={dept} onChange={(e) => setDept(e.target.value)}>
                  <option value="">All departments</option>
                  {depts.map(([d]) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
                <select className={cx(wcInput, "h-9! w-[160px]!")} value={cat} onChange={(e) => setCat(e.target.value)}>
                  <option value="">All categories</option>
                  {Object.entries(CAT).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </>
            }
            bodyClass="p-0"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-wc-line-soft bg-wc-panel text-[11.5px] tracking-wide text-wc-ink3 uppercase">
                    <th className="px-5 py-2.5 font-semibold">Accession no.</th>
                    <th className="px-3 py-2.5 font-semibold">Project title</th>
                    <th className="px-3 py-2.5 font-semibold">Department · type of study</th>
                    <th className="px-3 py-2.5 font-semibold">IPEOT category</th>
                    <th className="px-3 py-2.5 font-semibold">Completed</th>
                    <th className="px-3 py-2.5 font-semibold">Report</th>
                    <th className="px-5 py-2.5 font-semibold">Feedback</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.project_id} className="border-b border-wc-line-soft last:border-0 hover:bg-wc-yellow-soft/40">
                      <td className="px-5 py-3 font-mono text-[12px] font-semibold whitespace-nowrap text-wc-gold">{r.accession_no}</td>
                      <td className="px-3 py-3">
                        {r.proposal_id ? (
                          <button type="button" onClick={() => navigate(`/wc/proposals/${r.proposal_id}`)} className="text-left font-semibold text-wc-ink hover:text-wc-gold">
                            {r.title}
                          </button>
                        ) : (
                          <span className="font-semibold text-wc-ink">{r.title}</span>
                        )}
                        <span className="block text-[12px] text-wc-ink3">{r.installation_text}</span>
                      </td>
                      <td className="px-3 py-3">
                        <DeptChip code={DEPT_CODE[r.dept_short || ""]} label={r.dept_short} />
                        <span className="mt-1 block text-[12px] text-wc-ink2">{r.type_name}</span>
                      </td>
                      <td className="px-3 py-3">
                        <Pill tone={categoryTone(r.category_code)}>{CAT[r.category_code || ""] || "—"}</Pill>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-wc-ink2">{fmtDate(r.completed_on)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {r.report_document_id ? (
                          <>
                            <a href={`${WC_API}/files/${r.report_document_id}?inline=1`} target="_blank" rel="noreferrer" className="font-semibold text-wc-gold no-underline hover:underline">
                              View
                            </a>
                            <span className="text-wc-ink3"> · </span>
                            <a href={`${WC_API}/files/${r.report_document_id}`} className="font-semibold text-wc-gold no-underline hover:underline">
                              PDF
                            </a>
                          </>
                        ) : (
                          <span className="text-wc-ink3">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        {r.feedback_count ? (
                          <Pill tone="green">
                            <Star className="size-3 fill-current" /> {r.avg_rating} / 5
                          </Pill>
                        ) : (
                          <button type="button" onClick={() => setFeedbackFor(r)}>
                            <Pill tone="peach">Pending · give feedback</Pill>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length ? (
                <div className="p-5">
                  <Empty>No completed projects match these filters.</Empty>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-wc-line-soft px-5 py-3 text-[12.5px] text-wc-ink3">
              <span>Reports are signed, locked PDFs from the IPEOT knowledge repository · visible to users of this work centre</span>
              <Link to="/wc/unscheduled" className="font-semibold text-wc-gold no-underline hover:underline">
                Request a follow-up study →
              </Link>
            </div>
          </Card>
        </>
      )}
      {feedbackFor ? (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <button type="button" className="absolute inset-0 bg-[#3a2a05]/40" onClick={() => setFeedbackFor(null)} aria-label="Close" />
          <div className="pop relative max-h-[90vh] w-full max-w-[620px] overflow-y-auto rounded-[18px] bg-wc-panel p-6 shadow-2xl">
            <button type="button" onClick={() => setFeedbackFor(null)} className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg hover:bg-wc-yellow-soft" aria-label="Close">
              <X className="size-5" />
            </button>
            <p className="font-mono text-[12px] text-wc-gold">{feedbackFor.accession_no}</p>
            <h2 className="mb-4 pr-8 text-[17px] font-bold text-wc-ink">{feedbackFor.title}</h2>
            <FeedbackForm projectId={feedbackFor.project_id} onDone={() => setFeedbackFor(null)} />
          </div>
        </div>
      ) : null}
    </>
  );
}

function YearCard({ label, n, sub, on, onClick }: { label: string; n: number; sub: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx("rounded-[16px] border p-4 text-left shadow-wc transition", on ? "border-[#f3cf62] bg-wc-yellow-soft" : "border-wc-line bg-white hover:border-[#f3cf62]")}
      aria-pressed={on}
    >
      <p className="text-[12.5px] font-semibold text-wc-ink2">{label}</p>
      <p className="mt-1 text-[30px] leading-none font-bold text-wc-ink tabular-nums">{n}</p>
      <p className="mt-1.5 text-[12px] text-wc-ink3">{sub}</p>
    </button>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="mt-1.5 flex gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cx("size-4", i <= Math.round(value) ? "fill-wc-amber text-wc-amber" : "text-wc-line")} />
      ))}
    </span>
  );
}

const CRITERIA = [
  ["usefulness", "Usefulness of the study"],
  ["timeliness", "Timeliness"],
  ["clarity", "Clarity of the report"],
  ["responsiveness", "Responsiveness of the IPEOT team"],
] as const;

const IMPLEMENT = ["Yes — fully", "Partly", "Under consideration", "No"];

export type FeedbackRow = { usefulness: number | null; timeliness: number | null; clarity: number | null; responsiveness: number | null; implementation_status: string | null; comments: string | null };

export function FeedbackForm({ projectId, initial, onDone }: { projectId: number; initial?: FeedbackRow | null; onDone?: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [scores, setScores] = useState<Record<string, number>>({
    usefulness: initial?.usefulness || 0,
    timeliness: initial?.timeliness || 0,
    clarity: initial?.clarity || 0,
    responsiveness: initial?.responsiveness || 0,
  });
  const [impl, setImpl] = useState(initial?.implementation_status || "");
  const [comments, setComments] = useState(initial?.comments || "");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      await api(`${WC_API}/projects/${projectId}/feedback`, { method: "POST", body: JSON.stringify({ ...scores, implementationStatus: impl || null, comments }) });
      toast.push("Feedback submitted · thank you", undefined, "success");
      qc.invalidateQueries({ queryKey: ["wc-history"] });
      qc.invalidateQueries({ queryKey: ["wc-proposal"] });
      qc.invalidateQueries({ queryKey: ["wc-notifications"] });
      onDone?.();
    } catch (err) {
      toast.push("Could not submit feedback", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {CRITERIA.map(([k, label]) => (
          <div key={k} className="rounded-[12px] border border-wc-line bg-white px-4 py-3">
            <p className="text-[12.5px] font-semibold text-wc-ink2">{label}</p>
            <div className="mt-2 flex gap-1.5" role="radiogroup" aria-label={label}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={scores[k] === n}
                  onClick={() => setScores((s) => ({ ...s, [k]: n }))}
                  className={cx(
                    "grid size-9 place-items-center rounded-[10px] border text-[13px] font-bold transition",
                    scores[k] >= n ? "border-[#e9b44c] bg-wc-badge text-[#3a2a05]" : "border-wc-line bg-white text-wc-ink3 hover:bg-wc-yellow-soft",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div>
        <p className="text-[12.5px] font-semibold text-wc-ink2">Will the recommendations be implemented?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {IMPLEMENT.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => setImpl(o)}
              className={cx("h-9 rounded-full border px-4 text-[13px] font-medium", impl === o ? "border-[#f3cf62] bg-wc-yellow text-wc-ink" : "border-wc-line bg-white text-wc-ink2 hover:bg-wc-yellow-soft")}
            >
              {o}
            </button>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-semibold text-wc-ink2">Comments</span>
        <textarea className={wcTextarea} value={comments} onChange={(e) => setComments(e.target.value)} placeholder="What worked well, what could be better…" />
      </label>
      <div className="flex justify-end">
        <Btn variant="primary" onClick={submit} disabled={busy || Object.values(scores).some((s) => !s)}>
          {initial ? "Update feedback" : "Submit feedback"}
        </Btn>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";
import { ExportButtons, Tabs } from "../masters/parts";
import { wcInput } from "../wc/wcui";
import { Pick, distinct, positionName } from "./kit";
import { Tracking } from "./PccTracking";

const REPORTS = [["register", "Register"], ["pending", "Pending items"], ["turnaround", "Turnaround"], ["progress", "AWP progress"]] as const;
const STEP = 100;

export function PccMis() {
  const [params] = useSearchParams();
  const [qtext, setQtext] = useState(params.get("q") || "");
  useEffect(() => setQtext(params.get("q") || ""), [params]);
  const [report, setReport] = useState<(typeof REPORTS)[number][0]>("register");
  const [only, setOnly] = useState({ stage: "", centre: "", dept: "", category: "", year: "" });
  const [count, setCount] = useState(STEP);
  const choose = (change: Partial<typeof only>) => {
    setOnly({ ...only, ...change });
    setCount(STEP);
  };
  const q = useQuery({
    queryKey: ["pcc-mis"],
    queryFn: () =>
      api<{
        projects: Array<{
          proposal_id: number;
          proposal_no: string;
          title: string;
          status: string;
          work_centre_name: string;
          department_name: string;
          type_name: string;
          category_name: string;
          fy_label: string | null;
          position: string;
        }>;
        byStage: Array<{ stage: string; n: number }>;
      }>("/api/crud/v1/pcc/mis"),
  });
  const all = q.data?.projects || [];
  const stageOf = (p: (typeof all)[number]) => positionName(p.position);
  const filtered = all.filter((p) => {
    if ((only.stage && stageOf(p) !== only.stage) || (only.centre && p.work_centre_name !== only.centre) || (only.dept && p.department_name !== only.dept) || (only.category && p.category_name !== only.category) || (only.year && p.fy_label !== only.year)) return false;
    const s = qtext.toLowerCase();
    if (!s) return true;
    return [p.proposal_no, p.title, p.work_centre_name, p.department_name].join(" ").toLowerCase().includes(s);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-ink-3"><Link to="/pcc" className="text-teal-ink hover:underline">Dashboard</Link> / MIS</p>
          <h1 className="mt-1 font-display text-3xl font-semibold">MIS · Project register</h1>
        </div>
        {report === "register" ? <input className={`${wcInput} max-w-xs`} placeholder="Search projects" value={qtext} onChange={(e) => { setQtext(e.target.value); setCount(STEP); }} /> : null}
      </div>
      <Tabs label="Report" value={report} onChange={(id) => setReport(id as typeof report)} items={REPORTS.map(([id, label]) => ({ id, label }))} />
      {report === "register" ? (
        <>
      <div className="grid gap-3 sm:grid-cols-4">
        {(q.data?.byStage || []).slice(0, 8).map((s) => (
          <div key={s.stage} className="rounded-xl border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-3 truncate">{positionName(s.stage)}</p>
            <p className="font-display text-2xl font-semibold tabular">{s.n}</p>
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <p className="text-sm text-ink-3">{filtered.length.toLocaleString("en-IN")} projects</p>
          <div className="md-filters">
            <Pick label="All stages" value={only.stage} onChange={(stage) => choose({ stage })} options={distinct(all.map(stageOf))} />
            <Pick label="All work centres" value={only.centre} onChange={(centre) => choose({ centre })} options={distinct(all.map((p) => p.work_centre_name))} />
            <Pick label="All departments" value={only.dept} onChange={(dept) => choose({ dept })} options={distinct(all.map((p) => p.department_name))} />
            <Pick label="All categories" value={only.category} onChange={(category) => choose({ category })} options={distinct(all.map((p) => p.category_name))} />
            <Pick label="All years" value={only.year} onChange={(year) => choose({ year })} options={distinct(all.map((p) => p.fy_label)).reverse()} />
            {filtered.length ? <ExportButtons title="Project register" headers={["Number", "Title", "Work centre", "Department", "Type of study", "Category", "AWP year", "Lifecycle"]} rows={() => filtered.map((p) => [p.proposal_no, p.title, p.work_centre_name, p.department_name, p.type_name, p.category_name, p.fy_label, stageOf(p)])} /> : null}
          </div>
        </div>
        <div className="overflow-x-auto">
        <table className="grid-table min-w-full text-left text-sm">
          <thead className="bg-bg text-xs uppercase text-ink-3">
            <tr>
              <th className="px-5 py-3">Project</th>
              <th className="px-5 py-3">Work centre</th>
              <th className="px-5 py-3">Department</th>
              <th className="px-5 py-3">Category</th>
              <th className="px-5 py-3">Lifecycle</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.slice(0, count).map((p) => (
              <tr key={p.proposal_id} className="hover:bg-bg/60">
                <td className="px-5 py-3">
                  <Link to={`/pcc/proposals/${p.proposal_id}`} className="font-medium text-ink hover:text-teal-ink">{p.title}</Link>
                  <p className="font-mono text-xs text-ink-3">{p.proposal_no}</p>
                </td>
                <td className="px-5 py-3 text-ink-2">{p.work_centre_name}</td>
                <td className="px-5 py-3 text-ink-2">{[p.department_name, p.type_name].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-5 py-3">{p.category_name}</td>
                <td className="px-5 py-3"><span className="rounded bg-teal-soft px-2 py-1 text-xs font-medium text-teal-ink">{stageOf(p)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {filtered.length > count ? <button type="button" className="w-full border-t border-line px-5 py-3 text-sm font-semibold text-teal-ink hover:bg-bg/60" onClick={() => setCount(count + STEP)}>Show {Math.min(STEP, filtered.length - count)} more of {filtered.length.toLocaleString("en-IN")}</button> : null}
        {!filtered.length && !q.isLoading ? <p className="px-5 py-8 text-sm text-ink-3">No project matches.</p> : null}
      </div>
        </>
      ) : <Tracking report={report} />}
    </div>
  );
}

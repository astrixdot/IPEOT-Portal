import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";
import { wcInput } from "../wc/wcui";

export function PccMis() {
  const [params] = useSearchParams();
  const [qtext, setQtext] = useState(params.get("q") || "");
  useEffect(() => setQtext(params.get("q") || ""), [params]);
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
          wc_display_label: string;
        }>;
        byStage: Array<{ stage: string; n: number }>;
      }>("/api/crud/v1/pcc/mis"),
  });
  const filtered = (q.data?.projects || []).filter((p) => {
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
        <input className={`${wcInput} max-w-xs`} placeholder="Search projects" value={qtext} onChange={(e) => setQtext(e.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {(q.data?.byStage || []).slice(0, 8).map((s) => (
          <div key={s.stage} className="rounded-xl border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-3 truncate">{s.stage}</p>
            <p className="font-display text-2xl font-semibold tabular">{s.n}</p>
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <table className="min-w-full text-left text-sm">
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
            {filtered.map((p) => (
              <tr key={p.proposal_id} className="hover:bg-bg/60">
                <td className="px-5 py-3">
                  <Link to={`/pcc/proposals/${p.proposal_id}`} className="font-medium text-ink hover:text-teal-ink">{p.title}</Link>
                  <p className="font-mono text-xs text-ink-3">{p.proposal_no}</p>
                </td>
                <td className="px-5 py-3 text-ink-2">{p.work_centre_name}</td>
                <td className="px-5 py-3 text-ink-2">{p.department_name} · {p.type_name}</td>
                <td className="px-5 py-3">{p.category_name}</td>
                <td className="px-5 py-3"><span className="rounded bg-teal-soft px-2 py-1 text-xs font-medium text-teal-ink">{p.wc_display_label || p.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

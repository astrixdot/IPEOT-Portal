import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";

export function PccActions() {
  const q = useQuery({
    queryKey: ["pcc-actions"],
    queryFn: () =>
      api<{
        items: Array<{
          event_id: number;
          action_code: string;
          performed_at: string;
          remarks: string;
          performed_by_name: string;
          proposal_no: string;
          title: string;
          work_centre_name: string;
          from_stage: string;
          to_stage: string;
        }>;
      }>("/api/crud/v1/pcc/actions"),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-ink-3"><Link to="/pcc" className="text-teal-ink hover:underline">Dashboard</Link> / Actions taken</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Actions taken</h1>
        <p className="mt-1 text-sm text-ink-3">{q.data?.items.length ?? 0} recorded transitions</p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-bg text-xs uppercase tracking-wide text-ink-3">
            <tr>
              <th className="px-5 py-3">When</th>
              <th className="px-5 py-3">Who</th>
              <th className="px-5 py-3">Action</th>
              <th className="px-5 py-3">Proposal</th>
              <th className="px-5 py-3">Stage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(q.data?.items || []).map((e) => (
              <tr key={e.event_id}>
                <td className="px-5 py-3 text-xs text-ink-3 whitespace-nowrap">{new Date(e.performed_at).toLocaleString("en-IN")}</td>
                <td className="px-5 py-3">{e.performed_by_name || "—"}</td>
                <td className="px-5 py-3 font-medium">{e.action_code}</td>
                <td className="px-5 py-3">
                  <p className="font-mono text-xs text-teal-ink">{e.proposal_no}</p>
                  <p className="text-ink-2">{e.title}</p>
                  <p className="text-xs text-ink-3">{e.work_centre_name}</p>
                </td>
                <td className="px-5 py-3 text-xs text-ink-3">{e.from_stage || "—"} → {e.to_stage || "—"}{e.remarks ? ` · ${e.remarks}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

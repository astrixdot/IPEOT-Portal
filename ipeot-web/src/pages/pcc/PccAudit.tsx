import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";

export function PccAudit() {
  const q = useQuery({
    queryKey: ["pcc-audit"],
    queryFn: () =>
      api<{
        audit: Array<{ audit_id: number; occurred_at: string; actor_name: string; action: string; entity_type: string; entity_id: string }>;
        workflow: Array<{ occurred_at: string; actor_name: string; action: string; entity_id: string; details: string }>;
      }>("/api/crud/v1/pcc/audit"),
  });
  const rows = [
    ...(q.data?.workflow || []).map((w) => ({ ...w, source: "workflow" })),
    ...(q.data?.audit || []).map((a) => ({
      occurred_at: a.occurred_at,
      actor_name: a.actor_name,
      action: a.action,
      entity_id: a.entity_id,
      details: a.entity_type,
      source: "audit",
    })),
  ].sort((a, b) => +new Date(b.occurred_at) - +new Date(a.occurred_at));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-ink-3"><Link to="/pcc" className="text-teal-ink hover:underline">Dashboard</Link> / Audit Trail</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Audit Trail</h1>
        <p className="mt-1 text-sm text-ink-3">Read-only · kept 7 years · no one can edit or delete an entry</p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <table className="grid-table min-w-full text-left text-sm">
          <thead className="bg-bg text-xs uppercase text-ink-3">
            <tr>
              <th className="px-5 py-3">When</th>
              <th className="px-5 py-3">Who</th>
              <th className="px-5 py-3">What</th>
              <th className="px-5 py-3">Item</th>
              <th className="px-5 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.slice(0, 100).map((r, i) => (
              <tr key={i}>
                <td className="px-5 py-3 text-xs whitespace-nowrap text-ink-3">{new Date(r.occurred_at).toLocaleString("en-IN")}</td>
                <td className="px-5 py-3">{r.actor_name || "—"}</td>
                <td className="px-5 py-3 font-medium">{r.action}</td>
                <td className="px-5 py-3 font-mono text-xs">{r.entity_id || "—"}</td>
                <td className="px-5 py-3 text-ink-2">{r.details || r.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

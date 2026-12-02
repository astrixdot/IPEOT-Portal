import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";

export function WcHistory() {
  const q = useQuery({
    queryKey: ["wc-history"],
    queryFn: () =>
      api<{
        items: Array<{
          project_id: number;
          accession_no: string;
          title: string;
          completed_on: string;
          department_name: string;
          type_name: string;
          category_name: string;
          avg_rating: number | null;
          feedback_count: number;
        }>;
        averageFeedback: number | null;
        awaitingFeedback: number;
      }>("/api/crud/v1/wc/history"),
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-ink-3"><Link to="/wc" className="text-teal-ink hover:underline">Dashboard</Link> / IPEOT Project History</p>
          <h1 className="mt-1 font-display text-3xl font-semibold">Projects completed by IPEOT — last 3 years</h1>
        </div>
        <div className="flex gap-2 text-sm">
          <span className="rounded-lg border border-line bg-surface px-3 py-2 text-ink-3">Export list (Excel)</span>
          <span className="rounded-lg border border-line bg-surface px-3 py-2 text-ink-3">Export (PDF)</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs text-ink-3 uppercase tracking-wide">Average feedback</p>
          <p className="mt-1 font-display text-3xl font-semibold tabular">{q.data?.averageFeedback ? `${q.data.averageFeedback.toFixed(1)} / 5` : "—"}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4 sm:col-span-2">
          <p className="text-xs text-ink-3 uppercase tracking-wide">Feedback</p>
          <p className="mt-1 text-sm text-ink-2">{q.data?.awaitingFeedback ?? 0} reports awaiting your feedback</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-bg text-xs uppercase tracking-wide text-ink-3">
            <tr>
              <th className="px-5 py-3">Accession no.</th>
              <th className="px-5 py-3">Project title</th>
              <th className="px-5 py-3">Department · type</th>
              <th className="px-5 py-3">Category</th>
              <th className="px-5 py-3">Completed</th>
              <th className="px-5 py-3">Feedback</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(q.data?.items || []).map((p) => (
              <tr key={p.project_id}>
                <td className="px-5 py-3 font-mono text-xs">{p.accession_no}</td>
                <td className="px-5 py-3 font-medium">{p.title}</td>
                <td className="px-5 py-3 text-ink-2">{p.department_name} · {p.type_name}</td>
                <td className="px-5 py-3">{p.category_name}</td>
                <td className="px-5 py-3">{p.completed_on ? new Date(p.completed_on).toLocaleDateString("en-IN") : "—"}</td>
                <td className="px-5 py-3">{p.avg_rating ? `${Number(p.avg_rating).toFixed(1)}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-ink-3">
        <Link to="/wc/unscheduled" className="font-semibold text-teal-ink hover:underline">Request a follow-up study →</Link>
      </p>
    </div>
  );
}

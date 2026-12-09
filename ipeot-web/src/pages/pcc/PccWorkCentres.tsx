import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import { btnClass } from "../wc/wcui";

export function PccWorkCentres() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["pcc-wcs"],
    queryFn: () =>
      api<{
        items: Array<{
          work_centre_id: number;
          work_centre_name: string;
          work_centre_type: string;
          coordinator_name: string;
          coordinator_cpf: string;
          coordinator_since: string;
          users: number;
          unscheduled_submitters: number;
          handover_status: string | null;
        }>;
        pendingHandovers: Array<{
          handover_id: number;
          work_centre_name: string;
          outgoing_name: string;
          incoming_name: string;
          effective_from: string;
          status: string;
          reason: string;
        }>;
      }>("/api/crud/v1/pcc/work-centres"),
  });

  const updateMaster = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/pcc/work-centres/handover/${id}/update-master`, { method: "POST", body: "{}" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pcc-wcs"] }),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-ink-3"><Link to="/pcc" className="text-teal-ink hover:underline">Dashboard</Link> / Work Centres</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Work Centres</h1>
        <p className="mt-1 text-sm text-ink-3">Coordinators, access & handover</p>
      </div>

      {(q.data?.pendingHandovers || []).length > 0 ? (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold">Handover to update</h2>
          {q.data!.pendingHandovers.map((h) => (
            <article key={h.handover_id} className="rounded-2xl border border-amber/40 bg-surface p-5">
              <p className="font-medium text-ink">{h.work_centre_name}</p>
              <p className="mt-1 text-sm text-ink-2">Outgoing {h.outgoing_name} · Incoming {h.incoming_name} · Effective {h.effective_from ? new Date(h.effective_from).toLocaleDateString("en-IN") : "—"}</p>
              <p className="text-xs text-ink-3">Status {h.status} · {h.reason}</p>
              <button type="button" className={`${btnClass("primary")} mt-3`} onClick={() => updateMaster.mutate(h.handover_id)}>
                Update master
              </button>
            </article>
          ))}
        </section>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-bg text-xs uppercase text-ink-3">
            <tr>
              <th className="px-5 py-3">Work centre</th>
              <th className="px-5 py-3">Coordinator</th>
              <th className="px-5 py-3">Since</th>
              <th className="px-5 py-3">Users</th>
              <th className="px-5 py-3">Can submit unscheduled</th>
              <th className="px-5 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(q.data?.items || []).map((w) => (
              <tr key={w.work_centre_id}>
                <td className="px-5 py-3">
                  <p className="font-medium">{w.work_centre_name}</p>
                  <p className="text-xs text-ink-3">{w.work_centre_type}</p>
                </td>
                <td className="px-5 py-3">{w.coordinator_name || "—"}{w.coordinator_cpf ? ` · ${w.coordinator_cpf}` : ""}</td>
                <td className="px-5 py-3 text-xs">{w.coordinator_since ? new Date(w.coordinator_since).toLocaleDateString("en-IN") : "—"}</td>
                <td className="px-5 py-3 tabular">{w.users}</td>
                <td className="px-5 py-3 tabular">{w.unscheduled_submitters}</td>
                <td className="px-5 py-3 text-xs">{w.handover_status || "Active"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

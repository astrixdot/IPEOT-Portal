import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { Banner, btn, field } from "../../ui";

type Item = {
  proposal_id: number;
  proposal_no: string;
  title: string;
  status: string;
  work_centre_name: string;
  department_id: number | null;
  department_name: string;
  type_name: string;
  original_category: string;
  submitter_name: string;
  first_submitted_at: string;
  wc_display_label: string;
};

export function PccProjectCenter() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("inbox");
  const [selected, setSelected] = useState<number | null>(null);
  const [departmentId, setDepartmentId] = useState("");
  const [secondary, setSecondary] = useState<string[]>([]);
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState("");

  const q = useQuery({
    queryKey: ["pcc-inbox", tab],
    queryFn: () => api<{ items: Item[]; departments: Array<{ department_id: number; department_name: string }> }>(`/api/crud/v1/pcc/inbox?tab=${tab}`),
  });

  const forward = useMutation({
    mutationFn: () =>
      api(`/api/crud/v1/pcc/inbox/${selected}/forward`, {
        method: "POST",
        body: JSON.stringify({
          departmentId: departmentId ? Number(departmentId) : undefined,
          secondaryDepartmentIds: secondary.map(Number),
          remarks,
        }),
      }),
    onSuccess: async () => {
      setError("");
      setSelected(null);
      setRemarks("");
      await qc.invalidateQueries({ queryKey: ["pcc-inbox"] });
      await qc.invalidateQueries({ queryKey: ["pcc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const ret = useMutation({
    mutationFn: () =>
      api(`/api/crud/v1/pcc/inbox/${selected}/return`, {
        method: "POST",
        body: JSON.stringify({ remarks }),
      }),
    onSuccess: async () => {
      setError("");
      setSelected(null);
      setRemarks("");
      await qc.invalidateQueries({ queryKey: ["pcc-inbox"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const current = (q.data?.items || []).find((i) => i.proposal_id === selected);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-ink-3"><Link to="/pcc" className="text-teal-ink hover:underline">Dashboard</Link> / Project Center</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Project Center</h1>
        <p className="mt-1 text-sm text-ink-3">Route proposals to departments · return incomplete ones to the work centre</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ["inbox", "Inbox"],
          ["forwarded", "Forwarded"],
          ["returned", "Returned"],
          ["all", "All"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === id ? "bg-navy text-white" : "border border-line bg-surface text-ink-2"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? <Banner>{error}</Banner> : null}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.9fr]">
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <ul className="divide-y divide-line">
            {(q.data?.items || []).length === 0 ? (
              <li className="px-5 py-10 text-center text-sm text-ink-3">Nothing here</li>
            ) : (
              q.data!.items.map((item) => (
                <li key={item.proposal_id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(item.proposal_id);
                      setDepartmentId(item.department_id ? String(item.department_id) : "");
                      setSecondary([]);
                    }}
                    className={`w-full px-5 py-4 text-left transition ${selected === item.proposal_id ? "bg-teal-soft/40" : "hover:bg-bg"}`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-mono text-xs text-teal-ink">{item.proposal_no}</p>
                      <span className="rounded bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-ink-3">{item.original_category || item.status}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-ink">{item.title}</p>
                    <p className="mt-1 text-xs text-ink-3">
                      {item.work_centre_name} · {item.department_name || "No department"} · {item.type_name || "—"}
                    </p>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>

        <aside className="rounded-2xl border border-line bg-surface p-5">
          {!current ? (
            <p className="text-sm text-ink-3">Select a proposal to route.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="font-mono text-xs text-teal-ink">{current.proposal_no}</p>
                <h2 className="font-display text-xl font-semibold text-ink">{current.title}</h2>
                <p className="mt-1 text-xs text-ink-3">{current.work_centre_name} · {current.submitter_name}</p>
                <Link to={`/pcc/proposals/${current.proposal_id}`} className="mt-2 inline-block text-xs font-semibold text-teal-ink">Full proposal ›</Link>
              </div>
              <label className="block text-sm">
                <span className="font-medium">Primary department</span>
                <select className={`${field} mt-1`} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">Choose department…</option>
                  {(q.data?.departments || []).map((d) => (
                    <option key={d.department_id} value={d.department_id}>{d.department_name}</option>
                  ))}
                </select>
              </label>
              <div className="text-sm">
                <p className="font-medium">Secondary</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(q.data?.departments || [])
                    .filter((d) => String(d.department_id) !== departmentId)
                    .map((d) => {
                      const on = secondary.includes(String(d.department_id));
                      return (
                        <button
                          key={d.department_id}
                          type="button"
                          onClick={() =>
                            setSecondary((prev) => (on ? prev.filter((x) => x !== String(d.department_id)) : [...prev, String(d.department_id)]))
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs ${on ? "border-teal bg-teal-soft text-teal-ink" : "border-line text-ink-2"}`}
                        >
                          {on ? "✓ " : "+ "}{d.department_name}
                        </button>
                      );
                    })}
                </div>
              </div>
              <label className="block text-sm">
                <span className="font-medium">Remarks</span>
                <textarea className={`${field} mt-1 min-h-20`} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional for forward · required to return" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${btn} bg-navy text-white`} disabled={forward.isPending || !departmentId} onClick={() => forward.mutate()}>
                  Forward to HOD
                </button>
                <button type="button" className={btn} disabled={ret.isPending || !remarks} onClick={() => ret.mutate()}>
                  Return
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

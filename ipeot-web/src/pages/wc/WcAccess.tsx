import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { Banner, btn, field } from "../../ui";

export function WcAccess() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["wc-access"],
    queryFn: () =>
      api<{
        users: Array<{
          user_id: number;
          cpf_no: string;
          full_name: string;
          designation: string;
          org_unit_name: string;
          role_code: string;
          role_name: string;
          assignment_id: number;
          valid_from: string;
          valid_to: string | null;
          last_login_at: string | null;
          assignment_active: boolean;
        }>;
        requests: Array<{
          access_request_id: number;
          full_name: string;
          cpf_no: string;
          designation: string;
          org_unit_name: string;
          role_name: string;
          status: string;
          requested_at: string;
          justification: string;
        }>;
        grantableRoles: Array<{ role_id: number; role_code: string; role_name: string }>;
      }>("/api/crud/v1/wc/access"),
  });
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    cpfNo: "",
    name: "",
    designation: "",
    orgUnitName: "",
    email: "",
    roleCode: "L3_PROPOSER",
    validFrom: "",
    validTo: "",
  });

  const grant = useMutation({
    mutationFn: () => api("/api/crud/v1/wc/access/grant", { method: "POST", body: JSON.stringify(form) }),
    onSuccess: async () => {
      setError("");
      await qc.invalidateQueries({ queryKey: ["wc-access"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const decide = useMutation({
    mutationFn: (p: { id: number; decision: string }) =>
      api(`/api/crud/v1/wc/access/requests/${p.id}/decide`, { method: "POST", body: JSON.stringify({ decision: p.decision }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wc-access"] }),
  });

  const revoke = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/wc/access/${id}/revoke`, { method: "POST", body: JSON.stringify({ reason: "Revoked by coordinator" }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wc-access"] }),
  });

  function onGrant(e: FormEvent) {
    e.preventDefault();
    grant.mutate();
  }

  const pending = (q.data?.requests || []).filter((r) => r.status === "PENDING");

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-ink-3"><Link to="/wc" className="text-teal-ink hover:underline">Dashboard</Link> / User Access</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Portal Access for Work Centre Personnel</h1>
        <p className="mt-1 text-sm text-ink-3">Login is through ONGC SSO (domain / CPF + 2FA) — no separate passwords</p>
      </div>

      {error ? <Banner>{error}</Banner> : null}

      <form onSubmit={onGrant} className="rounded-2xl border border-line bg-surface p-5 space-y-4">
        <h2 className="font-display text-lg font-semibold">Authorise officer for unscheduled submission</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-sm"><span className="font-medium">CPF number *</span>
            <input className={`${field} mt-1`} required value={form.cpfNo} onChange={(e) => setForm({ ...form, cpfNo: e.target.value })} /></label>
          <label className="text-sm"><span className="font-medium">Name</span>
            <input className={`${field} mt-1`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="text-sm"><span className="font-medium">Designation</span>
            <input className={`${field} mt-1`} value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></label>
          <label className="text-sm"><span className="font-medium">Section</span>
            <input className={`${field} mt-1`} value={form.orgUnitName} onChange={(e) => setForm({ ...form, orgUnitName: e.target.value })} /></label>
          <label className="text-sm"><span className="font-medium">Email</span>
            <input className={`${field} mt-1`} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="text-sm"><span className="font-medium">Access type *</span>
            <select className={`${field} mt-1`} value={form.roleCode} onChange={(e) => setForm({ ...form, roleCode: e.target.value })}>
              {(q.data?.grantableRoles || [
                { role_code: "L3_PROPOSER", role_name: "Unscheduled submitter" },
                { role_code: "WC_VIEWER", role_name: "Viewer" },
              ]).map((r) => (
                <option key={r.role_code} value={r.role_code}>{r.role_name} ({r.role_code})</option>
              ))}
            </select>
          </label>
          <label className="text-sm"><span className="font-medium">Valid from</span>
            <input type="date" className={`${field} mt-1`} value={form.validFrom} onChange={(e) => setForm({ ...form, validFrom: e.target.value })} /></label>
          <label className="text-sm"><span className="font-medium">Valid till</span>
            <input type="date" className={`${field} mt-1`} value={form.validTo} onChange={(e) => setForm({ ...form, validTo: e.target.value })} /></label>
        </div>
        <ul className="text-xs text-ink-3 list-disc pl-5">
          <li>Submit unscheduled projects to IPEOT (submitter roles)</li>
          <li>Submit AWP projects (coordinator only)</li>
          <li>View and download completed reports / give feedback (viewer)</li>
        </ul>
        <button type="submit" className={`${btn} bg-navy text-white`} disabled={grant.isPending}>Grant access & notify officer</button>
        <p className="text-xs text-ink-3">Every grant, change and revocation is logged in the audit trail.</p>
      </form>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-semibold">Access requests from asset officers · {pending.length} pending</h2>
        <ul className="mt-4 divide-y divide-line">
          {(q.data?.requests || []).map((r) => (
            <li key={r.access_request_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-medium">{r.full_name} · {r.designation} · CPF {r.cpf_no}</p>
                <p className="text-xs text-ink-3">{r.org_unit_name} · Requested {r.role_name} · {r.status}</p>
                <p className="text-xs text-ink-3">{r.justification}</p>
              </div>
              {r.status === "PENDING" ? (
                <div className="flex gap-2">
                  <button type="button" className={btn} onClick={() => decide.mutate({ id: r.access_request_id, decision: "REJECTED" })}>Reject</button>
                  <button type="button" className={`${btn} bg-navy text-white`} onClick={() => decide.mutate({ id: r.access_request_id, decision: "APPROVED" })}>Approve</button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-lg font-semibold">Users of this work centre · {(q.data?.users || []).length}</h2>
        </div>
        <table className="min-w-full text-left text-sm">
          <thead className="bg-bg text-xs uppercase text-ink-3">
            <tr>
              <th className="px-5 py-3">Name · CPF</th>
              <th className="px-5 py-3">Designation / section</th>
              <th className="px-5 py-3">Access</th>
              <th className="px-5 py-3">Last login</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(q.data?.users || []).map((u) => (
              <tr key={`${u.assignment_id}-${u.user_id}`}>
                <td className="px-5 py-3"><p className="font-medium">{u.full_name}</p><p className="font-mono text-xs text-ink-3">{u.cpf_no}</p></td>
                <td className="px-5 py-3 text-ink-2">{u.designation} · {u.org_unit_name}</td>
                <td className="px-5 py-3">{u.role_name}</td>
                <td className="px-5 py-3 text-xs text-ink-3">{u.last_login_at ? new Date(u.last_login_at).toLocaleString("en-IN") : "—"}</td>
                <td className="px-5 py-3 text-right">
                  {u.assignment_active && u.role_code !== "WC_COORDINATOR" ? (
                    <button type="button" className="text-xs font-semibold text-rose-700" onClick={() => revoke.mutate(u.assignment_id)}>Revoke</button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

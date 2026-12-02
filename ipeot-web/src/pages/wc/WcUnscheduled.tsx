import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { useSession } from "../../auth";
import { Banner, btn, field } from "../../ui";

type Masters = {
  departments: Array<{ department_id: number; department_name: string }>;
  projectTypes: Array<{ project_type_id: number; department_id: number; type_name: string }>;
};

export function WcUnscheduled() {
  const session = useSession();
  const user = session.data?.user;
  const qc = useQueryClient();
  const masters = useQuery({ queryKey: ["wc-masters"], queryFn: () => api<Masters>("/api/crud/v1/wc/masters") });
  const list = useQuery({
    queryKey: ["wc-unscheduled"],
    queryFn: () => api<{ items: Array<{ proposal_id: number; proposal_no: string; title: string; status: string; first_submitted_at: string; submitter_name: string; department_name: string; type_name: string }> }>("/api/crud/v1/wc/unscheduled"),
  });
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    departmentId: "",
    projectTypeId: "",
    title: "",
    backgroundReasons: "",
    urgencyJustification: "",
    scopeOfWork: "",
    expectedDeliverables: "",
    envisagedBenefit: "",
    requiredByDate: "",
    samplesToSend: false,
    sampleDescription: "",
    installationText: "",
  });

  const save = useMutation({
    mutationFn: (submit: boolean) =>
      api("/api/crud/v1/wc/unscheduled", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          departmentId: Number(form.departmentId),
          projectTypeId: Number(form.projectTypeId),
          samplesToSend: form.samplesToSend,
          submit,
          coordinator: { name: user?.name, designation: user?.designation, cpfNo: user?.cpf },
        }),
      }),
    onSuccess: async () => {
      setError("");
      await qc.invalidateQueries({ queryKey: ["wc-unscheduled"] });
      await qc.invalidateQueries({ queryKey: ["wc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const types = (masters.data?.projectTypes || []).filter((t) => !form.departmentId || t.department_id === Number(form.departmentId));

  function onSubmit(e: FormEvent, submit: boolean) {
    e.preventDefault();
    save.mutate(submit);
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-ink-3"><Link to="/wc" className="text-teal-ink hover:underline">Dashboard</Link> / Unscheduled Request</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Unscheduled Project Request</h1>
        <p className="mt-1 text-sm text-ink-3">Open throughout the year · no submission window</p>
      </div>

      {error ? <Banner>{error}</Banner> : null}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <form className="rounded-2xl border border-line bg-surface p-5 space-y-4" onSubmit={(e) => onSubmit(e, true)}>
          <p className="text-sm text-ink-2">Submitted by <strong>{user?.name}</strong> · CPF {user?.cpf} · as Unscheduled</p>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm">
              <span className="font-medium">Project category — IPEOT department *</span>
              <select className={`${field} mt-1`} required value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value, projectTypeId: "" })}>
                <option value="">Select</option>
                {(masters.data?.departments || []).map((d) => (
                  <option key={d.department_id} value={d.department_id}>{d.department_name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="font-medium">Type of study / job *</span>
              <select className={`${field} mt-1`} required value={form.projectTypeId} onChange={(e) => setForm({ ...form, projectTypeId: e.target.value })}>
                <option value="">Select</option>
                {types.map((t) => <option key={t.project_type_id} value={t.project_type_id}>{t.type_name}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm"><span className="font-medium">Project title *</span>
            <input className={`${field} mt-1`} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label className="block text-sm"><span className="font-medium">Background / reasons *</span>
            <textarea className={`${field} mt-1 min-h-20`} required value={form.backgroundReasons} onChange={(e) => setForm({ ...form, backgroundReasons: e.target.value })} /></label>
          <label className="block text-sm"><span className="font-medium">Why it cannot wait for the next AWP *</span>
            <textarea className={`${field} mt-1 min-h-20`} required value={form.urgencyJustification} onChange={(e) => setForm({ ...form, urgencyJustification: e.target.value })} /></label>
          <label className="block text-sm"><span className="font-medium">Scope of work and expected deliverables *</span>
            <textarea className={`${field} mt-1 min-h-20`} required value={form.scopeOfWork} onChange={(e) => setForm({ ...form, scopeOfWork: e.target.value })} /></label>
          <label className="block text-sm"><span className="font-medium">Envisaged benefit *</span>
            <textarea className={`${field} mt-1 min-h-16`} required value={form.envisagedBenefit} onChange={(e) => setForm({ ...form, envisagedBenefit: e.target.value })} /></label>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm"><span className="font-medium">Required by</span>
              <input type="date" className={`${field} mt-1`} value={form.requiredByDate} onChange={(e) => setForm({ ...form, requiredByDate: e.target.value })} /></label>
            <label className="text-sm"><span className="font-medium">Installation</span>
              <input className={`${field} mt-1`} value={form.installationText} onChange={(e) => setForm({ ...form, installationText: e.target.value })} /></label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.samplesToSend} onChange={(e) => setForm({ ...form, samplesToSend: e.target.checked })} />
            Samples to be sent
          </label>
          {form.samplesToSend ? (
            <input className={field} placeholder="e.g. Yes — 2 tubing pieces" value={form.sampleDescription} onChange={(e) => setForm({ ...form, sampleDescription: e.target.value })} />
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btn} disabled={save.isPending} onClick={(e) => onSubmit(e as unknown as FormEvent, false)}>Save as draft</button>
            <button type="submit" className={`${btn} bg-navy text-white`} disabled={save.isPending}>Submit to IPEOT PCC</button>
          </div>
        </form>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface p-5 text-sm">
            <h2 className="font-display text-lg font-semibold">Approval path for this request</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-4 text-ink-2">
              <li>Coordinator / authorised officer → IPEOT PCC</li>
              <li>I/C of the department: accept / modify scope / reject</li>
              <li>IPEOT may mark Short-term (DEPT_IC)</li>
              <li>HOD: endorse; I/C schedules and allots CI</li>
            </ol>
            <p className="mt-3 text-xs text-ink-3">You are notified at every step, including the reason if a proposal is returned.</p>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">Unscheduled requests · this FY</h2>
            <ul className="mt-3 divide-y divide-line">
              {(list.data?.items || []).map((item) => (
                <li key={item.proposal_id} className="py-3 text-sm">
                  <Link to={`/wc/proposals/${item.proposal_id}`} className="font-medium text-ink hover:text-teal-ink">{item.title}</Link>
                  <p className="font-mono text-xs text-ink-3">{item.proposal_no || item.status}</p>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

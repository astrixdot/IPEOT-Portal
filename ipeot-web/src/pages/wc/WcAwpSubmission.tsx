import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { Banner, btn, field } from "../../ui";

type Masters = {
  departments: Array<{ department_id: number; department_code: string; department_name: string }>;
  projectTypes: Array<{ project_type_id: number; department_id: number; type_code: string; type_name: string }>;
};

type SubmissionPayload = {
  submission: {
    submission_id: number;
    status: string;
    cover_details: Record<string, string>;
    total_projects: number;
    cycle_title: string;
    cycle_code: string;
    submission_close_at: string;
    days_left: number;
  } | null;
  projects: Array<{
    proposal_id: number;
    proposal_no: string | null;
    status: string;
    title: string;
    department_name: string;
    type_name: string;
  }>;
};

export function WcAwpSubmission() {
  const qc = useQueryClient();
  const masters = useQuery({ queryKey: ["wc-masters"], queryFn: () => api<Masters>("/api/crud/v1/wc/masters") });
  const sub = useQuery({ queryKey: ["wc-submission"], queryFn: () => api<SubmissionPayload>("/api/crud/v1/wc/submission") });
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    departmentId: "",
    projectTypeId: "",
    title: "",
    backgroundReasons: "",
    scopeOfWork: "",
    expectedDeliverables: "",
    envisagedBenefit: "",
    installationText: "",
    coordName: "",
    coordDesig: "",
    coordCpf: "",
    coordMobile: "",
  });

  const add = useMutation({
    mutationFn: () =>
      api("/api/crud/v1/wc/submission/projects", {
        method: "POST",
        body: JSON.stringify({
          departmentId: Number(form.departmentId),
          projectTypeId: Number(form.projectTypeId),
          title: form.title,
          backgroundReasons: form.backgroundReasons,
          scopeOfWork: form.scopeOfWork,
          expectedDeliverables: form.expectedDeliverables,
          envisagedBenefit: form.envisagedBenefit,
          installationText: form.installationText,
          coordinator: {
            name: form.coordName,
            designation: form.coordDesig,
            cpfNo: form.coordCpf,
            mobileNo: form.coordMobile,
          },
        }),
      }),
    onSuccess: async () => {
      setError("");
      setForm((f) => ({ ...f, title: "", backgroundReasons: "", scopeOfWork: "", expectedDeliverables: "", envisagedBenefit: "" }));
      await qc.invalidateQueries({ queryKey: ["wc-submission"] });
      await qc.invalidateQueries({ queryKey: ["wc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const submitBatch = useMutation({
    mutationFn: () => api("/api/crud/v1/wc/submission/submit", { method: "POST", body: JSON.stringify({}) }),
    onSuccess: async () => {
      setError("");
      await qc.invalidateQueries({ queryKey: ["wc-submission"] });
      await qc.invalidateQueries({ queryKey: ["wc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  const types = (masters.data?.projectTypes || []).filter((t) => !form.departmentId || t.department_id === Number(form.departmentId));
  const s = sub.data?.submission;

  function onAdd(e: FormEvent) {
    e.preventDefault();
    add.mutate();
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-ink-3"><Link to="/wc" className="text-teal-ink hover:underline">Dashboard</Link> / AWP Submission</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-ink">{s?.cycle_title || "IPEOT AWP"} — Proposal Submission</h1>
        {s ? (
          <p className="mt-1 text-sm text-ink-3">Window closes {new Date(s.submission_close_at).toLocaleString("en-IN")} · {s.days_left} days left</p>
        ) : null}
      </div>

      {error ? <Banner>{error}</Banner> : null}

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-semibold">Cover details · Coordinators' Meet</h2>
        <p className="text-xs text-ink-3">As per slide 1 of the AWP template</p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
          <div><dt className="text-ink-3">Proposed by</dt><dd className="font-medium">{s?.cover_details?.proposedBy || "—"}</dd></div>
          <div><dt className="text-ink-3">Work centre type</dt><dd className="font-medium">{s?.cover_details?.workCentreType || "Asset"}</dd></div>
          <div><dt className="text-ink-3">Coordinator</dt><dd className="font-medium">{s?.cover_details?.coordinatorName || "—"}</dd></div>
          <div><dt className="text-ink-3">Total projects</dt><dd className="font-medium tabular">{s?.total_projects ?? 0}</dd></div>
        </dl>
      </section>

      <section className="rounded-2xl border border-line bg-surface overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-display text-lg font-semibold">Projects in this submission</h2>
          <span className="text-xs text-ink-3">{sub.data?.projects.length || 0} projects · status {s?.status || "—"}</span>
        </div>
        <ul className="divide-y divide-line">
          {(sub.data?.projects || []).map((p, i) => (
            <li key={p.proposal_id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
              <div>
                <p className="font-medium text-ink">Project No. {i + 1} · {p.title}</p>
                <p className="text-xs text-ink-3">{p.department_name} · {p.type_name} · {p.status}</p>
              </div>
              <Link to={`/wc/proposals/${p.proposal_id}`} className="text-xs font-semibold text-teal-ink">Open</Link>
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={onAdd} className="rounded-2xl border border-line bg-surface p-5 space-y-4">
        <h2 className="font-display text-lg font-semibold">+ Add project</h2>
        <p className="text-xs text-ink-3">Fields marked * are mandatory</p>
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
              {types.map((t) => (
                <option key={t.project_type_id} value={t.project_type_id}>{t.type_name}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-sm">
          <span className="font-medium">Project title *</span>
          <input className={`${field} mt-1`} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Background / reasons for sponsoring / challenges *</span>
          <textarea className={`${field} mt-1 min-h-24`} required value={form.backgroundReasons} onChange={(e) => setForm({ ...form, backgroundReasons: e.target.value })} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Scope of work and expected deliverables *</span>
          <textarea className={`${field} mt-1 min-h-24`} required value={form.scopeOfWork} onChange={(e) => setForm({ ...form, scopeOfWork: e.target.value })} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Envisaged benefit *</span>
          <textarea className={`${field} mt-1 min-h-20`} required value={form.envisagedBenefit} onChange={(e) => setForm({ ...form, envisagedBenefit: e.target.value })} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Installation</span>
          <input className={`${field} mt-1`} value={form.installationText} onChange={(e) => setForm({ ...form, installationText: e.target.value })} />
        </label>
        <fieldset className="grid gap-3 md:grid-cols-4">
          <legend className="text-sm font-medium mb-1">Project coordinator (work centre) *</legend>
          <input className={field} placeholder="Name" value={form.coordName} onChange={(e) => setForm({ ...form, coordName: e.target.value })} required />
          <input className={field} placeholder="Designation" value={form.coordDesig} onChange={(e) => setForm({ ...form, coordDesig: e.target.value })} required />
          <input className={field} placeholder="CPF no." value={form.coordCpf} onChange={(e) => setForm({ ...form, coordCpf: e.target.value })} required />
          <input className={field} placeholder="Mobile no." value={form.coordMobile} onChange={(e) => setForm({ ...form, coordMobile: e.target.value })} />
        </fieldset>
        <div className="flex flex-wrap gap-3 pt-2">
          <button type="submit" className={btn} disabled={add.isPending}>{add.isPending ? "Saving…" : "Validate & add to submission"}</button>
          <button
            type="button"
            className={`${btn} bg-navy text-white`}
            disabled={submitBatch.isPending || !sub.data?.projects.some((p) => p.status === "DRAFT")}
            onClick={() => submitBatch.mutate()}
          >
            {submitBatch.isPending ? "Submitting…" : "Submit batch to PCC"}
          </button>
        </div>
      </form>

      <section className="rounded-2xl border border-dashed border-line bg-bg/50 p-5 text-sm text-ink-2">
        <p className="font-semibold text-ink">Template upload (PPTX)</p>
        <p className="mt-1 text-ink-3">STEP 1 — Download the sample format · STEP 2 — Upload the filled template. Parsing stores rows in <code className="text-xs">pragati.submission_import_row</code>; full PPTX parse lands with uploadservice in a later cut.</p>
      </section>
    </div>
  );
}

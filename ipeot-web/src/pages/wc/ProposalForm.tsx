import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, FileText, Paperclip, X } from "lucide-react";
import { api, errorText, uploadFile } from "../../api";
import { useToast } from "../../lib/toast";
import { cx } from "../../lib/format";
import { Field, WC_API, fmtSize, wcInput, wcTextarea } from "./wcui";

export type Masters = {
  departments: { department_id: number; department_code: string; department_name: string; section_name: string | null; dept_short: string }[];
  projectTypes: { project_type_id: number; department_id: number; type_code: string; type_name: string }[];
  installations: { installation_id: number; installation_code: string; installation_name: string }[];
  officers: { user_id: number; full_name: string; designation: string | null; org_unit_name: string | null; cpf_no: string }[];
  workCentre: { work_centre_id: number; work_centre_name: string; work_centre_type: string } | null;
};

export type Attachment = { document_id: number; file_name: string; size_bytes: number | null };

export type DraftBody = {
  departmentId: number | null;
  projectTypeId: number | null;
  installationId: number | null;
  title: string;
  backgroundReasons: string;
  scopeOfWork: string;
  expectedDeliverables: string;
  envisagedBenefit: string;
  installationText: string;
  urgencyJustification: string;
  requiredByDate: string;
  samplesToSend: boolean | null;
  sampleDescription: string;
  equipmentDetails: string;
  officerCpfs: string;
  coordinator: { name: string; designation: string; cpfNo: string; mobileNo: string };
  attachments: Attachment[];
};

export function emptyDraft(coordinator?: Partial<DraftBody["coordinator"]>): DraftBody {
  return {
    departmentId: null,
    projectTypeId: null,
    installationId: null,
    title: "",
    backgroundReasons: "",
    scopeOfWork: "",
    expectedDeliverables: "",
    envisagedBenefit: "",
    installationText: "",
    urgencyJustification: "",
    requiredByDate: "",
    samplesToSend: null,
    sampleDescription: "",
    equipmentDetails: "",
    officerCpfs: "",
    coordinator: { name: "", designation: "", cpfNo: "", mobileNo: "", ...coordinator },
    attachments: [],
  };
}

export function coordinatorFrom(user?: { name: string; designation: string | null; cpf: string; mobile: string | null }): Partial<DraftBody["coordinator"]> {
  if (!user) return {};
  return { name: user.name, designation: user.designation ?? "", cpfNo: user.cpf, mobileNo: user.mobile ?? "" };
}

export function draftFromServer(d: Record<string, unknown>): DraftBody {
  const base = emptyDraft();
  const co = (d.coordinator as DraftBody["coordinator"]) || base.coordinator;
  return {
    ...base,
    departmentId: (d.departmentId as number) ?? null,
    projectTypeId: (d.projectTypeId as number) ?? null,
    installationId: (d.installationId as number) ?? null,
    title: d.title === "Untitled project" ? "" : ((d.title as string) ?? ""),
    backgroundReasons: (d.backgroundReasons as string) ?? "",
    scopeOfWork: (d.scopeOfWork as string) ?? "",
    expectedDeliverables: (d.expectedDeliverables as string) ?? "",
    envisagedBenefit: (d.envisagedBenefit as string) ?? "",
    installationText: (d.installationText as string) ?? "",
    urgencyJustification: (d.urgencyJustification as string) ?? "",
    requiredByDate: d.requiredByDate ? String(d.requiredByDate).slice(0, 10) : "",
    samplesToSend: (d.samplesToSend as boolean | null) ?? null,
    sampleDescription: (d.sampleDescription as string) ?? "",
    equipmentDetails: (d.equipmentDetails as string) ?? "",
    officerCpfs: (d.officerCpfs as string) ?? "",
    coordinator: { name: co.name || "", designation: co.designation || "", cpfNo: co.cpfNo || "", mobileNo: co.mobileNo || "" },
    attachments: (d.attachments as Attachment[]) || [],
  };
}

export function toPayload(v: DraftBody, extra: Record<string, unknown> = {}) {
  const { attachments, ...rest } = v;
  return { ...rest, requiredByDate: v.requiredByDate || null, attachmentIds: attachments.map((a) => a.document_id), ...extra };
}

export function useMasters() {
  return useQuery({ queryKey: ["wc-masters"], queryFn: () => api<Masters>(`${WC_API}/masters`), staleTime: 300_000 });
}

export function typeHint(masters: Masters | undefined, departmentId: number | null) {
  if (!masters || !departmentId) return "Choose the department first";
  const types = masters.projectTypes.filter((t) => t.department_id === departmentId);
  const standard = types.filter((t) => !t.type_name.startsWith("Other"));
  return standard.length ? `${standard.length} job types listed for this department` : "No standard job list — choose Other";
}

type Mode = "awp" | "unscheduled";

export function ProposalForm({
  mode,
  masters,
  value,
  onChange,
  disabled,
  missing = [],
  attachSlot,
}: {
  mode: Mode;
  masters: Masters | undefined;
  value: DraftBody;
  onChange: (next: DraftBody) => void;
  disabled?: boolean;
  missing?: string[];
  attachSlot?: ReactNode;
}) {
  const toast = useToast();
  const [moreOpen, setMoreOpen] = useState(mode === "unscheduled" || Boolean(disabled));
  useEffect(() => {
    if (disabled) setMoreOpen(true);
  }, [disabled]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof DraftBody>(k: K, v: DraftBody[K]) => onChange({ ...value, [k]: v });
  const setCo = (k: keyof DraftBody["coordinator"], v: string) => onChange({ ...value, coordinator: { ...value.coordinator, [k]: v } });

  const dept = masters?.departments.find((d) => d.department_id === value.departmentId);
  const types = useMemo(() => (masters?.projectTypes || []).filter((t) => t.department_id === value.departmentId), [masters, value.departmentId]);
  const miss = (label: string) => missing.some((m) => m.toLowerCase().startsWith(label.toLowerCase()));

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      const added: Attachment[] = [];
      for (const f of Array.from(files)) {
        if (f.size > 50 * 1024 * 1024) {
          toast.push(`${f.name} is larger than 50 MB`, undefined, "warning");
          continue;
        }
        const r = await uploadFile(`${WC_API}/files`, f);
        added.push({ document_id: r.documentId, file_name: r.fileName, size_bytes: r.size });
      }
      if (added.length) {
        onChange({ ...value, attachments: [...value.attachments, ...added] });
        toast.push(`${added.length} file${added.length > 1 ? "s" : ""} uploaded · virus-scanned`, undefined, "success");
      }
    } catch (err) {
      toast.push("Upload failed", errorText(err), "critical");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-4">
      <div className="grid gap-4 rounded-[14px] border border-[#f3dc95] bg-wc-yellow-soft/60 p-4 md:grid-cols-2">
        <Field label="Project category — IPEOT department" req hint="From the IPEOT organogram">
          <select
            className={cx(wcInput, miss("Project category") && "border-wc-red-ink! bg-wc-red/40!")}
            value={value.departmentId ?? ""}
            onChange={(e) => onChange({ ...value, departmentId: e.target.value ? Number(e.target.value) : null, projectTypeId: null })}
          >
            <option value="">Select department</option>
            {masters?.departments.map((d) => (
              <option key={d.department_id} value={d.department_id}>
                {d.department_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Type of study / job" req hint={typeHint(masters, value.departmentId)}>
          <select
            className={cx(wcInput, miss("Type of study") && "border-wc-red-ink! bg-wc-red/40!")}
            value={value.projectTypeId ?? ""}
            onChange={(e) => set("projectTypeId", e.target.value ? Number(e.target.value) : null)}
            disabled={disabled || !value.departmentId}
          >
            <option value="">Select type of study</option>
            {types.map((t) => (
              <option key={t.project_type_id} value={t.project_type_id}>
                {t.type_name}
              </option>
            ))}
          </select>
        </Field>
        {mode === "awp" && dept ? (
          <p className="text-[12.5px] text-wc-ink2 md:col-span-2">
            <b className="text-wc-ink">Section: {dept.section_name || dept.dept_short}</b> · Routed on submission to the I/C of this department via PCC
          </p>
        ) : null}
      </div>

      <Field label="Project title" req>
        <input className={cx(wcInput, miss("Project title") && "border-wc-red-ink! bg-wc-red/40!")} value={value.title} onChange={(e) => set("title", e.target.value)} maxLength={300} />
      </Field>
      <Field label="Background / reasons for sponsoring / challenges" req>
        <textarea
          className={cx(wcTextarea, miss("Background") && "border-wc-red-ink! bg-wc-red/40!")}
          value={value.backgroundReasons}
          onChange={(e) => set("backgroundReasons", e.target.value)}
          placeholder={
            mode === "awp"
              ? "Three leaks in the last 18 months on 8\" and 10\" trunk lines from GGS-IV to CTF; rising water cut and CO₂ content; inhibitor dosing performance not established."
              : "Four tubing failures in 3 months in gas-lift wells; pitting near injection depth; production loss of about [xx] m³/d."
          }
        />
      </Field>
      {mode === "unscheduled" ? (
        <Field label="Why it cannot wait for the next AWP" req>
          <textarea
            className={cx(wcTextarea, miss("Why it cannot wait") && "border-wc-red-ink! bg-wc-red/40!")}
            value={value.urgencyJustification}
            onChange={(e) => set("urgencyJustification", e.target.value)}
            placeholder="Failures are recurring and affect production now; corrective action is needed before the next workover campaign."
          />
        </Field>
      ) : null}
      <Field label="Scope of work and expected deliverables" req>
        <textarea
          className={cx(wcTextarea, miss("Scope of work") && "border-wc-red-ink! bg-wc-red/40!")}
          value={value.scopeOfWork}
          onChange={(e) => set("scopeOfWork", e.target.value)}
          placeholder={
            mode === "awp"
              ? "Corrosivity assessment of 6 trunk lines, inhibitor efficiency review, remaining life estimate; deliverable — report with line-wise risk ranking and mitigation plan."
              : "Failure analysis of 2 tubing samples, water and gas analysis, root cause and immediate mitigation."
          }
        />
      </Field>
      <Field label="Envisaged benefit" req>
        <textarea
          className={cx(wcTextarea, "min-h-[64px]", miss("Envisaged benefit") && "border-wc-red-ink! bg-wc-red/40!")}
          value={value.envisagedBenefit}
          onChange={(e) => set("envisagedBenefit", e.target.value)}
          placeholder={mode === "awp" ? "Fewer leaks and unplanned shutdowns; optimised inhibitor consumption." : ""}
        />
      </Field>

      <div className="rounded-[14px] border border-wc-line bg-wc-panel p-4">
        <p className="mb-3 text-[12.5px] font-semibold text-wc-ink2">
          {mode === "awp" ? (
            <>
              Project coordinator (work centre) <span className="text-wc-red-ink">*</span>
            </>
          ) : (
            "Project coordinator"
          )}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label={mode === "awp" ? "Name" : "Coordinator name"}>
            <input className={cx(wcInput, miss("Project coordinator name") && "border-wc-red-ink! bg-wc-red/40!")} value={value.coordinator.name} onChange={(e) => setCo("name", e.target.value)} />
          </Field>
          <Field label="Designation">
            <input className={cx(wcInput, miss("Project coordinator designation") && "border-wc-red-ink! bg-wc-red/40!")} value={value.coordinator.designation} onChange={(e) => setCo("designation", e.target.value)} />
          </Field>
          <Field label="CPF no.">
            <input className={cx(wcInput, miss("Project coordinator CPF") && "border-wc-red-ink! bg-wc-red/40!")} inputMode="numeric" value={value.coordinator.cpfNo} onChange={(e) => setCo("cpfNo", e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="Mobile no.">
            <input className={cx(wcInput, miss("Project coordinator mobile") && "border-wc-red-ink! bg-wc-red/40!")} inputMode="tel" value={value.coordinator.mobileNo} onChange={(e) => setCo("mobileNo", e.target.value)} />
          </Field>
        </div>
      </div>

      <div className="rounded-[14px] border border-wc-line">
        {mode === "awp" ? (
          <button type="button" onClick={() => setMoreOpen((v) => !v)} className="flex w-full items-center justify-between px-4 py-3 text-left text-[13px] font-semibold text-wc-ink" aria-expanded={moreOpen}>
            Additional details for the portal (BRD standard form)
            <ChevronDown className={cx("size-4 text-wc-gold transition", moreOpen && "rotate-180")} />
          </button>
        ) : null}
        {moreOpen ? (
          <div className={cx("grid gap-3 p-4 sm:grid-cols-2", mode === "awp" && "border-t border-wc-line-soft")}>
            <Field label="Installation">
              <input
                className={wcInput}
                list="wc-installations"
                value={value.installationText}
                onChange={(e) => {
                  const match = masters?.installations.find((i) => i.installation_name === e.target.value);
                  onChange({ ...value, installationText: e.target.value, installationId: match?.installation_id ?? null });
                }}
                placeholder="e.g. GGS-IV, CTF Mehsana"
              />
              <datalist id="wc-installations">
                {masters?.installations.map((i) => <option key={i.installation_id} value={i.installation_name} />)}
              </datalist>
            </Field>
            <Field label="Equipment details">
              <input className={wcInput} value={value.equipmentDetails} onChange={(e) => set("equipmentDetails", e.target.value)} placeholder="e.g. 8&quot; and 10&quot; trunk lines, CS API 5L X52" />
            </Field>
            {mode === "awp" ? (
              <Field label="L-2 / L-3 officers (CPF)" hint="Separate CPF numbers with commas" className="sm:col-span-2">
                <input className={wcInput} value={value.officerCpfs} onChange={(e) => set("officerCpfs", e.target.value)} placeholder="e.g. 100015, 100016" />
              </Field>
            ) : (
              <>
                <Field label="Required by">
                  <input type="date" className={wcInput} value={value.requiredByDate} onChange={(e) => set("requiredByDate", e.target.value)} />
                </Field>
                <Field label="Samples to be sent">
                  <div className="flex gap-2">
                    <select
                      className={cx(wcInput, "max-w-[140px]")}
                      value={value.samplesToSend === null ? "" : value.samplesToSend ? "yes" : "no"}
                      onChange={(e) => set("samplesToSend", e.target.value === "" ? null : e.target.value === "yes")}
                    >
                      <option value="">Select</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                    {value.samplesToSend ? (
                      <input className={wcInput} value={value.sampleDescription} onChange={(e) => set("sampleDescription", e.target.value)} placeholder="e.g. 2 tubing pieces" />
                    ) : null}
                  </div>
                </Field>
              </>
            )}
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-[12.5px] font-semibold text-wc-ink2">
                Attachments{" "}
                <span className="font-normal text-wc-ink3">
                  {mode === "awp" ? "PDF, XLSX, DOCX, images · up to 50 MB each · virus-scanned on upload" : "Photos, failure history, well data · or upload a filled single-project slide from the AWP template"}
                </span>
              </span>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!disabled) onFiles(e.dataTransfer.files);
                }}
                className="flex flex-wrap items-center gap-2 rounded-[12px] border border-dashed border-[#e6cf8e] bg-white px-3 py-3"
              >
                {value.attachments.map((a) => (
                  <span key={a.document_id} className="inline-flex items-center gap-1.5 rounded-full bg-wc-tan px-2.5 py-1 text-[12px] text-wc-tan-ink">
                    <FileText className="size-3.5" />
                    <a href={`${WC_API}/files/${a.document_id}`} className="text-wc-tan-ink no-underline hover:underline">
                      {a.file_name}
                    </a>
                    <span className="text-wc-ink3">{fmtSize(a.size_bytes)}</span>
                    {!disabled ? (
                      <button type="button" onClick={() => set("attachments", value.attachments.filter((x) => x.document_id !== a.document_id))} aria-label={`Remove ${a.file_name}`}>
                        <X className="size-3.5" />
                      </button>
                    ) : null}
                  </span>
                ))}
                <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-wc-gold hover:underline" disabled={uploading}>
                  <Paperclip className="size-3.5" />
                  {uploading ? "Uploading & scanning…" : "Drop files or browse"}
                </button>
                <input ref={fileRef} type="file" multiple hidden accept=".pdf,.xlsx,.docx,.pptx,.png,.jpg,.jpeg,.zip" onChange={(e) => onFiles(e.target.files)} />
                {attachSlot}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </fieldset>
  );
}

export function SimilarProjects({ title, typeId }: { title: string; typeId: number | null }) {
  const [q, setQ] = useState(title);
  useEffect(() => {
    const t = window.setTimeout(() => setQ(title), 500);
    return () => window.clearTimeout(t);
  }, [title]);
  const res = useQuery({
    queryKey: ["wc-similar", q, typeId],
    queryFn: () =>
      api<{ items: { project_id: number; accession_no: string; title: string; completed_on: string; match: number; proposal_id: number | null }[] }>(
        `${WC_API}/similar?q=${encodeURIComponent(q)}&typeId=${typeId || ""}`,
      ),
    enabled: q.trim().length > 3,
  });
  const items = res.data?.items || [];
  return (
    <div className="rounded-[14px] border border-[#cfe5c2] bg-wc-green/50 px-4 py-3">
      <p className="text-[12.5px] font-semibold text-wc-green-ink">Similar past IPEOT projects for your work centre</p>
      {items.length ? (
        <ul className="mt-1.5 space-y-1 text-[12.5px] text-wc-ink">
          {items.map((i) => (
            <li key={i.project_id}>
              <span className="font-mono text-wc-gold">{i.accession_no}</span> — {i.title} ({new Date(i.completed_on).getFullYear()}) · <b>{i.match}% match</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[12.5px] text-wc-ink3">{q.trim().length > 3 ? "No close match among completed projects." : "Type a project title to check for earlier IPEOT studies."}</p>
      )}
    </div>
  );
}

export function SlidePreview({ value, masters, header, onClose, downloadHref }: { value: DraftBody; masters?: Masters; header: string; onClose: () => void; downloadHref?: string }) {
  const dept = masters?.departments.find((d) => d.department_id === value.departmentId);
  const type = masters?.projectTypes.find((t) => t.project_type_id === value.projectTypeId);
  const co = value.coordinator;
  const box = (label: string, text: string) => (
    <div className="rounded-md border border-[#e9d9ad] bg-white p-2.5">
      <p className="text-[10px] font-bold tracking-wide text-[#8b5310] uppercase">{label}</p>
      <p className="mt-0.5 line-clamp-4 text-[11.5px] leading-snug whitespace-pre-line text-wc-ink">{text || "—"}</p>
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button type="button" className="absolute inset-0 bg-[#3a2a05]/40" onClick={onClose} aria-label="Close preview" />
      <div className="pop relative w-full max-w-[860px] rounded-[18px] bg-wc-panel p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[14px] font-semibold text-wc-ink">Preview as template slide</p>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg hover:bg-wc-yellow-soft" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="aspect-video w-full overflow-hidden rounded-[10px] border border-[#e9d9ad] bg-gradient-to-b from-[#fff8e6] to-white p-4">
          <div className="flex items-center justify-between border-b-2 border-[#c98a1e] pb-1.5">
            <p className="text-[15px] font-bold text-[#8b5310]">{header}</p>
            <p className="text-[10px] text-wc-ink3">
              {dept?.dept_short || "Dept"} · {type?.type_name || "Type of study"}
            </p>
          </div>
          <div className="mt-2.5 grid h-[calc(100%-36px)] grid-cols-2 grid-rows-[auto_1fr_1fr] gap-2">
            <div className="col-span-2">{box("Project title", value.title)}</div>
            {box("Background / reasons for sponsoring / challenges", value.backgroundReasons)}
            {box("Scope of work and expected deliverables", [value.scopeOfWork, value.expectedDeliverables].filter(Boolean).join("\n"))}
            {box("Envisaged benefit", value.envisagedBenefit)}
            {box("Project coordinator (work centre)", [co.name, co.designation, co.cpfNo && `CPF ${co.cpfNo}`, co.mobileNo].filter(Boolean).join(" · "))}
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          {downloadHref ? (
            <a href={downloadHref} className="inline-flex h-10 items-center rounded-[11px] border border-[#ecd9a8] bg-white px-4 text-[13.5px] font-semibold text-wc-ink no-underline hover:bg-wc-yellow-soft">
              Download slide (PPTX)
            </a>
          ) : (
            <span className="self-center text-[12px] text-wc-ink3">Save as draft to download this slide as PPTX.</span>
          )}
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileDown, Plus, Trash2, UploadCloud } from "lucide-react";
import { ApiError, api, errorText, uploadFile } from "../../api";
import { useToast } from "../../lib/toast";
import { cx } from "../../lib/format";
import { Banner, Btn, Card, Field, Loading, PageHead, Pill, SectionLabel, Tabs, WC_API, btnClass, fmtDate, fmtTime, useWcContext, wcInput, type WcCycle } from "./wcui";
import type { WcProposalRow } from "./WcDashboard";
import { ProposalForm, coordinatorFrom, SimilarProjects, SlidePreview, draftFromServer, emptyDraft, toPayload, typeHint, useMasters, type DraftBody } from "./ProposalForm";

type SubmissionData = {
  cycle: WcCycle | null;
  submission: { submission_id: number; status: string; cover_details: { proposedBy?: string; workCentreType?: string; coordinatorName?: string } | null; submitted_at: string | null } | null;
  projects: (WcProposalRow & { validated_at: string | null })[];
  workCentre: { work_centre_name: string; work_centre_type: string } | null;
  coordinator: string;
};

type ImportRow = {
  import_row_id: number;
  slide_no: number;
  parsed_title: string;
  parsed_fields: { slidePart?: number; slideParts?: number } | null;
  fields_found: number;
  parse_status: string;
  department_id: number | null;
  project_type_id: number | null;
  proposal_id: number | null;
};

type ImportData = { rows: ImportRow[]; file: { document_id: number; file_name: string; av_scan_status: string; uploaded_at: string } | null };

const TOTAL_FIELDS = 5;

export function WcAwpSubmission() {
  const toast = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const masters = useMasters();
  const ctx = useWcContext();
  const sub = useQuery({ queryKey: ["wc-submission"], queryFn: () => api<SubmissionData>(`${WC_API}/submission`) });
  const imp = useQuery({ queryKey: ["wc-import"], queryFn: () => api<ImportData>(`${WC_API}/submission/import`) });

  const [mode, setMode] = useState<"screen" | "upload">("screen");
  const [selected, setSelected] = useState<number | "new" | null>(params.get("edit") ? Number(params.get("edit")) : null);
  const [form, setForm] = useState<DraftBody>(emptyDraft());
  const [dirty, setDirty] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [endorsed, setEndorsed] = useState(false);
  const [preview, setPreview] = useState(false);
  const [dlOpen, setDlOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const savingRef = useRef(false);
  const createdRef = useRef<number | null>(null);

  const d = sub.data;
  const cycle = d?.cycle;
  const open = Boolean(cycle?.is_open);
  const projects = d?.projects || [];
  const editable = projects.filter((p) => p.status === "DRAFT" || p.status === "RETURNED");
  const ready = editable.filter((p) => p.validated_at && (open || p.status === "RETURNED"));
  const current = typeof selected === "number" ? projects.find((p) => p.proposal_id === selected) : undefined;
  const currentLocked = Boolean(current && !["DRAFT", "RETURNED"].includes(current.status));
  const currentReturned = current?.status === "RETURNED";
  const canEdit = (open && !currentLocked) || currentReturned;
  const canSubmit = open || editable.some((p) => p.status === "RETURNED");
  const formNo = selected === "new" ? projects.length + 1 : current ? projects.indexOf(current) + 1 : null;

  useEffect(() => {
    if (selected === null && d && editable.length) setSelected(editable[0].proposal_id);
  }, [d, selected, editable]);

  useEffect(() => {
    let alive = true;
    if (typeof selected === "number" && createdRef.current === selected) {
      createdRef.current = null;
      return;
    }
    setMissing([]);
    if (selected === "new") {
      setForm(emptyDraft(coordinatorFrom(ctx.data?.user)));
      setDirty(false);
      setSavedAt(null);
    } else if (typeof selected === "number") {
      api<Record<string, unknown>>(`${WC_API}/drafts/${selected}`)
        .then((r) => {
          if (!alive) return;
          setForm(draftFromServer(r));
          setDirty(false);
          setSavedAt(null);
        })
        .catch((err) => toast.push("Could not open the project", errorText(err), "critical"));
    }
    return () => {
      alive = false;
    };
  }, [selected, toast]);

  const refresh = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["wc-submission"] });
    qc.invalidateQueries({ queryKey: ["wc-dashboard"] });
    qc.invalidateQueries({ queryKey: ["wc-import"] });
  }, [qc]);

  const save = useCallback(
    async (validate: boolean, silent = false) => {
      if (savingRef.current) return null;
      savingRef.current = true;
      if (!silent) setBusy(true);
      try {
        let id = typeof selected === "number" ? selected : null;
        if (id) await api(`${WC_API}/submission/projects/${id}`, { method: "PUT", body: JSON.stringify(toPayload(form, { validate })) });
        else {
          const r = await api<{ proposalId: number }>(`${WC_API}/submission/projects`, { method: "POST", body: JSON.stringify(toPayload(form, { validate })) });
          id = r.proposalId;
          createdRef.current = id;
          setSelected(id);
        }
        setDirty(false);
        setMissing([]);
        setSavedAt(new Date());
        refresh();
        if (!silent) toast.push(validate ? "Validated & added to submission" : "Saved as draft", undefined, "success");
        return id;
      } catch (err) {
        if (err instanceof ApiError && err.code === "validation" && err.detail) {
          setMissing(err.detail.replace(/^Complete the mandatory fields:\s*/, "").split(/,\s*/));
        }
        if (!silent) toast.push(validate ? "Cannot add to submission yet" : "Could not save", errorText(err), "critical");
        return null;
      } finally {
        savingRef.current = false;
        setBusy(false);
      }
    },
    [selected, form, refresh, toast],
  );

  useEffect(() => {
    if (!dirty || !canEdit) return;
    if (selected === "new" && !form.title.trim()) return;
    const t = window.setTimeout(() => save(false, true), 2500);
    return () => window.clearTimeout(t);
  }, [dirty, form, canEdit, selected, save]);

  function change(next: DraftBody) {
    setForm(next);
    setDirty(true);
  }

  async function remove(id: number) {
    if (!window.confirm("Remove this draft from the submission?")) return;
    try {
      await api(`${WC_API}/submission/projects/${id}`, { method: "DELETE" });
      if (selected === id) setSelected(null);
      refresh();
      toast.push("Draft removed", undefined, "success");
    } catch (err) {
      toast.push("Could not remove", errorText(err), "critical");
    }
  }

  async function setCover(workCentreType: string) {
    try {
      await api(`${WC_API}/submission/cover`, { method: "PUT", body: JSON.stringify({ workCentreType }) });
      refresh();
    } catch (err) {
      toast.push("Could not update cover", errorText(err), "critical");
    }
  }

  async function submitAll() {
    if (dirty && typeof selected === "number") await save(false, true);
    setBusy(true);
    try {
      const r = await api<{ submitted: number; proposalNos: string[] }>(`${WC_API}/submission/submit`, { method: "POST", body: JSON.stringify({ endorsed }) });
      toast.push(`${r.submitted} project${r.submitted > 1 ? "s" : ""} submitted to IPEOT PCC`, r.proposalNos.join(", "), "success");
      setEndorsed(false);
      setSelected(null);
      refresh();
      qc.invalidateQueries({ queryKey: ["wc-context"] });
    } catch (err) {
      toast.push("Submission failed", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  async function onTemplate(file: File | undefined) {
    if (!file) return;
    if (!/\.pptx$/i.test(file.name)) {
      toast.push("Upload the filled template as a .pptx file", undefined, "warning");
      return;
    }
    setUploading(true);
    try {
      const r = (await uploadFile(`${WC_API}/submission/import`, file)) as unknown as { slidesFound: number };
      toast.push(`${r.slidesFound} project${r.slidesFound === 1 ? "" : "s"} found`, "Tag each project with department and type of study", "success");
      imp.refetch();
    } catch (err) {
      toast.push("Upload failed", errorText(err), "critical");
    } finally {
      setUploading(false);
    }
  }

  async function tagRow(row: ImportRow, patch: Partial<ImportRow>) {
    const next = { ...row, ...patch };
    if (patch.department_id !== undefined) next.project_type_id = null;
    qc.setQueryData<ImportData>(["wc-import"], (old) => (old ? { ...old, rows: old.rows.map((r) => (r.import_row_id === row.import_row_id ? next : r)) } : old));
    try {
      await api(`${WC_API}/submission/import/${row.import_row_id}`, { method: "PUT", body: JSON.stringify({ departmentId: next.department_id, projectTypeId: next.project_type_id }) });
    } catch (err) {
      toast.push("Could not save tag", errorText(err), "critical");
    }
  }

  async function acceptRows(rowId?: number) {
    setBusy(true);
    try {
      const r = await api<{ created: number[] }>(`${WC_API}/submission/import/accept`, { method: "POST", body: JSON.stringify(rowId ? { rowId } : {}) });
      refresh();
      if (rowId && r.created[0]) {
        setMode("screen");
        setSelected(r.created[0]);
      } else toast.push(`${r.created.length} slide${r.created.length === 1 ? "" : "s"} added to the submission`, "Untagged slides were skipped", "success");
    } catch (err) {
      toast.push("Could not add slides", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  if (!d) return <Loading label={sub.isError ? errorText(sub.error) : "Loading submission…"} />;

  const cover = d.submission?.cover_details || {};
  const closedEarly = cycle && cycle.status === "CLOSED" && new Date(cycle.submission_close_at).getTime() > Date.now();
  const statusPill = (p: (typeof projects)[number]) => {
    if (selected === p.proposal_id && dirty) return <Pill tone="gold">Editing</Pill>;
    if (p.status === "RETURNED") return <Pill tone="act">Returned</Pill>;
    if (!["DRAFT", "RETURNED"].includes(p.status)) return <Pill tone="ok">Submitted</Pill>;
    return p.validated_at ? <Pill tone="green">Added</Pill> : <Pill tone="draft">Draft</Pill>;
  };

  return (
    <>
      <PageHead
        crumbs={[{ label: "Dashboard", to: "/wc" }, { label: "AWP Submission" }]}
        title={`${cycle?.title || "IPEOT AWP"} — Proposal Submission`}
        right={
          cycle ? (
            open ? (
              <Pill tone="gold" className="h-9 px-3.5 text-[12.5px]">
                Window closes {fmtDate(cycle.submission_close_at)}, {fmtTime(cycle.submission_close_at)} · {cycle.days_left} days left
              </Pill>
            ) : (
              <Pill tone="gray" className="h-9 px-3.5 text-[12.5px]">
                Window closed {closedEarly ? "by IPEOT PCC" : `on ${fmtDate(cycle.submission_close_at)}`}
              </Pill>
            )
          ) : null
        }
      />

      {!cycle ? (
        <Banner>No AWP cycle has been shared with this work centre yet.</Banner>
      ) : !open ? (
        <Banner>
          The {cycle.title} submission window is closed{closedEarly ? " — IPEOT PCC closed it before the due date" : ""}. New projects can no longer be added; projects returned by IPEOT can still be revised and resubmitted. For urgent work raise an{" "}
          <Link to="/wc/unscheduled" className="font-semibold text-wc-gold">
            Unscheduled request
          </Link>
          .
        </Banner>
      ) : null}

      <Card title="Cover details · Coordinators' Meet 2027-28" right={<span>As per slide 1 of the AWP template</span>}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Field label="Proposed by — name of the work centre">
            <input className={wcInput} value={cover.proposedBy || d.workCentre?.work_centre_name || ""} readOnly disabled />
          </Field>
          <Field label="Work centre type">
            <select className={wcInput} value={cover.workCentreType || "Asset"} onChange={(e) => setCover(e.target.value)} disabled={!open}>
              <option>Asset</option>
              <option>Plant</option>
              <option>Services</option>
            </select>
          </Field>
          <Field label="Coordinator">
            <input className={wcInput} value={d.coordinator} readOnly disabled />
          </Field>
          <Field label="Total no. of projects proposed" hint="counted automatically">
            <input className={cx(wcInput, "font-semibold")} value={projects.length} readOnly disabled />
          </Field>
        </div>
      </Card>

      <Tabs
        value={mode}
        onChange={setMode}
        items={[
          { id: "screen", label: "Fill on screen · one form per project" },
          { id: "upload", label: "Download sample format & upload", count: imp.data?.rows.length || undefined },
        ]}
      />

      {mode === "screen" ? (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <aside className="flex flex-col gap-2.5">
            <SectionLabel>Projects in this submission</SectionLabel>
            {projects.map((p, i) => (
              <div
                key={p.proposal_id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSelected(p.proposal_id);
                  setParams({}, { replace: true });
                }}
                onKeyDown={(e) => e.key === "Enter" && setSelected(p.proposal_id)}
                className={cx(
                  "group relative cursor-pointer rounded-[14px] border p-3.5 text-left transition",
                  selected === p.proposal_id ? "border-[#f3cf62] bg-wc-yellow-soft shadow-wc" : "border-wc-line bg-white hover:border-[#f3cf62]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-wc-ink2">
                    Project No. {i + 1}
                    {p.proposal_no ? <span className="ml-1 font-mono text-[11px] text-wc-gold">· {p.proposal_no.split("/").pop()}</span> : null}
                  </span>
                  {statusPill(p)}
                </div>
                <p className="mt-1 line-clamp-2 text-[13.5px] font-semibold text-wc-ink">{p.title && p.title !== "Untitled project" ? p.title : "Untitled project"}</p>
                <p className="mt-0.5 text-[12px] text-wc-ink3">
                  {p.dept_short || "Dept —"} · {p.type_name || "type —"}
                </p>
                {open && p.status === "DRAFT" ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      remove(p.proposal_id);
                    }}
                    className="absolute right-2 bottom-2 hidden rounded-md p-1 text-wc-ink3 group-hover:block hover:bg-wc-red hover:text-wc-red-ink"
                    aria-label="Remove draft"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                ) : null}
              </div>
            ))}
            {selected === "new" ? (
              <div className="rounded-[14px] border border-[#f3cf62] bg-wc-yellow-soft p-3.5 shadow-wc">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-wc-ink2">Project No. {projects.length + 1}</span>
                  <Pill tone="gold">Editing</Pill>
                </div>
                <p className="mt-1 text-[13.5px] font-semibold text-wc-ink">{form.title || "New project"}</p>
              </div>
            ) : null}
            <button
              type="button"
              disabled={!open || selected === "new"}
              onClick={() => setSelected("new")}
              className="flex h-11 items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-[#e6cf8e] text-[13.5px] font-semibold text-wc-gold hover:bg-wc-yellow-soft disabled:opacity-50"
            >
              <Plus className="size-4" /> Add project
            </button>
          </aside>

          <Card
            title={formNo ? `Project No. ${formNo}${current?.proposal_no ? ` · ${current.proposal_no}` : ""}` : "Project"}
            right={
              <span>
                Fields marked <b className="text-wc-red-ink">*</b> are mandatory · {savedAt ? `autosaved ${fmtTime(savedAt)}` : "autosaved"}
              </span>
            }
          >
            {selected === null ? (
              <div className="py-10 text-center text-[13.5px] text-wc-ink3">{open ? "Choose “+ Add project” to start the first project of this submission." : "No projects in this submission."}</div>
            ) : (
              <div className="flex flex-col gap-4">
                {currentLocked ? (
                  <Banner tone="green">
                    Submitted to IPEOT PCC as {current?.proposal_no}.{" "}
                    <Link to={`/wc/proposals/${current?.proposal_id}`} className="font-semibold">
                      Open project details →
                    </Link>
                  </Banner>
                ) : null}
                {currentReturned ? (
                  <Banner tone="yellow">IPEOT returned this project for changes. Revise it, choose “Validate & add to submission”, then submit again — the same project number is kept.</Banner>
                ) : null}
                {missing.length ? <Banner tone="red">Complete the mandatory fields: {missing.join(", ")}</Banner> : null}
                <ProposalForm mode="awp" masters={masters.data} value={form} onChange={change} disabled={!canEdit} missing={missing} />
                <SimilarProjects title={form.title} typeId={form.projectTypeId} />
                {!currentLocked ? (
                  <div className="flex flex-wrap justify-end gap-2.5 border-t border-wc-line-soft pt-4">
                    <Btn onClick={() => save(false)} disabled={!canEdit || busy}>
                      Save as draft
                    </Btn>
                    <Btn onClick={() => setPreview(true)}>Preview as template slide</Btn>
                    <Btn variant="primary" onClick={() => save(true)} disabled={!canEdit || busy}>
                      <CheckCircle2 className="size-4" /> Validate & add to submission
                    </Btn>
                  </div>
                ) : null}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <SectionLabel>Step 1</SectionLabel>
              <p className="mt-1 text-[15px] font-semibold text-wc-ink">Download the sample format</p>
              <p className="mt-1 text-[13px] text-wc-ink2">{cycle?.title || "IPEOT AWP"} template: cover slide, one slide per project (title, background, scope & deliverables, envisaged benefit, project coordinator). For more than one project, duplicate the project slide; each project is loaded as a separate proposal.</p>
              <a href={`${WC_API}/template?kind=awp`} className={cx(btnClass("outline"), "mt-3")}>
                <Download className="size-4 text-wc-gold" /> 05.Template_{cycle?.fy_label || "2027-28"}.pptx · download
              </a>
            </Card>
            <Card>
              <SectionLabel>Step 2</SectionLabel>
              <p className="mt-1 text-[15px] font-semibold text-wc-ink">Upload the filled template</p>
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (open) onTemplate(e.dataTransfer.files[0]);
                }}
                className={cx(
                  "mt-3 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] border-2 border-dashed border-[#e6cf8e] bg-wc-panel px-4 py-5 text-center hover:bg-wc-yellow-soft",
                  !open && "pointer-events-none opacity-50",
                )}
              >
                <UploadCloud className="size-6 text-wc-gold" />
                <span className="text-[13.5px] font-semibold text-wc-ink">{uploading ? "Uploading & scanning…" : "Drop PPTX here or browse"}</span>
                <span className="text-[12px] text-wc-ink3">One file per work centre · max 50 MB</span>
                <input type="file" accept=".pptx" hidden onChange={(e) => {
                    onTemplate(e.target.files?.[0]);
                    e.target.value = "";
                  }} disabled={!open} />
              </label>
              {imp.data?.file ? (
                <p className="mt-2.5 text-[12.5px] font-medium text-wc-green-ink">
                  ✓ {imp.data.file.file_name} uploaded · scanned · {imp.data.rows.length} project{imp.data.rows.length === 1 ? "" : "s"} found
                </p>
              ) : null}
            </Card>
          </div>
          <Card
            title={
              <span>
                <SectionLabel>Step 3</SectionLabel>
                <span className="mt-0.5 block">Tag each project and submit</span>
              </span>
            }
            right={
              imp.data?.rows.some((r) => !r.proposal_id) ? (
                <Btn variant="primary" onClick={() => acceptRows()} disabled={!open || busy}>
                  Add tagged slides to submission
                </Btn>
              ) : null
            }
            bodyClass="p-0"
          >
            <p className="px-5 pt-4 text-[13px] text-wc-ink2">The portal reads each slide into the standard form. Choose the IPEOT department and type of study for each project — the template does not carry these.</p>
            <div className="overflow-x-auto p-5">
              <table className="w-full min-w-[860px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-wc-line-soft text-[11.5px] tracking-wide text-wc-ink3 uppercase">
                    <th className="py-2 pr-3 font-semibold">Slide</th>
                    <th className="py-2 pr-3 font-semibold">Project title (read from file)</th>
                    <th className="py-2 pr-3 font-semibold">Fields found</th>
                    <th className="py-2 pr-3 font-semibold">IPEOT department *</th>
                    <th className="py-2 pr-3 font-semibold">Type of study *</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {(imp.data?.rows || []).map((r) => (
                    <tr key={r.import_row_id} className="border-b border-wc-line-soft last:border-0">
                      <td className="py-2.5 pr-3 font-semibold text-wc-ink2">
                        {r.slide_no}
                        {(r.parsed_fields?.slideParts ?? 1) > 1 ? <span className="block text-[11px] font-medium whitespace-nowrap text-wc-ink3">project {r.parsed_fields?.slidePart} of {r.parsed_fields?.slideParts}</span> : null}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-wc-ink">{r.parsed_title}</td>
                      <td className="py-2.5 pr-3">
                        <Pill tone={r.fields_found >= TOTAL_FIELDS ? "green" : "peach"}>
                          {r.fields_found} / {TOTAL_FIELDS}
                        </Pill>
                      </td>
                      <td className="py-2.5 pr-3">
                        <select className={cx(wcInput, "h-9! min-w-[200px]")} value={r.department_id ?? ""} onChange={(e) => tagRow(r, { department_id: e.target.value ? Number(e.target.value) : null })} disabled={!open || Boolean(r.proposal_id)}>
                          <option value="">Select</option>
                          {masters.data?.departments.map((dd) => (
                            <option key={dd.department_id} value={dd.department_id}>
                              {dd.department_name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pr-3">
                        <select
                          className={cx(wcInput, "h-9! min-w-[200px]")}
                          value={r.project_type_id ?? ""}
                          onChange={(e) => tagRow(r, { project_type_id: e.target.value ? Number(e.target.value) : null })}
                          disabled={!open || !r.department_id || Boolean(r.proposal_id)}
                          title={typeHint(masters.data, r.department_id)}
                        >
                          <option value="">Select</option>
                          {masters.data?.projectTypes
                            .filter((t) => t.department_id === r.department_id)
                            .map((t) => (
                              <option key={t.project_type_id} value={t.project_type_id}>
                                {t.type_name}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="py-2.5 text-right">
                        {r.proposal_id ? (
                          <button
                            type="button"
                            className="font-semibold whitespace-nowrap text-wc-gold hover:underline"
                            onClick={() => {
                              setMode("screen");
                              setSelected(r.proposal_id);
                            }}
                          >
                            Added · Edit on screen
                          </button>
                        ) : (
                          <button type="button" className="font-semibold whitespace-nowrap text-wc-gold hover:underline disabled:opacity-50" onClick={() => acceptRows(r.import_row_id)} disabled={!open || busy}>
                            Edit on screen
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!imp.data?.rows.length ? <p className="py-6 text-center text-[13px] text-wc-ink3">Upload the filled template to list its project slides here.</p> : null}
            </div>
          </Card>
        </div>
      )}

      <div className="no-print sticky bottom-3 z-20 flex flex-wrap items-center gap-3 rounded-[16px] border border-[#f1d98f] bg-white/95 px-5 py-3.5 shadow-[0_12px_30px_-14px_rgb(150_100_20/0.55)] backdrop-blur">
        <label className="flex min-w-[280px] flex-1 items-start gap-2.5 text-[13px] text-wc-ink">
          <input type="checkbox" className="mt-0.5 size-4 accent-[#a8661a]" checked={endorsed} onChange={(e) => setEndorsed(e.target.checked)} disabled={!canSubmit} />
          I confirm these proposals are endorsed by the concerned L-2 / L-1 of the work centre and that the information is correct.
        </label>
        <div className="relative">
          <Btn onClick={() => setDlOpen((v) => !v)} disabled={!projects.length}>
            <FileDown className="size-4 text-wc-gold" /> Download submission (PPTX / PDF)
          </Btn>
          {dlOpen ? (
            <div className="pop absolute right-0 bottom-12 z-30 w-[220px] rounded-[12px] border border-wc-line bg-white p-1.5 shadow-wc" onMouseLeave={() => setDlOpen(false)}>
              <a href={`${WC_API}/submission/export.pptx`} className="block rounded-lg px-3 py-2 text-[13px] text-wc-ink no-underline hover:bg-wc-yellow-soft" onClick={() => setDlOpen(false)}>
                PowerPoint (PPTX)
              </a>
              <a href={`${WC_API}/submission/export.pdf`} className="block rounded-lg px-3 py-2 text-[13px] text-wc-ink no-underline hover:bg-wc-yellow-soft" onClick={() => setDlOpen(false)}>
                PDF document
              </a>
            </div>
          ) : null}
        </div>
        <Btn variant="primary" onClick={submitAll} disabled={!endorsed || !ready.length || busy}>
          Submit {ready.length} project{ready.length === 1 ? "" : "s"} to IPEOT PCC
        </Btn>
      </div>

      {preview ? (
        <SlidePreview
          value={form}
          masters={masters.data}
          header={`Project No. ${formNo || ""}${current?.proposal_no ? ` · ${current.proposal_no}` : ""}`}
          onClose={() => setPreview(false)}
          downloadHref={typeof selected === "number" ? `${WC_API}/proposals/${selected}/slide.pptx` : undefined}
        />
      ) : null}
    </>
  );
}

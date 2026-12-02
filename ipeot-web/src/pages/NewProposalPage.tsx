import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import {
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Paperclip,
} from "lucide-react";
import { api, errorText } from "../api";
import { useSession } from "../auth";
import { useToast } from "../lib/toast";
import { Banner as ErrorBanner, btn, btnGhost, field } from "../ui";
import { StudyGuidelines } from "./Guidelines";
import { Banner, Button, Card, CategoryBadge, EmptyState, IdChip, PageHeader, ProgressBar, StatusBadge } from "../components/ui/primitives";
import { Modal } from "../components/ui/Overlay";
import { Stepper } from "../components/ui/Stepper";

type FieldDef = {
  key: string;
  label: string;
  type: string;
  options?: string[];
  repeat?: boolean;
  perItem?: boolean;
  hint?: string;
  maxLength?: number;
};

type ModificationDef = { code: string; name: string; sampleReport: string; fields: FieldDef[] };

type FormSchema = {
  kind: string;
  categories?: string[];
  platform?: FieldDef;
  fields?: FieldDef[];
  modifications?: ModificationDef[];
  sampleReport?: string;
};

type Study = {
  code: string;
  name: string;
  sampleReport: string | null;
  inputs: string[];
  specimens: string[];
  equipment: string[];
  tests: string[];
  software: { name: string; use: string }[];
  formSchema: FormSchema | null;
  workCentreName: string | null;
};

type Department = { code: string; name: string; studies: Study[] };
type ModDraft = { code: string; count: number; shared: Record<string, string>; items: Record<string, string>[] };

type AwpWindow = {
  cycle: {
    id: number;
    year: number;
    title: string;
    status: string;
    windowOpen: string | null;
    windowClose: string | null;
    accepting: boolean;
    daysRemaining: number;
    filed: number;
  } | null;
  canFileScheduled: boolean;
  message: string;
};

const categoryHelp: Record<string, string> = {
  scheduled: "Filed into the open Annual Work Programme. Needs priority and preferred quarter. Routed through I/C → HOD → HOI/TAC/Director after PCC consolidation.",
  unscheduled: "Raised during the year outside the AWP window. Goes L-3 → coordinator → PCC → department. Authorised with HOI/TAC/Director.",
  short_term: "Limited-scope job of a few days. Goes L-3 → coordinator → PCC → department and closes with HOD (HOI exempt).",
};

const steps = [{ label: "Category" }, { label: "Study" }, { label: "Details" }, { label: "Review" }];

function readFiles(list: FileList | null, setAttachments: (files: { name: string; mime: string; dataBase64: string }[]) => void) {
  const files = [...(list || [])].slice(0, 5);
  Promise.all(
    files.map(
      (file) =>
        new Promise<{ name: string; mime: string; dataBase64: string }>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve({
              name: file.name,
              mime: file.type || "application/octet-stream",
              dataBase64: String(reader.result).split(",")[1] || "",
            });
          reader.onerror = () => reject(reader.error);
        }),
    ),
  )
    .then(setAttachments)
    .catch(() => setAttachments([]));
}

function formatWindow(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
}

export function NewProposalPage() {
  const navigate = useNavigate();
  const session = useSession();
  const toast = useToast();
  const catalogue = useQuery({
    queryKey: ["catalogue"],
    queryFn: () => api<{ data: Department[] }>("/api/crud/v1/catalogue"),
  });
  const awp = useQuery({
    queryKey: ["awp-window"],
    queryFn: () => api<{ data: AwpWindow }>("/api/crud/v1/awp-window"),
  });

  const [step, setStep] = useState(0);
  const [tab, setTab] = useState<"proposal" | "guidelines">("proposal");
  const [departmentCode, setDepartmentCode] = useState("");
  const [typeCode, setTypeCode] = useState("");
  const [title, setTitle] = useState("");
  const [asset, setAsset] = useState("");
  const [category, setCategory] = useState<"scheduled" | "unscheduled" | "short_term">("scheduled");
  const [priority, setPriority] = useState("3");
  const [preferredQuarter, setPreferredQuarter] = useState("Q1");
  const [problemStatement, setProblemStatement] = useState("");
  const [scopeOfWork, setScopeOfWork] = useState("");
  const [expectedDeliverables, setExpectedDeliverables] = useState("");
  const [equipmentDetails, setEquipmentDetails] = useState("");
  const [l3Cpf, setL3Cpf] = useState(session.data?.user?.cpf || "");
  const [l2Cpf, setL2Cpf] = useState("");
  const [coordinatorCpf, setCoordinatorCpf] = useState("");
  const [attachments, setAttachments] = useState<{ name: string; mime: string; dataBase64: string }[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [specimens, setSpecimens] = useState<Record<string, string>>({});
  const [platform, setPlatform] = useState("");
  const [lifeFields, setLifeFields] = useState<Record<string, string>>({});
  const [mods, setMods] = useState<ModDraft[]>([]);
  const [message, setMessage] = useState("");
  const [ack, setAck] = useState<{ id: number; proposalNumber: string } | null>(null);

  useEffect(() => {
    if (session.data?.user?.cpf && !l3Cpf) setL3Cpf(session.data.user.cpf);
  }, [session.data?.user?.cpf, l3Cpf]);

  useEffect(() => {
    if (category === "scheduled" && awp.data?.data && !awp.data.data.canFileScheduled) {
      setCategory("unscheduled");
    }
  }, [awp.data, category]);

  const department = catalogue.data?.data.find((item) => item.code === departmentCode);
  const study = department?.studies.find((item) => item.code === typeCode);
  const groups = useMemo(() => groupStudies(department?.studies || []), [department]);
  const windowData = awp.data?.data;

  const clientErrors = useMemo(() => {
    const errors: string[] = [];
    if (!title.trim()) errors.push("Title is required");
    if (!asset.trim()) errors.push("Work centre / installation is required");
    if (problemStatement.trim().length < 20) errors.push("Problem statement needs at least 20 characters");
    if (scopeOfWork.trim().length < 20) errors.push("Scope of work needs at least 20 characters");
    if (expectedDeliverables.trim().length < 10) errors.push("Expected deliverables need at least 10 characters");
    if (!l3Cpf.trim()) errors.push("L-3 CPF is required");
    if (!l2Cpf.trim()) errors.push("L-2 CPF is required");
    if (!coordinatorCpf.trim()) errors.push("Coordinator CPF is required");
    if (category === "scheduled" && !windowData?.canFileScheduled) errors.push("Scheduled filing needs an open AWP window");
    if (category === "scheduled" && study?.formSchema?.categories && !study.formSchema.categories.includes("scheduled")) {
      errors.push("This study type does not accept scheduled proposals");
    }
    return errors;
  }, [title, asset, problemStatement, scopeOfWork, expectedDeliverables, l3Cpf, l2Cpf, coordinatorCpf, category, windowData, study]);

  const save = useMutation({
    mutationFn: () =>
      api<{ data: { id: number; proposalNumber: string } }>("/api/crud/v1/proposals", {
        method: "POST",
        body: JSON.stringify(
          payload(study, {
            title,
            asset,
            category,
            answers,
            specimens,
            platform,
            lifeFields,
            mods,
            priority,
            preferredQuarter,
            attachments,
            problemStatement,
            scopeOfWork,
            expectedDeliverables,
            equipmentDetails,
            officers: { l3Cpf, l2Cpf, coordinatorCpf },
          }),
        ),
      }),
    onSuccess: (result) => {
      toast.push("Draft saved", result.data.proposalNumber, "success");
      setAck({ id: result.data.id, proposalNumber: result.data.proposalNumber });
    },
    onError: (err) => setMessage(errorText(err)),
  });

  function goNext() {
    setMessage("");
    if (step === 0 && !category) return;
    if (step === 1 && !study) {
      setMessage("Choose a department and study type first.");
      return;
    }
    if (step === 2 && clientErrors.length) {
      setMessage(clientErrors[0]);
      return;
    }
    setStep((value) => Math.min(steps.length - 1, value + 1));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Requisition"
        title="New proposal"
        description="L-3 standard form for scheduled, unscheduled and short-term work. Save a draft, then submit from the proposal page for acknowledgement and routing."
        actions={
          <div className="flex gap-2">
            <Button variant={tab === "proposal" ? "primary" : "secondary"} onClick={() => setTab("proposal")}>
              Proposal
            </Button>
            <Button variant={tab === "guidelines" ? "primary" : "secondary"} onClick={() => setTab("guidelines")}>
              Guidelines
            </Button>
          </div>
        }
      />

      <AwpWindowCard window={windowData} loading={awp.isLoading} />

      {tab === "guidelines" ? <StudyGuidelines category={category} /> : null}

      {tab === "proposal" ? (
        <>
          <Card title="Submission steps" subtitle="Category → study → BRD details → review">
            <Stepper label="Proposal submission" steps={steps} current={step} />
          </Card>

          {catalogue.isError ? <ErrorBanner>{errorText(catalogue.error)}</ErrorBanner> : null}
          {message ? <ErrorBanner>{message}</ErrorBanner> : null}

          {step === 0 ? (
            <Card title="Project category" subtitle="BRD requires every requisition to declare scheduled, unscheduled or short-term">
              <div className="grid gap-3 md:grid-cols-3">
                {(["scheduled", "unscheduled", "short_term"] as const).map((item) => {
                  const disabled = item === "scheduled" && !windowData?.canFileScheduled;
                  const active = category === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      disabled={disabled}
                      onClick={() => setCategory(item)}
                      className={`rounded-card border p-4 text-left transition ${active ? "border-teal bg-teal-soft shadow-card" : "border-line bg-surface hover:border-line-strong"} ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
                    >
                      <CategoryBadge category={item} />
                      <p className="mt-3 text-sm text-ink-2">{categoryHelp[item]}</p>
                      {disabled ? <p className="mt-2 text-xs font-semibold text-amber-ink">AWP window closed</p> : null}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex justify-end">
                <Button variant="primary" onClick={goNext}>
                  Continue
                </Button>
              </div>
            </Card>
          ) : null}

          {step === 1 ? (
            <Card title="IPEOT department and project type" subtitle="Catalogue from the consolidate workbook">
              <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
                {(catalogue.data?.data || []).map((item, index) => (
                  <button
                    key={item.code}
                    type="button"
                    className={item.code === departmentCode ? btn : btnGhost}
                    onClick={() => {
                      setDepartmentCode(item.code);
                      setTypeCode("");
                      setMods([]);
                    }}
                  >
                    {index + 1}. {item.code}
                  </button>
                ))}
              </div>
              {!department ? (
                <EmptyState icon={ClipboardList} title="Select a department">
                  Start with Department I and continue through Structure.
                </EmptyState>
              ) : (
                <section>
                  <h2 className="mb-3 font-display text-lg font-semibold text-ink">{department.name}</h2>
                  {groups.map((group) => (
                    <div key={group.name} className="mb-4">
                      <h3 className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-ink-3 uppercase">{group.name}</h3>
                      <div className="grid gap-2 md:grid-cols-2">
                        {group.studies.map((item) => (
                          <button
                            key={item.code}
                            type="button"
                            className={`rounded-xl border px-3 py-3 text-left text-sm ${item.code === typeCode ? "border-teal bg-teal-soft" : "border-line bg-surface hover:border-line-strong"}`}
                            onClick={() => {
                              setTypeCode(item.code);
                              const nextCategories = (item.formSchema?.categories || ["scheduled", "unscheduled", "short_term"]) as string[];
                              const preferred = nextCategories.includes(category) ? category : nextCategories.find((c) => c !== "scheduled" || windowData?.canFileScheduled) || nextCategories[0];
                              setCategory(preferred as typeof category);
                              setAnswers({});
                              setSpecimens({});
                              setMods([]);
                            }}
                          >
                            <span className="block font-medium text-ink">{item.name}</span>
                            <span className="text-ink-3">{item.sampleReport ? `Sample ${item.sampleReport}` : item.code}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              )}
              <div className="mt-4 flex justify-between gap-2">
                <Button variant="secondary" onClick={() => setStep(0)}>
                  Back
                </Button>
                <Button variant="primary" onClick={goNext} disabled={!study}>
                  Continue
                </Button>
              </div>
            </Card>
          ) : null}

          {step === 2 && study ? (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                goNext();
              }}
            >
              <Card title="Standard requisition fields" subtitle="BRD mandatory content for every L-3 proposal">
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="block text-sm md:col-span-2">
                    Title
                    <input className={`${field} mt-1`} value={title} onChange={(event) => setTitle(event.target.value)} required />
                  </label>
                  <label className="block text-sm">
                    Work centre / installation
                    <input className={`${field} mt-1`} value={asset} onChange={(event) => setAsset(event.target.value)} required placeholder="e.g. Mumbai High · Platform ICP" />
                    {study.workCentreName ? <span className="mt-1 block text-xs text-ink-3">Catalogue work centre: {study.workCentreName}</span> : null}
                  </label>
                  <label className="block text-sm">
                    Category
                    <div className="mt-2">
                      <CategoryBadge category={category} />
                    </div>
                  </label>
                  {category === "scheduled" ? (
                    <>
                      <label className="block text-sm">
                        Priority
                        <select className={`${field} mt-1`} value={priority} onChange={(event) => setPriority(event.target.value)} required>
                          {["1", "2", "3", "4", "5"].map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-sm">
                        Preferred quarter
                        <select className={`${field} mt-1`} value={preferredQuarter} onChange={(event) => setPreferredQuarter(event.target.value)} required>
                          {["Q1", "Q2", "Q3", "Q4"].map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  ) : null}
                  <label className="block text-sm md:col-span-2">
                    Problem statement
                    <textarea className={`${field} mt-1 min-h-24`} value={problemStatement} onChange={(event) => setProblemStatement(event.target.value)} required />
                  </label>
                  <label className="block text-sm md:col-span-2">
                    Scope of work
                    <textarea className={`${field} mt-1 min-h-24`} value={scopeOfWork} onChange={(event) => setScopeOfWork(event.target.value)} required />
                  </label>
                  <label className="block text-sm md:col-span-2">
                    Expected deliverables
                    <textarea className={`${field} mt-1 min-h-20`} value={expectedDeliverables} onChange={(event) => setExpectedDeliverables(event.target.value)} required />
                  </label>
                  <label className="block text-sm md:col-span-2">
                    Equipment details
                    <textarea className={`${field} mt-1 min-h-20`} value={equipmentDetails} onChange={(event) => setEquipmentDetails(event.target.value)} placeholder="Equipment at the installation, materials, or instruments involved" />
                  </label>
                </div>
              </Card>

              <Card title="Officers concerned" subtitle="CPF numbers for L-3, L-2 and the work centre coordinator" index={1}>
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="block text-sm">
                    L-3 CPF
                    <input className={`${field} mt-1`} value={l3Cpf} onChange={(event) => setL3Cpf(event.target.value)} required />
                  </label>
                  <label className="block text-sm">
                    L-2 CPF
                    <input className={`${field} mt-1`} value={l2Cpf} onChange={(event) => setL2Cpf(event.target.value)} required />
                  </label>
                  <label className="block text-sm">
                    Coordinator CPF
                    <input className={`${field} mt-1`} value={coordinatorCpf} onChange={(event) => setCoordinatorCpf(event.target.value)} required />
                  </label>
                </div>
              </Card>

              <Card title="Attachments" subtitle="Up to 5 technical files" index={2}>
                <label className="block text-sm">
                  Upload
                  <input className={`${field} mt-1`} type="file" multiple onChange={(event) => void readFiles(event.target.files, setAttachments)} />
                </label>
                {attachments.length > 0 ? (
                  <ul className="mt-3 space-y-1 text-sm text-ink-2">
                    {attachments.map((file) => (
                      <li key={file.name} className="inline-flex items-center gap-2">
                        <Paperclip className="size-3.5" />
                        {file.name}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Card>

              {study.formSchema?.kind === "structure-sia" ? (
                <SiaFields schema={study.formSchema} platform={platform} setPlatform={setPlatform} mods={mods} setMods={setMods} />
              ) : null}
              {study.formSchema?.kind === "structure-life" ? (
                <LifeFields schema={study.formSchema} platform={platform} setPlatform={setPlatform} fields={lifeFields} setFields={setLifeFields} />
              ) : null}

              {study.inputs.length > 0 ? (
                <Card title="Data required" subtitle="Study-specific inputs from the catalogue" index={3}>
                  <div className="space-y-3">
                    {study.inputs.map((input, index) => (
                      <label key={input} className="block text-sm">
                        {input}
                        <textarea className={`${field} mt-1 min-h-20`} value={answers[String(index)] || ""} onChange={(event) => setAnswers({ ...answers, [String(index)]: event.target.value })} />
                      </label>
                    ))}
                  </div>
                </Card>
              ) : null}

              {study.specimens.length > 0 ? (
                <Card title="Physical specimen" index={4}>
                  <div className="space-y-3">
                    {study.specimens.map((specimen, index) => (
                      <label key={specimen} className="block text-sm">
                        {specimen}
                        <input className={`${field} mt-1`} value={specimens[String(index)] || ""} onChange={(event) => setSpecimens({ ...specimens, [String(index)]: event.target.value })} placeholder="Sample reference, if available" />
                      </label>
                    ))}
                  </div>
                </Card>
              ) : null}

              <Reference study={study} />

              <div className="flex justify-between gap-2">
                <Button type="button" variant="secondary" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button type="submit" variant="primary">
                  Review draft
                </Button>
              </div>
            </form>
          ) : null}

          {step === 3 && study ? (
            <Card title="Review before saving" subtitle="Draft is stored with a unique proposal number; submit from the next screen">
              <dl className="grid gap-3 text-sm md:grid-cols-2">
                <div>
                  <dt className="text-ink-3">Category</dt>
                  <dd className="mt-1">
                    <CategoryBadge category={category} />
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-3">Study</dt>
                  <dd className="mt-1 font-medium text-ink">
                    {department?.code} · {study.name}
                  </dd>
                </div>
                <div className="md:col-span-2">
                  <dt className="text-ink-3">Title</dt>
                  <dd className="mt-1 font-medium text-ink">{title || "—"}</dd>
                </div>
                <div>
                  <dt className="text-ink-3">Installation</dt>
                  <dd className="mt-1 text-ink">{asset || "—"}</dd>
                </div>
                <div>
                  <dt className="text-ink-3">Officers</dt>
                  <dd className="mt-1 text-ink">
                    L3 {l3Cpf || "—"} · L2 {l2Cpf || "—"} · Coord {coordinatorCpf || "—"}
                  </dd>
                </div>
                <div className="md:col-span-2">
                  <dt className="text-ink-3">Problem</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-ink-2">{problemStatement || "—"}</dd>
                </div>
                <div className="md:col-span-2">
                  <dt className="text-ink-3">Scope</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-ink-2">{scopeOfWork || "—"}</dd>
                </div>
                <div className="md:col-span-2">
                  <dt className="text-ink-3">Deliverables</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-ink-2">{expectedDeliverables || "—"}</dd>
                </div>
              </dl>
              {clientErrors.length ? (
                <Banner className="mt-4" tone="warning" title="Complete these before saving">
                  <ul className="list-disc pl-4">
                    {clientErrors.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </Banner>
              ) : (
                <Banner className="mt-4" tone="info" title="Ready to save draft">
                  After save you will receive the proposal number. Submit it to route through the work centre coordinator / PCC path.
                </Banner>
              )}
              <div className="mt-4 flex justify-between gap-2">
                <Button variant="secondary" onClick={() => setStep(2)}>
                  Back
                </Button>
                <Button variant="primary" icon={FilePlus2} disabled={save.isPending || clientErrors.length > 0} onClick={() => { setMessage(""); save.mutate(); }}>
                  {save.isPending ? "Saving…" : "Save draft"}
                </Button>
              </div>
            </Card>
          ) : null}
        </>
      ) : null}

      <Modal
        open={Boolean(ack)}
        onClose={() => {
          if (ack) navigate(`/proposals/${ack.id}`);
        }}
        title="Proposal acknowledged"
        footer={
          <Button variant="primary" onClick={() => ack && navigate(`/proposals/${ack.id}`)}>
            Open proposal
          </Button>
        }
      >
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-green-soft text-green-ink">
            <CheckCircle2 className="size-6" />
          </span>
          <IdChip className="text-sm">{ack?.proposalNumber}</IdChip>
          <p className="text-sm text-ink-2">
            Draft saved. Review the form, then submit to start routing
            {category === "scheduled" ? " into the open AWP window" : " via the coordinator to PCC"}.
          </p>
        </div>
      </Modal>
    </div>
  );
}

function AwpWindowCard({ window, loading }: { window?: AwpWindow; loading?: boolean }) {
  const cycle = window?.cycle;
  if (loading) {
    return (
      <Card title="AWP submission window" subtitle="Loading…">
        <div className="h-16 rounded-xl bg-surface-2" />
      </Card>
    );
  }
  return (
    <Card
      title="AWP submission window"
      subtitle={window?.message}
      actions={cycle ? <StatusBadge tone={window?.canFileScheduled ? "success" : "warning"}>{window?.canFileScheduled ? "Accepting scheduled" : "Window closed"}</StatusBadge> : null}
    >
      {cycle ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-xs text-ink-3">Cycle</p>
            <p className="mt-1 font-display text-lg font-semibold text-ink">{cycle.year}</p>
            <p className="text-xs text-ink-3">{cycle.title}</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-xs text-ink-3">Opens</p>
            <p className="mt-1 text-sm font-medium text-ink">{formatWindow(cycle.windowOpen)}</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-xs text-ink-3">Closes</p>
            <p className="mt-1 text-sm font-medium text-ink">{formatWindow(cycle.windowClose)}</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-xs text-ink-3">Filed / days left</p>
            <p className="mt-1 font-display text-lg font-semibold tabular text-ink">
              {cycle.filed} · {cycle.daysRemaining}d
            </p>
            <ProgressBar className="mt-2" value={Math.min(100, (cycle.daysRemaining / 45) * 100)} tone={window?.canFileScheduled ? "accent" : "warning"} label="Days remaining" />
          </div>
        </div>
      ) : (
        <EmptyState icon={CalendarRange} title="No AWP cycle open">
          You can still raise unscheduled or short-term proposals. Scheduled filing waits for PCC to open a window.
        </EmptyState>
      )}
    </Card>
  );
}

function groupStudies(studies: Study[]) {
  const groups: { name: string; studies: Study[] }[] = [];
  for (const study of studies) {
    const name = study.workCentreName || "Studies";
    const group = groups.find((item) => item.name === name);
    if (group) group.studies.push(study);
    else groups.push({ name, studies: [study] });
  }
  return groups;
}

function payload(
  study: Study | undefined,
  state: {
    title: string;
    asset: string;
    category: string;
    answers: Record<string, string>;
    specimens: Record<string, string>;
    platform: string;
    lifeFields: Record<string, string>;
    mods: ModDraft[];
    priority: string;
    preferredQuarter: string;
    attachments: { name: string; mime: string; dataBase64: string }[];
    problemStatement: string;
    scopeOfWork: string;
    expectedDeliverables: string;
    equipmentDetails: string;
    officers: { l3Cpf: string; l2Cpf: string; coordinatorCpf: string };
  },
) {
  return {
    typeCode: study?.code,
    title: state.title,
    asset: state.asset,
    category: state.category,
    priority: Number(state.priority),
    preferredQuarter: state.preferredQuarter,
    attachments: state.attachments,
    answers: state.answers,
    specimens: state.specimens,
    platform: state.platform,
    ...state.lifeFields,
    modifications: state.mods,
    problemStatement: state.problemStatement,
    scopeOfWork: state.scopeOfWork,
    expectedDeliverables: state.expectedDeliverables,
    equipmentDetails: state.equipmentDetails,
    officers: state.officers,
  };
}

function Reference({ study }: { study: Study }) {
  if (study.equipment.length + study.tests.length + study.software.length === 0) return null;
  return (
    <Card title="Equipment, tests and software" subtitle="From the study catalogue">
      {study.equipment.length > 0 ? (
        <p className="text-sm">
          <span className="text-ink-3">Equipment. </span>
          {study.equipment.join("; ")}
        </p>
      ) : null}
      {study.tests.length > 0 ? (
        <p className="mt-2 text-sm">
          <span className="text-ink-3">Tests. </span>
          {study.tests.join("; ")}
        </p>
      ) : null}
      {study.software.length > 0 ? (
        <ul className="mt-2 space-y-1 text-sm">
          {study.software.map((item) => (
            <li key={item.name}>
              <span className="font-medium">{item.name}.</span> {item.use}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

function FieldInput({ fieldDef, value, onChange }: { fieldDef: FieldDef; value: string; onChange: (value: string) => void }) {
  if (fieldDef.type === "select") {
    return (
      <label className="block text-sm">
        {fieldDef.label}
        <select className={`${field} mt-1`} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Select</option>
          {(fieldDef.options || []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (fieldDef.type === "textarea") {
    return (
      <label className="block text-sm">
        {fieldDef.label}
        <textarea className={`${field} mt-1 min-h-24`} maxLength={fieldDef.maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
      </label>
    );
  }
  return (
    <label className="block text-sm">
      {fieldDef.label}
      {fieldDef.hint ? <span className="mt-1 block text-xs text-ink-3">{fieldDef.hint}</span> : null}
      <input className={`${field} mt-1`} type={fieldDef.type === "number" ? "number" : "text"} value={value} onChange={(event) => onChange(event.target.value)} placeholder={fieldDef.type === "upload" ? "Drawing or memo reference" : ""} />
    </label>
  );
}

function LifeFields({
  schema,
  platform,
  setPlatform,
  fields,
  setFields,
}: {
  schema: FormSchema;
  platform: string;
  setPlatform: (value: string) => void;
  fields: Record<string, string>;
  setFields: (value: Record<string, string>) => void;
}) {
  const platformField = schema.platform || (schema.fields || []).find((item) => item.key === "platform");
  return (
    <Card title="Structure life-extension sheet">
      <div className="grid gap-3 md:grid-cols-2">
        {platformField ? <FieldInput fieldDef={platformField} value={platform} onChange={setPlatform} /> : null}
        {(schema.fields || [])
          .filter((item) => item.key !== "platform")
          .map((item) => (
            <FieldInput key={item.key} fieldDef={item} value={fields[item.key] || ""} onChange={(value) => setFields({ ...fields, [item.key]: value })} />
          ))}
      </div>
      {schema.sampleReport ? <p className="mt-3 text-sm text-ink-3">Sample report {schema.sampleReport}</p> : null}
    </Card>
  );
}

function SiaFields({
  schema,
  platform,
  setPlatform,
  mods,
  setMods,
}: {
  schema: FormSchema;
  platform: string;
  setPlatform: (value: string) => void;
  mods: ModDraft[];
  setMods: (value: ModDraft[]) => void;
}) {
  function toggle(definition: ModificationDef) {
    if (mods.some((item) => item.code === definition.code)) {
      setMods(mods.filter((item) => item.code !== definition.code));
      return;
    }
    setMods([...mods, { code: definition.code, count: 1, shared: {}, items: [{}] }]);
  }
  return (
    <Card title="Structural integrity modifications" subtitle="Select every modification in scope">
      <div className="mb-4 rounded-xl border border-line bg-surface-2 p-4">
        {schema.platform ? <FieldInput fieldDef={schema.platform} value={platform} onChange={setPlatform} /> : null}
      </div>
      <div className="space-y-3">
        {(schema.modifications || []).map((definition) => {
          const current = mods.find((item) => item.code === definition.code);
          const repeat = definition.fields.find((item) => item.repeat);
          const sharedFields = definition.fields.filter((item) => !item.perItem && !item.repeat);
          const itemFields = definition.fields.filter((item) => item.perItem);
          return (
            <article key={definition.code} className="rounded-xl border border-line bg-surface p-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={Boolean(current)} onChange={() => toggle(definition)} />
                {definition.name}
                <span className="font-normal text-ink-3">Sample {definition.sampleReport}</span>
              </label>
              {current ? (
                <div className="mt-3 space-y-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    {sharedFields.map((item) => (
                      <FieldInput key={item.key} fieldDef={item} value={current.shared[item.key] || ""} onChange={(value) => updateMod(mods, setMods, definition.code, { shared: { ...current.shared, [item.key]: value } })} />
                    ))}
                    {repeat ? <FieldInput fieldDef={repeat} value={String(current.count)} onChange={(value) => resizeMod(mods, setMods, definition.code, Number(value))} /> : null}
                  </div>
                  {itemFields.length > 0
                    ? current.items.map((item, index) => (
                        <div key={index} className="grid gap-3 rounded-md bg-surface-2 p-3 md:grid-cols-2">
                          <p className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase md:col-span-2">Item {index + 1}</p>
                          {itemFields.map((fieldDef) => (
                            <FieldInput
                              key={fieldDef.key}
                              fieldDef={fieldDef}
                              value={item[fieldDef.key] || ""}
                              onChange={(value) => {
                                const items = current.items.map((row, rowIndex) => (rowIndex === index ? { ...row, [fieldDef.key]: value } : row));
                                updateMod(mods, setMods, definition.code, { items });
                              }}
                            />
                          ))}
                        </div>
                      ))
                    : null}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </Card>
  );
}

function updateMod(mods: ModDraft[], setMods: (value: ModDraft[]) => void, code: string, patch: Partial<ModDraft>) {
  setMods(mods.map((item) => (item.code === code ? { ...item, ...patch } : item)));
}

function resizeMod(mods: ModDraft[], setMods: (value: ModDraft[]) => void, code: string, count: number) {
  const safe = Number.isInteger(count) && count >= 1 && count <= 12 ? count : 1;
  setMods(
    mods.map((item) => {
      if (item.code !== code) return item;
      const items = Array.from({ length: safe }, (_, index) => item.items[index] || {});
      return { ...item, count: safe, items };
    }),
  );
}

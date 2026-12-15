import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Download, FileUp, Info, Send } from "lucide-react";
import { ApiError, api, errorText } from "../../api";
import { useSession } from "../../auth";
import { useToast } from "../../lib/toast";
import { cx } from "../../lib/format";
import { Banner, Btn, Card, Empty, PageHead, Pill, WC_API, categoryTone, fmtTime, useWcContext } from "./wcui";
import type { WcProposalRow } from "./WcDashboard";
import { ProposalForm, coordinatorFrom, draftFromServer, emptyDraft, toPayload, useMasters, type DraftBody } from "./ProposalForm";

function Fold({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <details className="group rounded-[16px] border border-wc-line bg-white shadow-wc">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-[14.5px] font-semibold text-wc-ink [&::-webkit-details-marker]:hidden">
        <span>{title}{typeof count === "number" ? <span className="ml-2 text-[12.5px] font-medium text-wc-ink3">{count}</span> : null}</span>
        <ChevronDown className="size-4 text-wc-ink3 transition group-open:rotate-180" />
      </summary>
      <div className="max-h-80 overflow-y-auto border-t border-wc-line-soft px-5 py-4">{children}</div>
    </details>
  );
}

const PATH = [
  { t: "Coordinator / authorised officer → IPEOT PCC", s: "coordinator notified" },
  { t: "I/C of the department", s: "accept / modify scope / reject" },
  { t: "IPEOT fixes final category", s: "Unscheduled or Short-term" },
  { t: "HOD", s: "schedule and Chief Investigator" },
  { t: "Authorization", s: "as per the category IPEOT assigns" },
  { t: "WBS created on SAP", s: "CI assigned" },
];

export function WcUnscheduled() {
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const session = useSession();
  const user = session.data?.user;
  const ctx = useWcContext();
  const masters = useMasters();
  const list = useQuery({ queryKey: ["wc-unscheduled"], queryFn: () => api<{ items: WcProposalRow[]; fyLabel: string | null }>(`${WC_API}/unscheduled`) });

  const [draftId, setDraftId] = useState<number | null>(params.get("edit") ? Number(params.get("edit")) : null);
  const [form, setForm] = useState<DraftBody>(emptyDraft());
  const [status, setStatus] = useState<string>("DRAFT");
  const [missing, setMissing] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const slideRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!draftId) {
      setForm(emptyDraft(coordinatorFrom(ctx.data?.user)));
      setStatus("DRAFT");
      return;
    }
    api<Record<string, unknown>>(`${WC_API}/drafts/${draftId}`)
      .then((r) => {
        setForm(draftFromServer(r));
        setStatus(String(r.status));
      })
      .catch((err) => toast.push("Could not open the request", errorText(err), "critical"));
  }, [draftId, toast]);

  const me = ctx.data?.user;
  useEffect(() => {
    if (!me || draftId) return;
    setForm((f) => (f.coordinator.name ? f : { ...f, coordinator: { ...f.coordinator, ...coordinatorFrom(me) } }));
  }, [me, draftId]);

  async function save(submit: boolean) {
    setBusy(true);
    try {
      const body = JSON.stringify(toPayload(form, { submit }));
      const r = draftId
        ? await api<{ proposalId: number; proposalNo: string | null }>(`${WC_API}/unscheduled/${draftId}`, { method: "PUT", body })
        : await api<{ proposalId: number; proposalNo: string | null }>(`${WC_API}/unscheduled`, { method: "POST", body });
      setMissing([]);
      qc.invalidateQueries({ queryKey: ["wc-unscheduled"] });
      qc.invalidateQueries({ queryKey: ["wc-dashboard"] });
      if (submit) {
        toast.push(`Submitted to IPEOT PCC as ${r.proposalNo}`, "You will be notified at every step", "success");
        setDraftId(null);
        setParams({}, { replace: true });
        setForm(emptyDraft(coordinatorFrom(ctx.data?.user)));
        navigate(`/wc/proposals/${r.proposalId}`);
      } else {
        setDraftId(r.proposalId);
        setSavedAt(new Date());
        toast.push("Saved as draft", undefined, "success");
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "validation" && err.detail) setMissing(err.detail.replace(/^Complete the mandatory fields:\s*/, "").split(/,\s*/));
      toast.push(submit ? "Cannot submit yet" : "Could not save", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  async function onSlide(file: File | undefined) {
    if (!file) return;
    try {
      const res = await fetch(`${WC_API}/parse-slide`, { method: "POST", credentials: "include", body: file, headers: { "Content-Type": "application/octet-stream" } });
      const body = await res.json();
      if (!res.ok) throw new ApiError(res.status, body.error, body.message);
      setForm((f) => ({
        ...f,
        title: body.title || f.title,
        backgroundReasons: body.backgroundReasons || f.backgroundReasons,
        scopeOfWork: body.scopeOfWork || f.scopeOfWork,
        envisagedBenefit: body.envisagedBenefit || f.envisagedBenefit,
        urgencyJustification: body.urgencyJustification || f.urgencyJustification,
        coordinator: {
          name: body.coordinator?.name || f.coordinator.name,
          designation: body.coordinator?.designation || f.coordinator.designation,
          cpfNo: body.coordinator?.cpfNo || f.coordinator.cpfNo,
          mobileNo: body.coordinator?.mobileNo || f.coordinator.mobileNo,
        },
      }));
      toast.push("Slide read into the form", "Check the fields, then choose department and type of study", "success");
    } catch (err) {
      toast.push("Could not read the slide", errorText(err), "critical");
    } finally {
      if (slideRef.current) slideRef.current.value = "";
    }
  }

  const items = list.data?.items || [];
  const wcName = ctx.data?.workCentre?.work_centre_name || "work centre";
  const isReturned = status === "RETURNED";

  return (
    <>
      <PageHead
        crumbs={[{ label: "Dashboard", to: "/wc" }, { label: "Unscheduled Request" }]}
        title="Unscheduled Project Request"
        right={
          <Pill tone="green" className="h-9 px-3.5 text-[12.5px]">
            Open throughout the year · no submission window
          </Pill>
        }
      />
      <div className="flex flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid gap-3 md:grid-cols-[1fr_1.3fr]">
            <Card bodyClass="p-4">
              <p className="text-[11.5px] font-medium tracking-wide text-wc-ink3 uppercase">Submitted by</p>
              <p className="mt-0.5 text-[14.5px] font-semibold text-wc-ink">
                {user?.name} · CPF {user?.cpf}
              </p>
              <p className="mt-1 text-[12px] text-wc-ink2">Coordinator, or an asset officer authorised by the coordinator for unscheduled submission</p>
            </Card>
            <div className="flex gap-3 rounded-[16px] border border-[#c9def2] bg-wc-blue/70 p-4 text-[12.5px] leading-relaxed text-wc-blue-ink">
              <Info className="mt-0.5 size-4 shrink-0" />
              <p>
                Submitted as <b>Unscheduled</b>. IPEOT decides the final category (Unscheduled or Short-term) after review. The coordinator is notified of every submission and it appears on the coordinator's dashboard.
              </p>
            </div>
          </div>

          <Card
            title={draftId ? (isReturned ? "Revise & resubmit" : "Draft request") : "New request"}
            right={
              <span>
                Fields marked <b className="text-wc-red-ink">*</b> are mandatory{savedAt ? ` · saved ${fmtTime(savedAt)}` : ""}
                {draftId ? (
                  <button
                    type="button"
                    className="ml-3 font-semibold text-wc-gold hover:underline"
                    onClick={() => {
                      setDraftId(null);
                      setParams({}, { replace: true });
                    }}
                  >
                    + New request
                  </button>
                ) : null}
              </span>
            }
          >
            <div className="flex flex-col gap-4">
              {isReturned ? <Banner tone="yellow">IPEOT returned this request for changes. Update the fields and submit again — the same request number is kept.</Banner> : null}
              {missing.length ? <Banner tone="red">Complete the mandatory fields: {missing.join(", ")}</Banner> : null}
              <ProposalForm
                mode="unscheduled"
                masters={masters.data}
                value={form}
                onChange={setForm}
                missing={missing}
                attachSlot={
                  <>
                    <span className="text-wc-line">|</span>
                    <button type="button" onClick={() => slideRef.current?.click()} className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-wc-gold hover:underline">
                      <FileUp className="size-3.5" /> Read a filled single-project slide
                    </button>
                    <input ref={slideRef} type="file" accept=".pptx" hidden onChange={(e) => onSlide(e.target.files?.[0])} />
                  </>
                }
              />
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-wc-line-soft pt-4">
                <a href={`${WC_API}/template?kind=single`} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-wc-gold no-underline hover:underline">
                  <Download className="size-4" /> Download single-project template (PPTX)
                </a>
                <div className="flex gap-2.5">
                  <Btn onClick={() => save(false)} disabled={busy}>
                    Save as draft
                  </Btn>
                  <Btn variant="primary" onClick={() => save(true)} disabled={busy}>
                    <Send className="size-4" /> Submit to IPEOT PCC
                  </Btn>
                </div>
              </div>
            </div>
          </Card>
        </div>

        <Fold title="Approval path for this request">
          <ol className="relative flex flex-col gap-3.5">
            {PATH.map((s, i) => (
              <li key={s.t} className="relative flex gap-3">
                {i < PATH.length - 1 ? <span className="absolute top-7 left-[13px] h-[calc(100%-12px)] w-0.5 bg-wc-line" /> : null}
                <span className={cx("relative z-[1] grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold", i === 0 ? "bg-wc-badge text-[#3a2a05]" : "border border-wc-line bg-white text-wc-ink2")}>{i + 1}</span>
                <span className="text-[13px] leading-snug">
                  <b className="block text-wc-ink">{s.t}</b>
                  <span className="text-wc-ink2">{s.s}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-4 rounded-xl bg-wc-yellow-soft px-3.5 py-2.5 text-[12.5px] text-[#6b4c00]">You are notified at every step, including the reason if a proposal is returned.</p>
        </Fold>
        <Fold title={`Unscheduled requests from ${wcName}${list.data?.fyLabel ? ` · FY ${list.data.fyLabel}` : ""}`} count={items.length}>
            {items.length ? (
              <ul>
                {items.map((m) => {
                  const editable = m.status === "DRAFT" || m.status === "RETURNED";
                  return (
                    <li key={m.proposal_id}>
                      <button
                        type="button"
                        onClick={() => (editable ? (setDraftId(m.proposal_id), window.scrollTo({ top: 0, behavior: "smooth" })) : navigate(`/wc/proposals/${m.proposal_id}`))}
                        className={cx("w-full rounded-xl px-3 py-2.5 text-left hover:bg-wc-yellow-soft/60", draftId === m.proposal_id && "bg-wc-yellow-soft")}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11.5px] font-semibold text-wc-gold">{m.proposal_no || "Draft"}</span>
                          <Pill tone={m.stage_tone}>{m.stage_label}</Pill>
                        </span>
                        <span className="mt-1 block text-[13px] font-semibold text-wc-ink">{m.title}</span>
                        <span className="mt-0.5 block text-[12px] text-wc-ink2">
                          By {m.by_coordinator ? "Coordinator" : m.submitter_name} · IPEOT category:{" "}
                          <Pill tone={categoryTone(m.final_category_code, m.final_category)} className="py-0 text-[10.5px]">
                            {m.final_category}
                          </Pill>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>No unscheduled requests this year.</Empty>
            )}
            <p className="px-3 pt-2 pb-1 text-[12px] text-wc-ink3">
              Officers allowed to submit:{" "}
              <Link to="/wc/access" className="font-semibold text-wc-gold">
                manage in User Access
              </Link>
            </p>
        </Fold>
      </div>
    </>
  );
}

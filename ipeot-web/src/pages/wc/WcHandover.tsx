import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Search } from "lucide-react";
import { api, errorText } from "../../api";
import { useToast } from "../../lib/toast";
import { cx } from "../../lib/format";
import { Banner, Btn, Card, Field, Loading, PageHead, WC_API, fmtDate, isoDay, useWcContext, wcInput, wcTextarea } from "./wcui";

type Handover = {
  handover_id: number;
  incoming_name: string;
  incoming_cpf: string;
  incoming_designation: string | null;
  incoming_unit: string | null;
  reason: string | null;
  relieving_date: string | null;
  effective_from: string | null;
  handover_type: string;
  temporary_end_date: string | null;
  handover_note: string | null;
  remove_rights_on_effective: boolean;
  status: string;
  created_at: string;
  stage_code: string | null;
};

type PendingHandover = {
  handover_id: number;
  status: string;
  reason: string | null;
  effective_from: string | null;
  outgoing_name: string;
  incoming_name: string | null;
  work_centre_name: string;
  action: "ACCEPT" | "L1" | null;
};

type HandoverData = {
  current: { valid_from: string; full_name: string; cpf_no: string; designation: string | null } | null;
  history: { full_name: string; cpf_no: string; valid_from: string; valid_to: string | null; is_current: boolean }[];
  inventory: { submitted: number; drafts: number; open_projects: number; open_actions: number; users_administered: number; awaiting_feedback: number } | null;
  handovers: Handover[];
  pending?: PendingHandover[];
};

type Directory = { cpf_no: string; full_name: string; designation: string | null; org_unit_name: string | null; work_centre_name: string | null };

const STEPS = [
  { t: "Initiate handover", s: "Outgoing coordinator" },
  { t: "Incoming accepts", s: "Notified in the portal" },
  { t: "L-1 approves", s: "Asset Manager / unit head" },
  { t: "IPEOT PCC updated", s: "Coordinator master changed" },
  { t: "Charge transferred", s: "On the effective date" },
];

const STAGE_IDX: Record<string, number> = { INITIATE: 0, INCOMING_ACCEPT: 1, L1_APPROVE: 2, PCC_UPDATE: 3, EFFECTIVE: 4 };
const REASONS = ["Transfer", "Superannuation", "Change of assignment", "Long leave (temporary)"];

export function WcHandover() {
  const toast = useToast();
  const qc = useQueryClient();
  const ctx = useWcContext();
  const q = useQuery({ queryKey: ["wc-handover"], queryFn: () => api<HandoverData>(`${WC_API}/handover`) });
  const cycle = ctx.data?.cycle;

  const [cpf, setCpf] = useState("");
  const [person, setPerson] = useState<Directory | null>(null);
  const [lookupErr, setLookupErr] = useState("");
  const [reason, setReason] = useState("");
  const [relieving, setRelieving] = useState("");
  const [effective, setEffective] = useState("");
  const [type, setType] = useState<"PERMANENT" | "TEMPORARY">("PERMANENT");
  const [tempEnd, setTempEnd] = useState("");
  const [note, setNote] = useState("");
  const [removeRights, setRemoveRights] = useState(true);
  const [busy, setBusy] = useState(false);

  const d = q.data;
  const latest = d?.handovers[0];
  const inFlight = latest && latest.status !== "DRAFT" && latest.status !== "CANCELLED" && latest.status !== "REJECTED" && latest.stage_code !== "EFFECTIVE" ? latest : null;
  const stepIdx = inFlight ? STAGE_IDX[inFlight.stage_code || "INCOMING_ACCEPT"] ?? 1 : 0;

  useEffect(() => {
    const draft = d?.handovers.find((h) => h.status === "DRAFT");
    if (!draft) return;
    setCpf(draft.incoming_cpf);
    setPerson({ cpf_no: draft.incoming_cpf, full_name: draft.incoming_name, designation: draft.incoming_designation, org_unit_name: draft.incoming_unit, work_centre_name: null });
    setReason(draft.reason || "");
    setRelieving(draft.relieving_date ? isoDay(draft.relieving_date) : "");
    setEffective(draft.effective_from ? isoDay(draft.effective_from) : "");
    setType(draft.handover_type === "TEMPORARY" ? "TEMPORARY" : "PERMANENT");
    setTempEnd(draft.temporary_end_date ? isoDay(draft.temporary_end_date) : "");
    setNote(draft.handover_note || "");
    setRemoveRights(draft.remove_rights_on_effective);
  }, [d?.handovers]);

  async function fetchSap() {
    setLookupErr("");
    setPerson(null);
    try {
      setPerson(await api<Directory>(`${WC_API}/directory/${cpf.trim()}`));
    } catch (err) {
      setLookupErr(errorText(err));
    }
  }

  async function send(saveAsDraft: boolean) {
    setBusy(true);
    try {
      await api(`${WC_API}/handover`, {
        method: "POST",
        body: JSON.stringify({
          incomingCpf: person?.cpf_no || cpf,
          reason,
          relievingDate: relieving || null,
          effectiveFrom: effective || null,
          handoverType: type,
          temporaryEndDate: type === "TEMPORARY" ? tempEnd || null : null,
          handoverNote: note,
          removeRights,
          saveAsDraft,
        }),
      });
      toast.push(saveAsDraft ? "Handover saved as draft" : "Handover request sent", saveAsDraft ? undefined : `${person?.full_name || "The incoming officer"} has been notified`, "success");
      qc.invalidateQueries({ queryKey: ["wc-handover"] });
    } catch (err) {
      toast.push("Could not save handover", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  if (!d) return <Loading />;
  const inv = d.inventory;
  const locked = Boolean(inFlight);
  const pending = d.pending || [];

  async function decidePending(item: PendingHandover, decision: string) {
    const remarks = decision === "REJECT" ? window.prompt("Reason", "") : "";
    if (decision === "REJECT" && !remarks) return;
    try {
      const path = item.action === "L1" ? `${WC_API}/handover/${item.handover_id}/l1` : `${WC_API}/handover/${item.handover_id}/accept`;
      await api(path, { method: "POST", body: JSON.stringify({ decision: item.action === "L1" ? (decision === "REJECT" ? "REJECT" : "APPROVE") : decision, remarks }) });
      toast.push(decision === "REJECT" ? "Handover rejected" : "Handover updated", undefined, "success");
      qc.invalidateQueries({ queryKey: ["wc-handover"] });
    } catch (err) {
      toast.push("Could not update the handover", errorText(err), "critical");
    }
  }

  return (
    <>
      <PageHead crumbs={[{ label: "Dashboard", to: "/wc" }, { label: "Handover of Charge" }]} title="Handover of Coordinator Charge" sub="Use on transfer, superannuation or a change of coordinator" />
      {pending.length ? (
        <Card title="Waiting for you">
          <ul className="flex flex-col gap-3">
            {pending.map((item) => (
              <li key={item.handover_id} className="rounded-[14px] border border-wc-line bg-wc-panel p-4">
                <p className="text-[13.5px] font-semibold text-wc-ink">{item.work_centre_name}: {item.outgoing_name} → {item.incoming_name}</p>
                <p className="mt-1 text-[12.5px] text-wc-ink2">{item.reason} · effective {fmtDate(item.effective_from)}</p>
                <div className="mt-3 flex justify-end gap-2">
                  <Btn variant="danger" onClick={() => decidePending(item, "REJECT")}>Reject</Btn>
                  <Btn variant="primary" onClick={() => decidePending(item, item.action === "L1" ? "APPROVE" : "ACCEPT")}>{item.action === "L1" ? "Approve" : "Accept"}</Btn>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {!inv ? <Banner>No handover is waiting for you.</Banner> : null}
      {inv ? (
      <>
      <Card bodyClass="p-5">
        <ol className="grid gap-3 md:grid-cols-5">
          {STEPS.map((s, i) => {
            const done = inFlight ? i < stepIdx : false;
            const on = i === stepIdx;
            return (
              <li key={s.t} className={cx("relative rounded-[14px] border px-4 py-3", on ? "border-[#f3cf62] bg-wc-yellow-soft" : done ? "border-[#cfe5c2] bg-wc-green/50" : "border-wc-line bg-white")}>
                <p className="flex items-center gap-2 text-[13px] font-semibold text-wc-ink">
                  <span className={cx("grid size-6 place-items-center rounded-full text-[11.5px] font-bold", done ? "bg-wc-green-ink text-white" : on ? "bg-wc-badge text-[#3a2a05]" : "bg-wc-line-soft text-wc-ink3")}>
                    {done ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  {s.t}
                </p>
                <p className="mt-1 pl-8 text-[12px] text-wc-ink3">{s.s}</p>
              </li>
            );
          })}
        </ol>
      </Card>

      {inFlight ? (
        <Banner tone="blue">
          Handover request sent to <b>{inFlight.incoming_name}</b> (CPF {inFlight.incoming_cpf}) on {fmtDate(inFlight.created_at)} · effective {fmtDate(inFlight.effective_from)} · now at “{STEPS[stepIdx]?.t}”.
        </Banner>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Card title="Handover details">
          <fieldset disabled={locked} className="flex flex-col gap-4">
            <div className="rounded-[14px] border border-wc-line bg-wc-panel px-4 py-3">
              <p className="text-[11.5px] font-medium tracking-wide text-wc-ink3 uppercase">Outgoing coordinator</p>
              <p className="mt-0.5 text-[14.5px] font-semibold text-wc-ink">{d.current?.full_name || ctx.data?.user.name}</p>
              <p className="text-[12.5px] text-wc-ink2">
                {d.current?.designation || ctx.data?.user.designation} · CPF {d.current?.cpf_no || ctx.data?.user.cpf} · Coordinator since {fmtDate(d.current?.valid_from)}
              </p>
            </div>

            <div>
              <p className="mb-2 text-[12.5px] font-semibold text-wc-ink2">Incoming coordinator</p>
              <Field label="Incoming coordinator CPF" req>
                <div className="flex gap-2">
                  <input
                    className={wcInput}
                    inputMode="numeric"
                    value={cpf}
                    onChange={(e) => {
                      setCpf(e.target.value.replace(/\D/g, ""));
                      setPerson(null);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && fetchSap()}
                  />
                  <Btn onClick={fetchSap} className="shrink-0" disabled={!cpf}>
                    <Search className="size-4 text-wc-gold" /> Look up CPF
                  </Btn>
                </div>
              </Field>
              <p className={cx("mt-2 rounded-[10px] px-3 py-2 text-[13px]", person ? "border border-[#cfe5c2] bg-wc-green/40 text-wc-ink" : "bg-wc-line-soft/60 text-wc-ink3")}>
                {person ? (
                  <>
                    <b>{person.full_name}</b> · {person.designation || "—"} · {[person.org_unit_name, person.work_centre_name].filter(Boolean).join(", ") || "—"}
                  </>
                ) : lookupErr ? (
                  <span className="text-wc-red-ink">{lookupErr}</span>
                ) : (
                  "Name · Designation · Section appear here"
                )}
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Reason" req>
                <select className={wcInput} value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">Select</option>
                  {REASONS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </Field>
              <Field label="Relieving date" req>
                <input type="date" className={wcInput} value={relieving} onChange={(e) => setRelieving(e.target.value)} />
              </Field>
              <Field label="Charge effective from" req>
                <input type="date" className={wcInput} value={effective} min={relieving || undefined} onChange={(e) => setEffective(e.target.value)} />
              </Field>
            </div>

            <div>
              <p className="mb-2 text-[12.5px] font-semibold text-wc-ink2">Type of handover</p>
              <div className="grid gap-3 md:grid-cols-2">
                {(
                  [
                    ["PERMANENT", "Permanent", "All records and rights move to the incoming coordinator"],
                    ["TEMPORARY", "Temporary (additional charge)", "Delegation with an end date; rights return automatically"],
                  ] as const
                ).map(([v, t, s]) => (
                  <label key={v} className={cx("flex cursor-pointer gap-3 rounded-[14px] border p-4", type === v ? "border-[#f3cf62] bg-wc-yellow-soft" : "border-wc-line bg-white hover:bg-wc-yellow-soft/50")}>
                    <input type="radio" name="htype" className="mt-1 size-4 accent-[#a8661a]" checked={type === v} onChange={() => setType(v)} />
                    <span>
                      <b className="block text-[13.5px] text-wc-ink">{t}</b>
                      <span className="text-[12.5px] text-wc-ink2">{s}</span>
                    </span>
                  </label>
                ))}
              </div>
              {type === "TEMPORARY" ? (
                <Field label="Additional charge ends on" req className="mt-3 max-w-[260px]">
                  <input type="date" className={wcInput} value={tempEnd} min={effective || undefined} onChange={(e) => setTempEnd(e.target.value)} />
                </Field>
              ) : null}
            </div>

            <Field label="Handover note for the incoming coordinator">
              <textarea
                className={wcTextarea}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={`${inv.drafts} AWP ${cycle?.fy_label || ""} drafts need completing${cycle ? ` before ${fmtDate(cycle.submission_close_at)}` : ""}. Pending samples or data to be dispatched to IPEOT…`}
              />
            </Field>
            <label className="flex items-start gap-2.5 text-[13px] text-wc-ink">
              <input type="checkbox" className="mt-0.5 size-4 accent-[#a8661a]" checked={removeRights} onChange={(e) => setRemoveRights(e.target.checked)} />
              Remove my coordinator rights on the effective date (keep Viewer access for 30 days)
            </label>
            {!locked ? (
              <div className="flex justify-end gap-2.5 border-t border-wc-line-soft pt-4">
                <Btn onClick={() => send(true)} disabled={busy || !cpf}>
                  Save as draft
                </Btn>
                <Btn variant="primary" onClick={() => send(false)} disabled={busy || !person}>
                  Send handover request
                </Btn>
              </div>
            ) : null}
          </fieldset>
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="What will be handed over">
            <ul className="divide-y divide-wc-line-soft text-[13px]">
              <InvRow label={`AWP ${cycle?.fy_label || ""} submission (${inv.submitted} submitted, ${inv.drafts} draft${Number(inv.drafts) === 1 ? "" : "s"})`} value={<Check className="size-4 text-wc-green-ink" />} />
              <InvRow label="Open proposals & ongoing projects" value={inv.open_projects} />
              <InvRow label="Pending IPEOT reviews / follow-ups" value={inv.open_actions} />
              <InvRow label="Asset users administered" value={inv.users_administered} />
              <InvRow label="Reports awaiting feedback" value={inv.awaiting_feedback} />
              <InvRow label="Notification subscriptions" value={<span className="text-[12.5px] font-medium text-wc-green-ink">Moved automatically</span>} />
            </ul>
            <a href={`${WC_API}/handover/summary.pdf`} className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-wc-gold no-underline hover:underline">
              <Download className="size-4" /> Download handover summary (PDF)
            </a>
          </Card>
          <Card title={`Coordinator history · ${ctx.data?.workCentre?.work_centre_name || ""}`} bodyClass="p-0">
            <div className="md-sheet overflow-x-auto">
            <table>
              <thead>
                <tr className="border-b border-wc-line-soft bg-wc-panel text-[11.5px] tracking-wide text-wc-ink3 uppercase">
                  <th className="px-5 py-2.5 font-semibold">Coordinator</th>
                  <th className="px-3 py-2.5 font-semibold">From</th>
                  <th className="px-5 py-2.5 font-semibold">To</th>
                </tr>
              </thead>
              <tbody>
                {d.history.map((h) => (
                  <tr key={`${h.cpf_no}-${h.valid_from}`} className="border-b border-wc-line-soft last:border-0">
                    <td className="px-5 py-2.5 font-semibold text-wc-ink">
                      {h.full_name}
                      <span className="block text-[11.5px] font-normal text-wc-ink3">CPF {h.cpf_no}</span>
                    </td>
                    <td className="px-3 py-2.5 text-wc-ink2">{fmtDate(h.valid_from)}</td>
                    <td className="px-5 py-2.5">{h.is_current ? <span className="font-semibold text-wc-green-ink">Current</span> : <span className="text-wc-ink2">{fmtDate(h.valid_to)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Card>
        </div>
      </div>
      </>
      ) : null}
    </>
  );
}

function InvRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-wc-ink">{label}</span>
      <span className="font-bold text-wc-ink tabular-nums">{value}</span>
    </li>
  );
}

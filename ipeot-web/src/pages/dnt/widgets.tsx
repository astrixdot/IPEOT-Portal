import { useState } from "react";
import { day } from "./chrome";

export type CatalogueField = {
  page_name: string;
  section_name: string;
  field_key: string;
  label: string;
  field_type: string;
  required: boolean;
  options: string[] | null;
};

export function FormRenderer({
  fields,
  values,
  onChange,
}: {
  fields: CatalogueField[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}) {
  const sections = new Map<string, CatalogueField[]>();
  for (const field of fields) {
    const list = sections.get(field.section_name) || [];
    list.push(field);
    sections.set(field.section_name, list);
  }
  return (
    <div className="flex flex-col gap-4">
      {[...sections.entries()].map(([section, list]) => (
        <fieldset key={section} className="rounded-2xl border border-wc-line bg-white p-4">
          <legend className="px-1 text-[11px] font-bold tracking-[0.14em] text-wc-gold uppercase">{section}</legend>
          <div className="mt-3 grid gap-3">
            {list.map((field) => (
              <label key={field.field_key} className="grid gap-1 text-sm text-wc-ink">
                <span className="font-semibold">{field.label}{field.required ? " *" : ""}</span>
                {field.field_type === "select" ? (
                  <select className="h-10 rounded-lg border border-wc-line px-2" aria-label={field.label} value={values[field.field_key] || ""} onChange={(event) => onChange(field.field_key, event.target.value)}>
                    <option value="">Choose</option>
                    {(field.options || []).map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                ) : field.field_type === "richtext" ? (
                  <textarea className="min-h-24 rounded-lg border border-wc-line px-2 py-2" aria-label={field.label} value={values[field.field_key] || ""} onChange={(event) => onChange(field.field_key, event.target.value)} />
                ) : (
                  <input className="h-10 rounded-lg border border-wc-line px-2" aria-label={field.label} value={values[field.field_key] || ""} onChange={(event) => onChange(field.field_key, event.target.value)} />
                )}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export type AgendaLine = {
  agenda_item_id: number;
  proposal_no: string | null;
  title: string | null;
  planned_end: string | null;
  cis_status: string | null;
  ciso_status: string | null;
  carried_from_agenda_item_id: number | null;
  decision: string | null;
  vertical?: string | null;
};

export function DecisionPanel({ line, onDecide }: { line: AgendaLine; onDecide: (decision: string, remarks: string) => void }) {
  const [decision, setDecision] = useState("CLEARED");
  const [remarks, setRemarks] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  const locked = Boolean(line.decision);
  return (
    <article className="rounded-2xl border border-wc-line bg-white p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-wc-ink">{line.proposal_no || "Draft"} · {line.title || "Untitled"}</h3>
        {line.carried_from_agenda_item_id ? <span className="rounded-full bg-wc-peach px-2 py-0.5 text-xs font-semibold text-wc-peach-ink">Carried forward</span> : null}
      </header>
      <p className="mt-1 text-sm text-wc-ink2">Indicative end {day(line.planned_end)}. CIS {line.cis_status || "not requested"}. CISO {line.ciso_status || "not requested"}.</p>
      {locked ? <p className="mt-3 text-sm font-semibold text-wc-ink">Recorded: {line.decision}</p> : (
        <form className="mt-3 grid gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (decision !== "CLEARED" && !remarks.trim()) {
            setRefusal("Remarks are required for this decision.");
            onDecide(decision, "");
            return;
          }
          setRefusal(null);
          onDecide(decision, remarks);
        }}>
          <select aria-label="Decision" className="h-10 rounded-lg border border-wc-line px-2" value={decision} onChange={(event) => setDecision(event.target.value)}>
            <option>CLEARED</option>
            <option>CLARIFICATION_SOUGHT</option>
            <option>POSTPONED</option>
            <option>REJECTED</option>
          </select>
          <textarea aria-label="Decision remarks" className="min-h-16 rounded-lg border border-wc-line px-2 py-2" placeholder={decision === "CLEARED" ? "Remarks are optional for clearance" : "Remarks are required"} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
          {refusal ? <p role="alert" className="text-sm font-semibold text-[#9b2c2c]">{refusal}</p> : null}
          <button className="h-10 rounded-lg bg-wc-gold px-3 font-semibold text-white" type="submit">Record decision</button>
        </form>
      )}
    </article>
  );
}

export function delayDays(baselineEnd: string, proposedEnd: string) {
  const [by, bm, bd] = baselineEnd.split("-").map(Number);
  const [py, pm, pd] = proposedEnd.split("-").map(Number);
  return Math.round((Date.UTC(py, pm - 1, pd) - Date.UTC(by, bm - 1, bd)) / 86400000);
}

export function changeDestination(days: number, tolerance = 30) {
  return days <= tolerance ? "Work centre" : "Chief Digital";
}

export function ChangeRequestForm({
  baselineEnd,
  tolerance = 30,
  onSubmit,
}: {
  baselineEnd: string;
  tolerance?: number;
  onSubmit: (plannedEnd: string, reason: string, days: number, destination: string) => void;
}) {
  const [plannedEnd, setPlannedEnd] = useState("");
  const [reason, setReason] = useState("");
  const days = plannedEnd ? delayDays(baselineEnd, plannedEnd) : null;
  const destination = days == null ? null : changeDestination(days, tolerance);
  return (
    <form className="grid gap-3 rounded-2xl border border-wc-line bg-white p-4" onSubmit={(event) => { event.preventDefault(); if (days == null || !destination) return; onSubmit(plannedEnd, reason, days, destination); }}>
      <p className="text-sm text-wc-ink2">Baseline 1 ends {baselineEnd}. Tolerance is {tolerance} cumulative days.</p>
      <label className="grid gap-1 text-sm font-semibold text-wc-ink">Proposed end
        <input aria-label="Proposed end" type="date" className="h-10 rounded-lg border border-wc-line px-2" value={plannedEnd} onChange={(event) => setPlannedEnd(event.target.value)} />
      </label>
      <label className="grid gap-1 text-sm font-semibold text-wc-ink">Reason
        <textarea aria-label="Change reason" className="min-h-20 rounded-lg border border-wc-line px-2 py-2" value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <p className="text-sm text-wc-ink" data-testid="change-route">{days == null ? "Enter a date to see the route." : destination === "Work centre" ? `${days} cumulative days, within tolerance. The work centre can agree this.` : `${days} cumulative days. This goes to Chief Digital before it is agreed.`}</p>
      <button className="h-10 rounded-lg bg-wc-gold px-3 font-semibold text-white" type="submit">Raise change</button>
    </form>
  );
}

export type AllowedAction = { actionCode: string; remarksMandatory: boolean; permission: string };

export function ActionBar({
  actions,
  notice,
  disabledCodes = [],
  onAct,
}: {
  actions: AllowedAction[];
  notice?: string | null;
  disabledCodes?: string[];
  onAct: (action: AllowedAction, remarks: string, key: string) => void;
}) {
  const [remarks, setRemarks] = useState("");
  return (
    <div className="grid gap-2">
      {notice ? <p role="alert" className="rounded-lg bg-wc-peach px-3 py-2 text-sm text-wc-peach-ink">{notice}</p> : null}
      <label className="grid gap-1 text-sm font-semibold text-wc-ink">Remarks
        <textarea aria-label="Action remarks" className="min-h-16 rounded-lg border border-wc-line px-2 py-2" value={remarks} onChange={(event) => setRemarks(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <button key={action.actionCode} className="h-10 rounded-lg bg-wc-gold px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40" type="button" disabled={disabledCodes.includes(action.actionCode)} onClick={() => onAct(action, remarks, crypto.randomUUID())}>
            {action.actionCode === "AGREE_ESCALATE" ? "Agree – send to Chief Digital" : action.actionCode === "AGREE_WITHIN_TOLERANCE" ? "Agree change" : action.actionCode.replaceAll("_", " ")}
          </button>
        ))}
      </div>
    </div>
  );
}

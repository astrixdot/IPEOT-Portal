import type { ReactNode } from "react";
import { Link } from "react-router";
import { fmtDate } from "../wc/wcui";
import { cx } from "../../lib/format";

export function day(value: string | null | undefined) {
  return fmtDate(value);
}

const WITH: Record<string, string> = {
  SUBMIT: "Work centre",
  DNT_SCRUTINY: "D&T coordinator",
  WC_REWORK: "Work centre",
  CD_APPROVE: "Chief Digital",
  DNT_ASSIGN: "D&T coordinator",
  VERTICAL_ASSESS: "Vertical team",
  REVIEW_JOIN: "CIS and CISO",
  DGC_GATE: "Gate",
  AWAITING_DGC: "DGC pool",
  DGC_DECIDE: "DGC",
  VERTICAL_CLARIFY: "Vertical team",
  BASELINE: "WC IT coordinator",
  EXECUTION: "In execution",
  EXECUTION_HOLD: "On hold",
  UAT: "Work centre, for UAT",
  UAT_HOLD: "On hold",
  DEPLOYMENT: "Deployment",
};

export function waitingWith(stage: string | null | undefined, status?: string | null) {
  if (!stage || status === "DRAFT") return "Work centre";
  return WITH[stage] || stage.replaceAll("_", " ");
}

export function stageGroup(stage: string | null | undefined, status?: string | null) {
  if (!stage || status === "DRAFT" || ["DNT_SCRUTINY", "CD_APPROVE", "DNT_ASSIGN", "WC_REWORK"].includes(stage)) return "intake";
  if (["VERTICAL_ASSESS", "VERTICAL_CLARIFY", "REVIEW_JOIN", "DGC_GATE", "AWAITING_DGC", "DGC_DECIDE", "BASELINE"].includes(stage)) return "dgc";
  if (["EXECUTION", "EXECUTION_HOLD", "UAT", "UAT_HOLD"].includes(stage)) return "execution";
  return "deployed";
}

const STAGE_INDEX = ["SUBMIT", "DNT_SCRUTINY", "CD_APPROVE", "DNT_ASSIGN", "VERTICAL_ASSESS", "AWAITING_DGC", "DGC_DECIDE", "BASELINE", "EXECUTION"];

export const STAGE_STEPS = ["Submitted", "Scrutiny", "Chief Digital", "Assigned", "Assessment", "Awaiting DGC", "DGC", "Baseline", "Execution"];

export function stageStep(stage: string | null | undefined) {
  if (!stage) return 0;
  if (stage === "WC_REWORK") return 1;
  if (stage === "VERTICAL_CLARIFY" || stage === "REVIEW_JOIN" || stage === "DGC_GATE") return 4;
  if (stage === "EXECUTION_HOLD" || stage === "UAT" || stage === "UAT_HOLD" || stage === "DEPLOYMENT") return 8;
  const index = STAGE_INDEX.indexOf(stage);
  return index < 0 ? 0 : index;
}

export function Hero({ kicker, title, text, actions, tiles }: { kicker: string; title: string; text: string; actions?: ReactNode; tiles: { value: number | string; label: string; tone?: "plain" | "green" | "dark" }[] }) {
  return (
    <section className="grid gap-4 rounded-[18px] border border-wc-line bg-wc-yellow-soft p-5 lg:grid-cols-[1.4fr_1fr]">
      <div>
        <p className="text-[11px] font-bold tracking-[0.16em] text-wc-gold uppercase">{kicker}</p>
        <h1 className="mt-2 text-[28px] leading-tight font-bold text-wc-ink">{title}</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-wc-ink2">{text}</p>
        {actions ? <div className="mt-4 flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-2xl border border-wc-line bg-white px-3 py-3">
            <p className={cx("text-[28px] leading-none font-bold tabular-nums", tile.tone === "green" && "text-[#2f7d32]", tile.tone === "dark" && "text-wc-ink", !tile.tone && "text-wc-gold")}>{tile.value}</p>
            <p className="mt-1 text-[12px] text-wc-ink2">{tile.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Mix({ parts }: { parts: { label: string; n: number; color: string }[] }) {
  const total = parts.reduce((sum, part) => sum + part.n, 0) || 1;
  return (
    <div>
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-[#f6ebcf]">
        {parts.map((part) => <span key={part.label} style={{ width: `${(part.n / total) * 100}%`, background: part.color }} />)}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-wc-ink2">
        {parts.map((part) => (
          <span key={part.label} className="inline-flex items-center gap-1.5">
            <i className="size-2 rounded-full" style={{ background: part.color }} />
            {part.label} <b className="text-wc-ink">{part.n}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="text-[12px] text-wc-ink2"><tr>{headers.map((header) => <th key={header} className="px-3 py-2 font-semibold">{header}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function RowLink({ id, cells }: { id: number; cells: ReactNode[] }) {
  return (
    <tr className="border-t border-wc-line hover:bg-wc-yellow-soft">
      {cells.map((cell, index) => (
        <td key={index} className="px-3 py-2">
          <Link className="block text-wc-ink" to={`/dnt/initiatives/${id}`}>{cell}</Link>
        </td>
      ))}
    </tr>
  );
}

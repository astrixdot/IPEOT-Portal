import type { ReactNode } from "react";
import { Link } from "react-router";
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { useToast } from "../../lib/toast";
import { Banner } from "../../ui";
import { Tag } from "../masters/parts";

export const PCC = "/api/crud/v1/pcc";

/** Where a proposal stands, in the order it moves. The server decides the code. */
export const POSITIONS = {
  PCC: ["With PCC", "gold"],
  REVIEW: ["Under review", "line"],
  HOD: ["With HOD", "line"],
  IC: ["With I/C", "line"],
  AUTHORISATION: ["Authorisation", "line"],
  TAC: ["On TAC agenda", "gold"],
  APPROVED: ["Approved", "green"],
  RETURNED: ["Returned", "red"],
  REJECTED: ["Not approved", "red"],
  NOT_TAKEN: ["Not in final AWP", "line"],
} as const;
export type Position = keyof typeof POSITIONS;
export const positionName = (code: string) => POSITIONS[code as Position]?.[0] || code;
export const Where = ({ code }: { code: Position }) => <Tag tone={POSITIONS[code][1]}>{POSITIONS[code][0]}</Tag>;

export type Row = {
  id: number; no: string | null; title: string; position: Position; centre: string | null; deptCode: string | null; dept: string | null; department: string | null; type: string | null;
  categoryCode: string | null; category: string | null; year: string | null; cycleId: number | null; submittedAt: string | null; decidedAt: string | null;
  taskId: number | null; arrivedAt: string | null; dueAt: string | null; escalations: number | null; remindedAt: string | null;
};

export function Page({ title, sub, back, tools, children }: { title: string; sub?: ReactNode; back?: { to: string; label: string }; tools?: ReactNode; children: ReactNode }) {
  return (
    <div className="md-app">
      <header className="md-head">
        <div>
          <p className="md-crumb"><Link to="/pcc">Dashboard</Link> / {back ? <><Link to={back.to}>{back.label}</Link> / </> : null}{title}</p>
          <h1>{title}</h1>
          {sub ? <p>{sub}</p> : null}
        </div>
        {tools ? <div className="md-tools">{tools}</div> : null}
      </header>
      <div className="md-gap">{children}</div>
    </div>
  );
}

/** Loading and failure look the same on every page. */
export function Ready<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data) return <>{children(query.data)}</>;
  if (query.isError) return <Banner>{errorText(query.error)}</Banner>;
  return <p className="md-empty" role="status">Loading…</p>;
}

/** Sends a change, refreshes every PCC page and says what happened. */
export function useSend<T = unknown>(after?: (result: T) => void) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ method = "POST", path, body }: { method?: "POST" | "PUT" | "DELETE"; path: string; body?: unknown; done?: string | ((result: T) => string) }) =>
      api<T>(`${PCC}${path}`, { method, ...(method === "DELETE" ? {} : { body: JSON.stringify(body ?? {}) }) }),
    onSuccess: async (result, { done }) => {
      // The server commits just after it answers, so the pages are read again a moment later.
      await new Promise((resolve) => setTimeout(resolve, 60));
      void queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("pcc-") });
      if (done) toast.push(typeof done === "function" ? done(result) : done, undefined, "success");
      after?.(result);
    },
    onError: (err) => toast.push(errorText(err), undefined, "critical"),
  });
}

export function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<string | [string, string]> }) {
  return (
    <select className={`md-select ${value ? "on" : ""}`} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{label}</option>
      {options.map((option) => (typeof option === "string" ? <option key={option}>{option}</option> : <option key={option[0]} value={option[0]}>{option[1]}</option>))}
    </select>
  );
}

export const distinct = (values: Array<string | null | undefined>) => [...new Set(values.filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
export const has = (term: string, ...parts: Array<string | number | null | undefined>) => {
  const text = parts.join(" ").toLowerCase();
  return term.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
};

export function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: ReactNode }) {
  return <div className="md-field"><label>{label}{required ? <em> *</em> : null}</label>{children}{hint ? <small>{hint}</small> : null}</div>;
}

export function Steps({ items, now }: { items: string[]; now: number }) {
  return <ol className="md-steps">{items.map((item, index) => <li key={item} className={index < now ? "done" : index === now ? "now" : ""} aria-current={index === now ? "step" : undefined}><i>{index < now ? "✓" : index + 1}</i>{item}</li>)}</ol>;
}

export const TitleCell = ({ id, title, sub }: { id?: number | null; title: string; sub?: string | null }) => (
  <span className="md-title-cell">{id ? <Link className="md-link" to={`/pcc/proposals/${id}`}>{title}</Link> : <span className="name">{title}</span>}{sub ? <small className="sub">{sub}</small> : null}</span>
);

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
export const join = (...parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(" · ");
export const ageDays = (since: string | null) => (since ? Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 86_400_000)) : 0);
/** A stretch of hours in the unit people use for it. */
export const span = (hours: number | null | undefined) => (hours == null ? "—" : hours < 1 ? "under an hour" : hours < 48 ? plural(Math.round(hours), "hour") : plural(Math.round(hours / 24), "day"));
export const DECISION: Record<string, [string, "green" | "red" | "gold" | "line"]> = {
  APPROVED: ["Approved", "green"], APPROVED_WITH_MODIFICATION: ["Approved with modification", "green"], CLEARED: ["Cleared", "green"], RETURNED: ["Returned", "gold"], CLARIFICATION_SOUGHT: ["Clarification sought", "gold"],
  REJECTED: ["Not approved", "red"], DEFERRED: ["Deferred", "line"], POSTPONED: ["Postponed", "line"],
};

import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { Banner as RichBanner, EmptyState, PageHeader as RichPageHeader } from "./components/ui/primitives";

/** Primary action — navy / teal in dark mode */
export const btn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-navy-2 px-3.5 py-2 text-sm font-medium text-white hover:bg-navy disabled:opacity-50 dark:bg-teal dark:text-navy dark:hover:brightness-110";
export const btnGhost =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface-2 disabled:opacity-50";
export const field =
  "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-3 outline-none transition-colors hover:border-cyan focus:border-cyan";

/** Compatibility PageHeader used by existing pages */
export function PageHeader({ title, detail, actions }: { title: string; detail?: string; actions?: ReactNode }) {
  return <RichPageHeader eyebrow="IPEOT" title={title} description={detail} actions={actions} />;
}

/** Simple error banner (children-only API used across pages) */
export function Banner({ children }: { children: ReactNode }) {
  return (
    <RichBanner tone="critical" title="Something went wrong" className="mb-4">
      {children}
    </RichBanner>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line bg-surface">
      <EmptyState icon={Inbox} title="Nothing here yet">
        {children}
      </EmptyState>
    </div>
  );
}

export function formatWhen(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

const statusNames: Record<string, string> = {
  plan_scheduled: "Scheduled",
  plan_unscheduled: "Unscheduled",
  hod_endorsed: "HOD endorsed",
  pcc_consolidation: "PCC consolidation",
  hoi_review: "HOI review",
  tac_review: "TAC",
  director_approved: "Director approved",
  published: "Published",
  removed: "Removed / not approved",
  short_term_closed: "Closed (short-term)",
  in_year_approved: "Unscheduled (in-year)",
  department_review: "Department review",
  incharge_review: "In-charge review",
  routed: "Routed to department",
  short_term: "Short-term",
};

export function statusLabel(value: string) {
  return statusNames[value] || value.replaceAll("_", " ");
}

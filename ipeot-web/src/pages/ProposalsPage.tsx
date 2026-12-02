import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { FilePlus2 } from "lucide-react";
import { api, errorText } from "../api";
import { can } from "../access";
import { useSession } from "../auth";
import { Banner as ErrorBanner, statusLabel } from "../ui";
import { Banner, Button, Card, CategoryBadge, EmptyState, IdChip, PageHeader, StatusBadge } from "../components/ui/primitives";

type Row = {
  id: number;
  proposalNumber: string;
  title: string;
  status: string;
  projectCategory: string;
  typeName: string;
  departmentCode: string;
  submittedAt: string | null;
  awpTitle?: string | null;
};

type AwpWindow = {
  cycle: { year: number; title: string; accepting: boolean; daysRemaining: number; filed: number } | null;
  canFileScheduled: boolean;
  message: string;
};

export function ProposalsPage() {
  const session = useSession();
  const query = useQuery({
    queryKey: ["proposals"],
    queryFn: () => api<{ data: Row[] }>("/api/crud/v1/proposals"),
  });
  const awp = useQuery({
    queryKey: ["awp-window"],
    queryFn: () => api<{ data: AwpWindow }>("/api/crud/v1/awp-window"),
  });
  const canWrite = can(session.data?.user, "proposals.write");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Requisition"
        title="Proposals"
        description="Your AWP and in-year requisitions. Open a draft to submit, or start a new L-3 form for scheduled, unscheduled or short-term work."
        actions={
          canWrite ? (
            <Link to="/proposals/new">
              <Button variant="primary" icon={FilePlus2}>
                New proposal
              </Button>
            </Link>
          ) : null
        }
      />

      <Card
        title="Current AWP window"
        subtitle={awp.data?.data.message}
        actions={
          awp.data?.data.cycle ? (
            <StatusBadge tone={awp.data.data.canFileScheduled ? "success" : "warning"}>
              {awp.data.data.canFileScheduled ? `${awp.data.data.cycle.daysRemaining}d left` : "Closed for scheduled"}
            </StatusBadge>
          ) : null
        }
      >
        {awp.data?.data.cycle ? (
          <p className="text-sm text-ink-2">
            <span className="font-semibold text-ink">
              {awp.data.data.cycle.year} · {awp.data.data.cycle.title}
            </span>
            {" · "}
            {awp.data.data.cycle.filed} proposals filed in this cycle.
          </p>
        ) : (
          <Banner tone="info" title="No open cycle">
            Unscheduled and short-term proposals can still be filed.
          </Banner>
        )}
      </Card>

      {query.isError ? <ErrorBanner>{errorText(query.error)}</ErrorBanner> : null}
      {query.data && query.data.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={FilePlus2}
            title="No proposals yet"
            action={
              canWrite ? (
                <Link to="/proposals/new">
                  <Button variant="primary">Start a proposal</Button>
                </Link>
              ) : null
            }
          >
            Use the standard L-3 form to raise scheduled, unscheduled or short-term work.
          </EmptyState>
        </Card>
      ) : null}

      {query.data && query.data.data.length > 0 ? (
        <div className="space-y-3">
          {query.data.data.map((row) => (
            <Link key={row.id} to={`/proposals/${row.id}`} className="block rounded-card border border-line bg-surface p-4 shadow-card transition hover:border-line-strong hover:shadow-pop">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <IdChip>{row.proposalNumber}</IdChip>
                    <CategoryBadge category={row.projectCategory} />
                    <StatusBadge tone={row.status === "draft" ? "neutral" : row.status.includes("reject") || row.status === "removed" ? "critical" : "info"}>
                      {statusLabel(row.status)}
                    </StatusBadge>
                  </div>
                  <p className="mt-2 font-display text-base font-semibold text-ink">{row.title}</p>
                  <p className="mt-1 text-xs text-ink-3">
                    {row.departmentCode} · {row.typeName}
                    {row.awpTitle ? ` · ${row.awpTitle}` : ""}
                  </p>
                </div>
                <span className="text-sm font-medium text-teal-ink">Open</span>
              </div>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

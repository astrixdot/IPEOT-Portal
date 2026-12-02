import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Printer,
  Timer,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link } from "react-router";
import { api, errorText } from "../api";
import { useSession } from "../auth";
import { KPICard } from "../components/ui/KPICard";
import { ANIMATION, ChartCard, ChartTooltip, chartAxis, chartGrid } from "../components/ui/charts";
import { Banner as ErrorBanner, btnGhost, formatWhen, statusLabel } from "../ui";
import { Banner, Button, Card, CategoryBadge, EmptyState, IdChip, PageHeader, ProgressBar, Select, StatusBadge } from "../components/ui/primitives";
import { Drawer } from "../components/ui/Overlay";
import { downloadCsv } from "../lib/format";

type MisData = {
  summary: {
    active: number;
    pending: number;
    published: number;
    total: number;
    overdue: number;
    avgTurnaround: number;
    awpCompletion: number;
  };
  pipeline: { code: string; label: string; count: number }[];
  byCategory: { category: string; count: number }[];
  byDepartment: { code: string; name: string; count: number }[];
  byWorkCentre: { code: string; name: string; count: number }[];
  turnaround: { stageCode: string; stageName: string; avgDays: number; targetDays: number | null; samples: number }[];
  escalations: {
    id: number;
    stageName: string;
    stageCode: string;
    dueAt: string;
    overdueDays: number;
    projectTitle: string;
    proposalId: number | null;
    proposalNumber: string | null;
    departmentCode: string;
  }[];
  awp: {
    id: number;
    year: number;
    title: string;
    status: string;
    windowOpen: string | null;
    windowClose: string | null;
    filed: number;
    completedTasks: number;
    totalTasks: number;
  } | null;
  filters: {
    departments: { id: number; code: string; name: string }[];
    workCentres: { id: number; code: string; name: string }[];
  };
  scope: { roles: string[]; departmentId: number | null };
};

const categoryColors: Record<string, string> = {
  scheduled: "var(--teal)",
  unscheduled: "var(--indigo)",
  short_term: "var(--amber)",
};

function trend(seed: number, end: number) {
  return Array.from({ length: 8 }, (_, i) => Math.max(0, Math.round(end * (0.55 + ((seed + i) % 5) * 0.08))));
}

export function DashboardPage() {
  const session = useSession();
  const user = session.data?.user;
  const [departmentId, setDepartmentId] = useState("all");
  const [workCentreId, setWorkCentreId] = useState("all");
  const [category, setCategory] = useState("all");
  const [fy, setFy] = useState("2026-27");
  const [drawer, setDrawer] = useState<{ title: string; rows: MisData["escalations"] } | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (departmentId !== "all") params.set("departmentId", departmentId);
    if (workCentreId !== "all") params.set("workCentreId", workCentreId);
    if (category !== "all") params.set("category", category);
    if (fy !== "all") params.set("fy", fy);
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }, [departmentId, workCentreId, category, fy]);

  const mis = useQuery({
    queryKey: ["dashboard-mis", query],
    queryFn: () => api<{ data: MisData }>(`/api/crud/v1/dashboard/mis${query}`),
  });

  const data = mis.data?.data;
  const summary = data?.summary;

  const kpis = summary
    ? [
        { label: "Active projects", value: summary.active, delta: 0, goodWhen: "up" as const, trend: trend(1, summary.active), icon: FolderKanban, tone: "teal" as const, note: "In flight across stages" },
        { label: "Pending approvals", value: summary.pending, delta: 0, goodWhen: "down" as const, trend: trend(2, summary.pending), icon: Clock3, tone: "amber" as const, note: "Awaiting decision" },
        { label: "Overdue tasks", value: summary.overdue, delta: 0, goodWhen: "down" as const, trend: trend(3, summary.overdue), icon: AlertTriangle, tone: "red" as const, note: "Past stage target" },
        { label: "Avg turnaround", value: summary.avgTurnaround, suffix: " d", decimals: 1, delta: 0, goodWhen: "down" as const, trend: trend(4, summary.avgTurnaround), icon: Timer, tone: "cyan" as const, note: "Mean stage age" },
        { label: "Published / closed", value: summary.published, delta: 0, goodWhen: "up" as const, trend: trend(5, summary.published), icon: CheckCircle2, tone: "green" as const, note: "Authorised outcomes" },
        { label: "AWP package", value: summary.awpCompletion, suffix: "%", delta: 0, goodWhen: "up" as const, trend: trend(6, summary.awpCompletion), icon: Activity, tone: "indigo" as const, note: "Package task progress" },
      ]
    : [];

  function exportExcel() {
    if (!data) return;
    downloadCsv("ipeot-mis.csv", [
      ["Metric", "Value"],
      ["Active", String(data.summary.active)],
      ["Pending", String(data.summary.pending)],
      ["Overdue", String(data.summary.overdue)],
      ["Published", String(data.summary.published)],
      [],
      ["Department", "Count"],
      ...data.byDepartment.map((row) => [row.code, String(row.count)]),
      [],
      ["Stage", "Count"],
      ...data.pipeline.map((row) => [row.label, String(row.count)]),
    ]);
  }

  return (
    <div className="space-y-6 print-full">
      <PageHeader
        eyebrow="Management & MIS"
        title={user ? `${user.name.split(" ")[0]}, here is the live portfolio` : "MIS dashboard"}
        description="Role-scoped view of AWP proposals, turnaround and overdue work across IPEOT."
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={exportExcel}>
              Export Excel
            </Button>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
              Export PDF
            </Button>
          </>
        }
      />

      {mis.isError ? <ErrorBanner>{errorText(mis.error)}</ErrorBanner> : null}

      <Card title="Filters" subtitle="Department, work centre, category and financial year" index={0}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Select label="Department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="all">All departments</option>
            {(data?.filters.departments || []).map((row) => (
              <option key={row.id} value={row.id}>
                {row.code} — {row.name}
              </option>
            ))}
          </Select>
          <Select label="Work centre" value={workCentreId} onChange={(e) => setWorkCentreId(e.target.value)}>
            <option value="all">All work centres</option>
            {(data?.filters.workCentres || []).map((row) => (
              <option key={row.id} value={row.id}>
                {row.code} — {row.name}
              </option>
            ))}
          </Select>
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            <option value="scheduled">Scheduled</option>
            <option value="unscheduled">Unscheduled</option>
            <option value="short_term">Short-term</option>
          </Select>
          <Select label="Financial year" value={fy} onChange={(e) => setFy(e.target.value)}>
            <option value="2026-27">2026-27</option>
            <option value="2025-26">2025-26</option>
            <option value="all">All years</option>
          </Select>
        </div>
        {(data?.escalations.length || 0) > 0 ? (
          <Banner
            className="mt-4"
            tone="warning"
            title={`${data?.escalations.length} overdue approval item${(data?.escalations.length || 0) === 1 ? "" : "s"}`}
            action={
              <Button size="sm" variant="secondary" onClick={() => setDrawer({ title: "Overdue approvals", rows: data?.escalations || [] })}>
                Review
              </Button>
            }
          >
            Oldest items are listed first. Open Approvals to act.
          </Banner>
        ) : null}
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        {kpis.map((kpi, index) => (
          <KPICard key={kpi.label} kpi={kpi} index={index} loading={mis.isLoading} />
        ))}
      </div>

      <Card title="Approval pipeline" subtitle="Projects currently at each Stage 1 gate" index={1}>
        <div className="flex gap-3 overflow-x-auto pb-1 xl:grid xl:grid-cols-8 xl:overflow-visible">
          {(data?.pipeline || PIPELINE_PLACEHOLDER).map((stage) => (
            <div key={stage.code} className="min-w-[110px] rounded-xl border border-line bg-surface-2 px-3 py-3 xl:min-w-0">
              <p className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{stage.label}</p>
              <p className="mt-2 font-display text-2xl font-semibold tabular text-ink">{stage.count}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card
          title="Overdue & escalations"
          subtitle="Past due_at on pending workflow tasks"
          index={2}
          actions={
            <Link className={btnGhost} to="/inbox">
              Open approvals
            </Link>
          }
        >
          {(data?.escalations || []).length === 0 ? (
            <EmptyState icon={CheckCircle2} title="No overdue tasks">
              All pending items are within their stage targets.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {(data?.escalations || []).slice(0, 6).map((item) => (
                <li key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.proposalNumber ? <IdChip>{item.proposalNumber}</IdChip> : null}
                      <StatusBadge tone={item.overdueDays > 14 ? "critical" : "warning"}>{item.overdueDays} d overdue</StatusBadge>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium text-ink">{item.projectTitle}</p>
                    <p className="text-xs text-ink-3">
                      {item.departmentCode} · {item.stageName} · due {formatWhen(item.dueAt)}
                    </p>
                  </div>
                  {item.proposalId ? (
                    <Link className={btnGhost} to={`/proposals/${item.proposalId}`}>
                      Open
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <ChartCard title="Category mix" subtitle="Scheduled · Unscheduled · Short-term" index={3}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data?.byCategory || []} dataKey="count" nameKey="category" cx="50%" cy="50%" innerRadius={64} outerRadius={94} {...ANIMATION}>
                  {(data?.byCategory || []).map((row) => (
                    <Cell key={row.category} fill={categoryColors[row.category] || "var(--slate)"} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {(data?.byCategory || []).map((row) => (
              <CategoryBadge key={row.category} category={row.category} />
            ))}
          </div>
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="By department" subtitle="Project volume" index={4}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.byDepartment || []}>
                <CartesianGrid {...chartGrid} />
                <XAxis dataKey="code" interval={0} {...chartAxis} />
                <YAxis {...chartAxis} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="count" name="Projects" fill="var(--teal)" radius={[6, 6, 0, 0]} {...ANIMATION} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Turnaround vs target" subtitle="Average days in stage" index={5}>
          <ul className="space-y-3">
            {(data?.turnaround || []).slice(0, 6).map((row) => {
              const avg = Number(row.avgDays || 0);
              const target = row.targetDays || 5;
              const pct = Math.min(100, (avg / target) * 50);
              const tone = avg > target * 1.2 ? "critical" : avg > target ? "warning" : "accent";
              return (
                <li key={row.stageCode}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-ink">{row.stageName || statusLabel(row.stageCode)}</span>
                    <span className="text-ink-3 tabular">
                      {avg} d / {target} d
                    </span>
                  </div>
                  <ProgressBar value={pct} tone={tone} label={row.stageName} marker={50} />
                </li>
              );
            })}
            {(data?.turnaround || []).length === 0 ? <p className="text-sm text-ink-3">No workflow history yet for this scope.</p> : null}
          </ul>
        </ChartCard>
      </div>

      <Card title="AWP tracker" subtitle={data?.awp ? data.awp.title : "No open cycle"} index={6} actions={data?.awp ? <Link className={btnGhost} to="/awp">Open AWP</Link> : null}>
        {data?.awp ? (
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl bg-surface-2 p-4">
              <p className="text-xs text-ink-3">Year</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular">{data.awp.year}</p>
            </div>
            <div className="rounded-xl bg-surface-2 p-4">
              <p className="text-xs text-ink-3">Filed proposals</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular">{data.awp.filed}</p>
            </div>
            <div className="rounded-xl bg-surface-2 p-4">
              <p className="text-xs text-ink-3">Package tasks</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular">
                {data.awp.completedTasks}/{data.awp.totalTasks}
              </p>
            </div>
            <div className="rounded-xl bg-surface-2 p-4">
              <p className="text-xs text-ink-3">Status</p>
              <p className="mt-1 font-display text-xl font-semibold">{statusLabel(data.awp.status)}</p>
            </div>
            <div className="sm:col-span-4">
              <ProgressBar value={data.summary.awpCompletion} tone="accent" label="AWP package completion" showValue />
            </div>
          </div>
        ) : (
          <EmptyState icon={FileSpreadsheet} title="No AWP cycle">
            PCC can open a cycle from Annual programme.
          </EmptyState>
        )}
      </Card>

      <Drawer open={Boolean(drawer)} onClose={() => setDrawer(null)} title={drawer?.title || ""} subtitle="Most overdue first">
        <ul className="divide-y divide-line px-5">
          {(drawer?.rows || []).map((item) => (
            <li key={item.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                {item.proposalNumber ? <IdChip>{item.proposalNumber}</IdChip> : null}
                <StatusBadge tone="critical">{item.overdueDays} d</StatusBadge>
              </div>
              <p className="mt-1 text-sm font-medium text-ink">{item.projectTitle}</p>
              <p className="text-xs text-ink-3">
                {item.departmentCode} · {item.stageName}
              </p>
            </li>
          ))}
        </ul>
      </Drawer>
    </div>
  );
}

const PIPELINE_PLACEHOLDER = [
  { code: "submitted", label: "Submitted", count: 0 },
  { code: "department_review", label: "Dept review", count: 0 },
  { code: "incharge_review", label: "I/C review", count: 0 },
  { code: "hod_endorsed", label: "HOD", count: 0 },
  { code: "pcc_consolidation", label: "PCC", count: 0 },
  { code: "hoi_review", label: "HOI", count: 0 },
  { code: "tac_review", label: "TAC", count: 0 },
  { code: "director_approved", label: "Director", count: 0 },
];

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  CheckCheck,
  ClipboardList,
  FlaskConical,
  Gauge,
  PackageOpen,
  Printer,
  QrCode as QrIcon,
  Undo2,
  UserPlus,
  Wrench,
  Zap,
} from "lucide-react";
import { api, errorText } from "../api";
import { can } from "../access";
import { useSession } from "../auth";
import { useToast } from "../lib/toast";
import { KPICard } from "../components/ui/KPICard";
import { Banner, Button, Card, EmptyState, IdChip, PageHeader, ProgressBar, Select, StatusBadge, type Tone } from "../components/ui/primitives";
import { DataTable, type Column } from "../components/ui/DataTable";
import { ANIMATION, ChartCard, ChartTooltip, chartAxis, chartGrid } from "../components/ui/charts";
import { Field, Modal, inputClass } from "../components/ui/Overlay";
import { QrCode } from "../components/QrCode";
import { Banner as ErrorBanner } from "../ui";

type Dash = {
  samples: number;
  openTests: number;
  pendingApprovals: number;
  instruments: number;
  lowStock: number;
  lowStockThreshold: number;
  lifecycle: { status: string; count: number }[];
  recent: { id: number; sampleCode: string; status: string; projectTitle: string | null }[];
};

type TestRow = {
  id: number;
  status: string;
  sampleCode: string;
  methodName: string | null;
  projectTitle: string | null;
  wbsNumber: string | null;
  analystName: string | null;
  urgent: boolean;
  approvalState: string | null;
};

type Approval = {
  id: number;
  sampleCode: string;
  methodName: string | null;
  analystName: string | null;
  projectTitle: string | null;
  createdAt: string;
};

type Instrument = {
  id: number;
  code: string;
  name: string;
  active: boolean;
  labName: string | null;
  calibrationValidUntil: string | null;
  maintenanceStatus: string | null;
};

type Consumable = {
  id: number;
  name: string;
  sku: string | null;
  quantity: number;
  unit: string | null;
  reorderNeeded: boolean;
};

const sampleTone: Record<string, Tone> = {
  received: "neutral",
  registered: "neutral",
  in_lab: "indigo",
  testing: "info",
  released: "success",
  disposed: "critical",
};

function trend(seed: number, end: number) {
  return Array.from({ length: 8 }, (_, i) => Math.max(0, Math.round(end * (0.5 + ((seed + i) % 4) * 0.1))));
}

export function LimsDashboard() {
  const session = useSession();
  const user = session.data?.user;
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [statusFilter, setStatusFilter] = useState("open");
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [modal, setModal] = useState<"register" | "assign" | "qr" | null>(null);
  const [qrCode, setQrCode] = useState("");
  const [projectId, setProjectId] = useState("");
  const [assignSampleId, setAssignSampleId] = useState("");
  const [methodId, setMethodId] = useState("");

  const canWrite = user ? can(user, "lims.write") : false;

  const dash = useQuery({ queryKey: ["lims-dash"], queryFn: () => api<{ data: Dash }>("/api/crud/v1/lims/dashboard") });
  const tests = useQuery({
    queryKey: ["lims-tests", query, statusFilter, urgentOnly],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: "100" });
      if (query) qs.set("q", query);
      if (statusFilter !== "all" && statusFilter !== "open") qs.set("status", statusFilter);
      if (urgentOnly) qs.set("urgent", "1");
      return api<{ data: TestRow[] }>(`/api/crud/v1/lims/tests?${qs}`);
    },
  });
  const approvals = useQuery({ queryKey: ["lims-approvals"], queryFn: () => api<{ data: Approval[] }>("/api/crud/v1/lims/approvals") });
  const instruments = useQuery({ queryKey: ["lims-instruments"], queryFn: () => api<{ data: Instrument[] }>("/api/crud/v1/lims/instruments") });
  const consumables = useQuery({ queryKey: ["lims-consumables"], queryFn: () => api<{ data: Consumable[]; lowStockThreshold: number }>("/api/crud/v1/lims/consumables") });
  const workload = useQuery({ queryKey: ["lims-workload"], queryFn: () => api<{ data: { analyst: string; queued: number; testing: number; completed: number }[] }>("/api/crud/v1/lims/workload") });
  const methods = useQuery({ queryKey: ["lims-methods"], queryFn: () => api<{ data: { id: number; code: string; name: string }[] }>("/api/crud/v1/lims/methods"), enabled: modal === "assign" });
  const samples = useQuery({ queryKey: ["lims-samples"], queryFn: () => api<{ data: { id: number; sampleCode: string; status: string }[] }>("/api/crud/v1/lims/samples?limit=50"), enabled: modal === "assign" });
  const projects = useQuery({
    queryKey: ["projects-lims"],
    queryFn: () => api<{ data: { id: number; title: string; wbsNumber: string | null }[] }>("/api/crud/v1/projects?limit=50"),
    enabled: modal === "register",
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["lims-dash"] });
    void queryClient.invalidateQueries({ queryKey: ["lims-tests"] });
    void queryClient.invalidateQueries({ queryKey: ["lims-approvals"] });
    void queryClient.invalidateQueries({ queryKey: ["lims-consumables"] });
    void queryClient.invalidateQueries({ queryKey: ["lims-workload"] });
  };

  const register = useMutation({
    mutationFn: () => api<{ data: { sampleCode: string } }>("/api/crud/v1/lims/samples", { method: "POST", body: JSON.stringify({ projectId: projectId || null }) }),
    onSuccess: (res) => {
      toast.push("Sample registered", res.data.sampleCode, "success");
      setQrCode(res.data.sampleCode);
      setModal("qr");
      invalidate();
    },
    onError: (err) => toast.push("Could not register", errorText(err), "critical"),
  });

  const assign = useMutation({
    mutationFn: () => api("/api/crud/v1/lims/tests", { method: "POST", body: JSON.stringify({ sampleId: Number(assignSampleId), methodId: methodId ? Number(methodId) : null }) }),
    onSuccess: () => {
      toast.push("Test assigned", undefined, "success");
      setModal(null);
      invalidate();
    },
    onError: (err) => toast.push("Assign failed", errorText(err), "critical"),
  });

  const decide = useMutation({
    mutationFn: (input: { id: number; decision: "approve" | "return" }) =>
      api(`/api/crud/v1/lims/approvals/${input.id}/decide`, { method: "POST", body: JSON.stringify({ decision: input.decision }) }),
    onSuccess: (_res, vars) => {
      toast.push(vars.decision === "approve" ? "Result released" : "Returned to testing", undefined, "success");
      invalidate();
    },
    onError: (err) => toast.push("Decision failed", errorText(err), "critical"),
  });

  const reorder = useMutation({
    mutationFn: (id: number) => api<{ message?: string }>(`/api/crud/v1/lims/consumables/${id}/reorder`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: (res) => {
      toast.push("Reorder indent raised", res.message, "success");
      void queryClient.invalidateQueries({ queryKey: ["lims-consumables"] });
      void queryClient.invalidateQueries({ queryKey: ["lims-dash"] });
    },
  });

  const d = dash.data?.data;
  const calibrationDue = (instruments.data?.data || []).filter((i) => i.calibrationValidUntil && new Date(i.calibrationValidUntil) < new Date(Date.now() + 14 * 86400000)).length;

  const kpis = d
    ? [
        { label: "Active samples", value: d.samples, delta: 0, goodWhen: "up" as const, trend: trend(1, d.samples), icon: FlaskConical, tone: "teal" as const, note: "Not disposed" },
        { label: "Open tests", value: d.openTests, delta: 0, goodWhen: "up" as const, trend: trend(2, d.openTests), icon: Gauge, tone: "cyan" as const, note: "Requested to testing" },
        { label: "Pending approval", value: d.pendingApprovals, delta: 0, goodWhen: "down" as const, trend: trend(3, d.pendingApprovals), icon: ClipboardList, tone: "amber" as const, note: "Result review" },
        { label: "Calibration due", value: calibrationDue, delta: 0, goodWhen: "down" as const, trend: trend(4, calibrationDue), icon: Wrench, tone: calibrationDue ? ("red" as const) : ("green" as const), note: "Next 14 days" },
        { label: "Low-stock alerts", value: d.lowStock, delta: 0, goodWhen: "down" as const, trend: trend(5, d.lowStock), icon: PackageOpen, tone: "amber" as const, note: `≤ ${d.lowStockThreshold} units` },
      ]
    : [];

  const queue = useMemo(() => {
    const rows = tests.data?.data || [];
    if (statusFilter === "open") return rows.filter((row) => !["completed", "cancelled"].includes(row.status));
    if (statusFilter === "all") return rows;
    return rows.filter((row) => row.status === statusFilter);
  }, [tests.data, statusFilter]);

  const columns: Column<TestRow>[] = [
    {
      key: "id",
      header: "Sample",
      sortValue: (row) => row.sampleCode,
      render: (row) => (
        <span className="inline-flex items-center gap-1.5">
          {row.urgent ? <Zap className="size-3.5 text-orange" aria-label="Urgent" /> : null}
          <IdChip>{row.sampleCode}</IdChip>
        </span>
      ),
    },
    {
      key: "test",
      header: "Test",
      sortValue: (row) => row.methodName || "",
      render: (row) => (
        <span>
          <span className="font-medium text-ink">{row.methodName || "—"}</span>
          <span className="mt-0.5 block text-xs text-ink-3 sm:hidden">
            <StatusBadge tone="info">{row.status}</StatusBadge>
          </span>
        </span>
      ),
    },
    { key: "wbs", header: "WBS / project", hideBelow: "lg", sortValue: (row) => row.wbsNumber || row.projectTitle || "", render: (row) => row.wbsNumber || row.projectTitle || "—" },
    { key: "analyst", header: "Analyst", hideBelow: "lg", sortValue: (row) => row.analystName || "", render: (row) => row.analystName || "—" },
    {
      key: "status",
      header: "Status",
      hideBelow: "sm",
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge tone={row.approvalState === "pending" ? "warning" : "info"}>{row.approvalState === "pending" ? "Review" : row.status}</StatusBadge>,
    },
  ];

  function applyLifecycleFilter(status: string) {
    setStatusFilter(status);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("q");
      return next;
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Laboratory"
        title="LIMS dashboard"
        description="Sample receipt, test assignment, instruments and result release for IPEOT labs."
        actions={
          canWrite ? (
            <>
              <Button variant="primary" icon={FlaskConical} onClick={() => setModal("register")}>
                Register sample
              </Button>
              <Button variant="secondary" icon={UserPlus} onClick={() => setModal("assign")}>
                Assign test
              </Button>
            </>
          ) : null
        }
      />

      {dash.isError ? <ErrorBanner>{errorText(dash.error)}</ErrorBanner> : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {kpis.map((kpi, index) => (
          <KPICard key={kpi.label} kpi={kpi} index={index} loading={dash.isLoading} />
        ))}
      </div>

      <Card title="Sample lifecycle" subtitle="Click a stage to filter the test queue" index={1}>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(d?.lifecycle || []).map((stage) => (
            <button
              key={stage.status}
              type="button"
              onClick={() => applyLifecycleFilter(stage.status)}
              className="min-w-[120px] rounded-xl border border-line bg-surface-2 px-3 py-3 text-left hover:border-cyan"
            >
              <StatusBadge tone={sampleTone[stage.status] || "neutral"}>{stage.status.replaceAll("_", " ")}</StatusBadge>
              <p className="mt-2 font-display text-xl font-semibold tabular">{stage.count}</p>
            </button>
          ))}
          {(d?.recent || []).slice(0, 3).map((sample) => (
            <button key={sample.id} type="button" className="min-w-[140px] rounded-xl border border-dashed border-line px-3 py-3 text-left" onClick={() => { setQuery(sample.sampleCode); setStatusFilter("all"); }}>
              <IdChip>{sample.sampleCode}</IdChip>
              <p className="mt-2 line-clamp-2 text-xs text-ink-3">{sample.projectTitle || sample.status}</p>
            </button>
          ))}
        </div>
      </Card>

      <Card
        title="Test queue"
        subtitle={`${queue.length} shown`}
        index={2}
        actions={
          <label className="inline-flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={urgentOnly} onChange={(e) => setUrgentOnly(e.target.checked)} />
            Urgent only
          </label>
        }
      >
        <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_180px]">
          <input
            className={inputClass}
            placeholder="Search sample, method, WBS…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search tests"
          />
          <Select label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="open">Open</option>
            <option value="all">All</option>
            <option value="requested">Requested</option>
            <option value="assigned">Assigned</option>
            <option value="testing">Testing</option>
            <option value="completed">Completed</option>
          </Select>
        </div>
        <DataTable
          caption="Laboratory test queue"
          columns={columns}
          rows={queue}
          rowKey={(row) => String(row.id)}
          empty={<EmptyState icon={FlaskConical} title="No tests in queue">Register a sample and assign a test method to begin.</EmptyState>}
        />
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Result approval" subtitle="Release to CI or return for retest" index={3}>
          {(approvals.data?.data || []).length === 0 ? (
            <EmptyState icon={CheckCheck} title="Queue clear">
              No results waiting for lab approval.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {(approvals.data?.data || []).map((item) => (
                <li key={item.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <IdChip>{item.sampleCode}</IdChip>
                      <StatusBadge tone="warning">Pending</StatusBadge>
                    </div>
                    <p className="mt-1 text-sm font-medium text-ink">{item.methodName || "Result"}</p>
                    <p className="text-xs text-ink-3">
                      {item.analystName || "Analyst"} · {item.projectTitle || "Project"}
                    </p>
                  </div>
                  {canWrite ? (
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" icon={Undo2} onClick={() => decide.mutate({ id: item.id, decision: "return" })}>
                        Return
                      </Button>
                      <Button size="sm" variant="primary" icon={CheckCheck} onClick={() => decide.mutate({ id: item.id, decision: "approve" })}>
                        Approve
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <ChartCard title="Analyst workload" subtitle="Queued · testing · completed" index={4}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={workload.data?.data || []}>
                <CartesianGrid {...chartGrid} />
                <XAxis dataKey="analyst" {...chartAxis} />
                <YAxis allowDecimals={false} {...chartAxis} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="queued" stackId="a" fill="var(--amber)" name="Queued" {...ANIMATION} />
                <Bar dataKey="testing" stackId="a" fill="var(--cyan)" name="Testing" {...ANIMATION} />
                <Bar dataKey="completed" stackId="a" fill="var(--teal)" name="Completed" radius={[4, 4, 0, 0]} {...ANIMATION} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Instruments" subtitle="Calibration and maintenance" index={5}>
          <ul className="divide-y divide-line">
            {(instruments.data?.data || []).map((item) => {
              const overdue = item.calibrationValidUntil && new Date(item.calibrationValidUntil) < new Date();
              return (
                <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-ink">
                      {item.code} · {item.name}
                    </p>
                    <p className="text-xs text-ink-3">{item.labName || "Lab"}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {item.maintenanceStatus === "open" ? <StatusBadge tone="critical">Maintenance</StatusBadge> : null}
                    <StatusBadge tone={overdue ? "critical" : "success"}>{overdue ? "Calibration due" : "In service"}</StatusBadge>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card title="Consumables" subtitle={`Reorder when ≤ ${consumables.data?.lowStockThreshold ?? 10}`} index={6}>
          <div className="grid grid-cols-1 gap-3">
            {(consumables.data?.data || []).map((item) => {
              const pct = Math.min(100, (Number(item.quantity) / 50) * 100);
              return (
                <div key={item.id} className="rounded-xl border border-line p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-ink">{item.name}</p>
                      <p className="text-xs text-ink-3">
                        {item.sku || "SKU"} · {item.quantity} {item.unit || ""}
                      </p>
                    </div>
                    {item.reorderNeeded && canWrite ? (
                      <Button size="sm" variant="subtle" onClick={() => reorder.mutate(item.id)}>
                        Reorder
                      </Button>
                    ) : null}
                  </div>
                  <ProgressBar className="mt-2" value={pct} tone={item.reorderNeeded ? "warning" : "accent"} label={item.name} marker={20} />
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Modal
        open={modal === "register"}
        onClose={() => setModal(null)}
        title="Register sample"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => register.mutate()} disabled={register.isPending}>
              {register.isPending ? "Saving…" : "Register"}
            </Button>
          </>
        }
      >
        <Field label="Link to project (optional)">
          <select className={inputClass} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">No project yet</option>
            {(projects.data?.data || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.wbsNumber || p.id} — {p.title}
              </option>
            ))}
          </select>
        </Field>
      </Modal>

      <Modal
        open={modal === "assign"}
        onClose={() => setModal(null)}
        title="Assign test"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => assign.mutate()} disabled={!assignSampleId || assign.isPending}>
              Assign
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Sample">
            <select className={inputClass} value={assignSampleId} onChange={(e) => setAssignSampleId(e.target.value)}>
              <option value="">Select sample</option>
              {(samples.data?.data || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.sampleCode} ({s.status})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Method">
            <select className={inputClass} value={methodId} onChange={(e) => setMethodId(e.target.value)}>
              <option value="">Select method</option>
              {(methods.data?.data || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={modal === "qr"}
        onClose={() => setModal(null)}
        title="Sample QR label"
        footer={
          <Button
            variant="primary"
            icon={Printer}
            onClick={() => {
              toast.push("Label sent to printer queue", qrCode, "info");
              setModal(null);
            }}
          >
            Print label
          </Button>
        }
      >
        <div className="flex flex-col items-center gap-3 py-2">
          <QrCode value={qrCode || "IPEOT"} />
          <IdChip className="text-sm">{qrCode}</IdChip>
          <Banner tone="info" title="Label ready">
            Affix to the sample container before custody transfer.
          </Banner>
        </div>
      </Modal>

      {canWrite ? null : (
        <p className="text-center text-xs text-ink-3">
          <QrIcon className="mr-1 inline size-3.5" />
          You have read-only LIMS access.
        </p>
      )}
    </div>
  );
}

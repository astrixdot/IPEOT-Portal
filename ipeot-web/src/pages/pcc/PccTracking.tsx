import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { isPccCoordinator } from "../../access";
import { useSession } from "../../auth";
import { Banner } from "../../ui";
import { Sheet, Stats, Tabs, Tag, fmtDate } from "../masters/parts";
import { PCC, TitleCell, Where, ageDays, join, plural, positionName, span, useSend, type Row } from "./kit";

type Turn = { id: number; code: string; stage: string; target: number | null; visits: number; proposals: number; pending: number; average: number | null; longest: number | null; late: number };

/** The reports beside the register: what is waiting, how long each stage takes, and how each AWP stands. */
export function Tracking({ report }: { report: "pending" | "turnaround" | "progress" }) {
  const query = useQuery({ queryKey: ["pcc-tracking"], queryFn: () => api<{ rows: Row[]; turnaround: Turn[] }>(`${PCC}/tracking`) });
  if (query.isError) return <Banner>{errorText(query.error)}</Banner>;
  if (!query.data) return <p className="text-sm text-ink-3">Loading…</p>;
  const { rows, turnaround } = query.data;
  return <div className="md-gap">{report === "pending" ? <Pending rows={rows.filter((row) => row.taskId)} /> : report === "turnaround" ? <Turnaround rows={turnaround} /> : <Progress rows={rows} />}</div>;
}

function Pending({ rows }: { rows: Row[] }) {
  const keeper = isPccCoordinator(useSession().data?.user);
  const send = useSend<{ reminded: number; told: number }>();
  const [busy, setBusy] = useState<number | null>(null);
  const remind = (row: Row, escalate: boolean) => {
    setBusy(row.id);
    send.mutate({ path: `/pending/${row.id}/remind`, body: { escalate }, done: (out) => (out.told ? "Escalated to the Head of Institute." : `Reminder sent to ${plural(out.reminded, "officer")}.`) }, { onSettled: () => setBusy(null) });
  };
  const late = (row: Row) => Boolean(row.dueAt && Date.parse(row.dueAt) < Date.now());
  return (
    <>
      <Stats items={[[rows.length, "Pending now"], [rows.filter(late).length, "Past the target"], [rows.filter((row) => ageDays(row.arrivedAt) > 7).length, "Waiting over 7 days"], [rows.filter((row) => row.escalations).length, "Escalated"]]} />
      <Sheet file="pending-items" unit={["item", "items"]} rows={[...rows].sort((a, b) => ageDays(b.arrivedAt) - ageDays(a.arrivedAt))} empty="Nothing is pending at any stage." columns={[
        { head: "Proposal", value: (row: Row) => row.title, cell: (row) => <TitleCell id={row.id} title={row.title} sub={join(row.no, row.centre)} /> },
        { head: "Waiting at", value: (row) => positionName(row.position), cell: (row) => <Where code={row.position} /> },
        { head: "Department", value: (row) => row.dept, className: "mono" },
        { head: "Days waiting", value: (row) => ageDays(row.arrivedAt), className: "mono" },
        { head: "Due", value: (row) => row.dueAt, cell: (row) => <span className={late(row) ? "md-late" : ""}>{row.dueAt ? fmtDate(row.dueAt) : "No target set"}</span>, className: "mono" },
        { head: "Last reminder", value: (row) => row.remindedAt, cell: (row) => <>{fmtDate(row.remindedAt)}{row.escalations ? <Tag tone="red">Escalated</Tag> : null}</>, className: "mono" },
        { head: "", className: "act", cell: (row) => (keeper && row.position !== "PCC" ? <><button type="button" className="md-btn sm" disabled={busy === row.id} onClick={() => remind(row, false)}>Remind</button> {late(row) ? <button type="button" className="md-btn sm" disabled={busy === row.id} onClick={() => remind(row, true)}>Escalate</button> : null}</> : null) },
      ]} />
    </>
  );
}

function Turnaround({ rows }: { rows: Turn[] }) {
  return (
    <Sheet file="turnaround" unit={["stage", "stages"]} rows={rows} sortable={false} empty="No proposal has moved through the workflow on the portal yet. Times appear here from the first one." columns={[
      { head: "Stage", value: (row: Turn) => row.stage, className: "name" },
      { head: "Target", value: (row) => span(row.target), cell: (row) => (row.target ? span(row.target) : "Not set") },
      { head: "Average time", value: (row) => span(row.average), cell: (row) => <span className={row.target && row.average && row.average > row.target ? "md-late" : ""}>{span(row.average)}</span> },
      { head: "Longest", value: (row) => span(row.longest) },
      { head: "Proposals", value: (row) => row.proposals, className: "mono" },
      { head: "Visits", value: (row) => row.visits, className: "mono" },
      { head: "Pending now", value: (row) => row.pending, className: "mono" },
      { head: "Past the target", value: (row) => row.late, className: "mono" },
    ]} />
  );
}

function group<T>(rows: Row[], key: (row: Row) => string | null, build: (name: string, rows: Row[], index: number) => T) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) { const name = key(row); if (name) groups.set(name, [...(groups.get(name) || []), row]); }
  return [...groups].map(([name, list], index) => build(name, list, index + 1));
}

function Progress({ rows }: { rows: Row[] }) {
  const [by, setBy] = useState<"year" | "dept" | "centre">("year");
  const lines = group(rows, (row) => row[by] || "Not set", (name, list, id) => {
    const n = (...codes: string[]) => list.filter((row) => codes.includes(row.position)).length;
    return { id, name, all: list.length, review: n("PCC", "REVIEW", "HOD", "IC", "AUTHORISATION", "TAC"), returned: n("RETURNED"), approved: n("APPROVED"), no: n("REJECTED") };
  }).sort((a, b) => (by === "centre" ? b.all - a.all : a.name.localeCompare(b.name)));
  type Line = (typeof lines)[number];
  return (
    <Sheet file="awp-progress" unit={by === "year" ? ["year", "years"] : by === "dept" ? ["department", "departments"] : ["work centre", "work centres"]} rows={lines} empty="No proposal matches these filters."
      tools={<Tabs look="chips" label="Group by" value={by} onChange={(id) => setBy(id as typeof by)} items={[{ id: "year", label: "AWP year" }, { id: "dept", label: "Department" }, { id: "centre", label: "Work centre" }]} />}
      columns={[
        { head: by === "year" ? "AWP year" : by === "dept" ? "Department" : "Work centre", value: (row: Line) => row.name, className: "name" },
        { head: "Proposals", value: (row) => row.all, className: "mono" }, { head: "Under review", value: (row) => row.review, className: "mono" }, { head: "Approved", value: (row) => row.approved, className: "mono" },
        { head: "Returned", value: (row) => row.returned, className: "mono" }, { head: "Not approved", value: (row) => row.no, className: "mono" },
      ]} />
  );
}

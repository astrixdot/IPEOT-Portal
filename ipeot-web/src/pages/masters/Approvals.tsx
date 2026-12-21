import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { formatWhen } from "../../ui";
import { Drawer, Sheet, Tabs, Tag } from "./parts";
import type { Change } from "./types";

const STATUS = { PENDING: ["Pending", "gold"], APPROVED: ["Approved", "green"], REJECTED: ["Not approved", "red"], WITHDRAWN: ["Withdrawn", "line"] } as const;

export function Approvals({ rows, onOpen }: { rows: Change[]; onOpen: (id: number) => void }) {
  const mine = rows.filter((row) => row.canDecide);
  const [tab, setTab] = useState(mine.length ? "mine" : "pending");
  const lists: Record<string, Change[]> = { mine, pending: rows.filter((row) => row.status === "PENDING"), decided: rows.filter((row) => row.status !== "PENDING") };
  return (
    <>
      <Tabs look="toggle" label="Requests" value={tab} onChange={setTab} items={[...(mine.length ? [{ id: "mine", label: "For you to decide", count: mine.length }] : []), { id: "pending", label: "Pending", count: lists.pending.length }, { id: "decided", label: "Decided", count: lists.decided.length }]} />
      <Sheet
        key={tab}
        file="approvals"
        unit={["request", "requests"]}
        rows={lists[tab] || lists.pending}
        empty={tab === "decided" ? "No request has been decided yet." : "Nothing is waiting for approval."}
        columns={[
          { head: "Change", value: (row) => row.summary, cell: (row) => <button type="button" className="md-text left" onClick={() => onOpen(row.id)}>{row.summary}</button> },
          { head: "Requested by", value: (row) => row.requestedByName },
          { head: "On", value: (row) => row.requestedAt, cell: (row) => formatWhen(row.requestedAt) },
          tab === "decided" ? { head: "Decided by", value: (row: Change) => row.decidedByName } : { head: "Approver", value: (row: Change) => row.approver },
          { head: "Status", value: (row) => STATUS[row.status][0], cell: (row) => <Tag tone={STATUS[row.status][1]}>{STATUS[row.status][0]}</Tag> },
        ]}
      />
    </>
  );
}

export function ChangeDrawer({ change, onDone, onClose }: { change: Change; onDone: (message: string) => void; onClose: () => void }) {
  const [remarks, setRemarks] = useState("");
  const [problem, setProblem] = useState("");
  const decide = useMutation({
    mutationFn: (decision: "approve" | "reject") => api(`/api/crud/v1/admin/changes/${change.id}/decision`, { method: "POST", body: JSON.stringify({ decision, remarks }) }),
    onSuccess: (_data, decision) => onDone(decision === "approve" ? "Approved. The change is now in use." : "Not approved. The requester has been told."),
    onError: (err) => setProblem(errorText(err)),
  });
  const withdraw = useMutation({
    mutationFn: () => api(`/api/crud/v1/admin/changes/${change.id}/withdraw`, { method: "POST", body: "{}" }),
    onSuccess: () => onDone("Request withdrawn."),
    onError: (err) => setProblem(errorText(err)),
  });
  const busy = decide.isPending || withdraw.isPending;
  const many = change.items.length > 1;
  const single = change.items[0];
  const document = !many && typeof single?.value.documentId === "number" ? single.value.documentId : null;
  return (
    <Drawer title={change.summary} wide={many} onClose={onClose}>
      <div className="md-form">
        <dl className="md-facts">
          <div><dt>Requested by</dt><dd>{change.requestedByName}</dd></div>
          <div><dt>On</dt><dd>{formatWhen(change.requestedAt)}</dd></div>
          <div><dt>Status</dt><dd><Tag tone={STATUS[change.status][1]}>{STATUS[change.status][0]}</Tag></dd></div>
          {change.status === "PENDING" ? <div><dt>Approver</dt><dd>{change.approver}</dd></div> : null}
          {change.decidedAt && change.status !== "WITHDRAWN" ? <div><dt>Decided by</dt><dd>{change.decidedByName}, {formatWhen(change.decidedAt)}</dd></div> : null}
          {change.fileName ? <div><dt>File</dt><dd>{change.fileName}</dd></div> : null}
        </dl>
        {change.remarks ? <p className="md-hint"><b>Remarks</b> {change.remarks}</p> : null}
        <div className="md-scroll md-review">
          {many && change.action !== "reorder" ? (
            <table>
              <thead><tr><th>Row</th><th>Type</th><th>Change</th></tr></thead>
              <tbody>{change.items.map((item) => <tr key={`${item.action}-${item.key}`}><td>{item.key}</td><td><Tag tone={item.action === "create" ? "green" : "gold"}>{item.action === "create" ? "New" : "Changed"}</Tag></td><td>{item.detail.map((part) => (part.from == null ? `${part.label}: ${part.to}` : `${part.label}: ${part.from} → ${part.to}`)).join("; ")}</td></tr>)}</tbody>
            </table>
          ) : (
            <table>
              <thead><tr><th>{change.action === "reorder" ? "Stage" : "Field"}</th>{single?.action === "create" ? null : <th>Now</th>}<th>{single?.action === "create" ? "Value" : "Requested"}</th></tr></thead>
              <tbody>{change.items.flatMap((item) => item.detail.map((part) => <tr key={`${item.key}-${part.key}`}><td>{part.label}</td>{item.action === "create" ? null : <td>{part.from}</td>}<td><b>{part.to}</b></td></tr>))}</tbody>
            </table>
          )}
        </div>
        {document ? <a className="md-text" href={`/api/crud/v1/wc/files/${document}`}>Download the new file</a> : null}
        {change.canDecide ? <div className="md-field"><label htmlFor="md-remarks">Remarks</label><textarea id="md-remarks" rows={3} maxLength={1000} value={remarks} onChange={(event) => setRemarks(event.target.value)} /><small>Needed when you do not approve.</small></div> : null}
        {problem ? <p className="md-problem" role="alert">{problem}</p> : null}
        {change.canDecide ? (
          <div className="md-actions">
            <button type="button" className="md-btn primary" disabled={busy} onClick={() => { setProblem(""); decide.mutate("approve"); }}>Approve</button>
            <button type="button" className="md-btn danger" disabled={busy} onClick={() => { setProblem(""); if (!remarks.trim()) setProblem("Write the reason in remarks first."); else decide.mutate("reject"); }}>Do not approve</button>
          </div>
        ) : null}
        {change.mine && change.status === "PENDING" ? <div className="md-actions"><small>You raised this, so someone else has to decide it.</small><button type="button" className="md-btn" disabled={busy} onClick={() => withdraw.mutate()}>Withdraw request</button></div> : null}
      </div>
    </Drawer>
  );
}

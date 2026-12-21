import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { api } from "../../api";
import { isPccCoordinator } from "../../access";
import { useSession } from "../../auth";
import { Drawer, SearchBox, Sheet, Stats, Tag, fmtDate, today } from "../masters/parts";
import { DECISION, Field, PCC, Page, Pick, Ready, Steps, TitleCell, distinct, has, join, plural, useSend } from "./kit";

type Meeting = { id: number; no: string; date: string | null; venue: string | null; status: "PLANNED" | "HELD" | "COMPLETED"; cycle: string | null; directorOn: string | null; items: number; decided: number; approved: number };
type Candidate = { id: number; no: string | null; title: string; centre: string | null; dept: string | null; category: string | null; cycle: string | null; stage: string; ready: boolean; deferred: boolean };
type Home = { meetings: Meeting[]; candidates: Candidate[]; cycles: Array<{ id: number; title: string; year: string | null }> };
type Item = { id: number; seq: number; proposalId: number; no: string | null; title: string; centre: string | null; dept: string | null; category: string | null; decision: string | null; remarks: string | null; carried: boolean };
type Detail = { meeting: Meeting & { cycleId: number | null }; items: Item[] };

const STAGES = { PLANNED: ["Agenda and decisions", "gold"], HELD: ["With the Director", "gold"], COMPLETED: ["Closed", "green"] } as const;
const useTac = () => useQuery({ queryKey: ["pcc-tac"], queryFn: () => api<Home>(`${PCC}/tac`) });

export function PccTac() {
  const query = useTac();
  const navigate = useNavigate();
  const keeper = isPccCoordinator(useSession().data?.user);
  const [adding, setAdding] = useState(false);
  return (
    <Page title="TAC" sub="Put proposals before the committee, record its decisions and close with the Director's approval." tools={keeper ? <button type="button" className="md-btn primary" onClick={() => setAdding(true)}><Plus size={15} aria-hidden="true" /> Add meeting</button> : null}>
      <Ready query={query}>
        {({ meetings, candidates, cycles }) => (
          <>
            <Stats items={[[meetings.filter((row) => row.status !== "COMPLETED").length, "Meetings open"], [candidates.length, "Proposals not on an agenda"], [candidates.filter((row) => row.ready).length, "Cleared for authorisation"], [candidates.filter((row) => row.deferred).length, "Deferred earlier"]]} />
            <Sheet title="Meetings" file="tac-meetings" unit={["meeting", "meetings"]} rows={meetings} empty="No meeting yet. Add one to start its agenda." columns={[
              { head: "Meeting", value: (row: Meeting) => row.no, cell: (row) => <Link className="md-link" to={`/pcc/tac/${row.id}`}>{row.no}</Link> },
              { head: "Date", value: (row) => row.date, cell: (row) => fmtDate(row.date), className: "mono" }, { head: "Venue", value: (row) => row.venue }, { head: "AWP cycle", value: (row) => row.cycle },
              { head: "Agenda", value: (row) => row.items, className: "mono" }, { head: "Decided", value: (row) => row.decided, className: "mono" }, { head: "Approved", value: (row) => row.approved, className: "mono" },
              { head: "Status", value: (row) => STAGES[row.status]?.[0], cell: (row) => <Tag tone={STAGES[row.status]?.[1]}>{STAGES[row.status]?.[0]}</Tag> },
              { head: "", className: "act", cell: (row) => <Link className="md-btn sm" to={`/pcc/tac/${row.id}`}>Open</Link> },
            ]} />
            <Candidates rows={candidates} />
            {adding ? <MeetingForm cycles={cycles} onClose={() => setAdding(false)} onSaved={(id) => navigate(`/pcc/tac/${id}`)} /> : null}
          </>
        )}
      </Ready>
    </Page>
  );
}

function Candidates({ rows, picked, onPick }: { rows: Candidate[]; picked?: number[]; onPick?: (ids: number[]) => void }) {
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [state, setState] = useState("");
  const shown = rows.filter((row) => (!dept || row.dept === dept) && (!state || (state === "ready" ? row.ready : row.deferred)) && (!q || has(q, row.no, row.title, row.centre)));
  const every = Boolean(picked && shown.length && shown.every((row) => picked.includes(row.id)));
  return (
    <Sheet title="Proposals not on an agenda" file="tac-candidates" unit={["proposal", "proposals"]} rows={shown} empty={rows.length ? "No proposal matches." : "Every proposal under review is on an agenda."} tools={<>
      <SearchBox value={q} onChange={setQ} label="Search proposals" />
      <Pick label="All departments" value={dept} onChange={setDept} options={distinct(rows.map((row) => row.dept))} />
      <Pick label="Any stage" value={state} onChange={setState} options={[["ready", "Cleared for authorisation"], ["deferred", "Deferred earlier"]]} />
      {onPick && picked ? <button type="button" className="md-btn sm" onClick={() => onPick(every ? picked.filter((id) => !shown.some((row) => row.id === id)) : [...new Set([...picked, ...shown.map((row) => row.id)])])}>{every ? "Clear these" : `Select these ${shown.length}`}</button> : null}
    </>} columns={[
      ...(onPick && picked ? [{ head: "", className: "pick", cell: (row: Candidate) => <input type="checkbox" className="md-check" aria-label={`Select ${row.title}`} checked={picked.includes(row.id)} onChange={(event) => onPick(event.target.checked ? [...picked, row.id] : picked.filter((id) => id !== row.id))} /> }] : []),
      { head: "Proposal", value: (row: Candidate) => row.title, cell: (row) => <TitleCell id={row.id} title={row.title} sub={join(row.no, row.centre)} /> },
      { head: "Department", value: (row) => row.dept, className: "mono" }, { head: "Category", value: (row) => row.category },
      { head: "Stage", value: (row) => (row.deferred ? "Deferred earlier" : row.stage), cell: (row) => <Tag tone={row.ready ? "green" : row.deferred ? "gold" : "line"}>{row.deferred ? "Deferred earlier" : row.stage}</Tag> },
    ]} />
  );
}

function MeetingForm({ meeting, cycles, onClose, onSaved }: { meeting?: Detail["meeting"]; cycles: Home["cycles"]; onClose: () => void; onSaved?: (id: number) => void }) {
  const [form, setForm] = useState({ no: meeting?.no || (cycles[0]?.year ? `TAC-${cycles[0].year}` : ""), date: meeting?.date || "", venue: meeting?.venue || "IPEOT, Panvel", cycleId: meeting ? String(meeting.cycleId || "") : String(cycles[0]?.id || "") });
  const send = useSend<{ id: number }>((out) => { onClose(); onSaved?.(out.id); });
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  return (
    <Drawer title={meeting ? "Edit meeting" : "Add meeting"} onClose={onClose}>
      <form className="md-form" onSubmit={(event) => { event.preventDefault(); send.mutate({ method: meeting ? "PUT" : "POST", path: meeting ? `/tac/${meeting.id}` : "/tac", body: { ...form, cycleId: form.cycleId ? Number(form.cycleId) : null }, done: meeting ? "Meeting updated." : "Meeting added." }); }}>
        <Field label="Meeting number" required><input aria-label="Meeting number" value={form.no} onChange={(event) => set({ no: event.target.value })} /></Field>
        <Field label="Date" required><input type="date" aria-label="Date" value={form.date} onChange={(event) => set({ date: event.target.value })} /></Field>
        <Field label="Venue"><input aria-label="Venue" value={form.venue} onChange={(event) => set({ venue: event.target.value })} /></Field>
        <Field label="AWP cycle"><select aria-label="AWP cycle" value={form.cycleId} onChange={(event) => set({ cycleId: event.target.value })}><option value="">Not tied to a cycle</option>{cycles.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}</select></Field>
        <div className="md-actions"><button type="submit" className="md-btn primary" disabled={!form.no.trim() || !form.date || send.isPending}>Save</button><button type="button" className="md-btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Drawer>
  );
}

export function PccTacMeeting() {
  const { id } = useParams();
  const query = useQuery({ queryKey: ["pcc-tac-meeting", id], queryFn: () => api<Detail>(`${PCC}/tac/${id}`) });
  const home = useTac();
  const navigate = useNavigate();
  const keeper = isPccCoordinator(useSession().data?.user);
  const [panel, setPanel] = useState<"edit" | "add" | "director" | { decide: number[] } | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [state, setState] = useState("");
  const send = useSend(() => setPanel(null));
  const meeting = query.data?.meeting;
  return (
    <Page back={{ to: "/pcc/tac", label: "TAC" }} title={meeting?.no || "Meeting"} sub={meeting ? join(fmtDate(meeting.date), meeting.venue, meeting.cycle) : undefined} tools={meeting ? <>
      {keeper && meeting.status !== "COMPLETED" ? <button type="button" className="md-btn" onClick={() => setPanel("edit")}>Edit</button> : null}
    </> : null}>
      <Ready query={query}>
        {({ meeting: row, items }) => {
          const planning = row.status === "PLANNED";
          const edit = keeper && planning;
          const open = items.filter((item) => !item.decision).length;
          const shown = items.filter((item) => !state || (state === "none" ? !item.decision : item.decision === state));
          const count = (...codes: string[]) => items.filter((item) => item.decision && codes.includes(item.decision)).length;
          const approved = count("APPROVED", "APPROVED_WITH_MODIFICATION", "CLEARED");
          return (
            <>
              <Steps items={["Agenda", "Decisions", "Director's approval", "Closed"]} now={row.status === "COMPLETED" ? 4 : row.status === "HELD" ? 2 : items.some((item) => item.decision) ? 1 : 0} />
              {keeper && planning && items.length ? <div className="md-notice"><span>{open ? `${plural(open, "item")} without a decision.` : "Every item has a decision."}</span><button type="button" className="md-btn sm primary" disabled={open > 0 || send.isPending} onClick={() => send.mutate({ path: `/tac/${row.id}/stage`, body: { to: "HELD" }, done: "Decisions locked. Enter the Director's approval next." })}>Send to the Director</button></div> : null}
              {row.status === "HELD" ? <div className="md-notice"><span>The decisions await the approval of the Director (Production).</span>{keeper ? <span style={{ display: "flex", gap: 8 }}><button type="button" className="md-btn sm" disabled={send.isPending} onClick={() => send.mutate({ path: `/tac/${row.id}/stage`, body: { to: "PLANNED" }, done: "Decisions can be changed again." })}>Reopen decisions</button><button type="button" className="md-btn sm primary" onClick={() => setPanel("director")}>Enter approval and close</button></span> : null}</div> : null}
              {row.directorOn ? <div className="md-notice"><span>Approved by the Director (Production) on {fmtDate(row.directorOn)}.</span></div> : null}
              <Stats items={[[items.length, "On the agenda"], [approved, "Approved"], [count("REJECTED"), "Not approved"], [items.length - approved - count("REJECTED") - open, "Returned or deferred"]]} />
                <Sheet file="tac-agenda" unit={["item", "items"]} rows={shown} sortable={!edit} empty={items.length ? "No item has this decision." : "The agenda is empty. Add the proposals the committee will consider."} tools={<>
                  {edit && picked.length ? <button type="button" className="md-btn sm primary" onClick={() => setPanel({ decide: picked })}>Record decision for {picked.length}</button> : null}
                  {items.length ? <Pick label="All decisions" value={state} onChange={setState} options={[["none", "No decision yet"], ...distinct(items.map((item) => item.decision)).map((code): [string, string] => [code, DECISION[code][0]])]} /> : null}
                  {edit && shown.length ? <button type="button" className="md-btn sm" onClick={() => setPicked(picked.length ? [] : shown.map((item) => item.id))}>{picked.length ? "Clear selection" : "Select all"}</button> : null}
                  {edit ? <button type="button" className={`md-btn sm ${items.length ? "" : "primary"}`} onClick={() => setPanel("add")}>Add proposals</button> : null}
                </>} columns={[
                  ...(edit ? [{ head: "", className: "pick", cell: (item: Item) => <input type="checkbox" className="md-check" aria-label={`Select ${item.title}`} checked={picked.includes(item.id)} onChange={(event) => setPicked(event.target.checked ? [...picked, item.id] : picked.filter((other) => other !== item.id))} /> }] : []),
                  { head: "No.", value: (item: Item) => item.seq, className: "mono", cell: (item) => (edit && !state ? <span className="md-order">{item.seq}<button type="button" aria-label={`Move ${item.title} up`} disabled={item === items[0] || send.isPending} onClick={() => send.mutate({ path: `/tac/${row.id}/items/${item.id}/move`, body: { up: true } })}><ArrowUp size={13} /></button><button type="button" aria-label={`Move ${item.title} down`} disabled={item === items[items.length - 1] || send.isPending} onClick={() => send.mutate({ path: `/tac/${row.id}/items/${item.id}/move`, body: { up: false } })}><ArrowDown size={13} /></button></span> : item.seq) },
                  { head: "Proposal", value: (item) => item.title, cell: (item) => <TitleCell id={item.proposalId} title={item.title} sub={join(item.no, item.centre, item.category, item.carried && "brought forward")} /> },
                  { head: "Work centre", value: (item) => item.centre, className: "sr-only" }, { head: "Department", value: (item) => item.dept, className: "mono" },
                  { head: "Decision", value: (item) => (item.decision ? DECISION[item.decision][0] : ""), cell: (item) => (item.decision ? <Tag tone={DECISION[item.decision][1]}>{DECISION[item.decision][0]}</Tag> : <Tag>Not recorded</Tag>) },
                  { head: "Remarks", value: (item) => item.remarks, className: "note" },
                  { head: "", className: "act", cell: (item) => (edit ? <><button type="button" className="md-btn sm" onClick={() => setPanel({ decide: [item.id] })}>{item.decision ? "Change" : "Decide"}</button> <button type="button" className="md-btn sm" aria-label={`Remove ${item.title}`} disabled={send.isPending} onClick={() => send.mutate({ method: "DELETE", path: `/tac/${row.id}/items/${item.id}`, done: "Removed from the agenda." })}>Remove</button></> : null) },
                ]} />
              {edit && !items.some((item) => item.decision) ? <div><button type="button" className="md-btn danger" disabled={send.isPending} onClick={() => send.mutate({ method: "DELETE", path: `/tac/${row.id}`, done: "Meeting removed." }, { onSuccess: () => navigate("/pcc/tac") })}>Remove this meeting</button></div> : null}
              {panel === "edit" ? <MeetingForm meeting={row} cycles={home.data?.cycles || []} onClose={() => setPanel(null)} /> : null}
              {panel === "add" ? <AddItems id={row.id} rows={home.data?.candidates || []} onClose={() => setPanel(null)} /> : null}
              {panel === "director" ? <Director meeting={row} items={items} onClose={() => setPanel(null)} /> : null}
              {panel && typeof panel === "object" ? <Decide meetingId={row.id} items={items.filter((item) => panel.decide.includes(item.id))} onClose={(saved) => { setPanel(null); if (saved) setPicked([]); }} /> : null}
            </>
          );
        }}
      </Ready>
    </Page>
  );
}

function AddItems({ id, rows, onClose }: { id: number; rows: Candidate[]; onClose: () => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const send = useSend<{ added: number }>(onClose);
  return (
    <Drawer title="Add proposals" wide onClose={onClose}>
      <div className="md-drawer-pad">
        <Candidates rows={rows} picked={picked} onPick={setPicked} />
        <div className="md-actions"><button type="button" className="md-btn primary" disabled={!picked.length || send.isPending} onClick={() => send.mutate({ path: `/tac/${id}/items`, body: { proposalIds: picked }, done: (out) => `${plural(out.added, "proposal")} added to the agenda.` })}>Add {picked.length || ""} to the agenda</button><button type="button" className="md-btn" onClick={onClose}>Cancel</button></div>
      </div>
    </Drawer>
  );
}

function Decide({ meetingId, items, onClose }: { meetingId: number; items: Item[]; onClose: (saved?: boolean) => void }) {
  const one = items.length === 1 ? items[0] : null;
  const [form, setForm] = useState({ decision: one?.decision || "", remarks: one?.remarks || "" });
  const send = useSend(() => onClose(true));
  const needs = Boolean(form.decision) && !["APPROVED", "CLEARED"].includes(form.decision);
  return (
    <Drawer title={one ? "Record decision" : `Record decision for ${items.length} items`} onClose={() => onClose()}>
      <form className="md-form" onSubmit={(event) => { event.preventDefault(); send.mutate({ method: "PUT", path: `/tac/${meetingId}/decisions`, body: { itemIds: items.map((item) => item.id), ...form }, done: "Decision recorded." }); }}>
        {one ? <dl className="md-facts"><div><dt>Proposal</dt><dd>{one.title}</dd></div><div><dt>Work centre</dt><dd>{one.centre || "—"}</dd></div></dl> : null}
        <Field label="Decision" required><select aria-label="Decision" value={form.decision} onChange={(event) => setForm({ ...form, decision: event.target.value })}><option value="">Choose the decision</option>{Object.entries(DECISION).map(([code, [name]]) => <option key={code} value={code}>{name}</option>)}</select></Field>
        <Field label="Remarks of the committee" required={needs} hint={["RETURNED", "CLARIFICATION_SOUGHT", "REJECTED"].includes(form.decision) ? "Sent to the work centre when the meeting is closed." : ["DEFERRED", "POSTPONED"].includes(form.decision) ? "The proposal is offered again for the next meeting." : undefined}><textarea aria-label="Remarks of the committee" value={form.remarks} onChange={(event) => setForm({ ...form, remarks: event.target.value })} /></Field>
        <div className="md-actions"><button type="submit" className="md-btn primary" disabled={!form.decision || (needs && !form.remarks.trim()) || send.isPending}>Save</button><button type="button" className="md-btn" onClick={() => onClose()}>Cancel</button></div>
      </form>
    </Drawer>
  );
}

function Director({ meeting, items, onClose }: { meeting: Detail["meeting"]; items: Item[]; onClose: () => void }) {
  const [on, setOn] = useState("");
  const send = useSend(onClose);
  const n = (...codes: string[]) => items.filter((item) => item.decision && codes.includes(item.decision)).length;
  const approved = n("APPROVED", "APPROVED_WITH_MODIFICATION", "CLEARED");
  const effects = [[approved, "marked approved."], [n("REJECTED"), "marked not approved."], [n("RETURNED", "CLARIFICATION_SOUGHT"), "returned to the work centre."], [n("DEFERRED", "POSTPONED"), "kept for the next meeting."]].filter(([count]) => count) as Array<[number, string]>;
  return (
    <Drawer title="Close the meeting" onClose={onClose}>
      <form className="md-form" onSubmit={(event) => { event.preventDefault(); send.mutate({ path: `/tac/${meeting.id}/stage`, body: { to: "COMPLETED", directorOn: on }, done: `${meeting.no} closed. The work centres have been told.` }); }}>
        {approved ? <Field label="Approved by the Director (Production) on" required><input type="date" aria-label="Approved by the Director on" min={meeting.date || undefined} max={today()} value={on} onChange={(event) => setOn(event.target.value)} /></Field> : null}
        <ul className="md-list">{effects.map(([count, text]) => <li key={text}><span><b>{count}</b> {text}</span></li>)}</ul>
        <p className="md-hint">The work centres are told of each outcome. A closed meeting cannot be reopened.</p>
        <div className="md-actions"><button type="submit" className="md-btn primary" disabled={(approved > 0 && !on) || send.isPending}>Close the meeting</button><button type="button" className="md-btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Drawer>
  );
}

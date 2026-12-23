import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlarmClock,
  Bell,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FolderKanban,
  Inbox,
  Info,
  MessageCircleQuestion,
  Paperclip,
  PanelRightOpen,
  Search,
  Send,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { api, errorText, uploadFile } from "../../api";
import { useToast } from "../../lib/toast";
import { cx } from "../../lib/format";
import { Btn, Empty, Loading, Pill, Stepper, WC_API, fmtDate, fmtShort, fmtWhen, wcInput, wcTextarea } from "./wcui";
import { notifTone } from "./WcDashboard";
import { useMasters } from "./ProposalForm";
import { WcProjectStatus } from "./WcProjectStatus";
import { WcProjectPeek } from "./WcProjectPeek";

type Note = {
  notification_id: number;
  subject: string;
  body: string | null;
  notification_type: string | null;
  event_code: string;
  status: string;
  created_at: string;
  due_at: string | null;
  entity_type: string | null;
  entity_id: number | null;
  from_label: string | null;
  actioned_at: string | null;
  proposal_no: string | null;
  proposal_title: string | null;
  proposal_status: string | null;
  wc_progress_step: number | null;
  wc_display_label: string | null;
  project_status: string | null;
  project_stage: string | null;
  open_clarification_id: number | null;
  actions: { action: string; text: string | null; at: string; assignee: string | null; till: string | null; documentId: number | null }[];
};

const TYPES = ["Asset submission", "Reminder", "Follow-up", "Review", "Update"];

const TYPE_ICON: Record<string, LucideIcon> = {
  "Asset submission": Inbox,
  Reminder: AlarmClock,
  "Follow-up": MessageCircleQuestion,
  Review: ClipboardCheck,
  Update: Info,
};

const STEPS = ["Submitted", "PCC", "I/C review", "HOD", "Authorization", "Execution", "Report"];

function stepperFor(n: Note) {
  const steps = [...STEPS];
  let idx = 0;
  if (n.project_status === "COMPLETED") idx = 6;
  else if (n.project_status) idx = 5;
  else if (n.proposal_status === "RETURNED") {
    steps[2] = "Returned to WC";
    idx = 2;
  } else if (n.proposal_status === "REJECTED") {
    steps[2] = "Not accepted";
    idx = 2;
  } else {
    const s = n.wc_progress_step || 1;
    if (s <= 1) idx = 0;
    else if (s === 2) idx = 1;
    else if (s === 3) {
      if (/hod/i.test(n.wc_display_label || "")) idx = 3;
      else {
        idx = 2;
        if (n.wc_display_label) steps[2] = n.wc_display_label;
      }
    } else if (s === 4) idx = 4;
    else idx = 5;
  }
  return { steps, idx };
}

type Cta = { label: string; kind: "nav" | "action" | "focus" | "peek"; to?: string; response?: string };

function ctaFor(n: Note): Cta | null {
  const pid = n.entity_type === "PROPOSAL" ? n.entity_id : null;
  if (n.event_code === "AWP_REMINDER") return { label: "Open AWP submission", kind: "nav", to: "/wc/awp" };
  if (n.event_code === "REPORT_PUBLISHED" && pid) return { label: "Give feedback", kind: "nav", to: `/wc/proposals/${pid}?tab=feedback` };
  if (n.event_code === "SITE_VISIT") return { label: "Confirm site visit", kind: "action", response: "Site visit confirmed by the work centre coordinator." };
  if (/sample/i.test(n.subject)) return { label: "Confirm sample dispatch", kind: "action", response: "Samples dispatched to IPEOT." };
  if (n.proposal_status === "RETURNED" && pid) {
    const isAwp = (n.proposal_no || "").includes("/AWP/");
    return { label: "Revise & resubmit", kind: "nav", to: isAwp ? `/wc/awp?edit=${pid}` : `/wc/unscheduled?edit=${pid}` };
  }
  if (/scope|modif|revis/i.test(n.subject)) return { label: "Attach revised proposal", kind: "focus" };
  return null;
}

function dueLabel(n: Note) {
  if (!n.due_at) return null;
  const overdue = new Date(n.due_at).getTime() < Date.now() && !n.actioned_at;
  return { text: `${overdue ? "Overdue · was due" : "Due"} ${fmtShort(n.due_at)}`, overdue };
}

/** Something IPEOT is waiting for: a due date, an open clarification, or a returned proposal, not yet actioned. */
function needsAction(n: Note) {
  if (n.actioned_at) return false;
  return Boolean(n.due_at || n.open_clarification_id || n.proposal_status === "RETURNED" || n.notification_type === "Review" || n.notification_type === "Follow-up");
}

const ACTION_LABEL: Record<string, string> = { REPLY: "You replied", EXTENSION: "You asked for more time", ACTIONED: "You marked this as actioned", ASSIGN: "You assigned it" };

function groupKey(n: Note) {
  return n.entity_type === "PROPOSAL" && n.entity_id ? `p-${n.entity_id}` : `n-${n.notification_id}`;
}

type Show = "action" | "unread" | "all";

export function WcNotifications() {
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const masters = useMasters();
  const q = useQuery({ queryKey: ["wc-notifications"], queryFn: () => api<{ notifications: Note[] }>(`${WC_API}/notifications`) });
  const [show, setShow] = useState<Show>("all");
  const [type, setType] = useState("");
  const [project, setProject] = useState("");
  const [term, setTerm] = useState("");
  const [reply, setReply] = useState("");
  const [file, setFile] = useState<{ documentId: number; fileName: string } | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignee, setAssignee] = useState("");
  const [extOpen, setExtOpen] = useState(false);
  const [extTill, setExtTill] = useState("");
  const [busy, setBusy] = useState(false);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const all = q.data?.notifications || [];
  const selectedId = Number(params.get("id")) || null;
  const showProjects = params.get("view") === "projects";
  const peekId = Number(params.get("project")) || null;

  function setParam(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  }
  const openPeek = (id: number) => setParam({ project: String(id) });

  const groups = useMemo(() => {
    const map = new Map<string, Note[]>();
    for (const note of all) {
      const key = groupKey(note);
      map.set(key, [...(map.get(key) || []), note]);
    }
    return [...map.values()].map((notes) => {
      const ordered = [...notes].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      return {
        key: groupKey(ordered[0]),
        latest: ordered[0],
        notes: ordered,
        unread: ordered.some((note) => note.status === "UNREAD"),
        action: ordered.some(needsAction),
      };
    });
  }, [all]);

  const tally = useMemo(
    () => ({ action: groups.filter((g) => g.action).length, unread: groups.filter((g) => g.unread).length, all: groups.length }),
    [groups],
  );
  const projects = useMemo(() => [...new Set(all.map((n) => n.proposal_no).filter(Boolean))].sort() as string[], [all]);

  const list = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return groups
      .filter((g) => (show === "action" ? g.action : show === "unread" ? g.unread : true))
      .filter((g) => !type || g.notes.some((n) => n.notification_type === type))
      .filter((g) => !project || g.latest.proposal_no === project)
      .filter((g) => !needle || [g.latest.subject, g.latest.proposal_no, g.latest.proposal_title, g.latest.body].join(" ").toLowerCase().includes(needle))
      .sort((a, b) => {
        if (a.action !== b.action) return a.action ? -1 : 1;
        if (a.unread !== b.unread) return a.unread ? -1 : 1;
        return new Date(b.latest.created_at).getTime() - new Date(a.latest.created_at).getTime();
      });
  }, [groups, show, type, project, term]);

  const selectedGroup = list.find((group) => group.notes.some((note) => note.notification_id === selectedId)) || list[0] || null;
  const sel = selectedGroup?.latest || null;
  const thread = useMemo(() => [...(selectedGroup?.notes || [])].reverse(), [selectedGroup]);

  useEffect(() => {
    setReply("");
    setFile(null);
    setAssignee("");
    setAssignOpen(false);
    setExtOpen(false);
    if (showProjects) return;
    const unread = (selectedGroup?.notes || []).filter((note) => note.status === "UNREAD");
    if (!unread.length) return;
    Promise.all(unread.map((note) => api(`${WC_API}/notifications/${note.notification_id}/read`, { method: "POST" }))).then(() => {
      const ids = new Set(unread.map((note) => note.notification_id));
      qc.setQueryData<{ notifications: Note[] }>(["wc-notifications"], (old) =>
        old ? { notifications: old.notifications.map((n) => (ids.has(n.notification_id) ? { ...n, status: "READ" } : n)) } : old,
      );
      qc.invalidateQueries({ queryKey: ["wc-context"] });
      qc.invalidateQueries({ queryKey: ["wc-dashboard"] });
    });
  }, [selectedGroup?.key, showProjects]);

  async function markAll() {
    await api(`${WC_API}/notifications/read-all`, { method: "POST" });
    qc.invalidateQueries({ queryKey: ["wc-notifications"] });
    qc.invalidateQueries({ queryKey: ["wc-context"] });
    toast.push("Workspace marked as read", undefined, "success");
  }

  async function respond(action: "REPLY" | "EXTENSION" | "ACTIONED" | "ASSIGN", extra: Record<string, unknown> = {}) {
    if (!sel) return;
    setBusy(true);
    try {
      await api(`${WC_API}/notifications/${sel.notification_id}/respond`, {
        method: "POST",
        body: JSON.stringify({ action, response: reply.trim() || undefined, documentId: file?.documentId, ...extra }),
      });
      toast.push(
        action === "REPLY" ? "Reply sent to IPEOT" : action === "EXTENSION" ? "Request for more time sent" : action === "ASSIGN" ? "Assigned to officer" : "Marked as actioned",
        undefined,
        "success",
      );
      setReply("");
      setFile(null);
      setExtOpen(false);
      setAssignOpen(false);
      qc.invalidateQueries({ queryKey: ["wc-notifications"] });
      qc.invalidateQueries({ queryKey: ["wc-dashboard"] });
    } catch (err) {
      toast.push("Could not send", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    try {
      const r = await uploadFile(`${WC_API}/files`, f);
      setFile({ documentId: r.documentId, fileName: r.fileName });
    } catch (err) {
      toast.push("Upload failed", errorText(err), "critical");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function runCta(c: Cta) {
    if (c.kind === "nav" && c.to) navigate(c.to);
    else if (c.kind === "action") respond("ACTIONED", { response: reply.trim() || c.response });
    else if (c.kind === "peek" && sel?.entity_id) openPeek(sel.entity_id);
    else {
      replyRef.current?.focus();
      fileRef.current?.click();
    }
  }

  const cta = sel ? ctaFor(sel) : null;
  const due = sel ? dueLabel(sel) : null;
  const hasProject = Boolean(sel?.entity_type === "PROPOSAL" && sel.entity_id);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12.5px] text-wc-ink3">Dashboard / Workspace</p>
          <h1 className="mt-1 text-[28px] leading-tight font-bold text-wc-ink">Workspace</h1>
          <p className="mt-1 text-[13.5px] text-wc-ink2">Everything IPEOT has sent you, and every project of your work centre, in one place.</p>
        </div>
        <div role="tablist" aria-label="Workspace view" className="inline-flex rounded-[12px] bg-[#f6efdc] p-1">
          <ViewTab on={!showProjects} onClick={() => setParams({}, { replace: true })} icon={Bell} label="Action items" count={tally.action} />
          <ViewTab on={showProjects} onClick={() => setParams({ view: "projects", ...(params.get("fy") ? { fy: params.get("fy")! } : {}) }, { replace: true })} icon={FolderKanban} label="All projects" />
        </div>
      </header>

      {showProjects ? (
        <WcProjectStatus embedded onOpen={openPeek} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[380px_1fr]">
          {/* Inbox */}
          <section className="flex flex-col overflow-hidden rounded-[18px] bg-white ring-1 ring-wc-line-soft">
            <div className="flex flex-col gap-2.5 border-b border-wc-line-soft p-3">
              <div className="flex gap-1">
                <Chip on={show === "all"} onClick={() => setShow("all")} label="All" n={tally.all} />
                <Chip on={show === "action"} onClick={() => setShow("action")} label="Needs action" n={tally.action} warm />
                <Chip on={show === "unread"} onClick={() => setShow("unread")} label="Unread" n={tally.unread} />
              </div>
              <label className="flex h-9 items-center gap-2 rounded-[10px] bg-[#faf6ec] px-3">
                <Search className="size-4 text-wc-ink3" />
                <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search subject or proposal no." className="w-full bg-transparent text-[13px] text-wc-ink outline-none placeholder:text-wc-ink3" aria-label="Search" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select className={cx(wcInput, "h-8! bg-[#faf6ec]! text-[12.5px]! border-transparent!")} value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
                  <option value="">All types</option>
                  {TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <select className={cx(wcInput, "h-8! bg-[#faf6ec]! text-[12.5px]! border-transparent!")} value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project">
                  <option value="">All projects</option>
                  {projects.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
            </div>
            <ul className="max-h-[calc(100vh-330px)] min-h-[200px] overflow-y-auto scroll-thin">
              {list.map((group) => {
                const n = group.latest;
                const d = dueLabel(n);
                const active = selectedGroup?.key === group.key;
                const Icon = TYPE_ICON[n.notification_type || ""] || Bell;
                return (
                  <li key={group.key}>
                    <button
                      type="button"
                      onClick={() => setParam({ id: String(n.notification_id) })}
                      className={cx(
                        "relative flex w-full gap-3 border-b border-wc-line-soft px-4 py-3.5 text-left transition last:border-0",
                        active ? "bg-[#fff8e3]" : "hover:bg-[#fffcf3]",
                      )}
                    >
                      {active ? <span className="absolute inset-y-0 left-0 w-[3px] bg-wc-gold" /> : null}
                      <span className={cx("grid size-9 shrink-0 place-items-center rounded-full", group.action ? "bg-[#fdeee2] text-[#b4541a]" : "bg-[#f6efdc] text-wc-ink2")}>
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[11px] text-wc-ink3">{n.proposal_no || n.notification_type}</span>
                          <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-wc-ink3">
                            {group.unread ? <i className="size-2 rounded-full bg-wc-amber" aria-label="Unread" /> : null}
                            {fmtWhen(n.created_at)}
                          </span>
                        </span>
                        <span className={cx("mt-0.5 line-clamp-2 block text-[13.5px] leading-snug text-wc-ink", group.unread ? "font-semibold" : "font-normal")}>{n.subject}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-wc-ink3">
                          {d ? <span className={d.overdue ? "font-semibold text-wc-red-ink" : "text-[#9a5b12]"}>{d.text}</span> : null}
                          {n.actioned_at ? (
                            <span className="inline-flex items-center gap-1 text-wc-green-ink">
                              <CheckCircle2 className="size-3" /> Actioned
                            </span>
                          ) : null}
                          {group.notes.length > 1 ? <span>{group.notes.length} messages</span> : null}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {!list.length ? (
                <li className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                  <CheckCircle2 className="size-8 text-[#5aa469]" />
                  <p className="text-[13.5px] font-semibold text-wc-ink">{show === "action" ? "Nothing needs action" : "Nothing here"}</p>
                  <p className="text-[12.5px] text-wc-ink3">{groups.length ? "Try another filter." : "Messages from IPEOT will appear here."}</p>
                </li>
              ) : null}
            </ul>
            <div className="flex justify-end border-t border-wc-line-soft px-3 py-2">
              <button type="button" onClick={markAll} disabled={!tally.unread} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-semibold text-wc-gold hover:bg-wc-yellow-soft disabled:opacity-40">
                <CheckCheck className="size-3.5" /> Mark all as read
              </button>
            </div>
          </section>

          {/* Reading pane */}
          {sel ? (
            <section className="flex flex-col overflow-hidden rounded-[18px] bg-white ring-1 ring-wc-line-soft">
              {/* Header */}
              <div className="px-6 pt-5 pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={notifTone(sel.notification_type)}>{sel.notification_type || "Update"}</Pill>
                  {due ? (
                    <Pill tone={due.overdue ? "red" : "peach"}>
                      <Clock className="size-3" /> {due.text}
                    </Pill>
                  ) : null}
                  {sel.actioned_at ? (
                    <Pill tone="green">
                      <CheckCircle2 className="size-3" /> Actioned {fmtShort(sel.actioned_at)}
                    </Pill>
                  ) : null}
                </div>
                <h2 className="mt-2.5 text-[20px] leading-snug font-bold text-wc-ink">{sel.subject}</h2>
                <p className="mt-1 text-[12.5px] text-wc-ink3">
                  From {sel.from_label || "IPEOT"} · {fmtWhen(sel.created_at)}
                </p>
              </div>

              {/* Project strip */}
              {hasProject ? (
                <div className="mx-6 mb-5 rounded-[14px] bg-[#fbf7ec] px-4 py-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[11.5px] font-semibold text-wc-gold">{sel.proposal_no}</p>
                      <p className="truncate text-[13.5px] font-semibold text-wc-ink">{sel.proposal_title || "Project"}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openPeek(sel.entity_id!)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] bg-white px-3 text-[12.5px] font-semibold text-wc-ink ring-1 ring-wc-line hover:bg-wc-yellow-soft"
                    >
                      <PanelRightOpen className="size-4 text-wc-gold" /> Project details
                    </button>
                  </div>
                  <div className="mt-3.5">
                    {(() => {
                      const s = stepperFor(sel);
                      return <Stepper steps={s.steps} current={s.idx} compact />;
                    })()}
                  </div>
                </div>
              ) : null}

              {/* Conversation */}
              <div className="flex flex-col gap-3 border-t border-wc-line-soft bg-[#fffdf8] px-6 py-5">
                {thread.map((note) => (
                  <div key={note.notification_id} className="flex flex-col gap-2">
                    <div className="max-w-[92%] rounded-[14px] rounded-tl-[4px] bg-white px-4 py-3 ring-1 ring-wc-line-soft">
                      <p className="mb-1 text-[11.5px] text-wc-ink3">
                        <span className="font-semibold text-wc-ink2">{note.from_label || "IPEOT"}</span> · {fmtWhen(note.created_at)}
                        {thread.length > 1 && note.subject !== sel.subject ? ` · ${note.subject}` : ""}
                      </p>
                      <p className="text-[13.5px] leading-relaxed whitespace-pre-line text-wc-ink">{note.body || note.subject}</p>
                    </div>
                    {note.actions.map((a, i) => (
                      <div key={i} className="ml-auto max-w-[85%] rounded-[14px] rounded-tr-[4px] bg-[#eef6e9] px-4 py-2.5 text-[13px] text-wc-ink">
                        <p className="mb-0.5 text-[11.5px] text-wc-green-ink">
                          {ACTION_LABEL[a.action] || a.action}
                          {a.assignee ? ` to ${a.assignee}` : ""}
                          {a.till ? ` till ${fmtDate(a.till)}` : ""} · {fmtWhen(a.at)}
                        </p>
                        {a.text ? <p className="leading-relaxed whitespace-pre-line">{a.text}</p> : null}
                        {a.documentId ? (
                          <a href={`${WC_API}/files/${a.documentId}`} className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-wc-gold">
                            <Paperclip className="size-3" /> Attachment
                          </a>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              {/* Composer */}
              <div className="border-t border-wc-line-soft px-6 py-5">
                <div className="rounded-[14px] bg-white ring-1 ring-wc-line focus-within:ring-2 focus-within:ring-wc-yellow">
                  <textarea
                    ref={replyRef}
                    className={cx(wcTextarea, "min-h-[72px] border-0! ring-0! focus:ring-0!")}
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Write a reply to IPEOT…"
                    aria-label="Reply to IPEOT"
                  />
                  <div className="flex flex-wrap items-center gap-2 border-t border-wc-line-soft px-3 py-2">
                    {file ? (
                      <span className="inline-flex max-w-[260px] items-center gap-1.5 rounded-full bg-wc-tan px-2.5 py-1 text-[12px] text-wc-tan-ink">
                        <Paperclip className="size-3" />
                        <span className="truncate">{file.fileName}</span>
                        <button type="button" onClick={() => setFile(null)} aria-label="Remove file">
                          <X className="size-3" />
                        </button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-wc-ink2 hover:bg-wc-yellow-soft">
                        <Paperclip className="size-4 text-wc-gold" /> Attach
                      </button>
                    )}
                    <input ref={fileRef} type="file" hidden accept=".pdf,.xlsx,.docx,.pptx,.png,.jpg,.jpeg,.zip" onChange={(e) => onFile(e.target.files?.[0])} />
                    <button type="button" onClick={() => { setAssignOpen((v) => !v); setExtOpen(false); }} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-wc-ink2 hover:bg-wc-yellow-soft">
                      <UserPlus className="size-4 text-wc-gold" /> Assign
                    </button>
                    {sel.due_at ? (
                      <button type="button" onClick={() => { setExtOpen((v) => !v); setAssignOpen(false); }} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-wc-ink2 hover:bg-wc-yellow-soft">
                        <Clock className="size-4 text-wc-gold" /> More time
                      </button>
                    ) : null}
                    <Btn variant="primary" className="ml-auto h-8 px-3" onClick={() => respond("REPLY")} disabled={busy || (!reply.trim() && !file)}>
                      <Send className="size-3.5" /> Send
                    </Btn>
                  </div>
                </div>

                {assignOpen ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[12px] bg-[#fbf7ec] p-3">
                    <span className="text-[12.5px] font-semibold text-wc-ink2">Assign to</span>
                    <select className={cx(wcInput, "h-9! w-auto! min-w-[240px] flex-1")} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                      <option value="">Select an officer</option>
                      {masters.data?.officers.map((o) => (
                        <option key={o.user_id} value={o.user_id}>
                          {o.full_name} · {o.org_unit_name || o.designation}
                        </option>
                      ))}
                    </select>
                    <Btn className="h-9" onClick={() => respond("ASSIGN", { assignToUserId: Number(assignee) })} disabled={!assignee || busy}>
                      Assign
                    </Btn>
                  </div>
                ) : null}
                {extOpen ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[12px] bg-[#fbf7ec] p-3">
                    <span className="text-[12.5px] font-semibold text-wc-ink2">More time till</span>
                    <input type="date" className={cx(wcInput, "h-9! w-[170px]!")} value={extTill} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setExtTill(e.target.value)} />
                    <Btn className="h-9" onClick={() => respond("EXTENSION", { extensionTill: extTill || undefined })} disabled={busy}>
                      Send request
                    </Btn>
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                  {!sel.actioned_at ? (
                    <Btn variant="ghost" onClick={() => respond("ACTIONED")} disabled={busy}>
                      <CheckCheck className="size-4" /> Mark as actioned
                    </Btn>
                  ) : null}
                  {cta ? (
                    <Btn variant="primary" onClick={() => runCta(cta)} disabled={busy}>
                      {cta.label}
                    </Btn>
                  ) : null}
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-[18px] bg-white p-10 ring-1 ring-wc-line-soft">
              <Empty>Select a message to read it.</Empty>
            </section>
          )}
        </div>
      )}

      {peekId ? <WcProjectPeek id={peekId} onClose={() => setParam({ project: null })} /> : null}
    </div>
  );
}

function ViewTab({ on, onClick, icon: Icon, label, count }: { on: boolean; onClick: () => void; icon: LucideIcon; label: string; count?: number }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={cx(
        "inline-flex h-9 items-center gap-2 rounded-[9px] px-4 text-[13px] font-semibold transition",
        on ? "bg-white text-wc-ink shadow-[0_1px_3px_rgb(0_0_0/0.08)]" : "text-wc-ink2 hover:text-wc-ink",
      )}
    >
      <Icon className={cx("size-4", on ? "text-wc-gold" : "text-wc-ink3")} />
      {label}
      {count ? <span className="rounded-full bg-[#fdeee2] px-1.5 text-[11px] text-[#b4541a]">{count}</span> : null}
    </button>
  );
}

function Chip({ on, onClick, label, n, warm }: { on: boolean; onClick: () => void; label: string; n: number; warm?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition",
        on ? "bg-wc-ink text-white" : "text-wc-ink2 hover:bg-[#f6efdc]",
      )}
    >
      {label}
      <span className={cx("text-[11px]", on ? "text-white/80" : warm && n ? "text-[#b4541a]" : "text-wc-ink3")}>{n}</span>
    </button>
  );
}

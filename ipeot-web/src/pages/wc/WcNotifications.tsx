import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Clock, Paperclip, X } from "lucide-react";
import { api, errorText, uploadFile } from "../../api";
import { useToast } from "../../lib/toast";
import { cx } from "../../lib/format";
import { Btn, Card, Empty, Loading, PageHead, Pill, Stepper, Tabs, WC_API, fmtDate, fmtShort, fmtWhen, wcInput, wcTextarea } from "./wcui";
import { notifTone } from "./WcDashboard";
import { useMasters } from "./ProposalForm";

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

const FILTERS = [
  { id: "all", label: "All", type: null },
  { id: "asset", label: "Asset submissions", type: "Asset submission" },
  { id: "reminder", label: "Reminders", type: "Reminder" },
  { id: "follow", label: "Follow-ups", type: "Follow-up" },
  { id: "review", label: "Reviews", type: "Review" },
  { id: "update", label: "Updates", type: "Update" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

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

type Cta = { label: string; kind: "nav" | "action" | "focus"; to?: string; response?: string };

function ctaFor(n: Note): Cta {
  const pid = n.entity_type === "PROPOSAL" ? n.entity_id : null;
  const details = pid ? `/wc/proposals/${pid}` : "/wc";
  if (n.event_code === "ASSET_SUBMISSION") return { label: "View project details", kind: "nav", to: details };
  if (n.event_code === "AWP_REMINDER") return { label: "Open AWP submission", kind: "nav", to: "/wc/awp" };
  if (n.event_code === "REPORT_PUBLISHED") return { label: "Give feedback", kind: "nav", to: `${details}?tab=feedback` };
  if (n.event_code === "SITE_VISIT") return { label: "Confirm site visit", kind: "action", response: "Site visit confirmed by the work centre coordinator." };
  if (/sample/i.test(n.subject)) return { label: "Confirm sample dispatch", kind: "action", response: "Samples dispatched to IPEOT." };
  if (n.proposal_status === "RETURNED" || /scope|modif|revis/i.test(n.subject)) {
    if (n.proposal_status === "RETURNED" && pid) {
      const isAwp = (n.proposal_no || "").includes("/AWP/");
      return { label: "Revise & resubmit proposal", kind: "nav", to: isAwp ? `/wc/awp?edit=${pid}` : `/wc/unscheduled?edit=${pid}` };
    }
    return { label: "Revise & resubmit proposal", kind: "focus" };
  }
  return { label: "View project details", kind: "nav", to: details };
}

function dueLabel(n: Note) {
  if (!n.due_at) return null;
  const overdue = new Date(n.due_at).getTime() < Date.now() && !n.actioned_at;
  return { text: `${overdue ? "Overdue · was due" : "Due"} ${fmtShort(n.due_at)}`, overdue };
}

const ACTION_LABEL: Record<string, string> = { REPLY: "Replied", EXTENSION: "Requested more time", ACTIONED: "Marked as actioned", ASSIGN: "Assigned" };

export function WcNotifications() {
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const masters = useMasters();
  const q = useQuery({ queryKey: ["wc-notifications"], queryFn: () => api<{ notifications: Note[] }>(`${WC_API}/notifications`) });
  const [filter, setFilter] = useState<FilterId>("all");
  const [project, setProject] = useState("");
  const [order, setOrder] = useState<"unread" | "newest">("unread");
  const [reply, setReply] = useState("");
  const [file, setFile] = useState<{ documentId: number; fileName: string } | null>(null);
  const [assignee, setAssignee] = useState("");
  const [extOpen, setExtOpen] = useState(false);
  const [extTill, setExtTill] = useState("");
  const [busy, setBusy] = useState(false);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const all = q.data?.notifications || [];
  const selectedId = Number(params.get("id")) || null;

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const f of FILTERS) c[f.id] = f.type ? all.filter((n) => n.notification_type === f.type).length : all.length;
    return c;
  }, [all]);

  const projects = useMemo(() => [...new Set(all.map((n) => n.proposal_no).filter(Boolean))] as string[], [all]);

  const list = useMemo(() => {
    const type = FILTERS.find((f) => f.id === filter)?.type;
    const rows = all.filter((n) => (!type || n.notification_type === type) && (!project || n.proposal_no === project));
    return [...rows].sort((a, b) => {
      if (order === "unread" && a.status !== b.status) return a.status === "UNREAD" ? -1 : 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [all, filter, project, order]);

  const sel = all.find((n) => n.notification_id === selectedId) || list[0] || null;

  useEffect(() => {
    setReply("");
    setFile(null);
    setAssignee("");
    setExtOpen(false);
    if (sel && sel.status === "UNREAD") {
      api(`${WC_API}/notifications/${sel.notification_id}/read`, { method: "POST" }).then(() => {
        qc.setQueryData<{ notifications: Note[] }>(["wc-notifications"], (old) =>
          old ? { notifications: old.notifications.map((n) => (n.notification_id === sel.notification_id ? { ...n, status: "READ" } : n)) } : old,
        );
        qc.invalidateQueries({ queryKey: ["wc-context"] });
        qc.invalidateQueries({ queryKey: ["wc-dashboard"] });
      });
    }
  }, [sel?.notification_id]);

  async function markAll() {
    await api(`${WC_API}/notifications/read-all`, { method: "POST" });
    qc.invalidateQueries({ queryKey: ["wc-notifications"] });
    qc.invalidateQueries({ queryKey: ["wc-context"] });
    toast.push("All notifications marked as read", undefined, "success");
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
    else {
      replyRef.current?.focus();
      fileRef.current?.click();
    }
  }

  const earlier = sel ? all.filter((n) => n.entity_id && n.entity_id === sel.entity_id && n.notification_id !== sel.notification_id && new Date(n.created_at) <= new Date(sel.created_at)) : [];

  return (
    <>
      <PageHead
        crumbs={[{ label: "Dashboard", to: "/wc" }, { label: "Notifications" }]}
        title="Notifications from IPEOT"
        sub="Delivered in portal + ONGC email · SMS for escalations · daily digest 09:00"
        right={
          <Btn onClick={markAll} className="h-9">
            <CheckCheck className="size-4 text-wc-gold" /> Mark all as read
          </Btn>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs size="sm" value={filter} onChange={setFilter} items={FILTERS.map((f) => ({ id: f.id, label: f.label, count: counts[f.id] }))} />
        <div className="flex gap-2">
          <select className={cx(wcInput, "h-9! w-[200px]!")} value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project">
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <select className={cx(wcInput, "h-9! w-[150px]!")} value={order} onChange={(e) => setOrder(e.target.value as "unread" | "newest")} aria-label="Order">
            <option value="unread">Unread first</option>
            <option value="newest">Newest first</option>
          </select>
        </div>
      </div>

      {!q.data ? (
        <Loading />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
          <div className="flex max-h-[calc(100vh-260px)] flex-col gap-2 overflow-y-auto pr-1 scroll-thin">
            {list.length ? (
              list.map((n) => {
                const due = dueLabel(n);
                const active = sel?.notification_id === n.notification_id;
                return (
                  <button
                    key={n.notification_id}
                    type="button"
                    onClick={() => setParams({ id: String(n.notification_id) }, { replace: true })}
                    className={cx(
                      "relative rounded-[14px] border p-3.5 pl-4 text-left transition",
                      active ? "border-[#f3cf62] bg-wc-yellow-soft shadow-wc" : "border-wc-line bg-white hover:border-[#f3cf62]",
                    )}
                  >
                    <span className={cx("absolute inset-y-3 left-0 w-1 rounded-r", n.status === "UNREAD" ? "bg-wc-amber" : "bg-transparent")} />
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <Pill tone={notifTone(n.notification_type)}>{n.notification_type || "Update"}</Pill>
                        <span className="font-mono text-[11px] text-wc-gold">{n.proposal_no}</span>
                      </span>
                      <span className="text-[11.5px] whitespace-nowrap text-wc-ink3">{fmtWhen(n.created_at)}</span>
                    </span>
                    <span className={cx("mt-1.5 block text-[13.5px] text-wc-ink", n.status === "UNREAD" ? "font-bold" : "font-medium")}>{n.subject}</span>
                    <span className="mt-0.5 block text-[12px] text-wc-ink2">
                      From {n.from_label || "IPEOT"}
                      {due ? <span className={due.overdue ? "text-wc-red-ink" : ""}> · {due.text}</span> : null}
                      {n.actioned_at ? <span className="text-wc-green-ink"> · actioned</span> : null}
                    </span>
                  </button>
                );
              })
            ) : (
              <Empty>No notifications in this view.</Empty>
            )}
          </div>

          {sel ? (
            <Card bodyClass="flex flex-col gap-5 p-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={notifTone(sel.notification_type)}>{sel.notification_type || "Update"}</Pill>
                  <span className="font-mono text-[12px] font-semibold text-wc-gold">{sel.proposal_no}</span>
                  {dueLabel(sel) ? <Pill tone={dueLabel(sel)!.overdue ? "red" : "peach"} className="ml-auto">{dueLabel(sel)!.text}</Pill> : null}
                </div>
                <h2 className="mt-2 text-[19px] font-bold text-wc-ink">{sel.subject}</h2>
                <p className="mt-0.5 text-[12.5px] text-wc-ink3">
                  From {sel.from_label || "IPEOT"} · received {fmtWhen(sel.created_at)}
                  {sel.proposal_title ? ` · ${sel.proposal_title}` : ""}
                </p>
                <p className="mt-3 text-[13.5px] leading-relaxed whitespace-pre-line text-wc-ink">{sel.body}</p>
              </div>

              {sel.entity_type === "PROPOSAL" ? (
                <div className="rounded-[14px] border border-wc-line-soft bg-wc-panel px-4 py-4">
                  <p className="mb-3 text-[12px] font-semibold text-wc-ink2">Project status</p>
                  {(() => {
                    const s = stepperFor(sel);
                    return <Stepper steps={s.steps} current={s.idx} compact />;
                  })()}
                </div>
              ) : null}

              {sel.actions.length ? (
                <ul className="space-y-1.5 rounded-[14px] border border-[#cfe5c2] bg-wc-green/40 px-4 py-3 text-[12.5px] text-wc-ink">
                  {sel.actions.map((a, i) => (
                    <li key={i}>
                      <b>{fmtShort(a.at)}</b> · {ACTION_LABEL[a.action] || a.action}
                      {a.assignee ? ` to ${a.assignee}` : ""}
                      {a.till ? ` till ${fmtDate(a.till)}` : ""}
                      {a.text ? ` — “${a.text}”` : ""}
                      {a.documentId ? (
                        <a href={`${WC_API}/files/${a.documentId}`} className="ml-1 font-semibold text-wc-gold">
                          attachment
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="grid gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12.5px] font-semibold text-wc-ink2">Reply to IPEOT</span>
                  <textarea ref={replyRef} className={wcTextarea} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Type your reply, data summary or clarification…" />
                </label>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[12.5px] font-semibold text-wc-ink2">Attach data / revised proposal</span>
                    <div className="flex h-10 items-center gap-2 rounded-[10px] border border-dashed border-[#e6cf8e] bg-white px-3 text-[12.5px]">
                      {file ? (
                        <>
                          <Paperclip className="size-3.5 text-wc-gold" />
                          <span className="flex-1 truncate text-wc-ink">{file.fileName}</span>
                          <button type="button" onClick={() => setFile(null)} aria-label="Remove file">
                            <X className="size-3.5 text-wc-ink3" />
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => fileRef.current?.click()} className="font-semibold text-wc-gold hover:underline">
                          Choose file · PDF, XLSX, DOCX, images
                        </button>
                      )}
                      <input ref={fileRef} type="file" hidden accept=".pdf,.xlsx,.docx,.pptx,.png,.jpg,.jpeg,.zip" onChange={(e) => onFile(e.target.files?.[0])} />
                    </div>
                  </div>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12.5px] font-semibold text-wc-ink2">Assign to asset officer for action</span>
                    <div className="flex gap-2">
                      <select className={wcInput} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                        <option value="">Select officer</option>
                        {masters.data?.officers.map((o) => (
                          <option key={o.user_id} value={o.user_id}>
                            {o.full_name} · {o.org_unit_name || o.designation}
                          </option>
                        ))}
                      </select>
                      <Btn onClick={() => respond("ASSIGN", { assignToUserId: Number(assignee) })} disabled={!assignee || busy} className="shrink-0">
                        Assign
                      </Btn>
                    </div>
                  </label>
                </div>
                {extOpen ? (
                  <div className="flex flex-wrap items-end gap-2 rounded-[12px] border border-wc-line bg-wc-panel p-3">
                    <label className="flex flex-col gap-1.5">
                      <span className="text-[12.5px] font-semibold text-wc-ink2">More time till</span>
                      <input type="date" className={cx(wcInput, "w-[180px]!")} value={extTill} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setExtTill(e.target.value)} />
                    </label>
                    <Btn variant="primary" onClick={() => respond("EXTENSION", { extensionTill: extTill || undefined })} disabled={busy}>
                      Send request
                    </Btn>
                    <Btn variant="ghost" onClick={() => setExtOpen(false)}>
                      Cancel
                    </Btn>
                  </div>
                ) : null}
                <div className="flex flex-wrap justify-end gap-2.5 border-t border-wc-line-soft pt-4">
                  {reply.trim() || file ? (
                    <Btn onClick={() => respond("REPLY")} disabled={busy}>
                      Send reply
                    </Btn>
                  ) : null}
                  <Btn onClick={() => setExtOpen(true)} disabled={busy || !sel.due_at}>
                    <Clock className="size-4 text-wc-gold" /> Request more time
                  </Btn>
                  <Btn onClick={() => respond("ACTIONED")} disabled={busy || Boolean(sel.actioned_at)}>
                    <CheckCheck className="size-4 text-wc-gold" /> {sel.actioned_at ? "Actioned" : "Mark as actioned"}
                  </Btn>
                  {(() => {
                    const c = ctaFor(sel);
                    return (
                      <Btn variant="primary" onClick={() => runCta(c)} disabled={busy}>
                        {c.label}
                      </Btn>
                    );
                  })()}
                </div>
              </div>

              <div>
                <p className="text-[12.5px] font-semibold text-wc-ink2">Earlier on this project</p>
                {earlier.length ? (
                  <ul className="mt-1.5 space-y-1 text-[12.5px] text-wc-ink2">
                    {earlier.map((n) => (
                      <li key={n.notification_id}>
                        <button type="button" className="text-left hover:text-wc-gold" onClick={() => setParams({ id: String(n.notification_id) }, { replace: true })}>
                          <b className="text-wc-ink">{fmtShort(n.created_at)}</b> · {n.notification_type}: {n.subject}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[12.5px] text-wc-ink3">No earlier messages on this project.</p>
                )}
              </div>
            </Card>
          ) : (
            <Empty>Select a notification to read it.</Empty>
          )}
        </div>
      )}
    </>
  );
}

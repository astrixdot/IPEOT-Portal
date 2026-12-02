import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import { btn, field } from "../../ui";
import { useState } from "react";

export function WcNotifications() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["wc-notifications"],
    queryFn: () =>
      api<{
        notifications: Array<{
          notification_id: number;
          subject: string;
          body: string;
          notification_type: string;
          status: string;
          due_at: string | null;
          created_at: string;
          proposal_no: string | null;
          proposal_title: string | null;
          wc_progress_step: number | null;
          wc_display_label: string | null;
          entity_id: number | null;
        }>;
        actions: Array<{
          clarification_id: number;
          proposal_no: string;
          title: string;
          question: string;
          due_at: string | null;
          request_type: string;
          status: string;
        }>;
      }>("/api/crud/v1/wc/notifications"),
  });
  const [reply, setReply] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState("all");

  const readAll = useMutation({
    mutationFn: () => api("/api/crud/v1/wc/notifications/read-all", { method: "POST", body: "{}" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wc-notifications"] }),
  });

  const act = useMutation({
    mutationFn: (payload: { id: number; response?: string; markActioned?: boolean; extensionTill?: string }) =>
      api(`/api/crud/v1/wc/actions/${payload.id}/reply`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wc-notifications"] }),
  });

  const notes = (q.data?.notifications || []).filter((n) => {
    if (filter === "unread") return n.status === "UNREAD";
    if (filter !== "all") return (n.notification_type || "").toLowerCase().includes(filter);
    return true;
  });

  const steps = ["Submitted", "PCC", "HOD", "Authorization", "Execution", "Report"];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-ink-3"><Link to="/wc" className="text-teal-ink hover:underline">Dashboard</Link> / Notifications</p>
          <h1 className="mt-1 font-display text-3xl font-semibold">Notifications from IPEOT</h1>
          <p className="mt-1 text-sm text-ink-3">Delivered in portal + ONGC email · SMS for escalations · daily digest 09:00</p>
        </div>
        <button type="button" className={btn} onClick={() => readAll.mutate()}>Mark all as read</button>
      </div>

      <div className="flex flex-wrap gap-2">
        {["all", "unread", "review", "follow-up", "reminder", "update"].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${filter === f ? "bg-navy text-white" : "bg-surface border border-line text-ink-2"}`}
          >
            {f === "all" ? "All projects" : f === "unread" ? "Unread first" : f}
          </button>
        ))}
      </div>

      {(q.data?.actions || []).length > 0 ? (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold">Action needed</h2>
          {q.data!.actions.map((a) => (
            <article key={a.clarification_id} className="rounded-2xl border border-orange/30 bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold tracking-wide text-orange uppercase">{a.request_type}</p>
                  <h3 className="font-medium text-ink">{a.title}</h3>
                  <p className="font-mono text-xs text-ink-3">{a.proposal_no}</p>
                </div>
                {a.due_at ? <p className="text-xs text-ink-3">Reply by {new Date(a.due_at).toLocaleDateString("en-IN")}</p> : null}
              </div>
              <p className="mt-3 text-sm text-ink-2">{a.question}</p>
              <textarea
                className={`${field} mt-3 min-h-20`}
                placeholder="Reply to IPEOT / attach note"
                value={reply[a.clarification_id] || ""}
                onChange={(e) => setReply({ ...reply, [a.clarification_id]: e.target.value })}
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => act.mutate({ id: a.clarification_id, response: reply[a.clarification_id] })}>
                  Reply to IPEOT
                </button>
                <button type="button" className={btn} onClick={() => act.mutate({ id: a.clarification_id, extensionTill: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) })}>
                  Request more time
                </button>
                <button type="button" className={`${btn} bg-navy text-white`} onClick={() => act.mutate({ id: a.clarification_id, markActioned: true, response: reply[a.clarification_id] })}>
                  Mark as actioned
                </button>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <section className="space-y-3">
        {notes.map((n) => (
          <article key={n.notification_id} className={`rounded-2xl border bg-surface p-5 ${n.status === "UNREAD" ? "border-teal/40" : "border-line"}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold tracking-wide text-teal-ink uppercase">{n.notification_type || "Update"}</p>
                <h3 className="font-medium text-ink">{n.subject}</h3>
                {n.proposal_no ? <p className="font-mono text-xs text-ink-3">{n.proposal_no} · {n.proposal_title}</p> : null}
              </div>
              <p className="text-xs text-ink-3">{new Date(n.created_at).toLocaleString("en-IN")}</p>
            </div>
            <p className="mt-2 text-sm text-ink-2">{n.body}</p>
            {n.wc_progress_step ? (
              <div className="mt-4 flex flex-wrap gap-1">
                {steps.map((label, i) => (
                  <span
                    key={label}
                    className={`rounded px-2 py-1 text-[10px] font-semibold ${i + 1 <= n.wc_progress_step! ? "bg-teal/15 text-teal-ink" : "bg-bg text-ink-3"}`}
                  >
                    {label}
                  </span>
                ))}
              </div>
            ) : null}
            {n.entity_id ? (
              <Link to={`/wc/proposals/${n.entity_id}`} className="mt-3 inline-block text-xs font-semibold text-teal-ink">Open project →</Link>
            ) : null}
          </article>
        ))}
      </section>
    </div>
  );
}

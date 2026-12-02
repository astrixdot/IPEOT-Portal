import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";

export function PccNotifications() {
  const q = useQuery({
    queryKey: ["pcc-notif"],
    queryFn: () =>
      api<{ notifications: Array<{ notification_id: number; subject: string; body: string; notification_type: string; status: string; created_at: string }> }>(
        "/api/crud/v1/pcc/notifications",
      ),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-ink-3"><Link to="/pcc" className="text-teal-ink hover:underline">Dashboard</Link> / Notifications</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Notifications</h1>
        <p className="mt-1 text-sm text-ink-3">Alerts & settings · daily digest 09:00</p>
      </div>
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-semibold">Today's digest</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-2">
          <li>Review Project Center inbox for new proposals</li>
          <li>Check AWP cycle progress and work centres yet to submit</li>
          <li>Coordinator handovers awaiting PCC master update</li>
        </ul>
      </section>
      <section className="space-y-3">
        {(q.data?.notifications || []).map((n) => (
          <article key={n.notification_id} className={`rounded-2xl border bg-surface p-5 ${n.status === "UNREAD" ? "border-teal/40" : "border-line"}`}>
            <p className="text-[10px] font-bold uppercase tracking-wide text-teal-ink">{n.notification_type || "Update"}</p>
            <h3 className="font-medium">{n.subject}</h3>
            <p className="mt-1 text-sm text-ink-2">{n.body}</p>
            <p className="mt-2 text-xs text-ink-3">{new Date(n.created_at).toLocaleString("en-IN")}</p>
          </article>
        ))}
        {(q.data?.notifications || []).length === 0 ? <p className="text-sm text-ink-3">No notifications yet.</p> : null}
      </section>
      <section className="rounded-2xl border border-dashed border-line bg-bg/50 p-5 text-sm text-ink-3">
        <p className="font-semibold text-ink">Delegate PCC role</p>
        <p className="mt-1">Temporary delegation uses core.user_role_assignment.is_delegation — UI to assign a colleague lands with leave-cover workflow.</p>
      </section>
    </div>
  );
}

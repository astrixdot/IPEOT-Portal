import { useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Bell, CalendarRange, ChevronRight, FolderKanban, ShieldCheck, UserRoundCog } from "lucide-react";
import { api } from "../../api";
import { Tag } from "../masters/parts";
import { PCC, Page, Ready } from "./kit";

type Note = { notification_id: number; subject: string; body: string; notification_type: string; status: string; created_at: string };
type Dash = { cycle: { title: string; days_left: number; invited: number; submitted_wcs: number } | null; counts: { inbox: number } };
type Tracking = { rows: Array<{ taskId: number | null; dueAt: string | null }> };

export function PccNotifications() {
  const navigate = useNavigate();
  const notes = useQuery({ queryKey: ["pcc-notif"], queryFn: () => api<{ notifications: Note[] }>(`${PCC}/notifications`) });
  const dash = useQuery({ queryKey: ["pcc-dashboard"], queryFn: () => api<Dash>(`${PCC}/dashboard`) });
  const tracking = useQuery({ queryKey: ["pcc-tracking"], queryFn: () => api<Tracking>(`${PCC}/tracking`) });
  const centres = useQuery({ queryKey: ["pcc-wcs"], queryFn: () => api<{ pendingHandovers: unknown[] }>(`${PCC}/work-centres`) });

  // Today's digest, worked out from what is waiting now.
  const now = Date.now();
  const cycle = dash.data?.cycle;
  const yet = cycle ? Math.max(0, Number(cycle.invited) - Number(cycle.submitted_wcs)) : 0;
  const overdue = (tracking.data?.rows || []).filter((row) => row.taskId && row.dueAt && new Date(row.dueAt).getTime() < now).length;
  const digest: Array<[number, string, string, string, typeof Bell]> = [
    [dash.data?.counts.inbox || 0, "proposal waits in the Project Center", "proposals wait in the Project Center", "/pcc/inbox", FolderKanban],
    [overdue, "item is past its time allowed", "items are past their time allowed", "/pcc/mis", AlertTriangle],
    [cycle ? yet : 0, `work centre has not yet submitted for ${cycle?.title} (${cycle?.days_left} days left)`, `work centres have not yet submitted for ${cycle?.title} (${cycle?.days_left} days left)`, "/pcc/cycles", CalendarRange],
    [centres.data?.pendingHandovers.length || 0, "coordinator handover waits for the master update", "coordinator handovers wait for the master update", "/pcc/work-centres", UserRoundCog],
  ];
  const due = digest.filter(([n]) => n > 0);

  return (
    <Page title="Notifications" sub="What needs you today, and the alerts the portal has sent you.">
      <div className="md-home">
        <section className="md-card">
          <header><h2>Today's digest{due.length ? <span className="md-pill">{due.length}</span> : null}</h2></header>
          {due.length ? due.map(([n, one, many, to, Icon]) => (
            <button key={to} type="button" className="md-row" onClick={() => navigate(to)}>
              <span className="md-ico gold" aria-hidden="true"><Icon size={16} /></span>
              <span>{n} {n === 1 ? one : many}</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          )) : <p className="md-row static"><span className="md-ico green" aria-hidden="true"><ShieldCheck size={16} /></span>Nothing is waiting for you.</p>}
        </section>
        <section className="md-card">
          <header><h2>Away from office?</h2></header>
          <p className="md-row static">Hand your PCC role to a colleague for a set period. They act for you until the date you choose.</p>
          <button type="button" className="md-row" onClick={() => navigate("/pcc/masters?screen=delegation")}>
            <span className="md-ico gold" aria-hidden="true"><UserRoundCog size={16} /></span>
            <span>Delegate my role</span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </section>
      </div>
      <Ready query={notes}>
        {({ notifications }) => (
          <section className="md-card">
            <header><h2>Alerts<span className="md-pill">{notifications.length}</span></h2></header>
            {notifications.length ? notifications.map((n) => (
              <div key={n.notification_id} className="md-row static">
                <span className={`md-ico ${n.status === "UNREAD" ? "gold" : ""}`} aria-hidden="true"><Bell size={16} /></span>
                <div>
                  <b className="md-link">{n.subject}</b>
                  <small>{[n.body, new Date(n.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })].filter(Boolean).join(" · ")}</small>
                </div>
                {n.status === "UNREAD" ? <Tag tone="gold">New</Tag> : null}
              </div>
            )) : <p className="md-row static">No alerts yet.</p>}
          </section>
        )}
      </Ready>
    </Page>
  );
}

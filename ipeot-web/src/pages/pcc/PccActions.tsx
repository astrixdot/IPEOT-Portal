import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";
import { SearchBox, Sheet, Tag, Who } from "../masters/parts";
import { Page, Ready, TitleCell, has, join } from "./kit";

type Event = {
  id: number;
  action_code: string;
  performed_at: string;
  remarks: string | null;
  performed_by_name: string | null;
  proposal_id: number | null;
  proposal_no: string | null;
  title: string | null;
  work_centre_name: string | null;
  from_stage: string | null;
  to_stage: string | null;
};

const ACTION: Record<string, [string, "gold" | "green" | "red" | "line"]> = {
  SUBMIT: ["Submitted", "gold"],
  FORWARD: ["Forwarded", "line"],
  RETURN: ["Returned", "gold"],
  APPROVE: ["Approved", "green"],
  REJECT: ["Not approved", "red"],
  ESCALATE: ["Escalated", "gold"],
  REMIND: ["Reminded", "line"],
};

const actionOf = (code: string): [string, "gold" | "green" | "red" | "line"] =>
  ACTION[code] || [code.replace(/_/g, " ").toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase()), "line"];

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export function PccActions() {
  const [q, setQ] = useState("");
  const query = useQuery({
    queryKey: ["pcc-actions"],
    queryFn: () =>
      api<{ items: Array<Omit<Event, "id"> & { event_id: number }> }>("/api/crud/v1/pcc/actions"),
  });
  return (
    <Page title="Actions taken" sub="Every move the cell has recorded on a proposal. The list is kept and cannot be edited.">
      <Ready query={query}>
        {({ items }) => {
          const rows = items.map((row) => ({ ...row, id: row.event_id }));
          const shown = rows.filter((row) => has(q, row.proposal_no, row.title, row.work_centre_name, row.performed_by_name, actionOf(row.action_code)[0], row.remarks));
          return (
            <Sheet
              title="Actions taken"
              file="actions-taken"
              unit={["action", "actions"]}
              rows={shown}
              empty={rows.length ? "No action matches that search." : "No actions recorded yet."}
              tools={<SearchBox value={q} onChange={setQ} label="Search proposal, officer or action" />}
              columns={[
                { head: "When", value: (row: Event) => row.performed_at, cell: (row) => when(row.performed_at), className: "mono" },
                { head: "Who", value: (row) => row.performed_by_name || "", cell: (row) => (row.performed_by_name ? <Who name={row.performed_by_name} /> : "—") },
                { head: "Action", value: (row) => actionOf(row.action_code)[0], cell: (row) => <Tag tone={actionOf(row.action_code)[1]}>{actionOf(row.action_code)[0]}</Tag> },
                { head: "Proposal", value: (row) => row.title || row.proposal_no || "", cell: (row) => <TitleCell id={row.proposal_id} title={row.title || "Proposal"} sub={join(row.proposal_no, row.work_centre_name)} /> },
                { head: "Stage", value: (row) => join(row.from_stage, row.to_stage), cell: (row) => <><span>{row.from_stage || "—"} → {row.to_stage || "—"}</span>{row.remarks ? <span className="sub">{row.remarks}</span> : null}</> },
              ]}
            />
          );
        }}
      </Ready>
    </Page>
  );
}

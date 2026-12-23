import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import { SearchBox, Sheet, Tag, Who, fmtDate } from "../masters/parts";
import { Page, Pick, Ready, has } from "./kit";

type Centre = {
  work_centre_id: number;
  work_centre_name: string;
  work_centre_type: string;
  coordinator_name: string;
  coordinator_cpf: string;
  coordinator_since: string;
  users: number;
  unscheduled_submitters: number;
  handover_status: string | null;
};
type Handover = { handover_id: number; work_centre_name: string; outgoing_name: string; incoming_name: string; effective_from: string; status: string; reason: string };

const typeName = (type: string) => (type ? type.charAt(0) + type.slice(1).toLowerCase() : "—");

export function PccWorkCentres() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [who, setWho] = useState("");
  const query = useQuery({
    queryKey: ["pcc-wcs"],
    queryFn: () => api<{ items: Centre[]; pendingHandovers: Handover[] }>("/api/crud/v1/pcc/work-centres"),
  });
  const updateMaster = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/pcc/work-centres/handover/${id}/update-master`, { method: "POST", body: "{}" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pcc-wcs"] }),
  });

  return (
    <Page title="Work Centres" sub="Coordinators, access and handover.">
      <Ready query={query}>
        {({ items, pendingHandovers }) => {
          const rows = items.map((row) => ({ ...row, id: row.work_centre_id }));
          const types = [...new Set(rows.map((row) => row.work_centre_type).filter(Boolean))].sort();
          const shown = rows.filter(
            (row) =>
              (!type || row.work_centre_type === type) &&
              (!who || (who === "set" ? Boolean(row.coordinator_name) : !row.coordinator_name)) &&
              has(q, row.work_centre_name, row.coordinator_name, row.coordinator_cpf),
          );
          return (
            <>
              {pendingHandovers.length ? (
                <section className="md-sheet">
                  <header><h2>Handover to update<span className="md-pill">{pendingHandovers.length}</span></h2></header>
                  <div className="md-cards">
                    {pendingHandovers.map((h) => (
                      <article key={h.handover_id} className="md-tile">
                        <h3>{h.work_centre_name}</h3>
                        <p>{h.outgoing_name} → {h.incoming_name} · effective {h.effective_from ? fmtDate(h.effective_from) : "—"}</p>
                        <p>{h.reason}</p>
                        <footer>
                          <Tag tone="gold">{h.status}</Tag>
                          {h.status === "PCC_UPDATE" || h.status === "PENDING_EFFECTIVE" ? (
                            <button type="button" className="md-btn sm primary" disabled={updateMaster.isPending} onClick={() => updateMaster.mutate(h.handover_id)}>Update master</button>
                          ) : (
                            <span className="text-[12px] text-wc-ink3">Waiting for incoming acceptance and L-1 approval</span>
                          )}
                        </footer>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}
              <Sheet
                title="Work centres"
                file="work-centres"
                unit={["work centre", "work centres"]}
                rows={shown}
                empty={rows.length ? "No work centre matches." : "No work centres yet."}
                tools={
                  <>
                    <SearchBox value={q} onChange={setQ} label="Search centre or coordinator" />
                    <Pick label="All types" value={type} onChange={setType} options={types.map((t): [string, string] => [t, typeName(t)])} />
                    <Pick label="Coordinator: all" value={who} onChange={setWho} options={[["set", "With a coordinator"], ["none", "No coordinator"]]} />
                  </>
                }
                columns={[
                  { head: "Work centre", value: (row: Centre) => row.work_centre_name, className: "name" },
                  { head: "Type", value: (row) => typeName(row.work_centre_type) },
                  {
                    head: "Coordinator",
                    value: (row) => row.coordinator_name || "",
                    cell: (row) => (row.coordinator_name ? <Who name={row.coordinator_name} sub={row.coordinator_cpf ? `CPF ${row.coordinator_cpf}` : null} /> : <Tag tone="red">Not set</Tag>),
                  },
                  { head: "Since", value: (row) => row.coordinator_since || "", cell: (row) => (row.coordinator_since ? fmtDate(row.coordinator_since) : "—"), className: "mono" },
                  { head: "Users", value: (row) => row.users, className: "mono" },
                  { head: "Can submit unscheduled", value: (row) => row.unscheduled_submitters, className: "mono" },
                  { head: "Status", value: (row) => row.handover_status || "Active", cell: (row) => <Tag tone={row.handover_status ? "gold" : "green"}>{row.handover_status || "Active"}</Tag> },
                ]}
              />
            </>
          );
        }}
      </Ready>
    </Page>
  );
}

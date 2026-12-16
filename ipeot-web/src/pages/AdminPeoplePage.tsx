import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../api";
import { useSession } from "../auth";
import type { PortalUser, WorkCentre } from "../types";
import { Banner, btn, btnGhost } from "../ui";

type Role = { id: number; code: string; name: string };

export function AdminPeoplePage() {
  const session = useSession();
  const user = session.data?.user;
  const admin = Boolean(user && !user.impersonator && user.roles.some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN"));
  const workflow = user?.managingInstitute;
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [centreId, setCentreId] = useState("");
  const [message, setMessage] = useState("");
  const scope = workflow?.id;
  const users = useQuery({
    queryKey: ["admin-users", scope],
    enabled: Boolean(admin && scope),
    queryFn: () => api<{ data: PortalUser[] }>("/api/crud/v1/admin/users"),
  });
  const roles = useQuery({
    queryKey: ["admin-roles", scope],
    enabled: Boolean(admin && scope),
    queryFn: () => api<{ data: Role[] }>("/api/crud/v1/admin/roles"),
  });
  const centres = useQuery({
    queryKey: ["admin-centres", scope],
    enabled: Boolean(admin && scope),
    queryFn: () => api<{ data: WorkCentre[] }>("/api/crud/v1/admin/work-centres"),
  });
  const list = users.data?.data || [];
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return list;
    return list.filter((person) => [person.name, person.cpf, person.place, person.designation, ...person.assignments.map((item) => item.roleName)].join(" ").toLowerCase().includes(term));
  }, [list, q]);
  const selected = list.find((person) => person.id === selectedId) ?? filtered[0];
  const roleCodes = new Set((roles.data?.data || []).map((role) => role.code));

  async function refresh() {
    setMessage("");
    await queryClient.invalidateQueries({ queryKey: ["admin-users", scope] });
  }

  const appoint = useMutation({
    mutationFn: (body: { userId: number; roleCode: string; workCentreId?: number }) =>
      api(`/api/crud/v1/admin/users/${body.userId}/assignments`, {
        method: "POST",
        body: JSON.stringify({
          roleCode: body.roleCode,
          scope: body.workCentreId ? "work_centre" : "global",
          departmentId: null,
          workCentreId: body.workCentreId ?? null,
        }),
      }),
    onSuccess: () => void refresh(),
    onError: (err) => setMessage(errorText(err) === "Choose a valid department or work centre." ? "That person already holds this role, or the work centre does not apply." : errorText(err)),
  });
  const impersonate = useMutation({
    mutationFn: (userId: number) => api("/api/auth/impersonate", { method: "POST", body: JSON.stringify({ userId }) }),
    onSuccess: async () => {
      queryClient.clear();
      window.location.assign("/");
    },
    onError: (err) => setMessage(errorText(err)),
  });

  if (!admin) return <Banner>This page is for the portal administrator.</Banner>;
  if (!workflow) {
    return (
      <div>
        <h1 className="text-[28px] font-bold text-wc-ink">People</h1>
        <p className="mt-2 text-sm text-wc-ink2">Choose a workflow first. The people, coordinators, and sign-in-as action all belong to that workflow.</p>
        <Link to="/admin" className={`${btn} mt-4`}>Choose a workflow</Link>
      </div>
    );
  }

  const holds = (code: string) => selected?.assignments.some((item) => item.roleCode === code);

  return (
    <div>
      <p className="text-[12px] font-semibold tracking-[0.14em] text-wc-gold uppercase">{workflow.code}</p>
      <h1 className="mt-1 text-[28px] font-bold text-wc-ink">People in {workflow.name}</h1>
      <p className="mt-1 max-w-2xl text-sm text-wc-ink2">
        These are the accounts in this workflow. Appoint a PCC coordinator or a work-centre coordinator, or open the portal as that person. The CPF itself is not changed.
      </p>
      <label className="mt-4 block max-w-md">
        <span className="sr-only">Search people</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, CPF, place or role" className="h-10 w-full rounded-full border border-[var(--wc-field-line)] bg-white px-4 text-sm" />
      </label>
      {users.isError ? <Banner>{errorText(users.error)}</Banner> : null}
      {message ? <Banner>{message}</Banner> : null}
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="overflow-hidden rounded-[14px] border border-[var(--wc-line)] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#fff6df] text-[12px] tracking-wide text-wc-ink2 uppercase">
              <tr>
                <th className="px-3 py-2 font-semibold">Officer</th>
                <th className="px-3 py-2 font-semibold">CPF</th>
                <th className="px-3 py-2 font-semibold">Place</th>
                <th className="px-3 py-2 font-semibold">Role</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 40).map((person) => (
                <tr key={person.id} className={selected?.id === person.id ? "bg-[#fff9e8]" : undefined}>
                  <td className="px-3 py-2">
                    <button type="button" className="text-left font-semibold text-wc-ink" onClick={() => setSelectedId(person.id)}>{person.name}</button>
                    {person.designation ? <span className="block text-[12px] text-wc-ink3">{person.designation}</span> : null}
                  </td>
                  <td className="px-3 py-2">{person.cpf}</td>
                  <td className="px-3 py-2">{person.place || "—"}</td>
                  <td className="px-3 py-2">{person.assignments[0]?.roleName || "No role yet"}</td>
                </tr>
              ))}
              {filtered.length === 0 ? <tr><td colSpan={4} className="px-3 py-8 text-center text-wc-ink3">No one matches that search.</td></tr> : null}
            </tbody>
          </table>
          {filtered.length > 40 ? <p className="border-t border-[var(--wc-line)] px-3 py-2 text-[12px] text-wc-ink3">Showing 40 of {filtered.length}. Narrow the search to see the rest.</p> : null}
        </div>
        {selected ? (
          <aside className="rounded-[14px] border border-[var(--wc-card-line)] bg-white p-4">
            <h2 className="text-lg font-bold text-wc-ink">{selected.name}</h2>
            <p className="text-sm text-wc-ink2">CPF {selected.cpf}{selected.place ? ` · ${selected.place}` : ""}</p>
            <ul className="mt-3 space-y-1 text-sm">
              {selected.assignments.length === 0 ? <li className="text-wc-ink3">No role yet</li> : null}
              {selected.assignments.map((item) => <li key={item.id}>{item.roleName}</li>)}
            </ul>
            <div className="mt-4 flex flex-col gap-2">
              {roleCodes.has("PCC_AWP_CELL") ? (
                <button type="button" className={btn} disabled={appoint.isPending || holds("PCC_AWP_CELL")} onClick={() => appoint.mutate({ userId: selected.id, roleCode: "PCC_AWP_CELL" })}>
                  {holds("PCC_AWP_CELL") ? "Already PCC coordinator" : "Make PCC coordinator"}
                </button>
              ) : null}
              {roleCodes.has("WC_COORDINATOR") ? (
                <div className="flex flex-col gap-2">
                  <select aria-label="Work centre" value={centreId} onChange={(e) => setCentreId(e.target.value)} className="h-10 rounded-lg border border-[var(--wc-field-line)] bg-white px-2 text-sm">
                    <option value="">Work centre</option>
                    {(centres.data?.data || []).filter((centre) => centre.active !== false).map((centre) => (
                      <option key={centre.id} value={centre.id}>{centre.code} · {centre.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={appoint.isPending || !centreId}
                    onClick={() => appoint.mutate({ userId: selected.id, roleCode: "WC_COORDINATOR", workCentreId: Number(centreId) })}
                  >
                    Make work-centre coordinator
                  </button>
                </div>
              ) : null}
              <button type="button" className={btnGhost} disabled={impersonate.isPending} onClick={() => impersonate.mutate(selected.id)}>
                Open the portal as this person
              </button>
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}

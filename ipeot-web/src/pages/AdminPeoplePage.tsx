import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Download, LogIn, Plus, Power, Search, ShieldCheck, UserPlus, Users, UserX, X } from "lucide-react";
import { api, errorText } from "../api";
import { isMasterApprover } from "../access";
import { useSession } from "../auth";
import { cx } from "../lib/format";
import { useToast } from "../lib/toast";
import type { Department, WorkCentre } from "../types";
import { Banner, Btn, Empty, Loading, Pill, fmtDate, fmtWhen, wcInput } from "./wc/wcui";
import { AddOfficerModal, Avatar, EditAccessModal, GrantModal, ProfileFacts, RevokeModal, grantLevel } from "./people/Dialogs";
import { ROLE_NOTES, roleTone, type Grant, type Permission, type Person, type Places, type Role } from "./people/model";

const ADMIN = "/api/crud/v1/admin";
const PAGE = 25;

type Status = "" | "active" | "no_role" | "expiring" | "never" | "inactive";
const STATUS_LABEL: Record<Exclude<Status, "">, string> = {
  active: "Active with a role",
  no_role: "No role yet",
  expiring: "Access ending in 30 days",
  never: "Never signed in",
  inactive: "Deactivated",
};

type Dialog =
  | { kind: "add" }
  | { kind: "grant"; person: Person }
  | { kind: "edit"; person: Person; grant: Grant }
  | { kind: "revoke"; person: Person; grant: Grant }
  | null;

export function AdminPeoplePage({
  embedded = false,
  workflow: given,
  allowImpersonate,
  readOnly = false,
}: {
  embedded?: boolean;
  workflow?: { id: number; code: string; name: string };
  allowImpersonate?: boolean;
  readOnly?: boolean;
} = {}) {
  const session = useSession();
  const user = session.data?.user;
  const admin = Boolean(user && !user.impersonator && user.roles.some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN"));
  const pcc = Boolean(user && !user.impersonator && user.roles.some((role) => role.code === "PCC_AWP_CELL"));
  const reader = Boolean(embedded && user && !user.impersonator && (admin || pcc || isMasterApprover(user)));
  const workflow = given || user?.managingInstitute;
  const scope = workflow?.id;
  const enabled = Boolean((embedded ? reader : admin) && scope);
  const canImpersonate = allowImpersonate ?? admin;
  const canEdit = !readOnly && (admin || pcc);
  const queryClient = useQueryClient();
  const toast = useToast();

  const people = useQuery({ queryKey: ["admin-users", scope], enabled, queryFn: () => api<{ data: Person[] }>(`${ADMIN}/users`) });
  const roles = useQuery({ queryKey: ["admin-roles", scope], enabled, queryFn: () => api<{ data: Role[] }>(`${ADMIN}/roles`) });
  const perms = useQuery({ queryKey: ["admin-permissions", scope], enabled, queryFn: () => api<{ data: Permission[] }>(`${ADMIN}/permissions`) });
  const centres = useQuery({ queryKey: ["admin-centres", scope], enabled, queryFn: () => api<{ data: WorkCentre[] }>(`${ADMIN}/work-centres`) });
  const depts = useQuery({ queryKey: ["admin-departments", scope], enabled, queryFn: () => api<{ data: Department[] }>(`${ADMIN}/departments`) });

  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [placeFilter, setPlaceFilter] = useState("");
  const [status, setStatus] = useState<Status>("");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  const list = useMemo(() => people.data?.data || [], [people.data]);
  const roleList = useMemo(() => roles.data?.data || [], [roles.data]);
  const places: Places = useMemo(() => ({ departments: depts.data?.data || [], centres: centres.data?.data || [] }), [depts.data, centres.data]);
  const open = list.find((person) => person.id === openId) || null;

  const stats = useMemo(() => {
    const active = list.filter((p) => p.active);
    return {
      total: list.length,
      withRole: active.filter((p) => p.assignments.length).length,
      coordinators: active.filter((p) => p.assignments.some((a) => a.roleCode === "WC_COORDINATOR" || a.roleCode === "PCC_AWP_CELL")).length,
      noRole: active.filter((p) => !p.assignments.length).length,
      expiring: active.filter((p) => p.assignments.some((a) => a.status === "EXPIRING")).length,
      never: active.filter((p) => !p.lastLoginAt).length,
      inactive: list.length - active.length,
    };
  }, [list]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return list.filter((person) => {
      if (roleFilter && !person.assignments.some((a) => a.roleCode === roleFilter)) return false;
      if (placeFilter) {
        const [kind, id] = placeFilter.split(":");
        const match =
          kind === "global"
            ? person.assignments.some((a) => a.scope === "global")
            : person.assignments.some((a) => String(kind === "wc" ? a.workCentreId : a.departmentId) === id) || (kind === "wc" && String(person.workCentreId) === id);
        if (!match) return false;
      }
      if (status === "active" && !(person.active && person.assignments.length)) return false;
      if (status === "no_role" && !(person.active && !person.assignments.length)) return false;
      if (status === "expiring" && !(person.active && person.assignments.some((a) => a.status === "EXPIRING"))) return false;
      if (status === "never" && !(person.active && !person.lastLoginAt)) return false;
      if (status === "inactive" && person.active) return false;
      if (!term) return true;
      return [person.name, person.cpf, person.place, person.designation, person.email, person.departmentName, ...person.assignments.flatMap((a) => [a.roleName, a.unitName])]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [list, q, roleFilter, placeFilter, status]);

  useEffect(() => setPage(0), [q, roleFilter, placeFilter, status]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const filtering = Boolean(q || roleFilter || placeFilter || status);

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["admin-users", scope] });
    await queryClient.invalidateQueries({ queryKey: ["admin-roles", scope] });
    await queryClient.invalidateQueries({ queryKey: ["md-users"] });
  }

  const impersonate = useMutation({
    mutationFn: (userId: number) => api("/api/auth/impersonate", { method: "POST", body: JSON.stringify({ userId }) }),
    onSuccess: async () => {
      queryClient.clear();
      window.location.assign("/");
    },
    onError: (err) => toast.push("Could not open the portal as this person", errorText(err), "critical"),
  });

  const setActive = useMutation({
    mutationFn: (person: Person) => api(`${ADMIN}/users/${person.id}`, { method: "PATCH", body: JSON.stringify({ active: !person.active }) }),
    onSuccess: async (_data, person) => {
      toast.push(person.active ? `${person.name} deactivated` : `${person.name} reactivated`, person.active ? "They can no longer sign in." : undefined, "success");
      await refresh();
    },
    onError: (err) => toast.push("Could not change the account", errorText(err), "critical"),
  });

  function exportCsv() {
    const head = ["CPF", "Name", "Designation", "Section", "Place", "Email", "Mobile", "Account", "Roles", "Last sign-in"];
    const rows = filtered.map((p) => [
      p.cpf,
      p.name,
      p.designation || "",
      p.departmentName || "",
      p.place || "",
      p.email || "",
      p.mobile || "",
      p.active ? "Active" : "Deactivated",
      p.assignments.map((a) => `${a.roleName}${a.unitName ? ` @ ${a.unitName}` : ""}${a.till ? ` till ${a.till}` : ""}`).join("; "),
      p.lastLoginAt ? new Date(p.lastLoginAt).toISOString().slice(0, 16).replace("T", " ") : "Never",
    ]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${workflow?.code || "people"}-people-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!embedded && !admin) return <Banner tone="red">This page is for the portal administrator.</Banner>;
  if (embedded && !reader) return <Banner tone="red">This page is for the PCC coordinator.</Banner>;
  if (!workflow) {
    return (
      <div>
        <h1 className="text-[28px] font-bold text-wc-ink">People</h1>
        <p className="mt-2 text-sm text-wc-ink2">Choose a workflow first. The people, coordinators, and sign-in-as action all belong to that workflow.</p>
        <Link to="/admin" className="wc-btn-primary mt-4 inline-flex h-10 items-center rounded-[11px] px-4 text-[13.5px] font-semibold">
          Choose a workflow
        </Link>
      </div>
    );
  }

  const loading = people.isLoading || roles.isLoading;
  const ready = Boolean(roles.data && perms.data && centres.data && depts.data);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        {embedded ? <span /> : (
          <div>
            <p className="text-[12px] font-semibold tracking-[0.14em] text-wc-gold uppercase">{workflow.code} · People & access</p>
            <h1 className="mt-1 text-[28px] font-bold text-wc-ink">People in {workflow.name}</h1>
            <p className="mt-1 max-w-2xl text-sm text-wc-ink2">
              Add officers from the corporate directory, give each one a role at a place with the privileges it needs, and keep access dated. Every change is logged in the audit trail.
            </p>
          </div>
        )}
        <div className="flex gap-2">
          <Btn onClick={exportCsv} disabled={!filtered.length}>
            <Download className="size-4 text-wc-gold" /> Export list
          </Btn>
          {canEdit ? (
            <Btn variant="primary" onClick={() => setDialog({ kind: "add" })} disabled={!ready}>
              <UserPlus className="size-4" /> Add officer
            </Btn>
          ) : null}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={<Users className="size-4" />} label="People" value={stats.total} sub={`${stats.inactive} deactivated`} onClick={() => setStatus("")} on={!status} />
        <Stat icon={<ShieldCheck className="size-4" />} label="Active with a role" value={stats.withRole} onClick={() => setStatus("active")} on={status === "active"} />
        <Stat icon={<Users className="size-4" />} label="Coordinators" value={stats.coordinators} sub="PCC and work centre" onClick={() => { setStatus(""); setRoleFilter("WC_COORDINATOR"); }} on={roleFilter === "WC_COORDINATOR"} />
        <Stat icon={<UserX className="size-4" />} label="No role yet" value={stats.noRole} tone={stats.noRole ? "warn" : undefined} onClick={() => setStatus("no_role")} on={status === "no_role"} />
        <Stat icon={<CalendarClock className="size-4" />} label="Ending in 30 days" value={stats.expiring} tone={stats.expiring ? "warn" : undefined} onClick={() => setStatus("expiring")} on={status === "expiring"} />
        <Stat icon={<LogIn className="size-4" />} label="Never signed in" value={stats.never} onClick={() => setStatus("never")} on={status === "never"} />
      </div>

      {/* Roles strip */}
      {roleList.length ? (
        <div className="flex flex-wrap gap-2">
          {roleList.map((role) => (
            <button
              key={role.code}
              type="button"
              title={role.description || ROLE_NOTES[role.code] || role.name}
              onClick={() => setRoleFilter(roleFilter === role.code ? "" : role.code)}
              className={cx(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition",
                roleFilter === role.code ? "border-wc-gold bg-wc-yellow-soft text-wc-ink ring-2 ring-wc-yellow" : "border-wc-line bg-white text-wc-ink2 hover:bg-wc-yellow-soft/60",
              )}
            >
              {role.name}
              <span className="rounded-full bg-wc-line-soft px-1.5 text-[11px] text-wc-ink2">{role.holders}</span>
            </button>
          ))}
        </div>
      ) : null}

      {/* Table */}
      <section className="rounded-[16px] border border-wc-line bg-white shadow-wc">
        <header className="flex flex-wrap items-center gap-2 border-b border-wc-line-soft px-5 py-3.5">
          <h2 className="mr-auto text-[14.5px] font-semibold text-wc-ink">
            {filtering ? `${filtered.length} of ${list.length} people` : `${list.length} people`}
          </h2>
          <label className="flex h-9 items-center gap-2 rounded-[10px] border border-wc-line bg-white px-3">
            <Search className="size-4 text-wc-ink3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, CPF, place, email or role" className="w-[220px] bg-transparent text-[13px] text-wc-ink outline-none" aria-label="Search people" />
          </label>
          <select className={cx(wcInput, "h-9! w-[170px]!")} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
            <option value="">All roles</option>
            {roleList.map((role) => (
              <option key={role.code} value={role.code}>
                {role.name}
              </option>
            ))}
          </select>
          <select className={cx(wcInput, "h-9! w-[190px]!")} value={placeFilter} onChange={(e) => setPlaceFilter(e.target.value)} aria-label="Filter by place">
            <option value="">All places</option>
            <option value="global:">Workflow-wide roles</option>
            <optgroup label="IPEOT departments">
              {places.departments.map((d) => (
                <option key={d.id} value={`dept:${d.id}`}>
                  {d.code} · {d.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Work centres">
              {places.centres.map((w) => (
                <option key={w.id} value={`wc:${w.id}`}>
                  {w.code} · {w.name}
                </option>
              ))}
            </optgroup>
          </select>
          <select className={cx(wcInput, "h-9! w-[180px]!")} value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label="Filter by status">
            <option value="">Any status</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {filtering ? (
            <button
              type="button"
              className="inline-flex h-9 items-center gap-1 rounded-[10px] px-2 text-[12.5px] font-semibold text-wc-gold hover:bg-wc-yellow-soft"
              onClick={() => {
                setQ("");
                setRoleFilter("");
                setPlaceFilter("");
                setStatus("");
              }}
            >
              <X className="size-4" /> Clear
            </button>
          ) : null}
        </header>
        {people.isError ? (
          <div className="p-5">
            <Banner tone="red">{errorText(people.error)}</Banner>
          </div>
        ) : loading ? (
          <Loading />
        ) : (
          <div className="md-sheet people-table">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-wc-line-soft bg-wc-panel text-[11.5px] tracking-wide text-wc-ink3 uppercase">
                  <th className="px-5 py-2.5 font-semibold">Name · CPF</th>
                  <th className="px-3 py-2.5 font-semibold">Designation / section</th>
                  <th className="px-3 py-2.5 font-semibold">Access</th>
                  <th className="px-3 py-2.5 font-semibold">Place</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Last sign-in</th>
                  <th className="act px-5 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {shown.map((person) => (
                  <tr
                    key={person.id}
                    className={cx("cursor-pointer border-b border-wc-line-soft last:border-0 hover:bg-wc-yellow-soft/40", !person.active && "opacity-60", openId === person.id && "bg-wc-yellow-soft/60")}
                    onClick={() => setOpenId(person.id)}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={person.name} />
                        <div>
                          <p className="font-semibold text-wc-ink">{person.name}</p>
                          <p className="text-[12px] text-wc-ink3">CPF {person.cpf}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-wc-ink2">
                      {person.designation || "—"}
                      {person.departmentName ? <span className="block text-[12px] text-wc-ink3">{person.departmentName}</span> : null}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex max-w-[260px] flex-wrap gap-1">
                        {person.assignments.slice(0, 2).map((a) => (
                          <Pill key={a.id} tone={roleTone(a.roleCode)}>
                            {a.roleName}
                            {a.delegated ? " · lent" : ""}
                          </Pill>
                        ))}
                        {person.assignments.length > 2 ? <Pill tone="gray">+{person.assignments.length - 2}</Pill> : null}
                        {!person.assignments.length ? <span className="text-[12px] text-wc-ink3">No role yet</span> : null}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-wc-ink2">{placeSummary(person)}</td>
                    <td className="px-3 py-3">
                      <PersonStatus person={person} />
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-wc-ink2">{person.lastLoginAt ? fmtWhen(person.lastLoginAt) : "Never"}</td>
                    <td className="act px-5 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        className="font-semibold text-wc-gold hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenId(person.id);
                        }}
                      >
                        {canEdit ? "Manage" : "Open"}
                      </button>
                      {canEdit && person.active ? (
                        <>
                          <span className="text-wc-ink3"> · </span>
                          <button
                            type="button"
                            className="font-semibold text-wc-gold hover:underline disabled:opacity-50"
                            disabled={!ready}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDialog({ kind: "grant", person });
                            }}
                          >
                            Add role
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length ? (
              <div className="p-5">
                <Empty>{list.length ? "No one matches these filters." : "No one is in this workflow yet. Add the first officer."}</Empty>
              </div>
            ) : null}
            {pages > 1 ? (
              <div className="flex items-center justify-between border-t border-wc-line-soft px-5 py-3 text-[12.5px] text-wc-ink3">
                <span>
                  Showing {page * PAGE + 1}–{Math.min(filtered.length, (page + 1) * PAGE)} of {filtered.length}
                </span>
                <div className="flex gap-2">
                  <Btn className="h-8 px-3" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Btn>
                  <Btn className="h-8 px-3" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Btn>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* Person drawer */}
      {open ? (
        <PersonDrawer
          person={open}
          roles={roleList}
          self={open.id === user?.id}
          busy={impersonate.isPending || setActive.isPending}
          canImpersonate={canImpersonate}
          readOnly={!canEdit}
          onClose={() => setOpenId(null)}
          onGrant={() => setDialog({ kind: "grant", person: open })}
          onEdit={(grant) => setDialog({ kind: "edit", person: open, grant })}
          onRevoke={(grant) => setDialog({ kind: "revoke", person: open, grant })}
          onImpersonate={() => impersonate.mutate(open.id)}
          onToggleActive={() => {
            if (open.active && !window.confirm(`Deactivate ${open.name}? They will not be able to sign in. Their roles stay on record.`)) return;
            setActive.mutate(open);
          }}
        />
      ) : null}

      {/* Dialogs */}
      {dialog?.kind === "add" && ready ? (
        <AddOfficerModal
          workflowName={workflow.name}
          roles={roleList}
          permissions={perms.data!.data}
          places={places}
          onClose={() => setDialog(null)}
          onDone={async (cpf) => {
            setDialog(null);
            await refresh();
            const added = queryClient.getQueryData<{ data: Person[] }>(["admin-users", scope])?.data.find((p) => p.cpf === cpf);
            if (added) setOpenId(added.id);
          }}
        />
      ) : null}
      {dialog?.kind === "grant" && ready ? (
        <GrantModal person={dialog.person} roles={roleList} permissions={perms.data!.data} places={places} onClose={() => setDialog(null)} onDone={async () => { setDialog(null); await refresh(); }} />
      ) : null}
      {dialog?.kind === "edit" && ready ? (
        <EditAccessModal
          person={dialog.person}
          grant={dialog.grant}
          roles={roleList}
          permissions={perms.data!.data}
          places={places}
          onClose={() => setDialog(null)}
          onDone={async () => {
            setDialog(null);
            await refresh();
          }}
        />
      ) : null}
      {dialog?.kind === "revoke" ? (
        <RevokeModal person={dialog.person} grant={dialog.grant} onClose={() => setDialog(null)} onDone={async () => { setDialog(null); await refresh(); }} />
      ) : null}
    </div>
  );
}

function placeSummary(person: Person) {
  const units = [...new Set(person.assignments.map((a) => a.unitName || (a.scope === "global" ? "Whole workflow" : null)).filter(Boolean))];
  if (!units.length) return person.place || "—";
  return units.length > 1 ? `${units[0]} +${units.length - 1}` : units[0];
}

function PersonStatus({ person }: { person: Person }) {
  if (!person.active) return <Pill tone="gray">Deactivated</Pill>;
  if (!person.assignments.length) return <Pill tone="yellow">No role</Pill>;
  const ending = person.assignments.filter((a) => a.status === "EXPIRING" && a.till).sort((a, b) => (a.till! < b.till! ? -1 : 1))[0];
  if (ending) return <Pill tone="yellow">Ends {fmtDate(ending.till)}</Pill>;
  if (person.assignments.every((a) => a.status === "SCHEDULED")) return <Pill tone="blue">Starts {fmtDate(person.assignments[0].from)}</Pill>;
  return (
    <Pill tone="green" dot>
      Active
    </Pill>
  );
}

function Stat({ icon, label, value, sub, tone, onClick, on }: { icon: ReactNode; label: string; value: number; sub?: string; tone?: "warn"; onClick: () => void; on?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "rounded-[14px] border bg-white px-4 py-3 text-left shadow-wc transition hover:bg-wc-yellow-soft/50",
        on ? "border-wc-gold ring-2 ring-wc-yellow" : "border-wc-line",
      )}
    >
      <span className={cx("flex items-center gap-1.5 text-[12px] font-semibold", tone === "warn" ? "text-[#7a5600]" : "text-wc-ink3")}>
        {icon}
        {label}
      </span>
      <span className="mt-1 block text-[26px] leading-none font-bold text-wc-ink">{value}</span>
      {sub ? <span className="mt-1 block text-[11.5px] text-wc-ink3">{sub}</span> : null}
    </button>
  );
}

function PersonDrawer({
  person,
  roles,
  self,
  busy,
  canImpersonate,
  readOnly,
  onClose,
  onGrant,
  onEdit,
  onRevoke,
  onImpersonate,
  onToggleActive,
}: {
  person: Person;
  roles: Role[];
  self: boolean;
  busy: boolean;
  canImpersonate: boolean;
  readOnly: boolean;
  onClose: () => void;
  onGrant: () => void;
  onEdit: (grant: Grant) => void;
  onRevoke: (grant: Grant) => void;
  onImpersonate: () => void;
  onToggleActive: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={person.name}>
      <button type="button" className="absolute inset-0 bg-[#3a2a05]/25" onClick={onClose} aria-label="Close" />
      <aside className="relative flex h-full w-full max-w-[520px] flex-col bg-wc-panel shadow-2xl">
        <header className="border-b border-wc-line-soft px-6 pt-5 pb-4">
          <button type="button" onClick={onClose} className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg hover:bg-wc-yellow-soft" aria-label="Close">
            <X className="size-5" />
          </button>
          <div className="flex items-center gap-4 pr-8">
            <Avatar name={person.name} size="lg" />
            <div className="min-w-0">
              <h2 className="truncate text-[18px] font-bold text-wc-ink">{person.name}</h2>
              <p className="text-[12.5px] text-wc-ink3">
                CPF {person.cpf} · in the portal since {fmtDate(person.createdAt)}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {person.active ? <Pill tone="green" dot>Account active</Pill> : <Pill tone="gray">Deactivated</Pill>}
                <Pill tone="tan">{person.lastLoginAt ? `Last sign-in ${fmtWhen(person.lastLoginAt)}` : "Never signed in"}</Pill>
              </div>
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <h3 className="mb-3 text-[12px] font-semibold tracking-wide text-wc-ink3 uppercase">Profile</h3>
          <ProfileFacts person={person} />

          <div className="mt-6 mb-3 flex items-center justify-between">
            <h3 className="text-[12px] font-semibold tracking-wide text-wc-ink3 uppercase">Access · {person.assignments.length}</h3>
            {!readOnly && person.active ? (
              <Btn className="h-8 px-3" onClick={onGrant}>
                <Plus className="size-4 text-wc-gold" /> Add role
              </Btn>
            ) : null}
          </div>
          {person.assignments.length ? (
            <ul className="flex flex-col gap-3">
              {person.assignments.map((grant) => (
                <GrantCard key={grant.id} grant={grant} roles={roles} readOnly={readOnly} onEdit={() => onEdit(grant)} onRevoke={() => onRevoke(grant)} />
              ))}
            </ul>
          ) : (
            <Empty>No role yet. Until a role is granted this person sees nothing after signing in.</Empty>
          )}
        </div>

        {canImpersonate || !readOnly ? (
          <footer className="flex flex-wrap gap-2 border-t border-wc-line-soft px-6 py-4">
            {canImpersonate ? (
              <Btn onClick={onImpersonate} disabled={busy || self || !person.active || !person.assignments.length} title={self ? "This is you" : undefined}>
                <LogIn className="size-4 text-wc-gold" /> Open the portal as this person
              </Btn>
            ) : null}
            {readOnly ? null : (
              <Btn variant={person.active ? "danger" : "outline"} onClick={onToggleActive} disabled={busy || self}>
                <Power className="size-4" /> {person.active ? "Deactivate account" : "Reactivate account"}
              </Btn>
            )}
          </footer>
        ) : null}
      </aside>
    </div>
  );
}

function GrantCard({ grant, roles, readOnly, onEdit, onRevoke }: { grant: Grant; roles: Role[]; readOnly: boolean; onEdit: () => void; onRevoke: () => void }) {
  const level = grantLevel(grant, roles);
  return (
    <li className="rounded-[14px] border border-wc-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Pill tone={roleTone(grant.roleCode)}>{grant.roleName}</Pill>
            <Pill tone="tan">{level}</Pill>
            {grant.delegated ? <Pill tone="blue">Lent</Pill> : null}
            {grant.status === "SCHEDULED" ? <Pill tone="blue">Starts {fmtDate(grant.from)}</Pill> : null}
            {grant.status === "EXPIRING" ? <Pill tone="yellow">Ends {fmtDate(grant.till)}</Pill> : null}
          </div>
          <p className="mt-2 text-[13px] font-semibold text-wc-ink">{grant.unitName || "Whole workflow"}</p>
          <p className="text-[12px] text-wc-ink3">
            {grant.scopeLabel || (grant.installationIds.length ? `${grant.installationIds.length} installation(s)` : grant.workCentreId ? "Whole work centre" : grant.departmentId ? "Whole department" : "")}
          </p>
        </div>
        {readOnly ? null : (
          <div className="shrink-0 text-right text-[12.5px] whitespace-nowrap">
            <button type="button" className="font-semibold text-wc-gold hover:underline" onClick={onEdit}>
              Edit
            </button>
            <span className="text-wc-ink3"> · </span>
            <button type="button" className="font-semibold text-wc-red-ink hover:underline" onClick={onRevoke}>
              Revoke
            </button>
          </div>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-wc-line-soft pt-3 text-[12px]">
        <dt className="text-wc-ink3">Valid</dt>
        <dd className="text-wc-ink">
          {fmtDate(grant.from)} → {grant.till ? fmtDate(grant.till) : "until revoked"}
        </dd>
        <dt className="text-wc-ink3">Granted</dt>
        <dd className="text-wc-ink">
          {fmtDate(grant.grantedAt)}
          {grant.grantedBy ? ` by ${grant.grantedBy}` : ""}
        </dd>
        {grant.added.length ? (
          <>
            <dt className="text-wc-ink3">Added</dt>
            <dd className="font-mono text-[11px] text-wc-blue-ink">{grant.added.join(", ")}</dd>
          </>
        ) : null}
        {grant.removed.length ? (
          <>
            <dt className="text-wc-ink3">Taken away</dt>
            <dd className="font-mono text-[11px] text-wc-red-ink">{grant.removed.join(", ")}</dd>
          </>
        ) : null}
      </dl>
    </li>
  );
}

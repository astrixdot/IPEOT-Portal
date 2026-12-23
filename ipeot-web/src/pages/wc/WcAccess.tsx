import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, ShieldCheck, X } from "lucide-react";
import { api, errorText } from "../../api";
import { useToast } from "../../lib/toast";
import { cx } from "../../lib/format";
import { Banner, Btn, Card, Empty, Field, Loading, PageHead, Pill, WC_API, fmtDate, fmtWhen, isoDay, useWcContext, wcInput, wcTextarea } from "./wcui";

type AccessUser = {
  user_id: number;
  cpf_no: string;
  full_name: string;
  email: string | null;
  designation: string | null;
  org_unit_name: string | null;
  last_login_at: string | null;
  assignment_id: number;
  role_code: string;
  role_name: string;
  valid_from: string;
  valid_to: string | null;
  scope_installation_ids: number[];
  scope_label: string | null;
  permission_codes: string[] | null;
  access_status: "ACTIVE" | "SCHEDULED" | "EXPIRES" | "EXPIRED" | "REVOKED";
};

type AccessRequest = {
  access_request_id: number;
  full_name: string;
  cpf_no: string;
  designation: string | null;
  org_unit_name: string | null;
  role_code: string;
  role_name: string;
  requested_at: string;
  justification: string | null;
};

type AccessData = {
  users: AccessUser[];
  requests: AccessRequest[];
  grantableRoles: { role_id: number; role_code: string; role_name: string }[];
  installations: { installation_id: number; installation_code: string; installation_name: string }[];
};

type Directory = { user_id: number; cpf_no: string; full_name: string; designation: string | null; org_unit_name: string | null; email: string | null; work_centre_name: string | null };

const ACCESS_TYPES = [
  { code: "L3_PROPOSER", label: "Unscheduled submitter — submits unscheduled projects to IPEOT", short: "Unscheduled submitter", tone: "peach" as const },
  { code: "WC_L2", label: "L-2 officer — submits unscheduled projects to IPEOT", short: "L-2 officer", tone: "peach" as const },
  { code: "WC_VIEWER", label: "Viewer — status & completed reports only", short: "Viewer", tone: "blue" as const },
];

const PERMS = [
  { code: "SUBMIT_UNSCHEDULED", label: "Submit unscheduled projects to IPEOT" },
  { code: "SUBMIT_AWP", label: "Submit AWP projects (coordinator only)", locked: true },
  { code: "REPLY_REVIEWS", label: "Reply to IPEOT reviews and follow-ups" },
  { code: "VIEW_REPORTS", label: "View and download completed reports" },
  { code: "GIVE_FEEDBACK", label: "Give feedback on reports" },
];

const WHOLE = "Whole work centre";

function defaultPerms(role: string) {
  return role === "WC_VIEWER" ? ["VIEW_REPORTS"] : ["SUBMIT_UNSCHEDULED", "REPLY_REVIEWS", "VIEW_REPORTS"];
}

function accessType(code: string) {
  return ACCESS_TYPES.find((a) => a.code === code) || { code, label: code, short: code === "WC_L2" ? "L-2 officer" : code, tone: "tan" as const };
}

export function WcAccess() {
  const toast = useToast();
  const qc = useQueryClient();
  const ctx = useWcContext();
  const q = useQuery({ queryKey: ["wc-access"], queryFn: () => api<AccessData>(`${WC_API}/access`) });

  const [cpf, setCpf] = useState("");
  const [person, setPerson] = useState<Directory | null>(null);
  const [lookupErr, setLookupErr] = useState("");
  const [role, setRole] = useState("L3_PROPOSER");
  const [scope, setScope] = useState(WHOLE);
  const [perms, setPerms] = useState<string[]>(defaultPerms("L3_PROPOSER"));
  const [validFrom, setValidFrom] = useState(isoDay(new Date()));
  const [validTo, setValidTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [editing, setEditing] = useState<AccessUser | null>(null);
  const [revoking, setRevoking] = useState<AccessUser | null>(null);

  const d = q.data;
  const installations = d?.installations || [];
  const scopeOptions = useMemo(() => [...installations.map((i) => `${i.installation_name} and connected installations`), WHOLE], [installations]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["wc-access"] });
    qc.invalidateQueries({ queryKey: ["wc-context"] });
  };

  async function fetchSap() {
    setLookupErr("");
    setPerson(null);
    if (!/^\d{4,}$/.test(cpf.trim())) {
      setLookupErr("Enter a valid CPF number");
      return;
    }
    try {
      setPerson(await api<Directory>(`${WC_API}/directory/${cpf.trim()}?for=access`));
    } catch (err) {
      setLookupErr(errorText(err));
    }
  }

  function chooseRole(next: string) {
    setRole(next);
    setPerms(defaultPerms(next));
  }

  async function grant() {
    if (!person) return;
    setBusy(true);
    try {
      const inst = installations.find((i) => scope.startsWith(i.installation_name));
      await api(`${WC_API}/access/grant`, {
        method: "POST",
        body: JSON.stringify({
          cpfNo: person.cpf_no,
          roleCode: role,
          scopeLabel: scope,
          installationIds: inst ? [inst.installation_id] : [],
          permissions: perms,
          validFrom,
          validTo: validTo || null,
        }),
      });
      toast.push(`Access granted to ${person.full_name}`, "The officer has been notified", "success");
      setCpf("");
      setPerson(null);
      setValidTo("");
      refresh();
    } catch (err) {
      toast.push("Could not grant access", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  async function decide(r: AccessRequest, decision: "APPROVED" | "REJECTED") {
    const remarks = decision === "REJECTED" ? window.prompt("Reason for rejecting (shared with the officer)", "") : null;
    if (decision === "REJECTED" && remarks === null) return;
    try {
      await api(`${WC_API}/access/requests/${r.access_request_id}/decide`, { method: "POST", body: JSON.stringify({ decision, remarks }) });
      toast.push(decision === "APPROVED" ? `Access approved for ${r.full_name}` : "Request rejected", undefined, "success");
      refresh();
    } catch (err) {
      toast.push("Could not record the decision", errorText(err), "critical");
    }
  }

  async function revoke(u: AccessUser, reason: string) {
    await api(`${WC_API}/access/${u.assignment_id}/revoke`, { method: "POST", body: JSON.stringify({ reason }) });
    toast.push(`Access revoked for ${u.full_name}`, undefined, "success");
    setRevoking(null);
    refresh();
  }

  const users = (d?.users || []).filter((u) => {
    if (roleFilter && u.role_code !== roleFilter) return false;
    const s = search.trim().toLowerCase();
    return !s || [u.full_name, u.cpf_no, u.designation, u.org_unit_name].some((v) => (v || "").toLowerCase().includes(s));
  });

  return (
    <>
      <PageHead
        crumbs={[{ label: "Dashboard", to: "/wc" }, { label: "User Access" }]}
        title={`Portal Access for ${ctx.data?.workCentre?.work_centre_name || "Work Centre"} Personnel`}
        sub={
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-wc-gold" /> Login uses the officer CPF. The account must already exist.
          </span>
        }
      />
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
            <Card title="Authorise officer for unscheduled submission">
              <p className="-mt-1 mb-4 text-[12.5px] leading-relaxed text-wc-ink2">
                Authorised officers can submit unscheduled projects of this asset directly to IPEOT. AWP (scheduled) submission stays with the coordinator. You are notified of every submission and it appears on your dashboard.
              </p>
              <div className="flex flex-col gap-4">
                <Field label="CPF number" req>
                  <div className="flex gap-2">
                    <input
                      className={wcInput}
                      inputMode="numeric"
                      value={cpf}
                      onChange={(e) => {
                        setCpf(e.target.value.replace(/\D/g, ""));
                        setPerson(null);
                      }}
                      onKeyDown={(e) => e.key === "Enter" && fetchSap()}
                      placeholder="e.g. 100015"
                    />
                    <Btn onClick={fetchSap} className="shrink-0">
                      <Search className="size-4 text-wc-gold" /> Look up CPF
                    </Btn>
                  </div>
                </Field>
                {lookupErr ? <Banner tone="red">{lookupErr}</Banner> : null}
                {person ? (
                  <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 rounded-[12px] border border-[#cfe5c2] bg-wc-green/40 px-4 py-3 text-[13px]">
                    <dt className="text-wc-ink3">Name</dt>
                    <dd className="font-semibold text-wc-ink">{person.full_name}</dd>
                    <dt className="text-wc-ink3">Designation</dt>
                    <dd className="text-wc-ink">{person.designation || "—"}</dd>
                    <dt className="text-wc-ink3">Section</dt>
                    <dd className="text-wc-ink">{[person.org_unit_name, person.work_centre_name].filter(Boolean).join(", ") || "—"}</dd>
                    <dt className="text-wc-ink3">Email</dt>
                    <dd className="text-wc-ink">{person.email || "—"}</dd>
                  </dl>
                ) : null}
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Access type" req>
                    <select className={wcInput} value={role} onChange={(e) => chooseRole(e.target.value)}>
                      {ACCESS_TYPES.filter((a) => d.grantableRoles.some((r) => r.role_code === a.code)).map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Installation / section scope">
                    <select className={wcInput} value={scope} onChange={(e) => setScope(e.target.value)}>
                      {scopeOptions.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <PermissionBoxes role={role} value={perms} onChange={setPerms} />
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Valid from">
                    <input type="date" className={wcInput} value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
                  </Field>
                  <Field label="Valid till" hint={validTo ? undefined : "Until revoked"}>
                    <input type="date" className={wcInput} value={validTo} min={validFrom} onChange={(e) => setValidTo(e.target.value)} />
                  </Field>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-wc-line-soft pt-4">
                  <span className="text-[12px] text-wc-ink3">Every grant, change and revocation is logged in the audit trail.</span>
                  <Btn variant="primary" onClick={grant} disabled={!person || busy}>
                    Grant access & notify officer
                  </Btn>
                </div>
              </div>
            </Card>

            <Card title="Access requests from asset officers" right={d.requests.length ? <Pill tone="gold">{d.requests.length} pending</Pill> : <Pill tone="gray">none pending</Pill>}>
              {d.requests.length ? (
                <ul className="flex flex-col gap-3">
                  {d.requests.map((r) => (
                    <li key={r.access_request_id} className="rounded-[14px] border border-wc-line bg-wc-panel p-4">
                      <p className="text-[13.5px] font-semibold text-wc-ink">
                        {r.full_name} · {r.designation} · CPF {r.cpf_no}
                        {r.org_unit_name ? ` · ${r.org_unit_name}` : ""}
                      </p>
                      <p className="mt-1 text-[12.5px] text-wc-ink2">
                        Requested {r.role_code === "WC_VIEWER" ? "Viewer" : "unscheduled submission"} access · {fmtDate(r.requested_at)}
                        {r.justification ? ` · “${r.justification}”` : ""}
                      </p>
                      <div className="mt-3 flex justify-end gap-2">
                        <Btn variant="danger" className="h-9" onClick={() => decide(r, "REJECTED")}>
                          Reject
                        </Btn>
                        <Btn variant="primary" className="h-9" onClick={() => decide(r, "APPROVED")}>
                          Approve
                        </Btn>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No pending requests.</Empty>
              )}
            </Card>
          </div>

          <Card
            title={`Users of this work centre · ${d.users.filter((u) => u.access_status !== "REVOKED").length}`}
            right={
              <>
                <label className="flex h-9 items-center gap-2 rounded-[10px] border border-wc-line bg-white px-3">
                  <Search className="size-4 text-wc-ink3" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or CPF" className="w-[180px] bg-transparent text-[13px] text-wc-ink outline-none" />
                </label>
                <select className={cx(wcInput, "h-9! w-[180px]!")} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                  <option value="">All roles</option>
                  {d.grantableRoles.map((r) => (
                    <option key={r.role_code} value={r.role_code}>
                      {accessType(r.role_code).short}
                    </option>
                  ))}
                </select>
              </>
            }
            bodyClass="p-0"
          >
            <div className="md-sheet overflow-x-auto">
              <table>
                <thead>
                  <tr className="border-b border-wc-line-soft bg-wc-panel text-[11.5px] tracking-wide text-wc-ink3 uppercase">
                    <th className="px-5 py-2.5 font-semibold">Name · CPF</th>
                    <th className="px-3 py-2.5 font-semibold">Designation / section</th>
                    <th className="px-3 py-2.5 font-semibold">Access</th>
                    <th className="px-3 py-2.5 font-semibold">Scope</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Last login</th>
                    <th className="px-5 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const t = accessType(u.role_code);
                    const revoked = u.access_status === "REVOKED";
                    return (
                      <tr key={u.assignment_id} className={cx("border-b border-wc-line-soft last:border-0", revoked && "opacity-60")}>
                        <td className="px-5 py-3">
                          <p className="font-semibold text-wc-ink">{u.full_name}</p>
                          <p className="text-[12px] text-wc-ink3">CPF {u.cpf_no}</p>
                        </td>
                        <td className="px-3 py-3 text-wc-ink2">
                          {u.designation}
                          <span className="block text-[12px] text-wc-ink3">{u.org_unit_name}</span>
                        </td>
                        <td className="px-3 py-3">
                          <Pill tone={t.tone}>{t.short}</Pill>
                        </td>
                        <td className="px-3 py-3 text-wc-ink2">{u.scope_label || WHOLE}</td>
                        <td className="px-3 py-3">
                          {u.access_status === "ACTIVE" ? (
                            <Pill tone="green" dot>
                              Active
                            </Pill>
                          ) : u.access_status === "SCHEDULED" ? (
                            <Pill tone="yellow">Starts {fmtDate(u.valid_from)}</Pill>
                          ) : u.access_status === "EXPIRES" ? (
                            <Pill tone="yellow">Expires {fmtDate(u.valid_to)}</Pill>
                          ) : u.access_status === "EXPIRED" ? (
                            <Pill tone="gray">Expired {fmtDate(u.valid_to)}</Pill>
                          ) : (
                            <Pill tone="red">Revoked</Pill>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-wc-ink2">{u.last_login_at ? fmtWhen(u.last_login_at) : "Never"}</td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {!revoked ? (
                            <>
                              <button type="button" className="font-semibold text-wc-gold hover:underline" onClick={() => setEditing(u)}>
                                Edit
                              </button>
                              <span className="text-wc-ink3"> · </span>
                              <button type="button" className="font-semibold text-wc-red-ink hover:underline" onClick={() => setRevoking(u)}>
                                Revoke
                              </button>
                            </>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!users.length ? (
                <div className="p-5">
                  <Empty>No users match.</Empty>
                </div>
              ) : null}
            </div>
          </Card>
        </>
      )}
      {editing ? <EditAccess user={editing} scopeOptions={scopeOptions} onClose={() => setEditing(null)} onSaved={refresh} /> : null}
      {revoking ? <RevokeAccess user={revoking} onClose={() => setRevoking(null)} onRevoke={(reason) => revoke(revoking, reason)} /> : null}
    </>
  );
}

function PermissionBoxes({ role, value, onChange }: { role: string; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div>
      <p className="mb-2 text-[12.5px] font-semibold text-wc-ink2">Permissions</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {PERMS.map((p) => {
          const disabled = p.locked || (p.code === "SUBMIT_UNSCHEDULED" && role === "WC_VIEWER");
          const checked = !p.locked && value.includes(p.code);
          return (
            <label key={p.code} className={cx("flex items-center gap-2.5 rounded-[10px] border border-wc-line bg-white px-3 py-2 text-[13px]", disabled ? "text-wc-ink3" : "text-wc-ink")}>
              <input
                type="checkbox"
                className="size-4 accent-[#a8661a]"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked ? [...value, p.code] : value.filter((x) => x !== p.code))}
              />
              {p.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function RevokeAccess({ user, onClose, onRevoke }: { user: AccessUser; onClose: () => void; onRevoke: (reason: string) => Promise<void> }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const access = accessType(user.role_code);

  async function save() {
    const text = reason.trim();
    if (!text) return;
    setBusy(true);
    try {
      await onRevoke(text);
    } catch (err) {
      toast.push("Could not revoke", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="revoke-access-title">
      <button type="button" className="absolute inset-0 bg-[#3a2a05]/40" onClick={onClose} aria-label="Close" />
      <div className="pop relative w-full max-w-[520px] rounded-[18px] bg-wc-panel p-6 shadow-2xl">
        <button type="button" onClick={onClose} className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg hover:bg-wc-yellow-soft" aria-label="Close">
          <X className="size-5" />
        </button>
        <h2 id="revoke-access-title" className="pr-8 text-[17px] font-bold text-wc-ink">
          Revoke access · {user.full_name}
        </h2>
        <p className="mt-1 text-[12.5px] text-wc-ink3">
          CPF {user.cpf_no} · {access.short}
          {user.designation ? ` · ${user.designation}` : ""}
        </p>
        <p className="mt-3 text-[13px] leading-relaxed text-wc-ink2">
          This removes {access.short.toLowerCase()} rights for this work centre. The officer is notified, and the reason is kept in the audit trail.
        </p>
        <div className="mt-4">
          <Field label="Reason" req>
            <textarea
              className={wcTextarea}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              placeholder="Why this access is being withdrawn"
              autoFocus
            />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2 border-t border-wc-line-soft pt-4">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="danger" onClick={save} disabled={busy || !reason.trim()}>
            {busy ? "Revoking…" : "Revoke access"}
          </Btn>
        </div>
      </div>
    </div>
  );
}

function EditAccess({ user, scopeOptions, onClose, onSaved }: { user: AccessUser; scopeOptions: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [role, setRole] = useState(user.role_code);
  const [scope, setScope] = useState(user.scope_label || WHOLE);
  const [perms, setPerms] = useState<string[]>(user.permission_codes || defaultPerms(user.role_code));
  const [validTo, setValidTo] = useState(user.valid_to ? isoDay(user.valid_to) : "");
  const [busy, setBusy] = useState(false);
  const options = scopeOptions.includes(scope) ? scopeOptions : [scope, ...scopeOptions];

  async function save() {
    setBusy(true);
    try {
      await api(`${WC_API}/access/${user.assignment_id}`, { method: "PUT", body: JSON.stringify({ roleCode: role, scopeLabel: scope, permissions: perms, validTo: validTo || null }) });
      toast.push("Access updated", undefined, "success");
      onSaved();
      onClose();
    } catch (err) {
      toast.push("Could not update", errorText(err), "critical");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button type="button" className="absolute inset-0 bg-[#3a2a05]/40" onClick={onClose} aria-label="Close" />
      <div className="pop relative w-full max-w-[640px] rounded-[18px] bg-wc-panel p-6 shadow-2xl">
        <button type="button" onClick={onClose} className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg hover:bg-wc-yellow-soft" aria-label="Close">
          <X className="size-5" />
        </button>
        <h2 className="text-[17px] font-bold text-wc-ink">Edit access · {user.full_name}</h2>
        <p className="text-[12.5px] text-wc-ink3">
          CPF {user.cpf_no} · {user.designation} · granted {fmtDate(user.valid_from)}
        </p>
        <div className="mt-4 flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Access type">
              <select
                className={wcInput}
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  if (e.target.value === "WC_VIEWER") setPerms((p) => p.filter((x) => x !== "SUBMIT_UNSCHEDULED"));
                }}
              >
                {ACCESS_TYPES.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.short}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Installation / section scope">
              <select className={wcInput} value={scope} onChange={(e) => setScope(e.target.value)}>
                {options.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
          <PermissionBoxes role={role} value={perms} onChange={setPerms} />
          <Field label="Valid till" hint={validTo ? undefined : "Until revoked"}>
            <input type="date" className={cx(wcInput, "max-w-[220px]")} value={validTo} onChange={(e) => setValidTo(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 border-t border-wc-line-soft pt-4">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn variant="primary" onClick={save} disabled={busy}>
              Save changes
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

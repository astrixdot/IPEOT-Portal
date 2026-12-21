import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, errorText, uploadFile } from "../../api";
import { Drawer, OfficerPicker, Tag, YesNo, fmtDate, today } from "./parts";
import type { Officer, RegisterKey, Role, SaveResult } from "./types";
import type { Department, PortalUser, WorkCentre } from "../../types";

export type Value = string | number | boolean | string[] | null;
export type FieldSpec = {
  key: string; label: string; kind?: "text" | "area" | "select" | "bool" | "number" | "date" | "officer" | "many" | "file" | "hours";
  options?: Array<[string, string]>; required?: boolean; fixed?: boolean; hint?: ReactNode; start?: { name: string; cpf: string } | null; list?: string[]; current?: string | null;
};
export type Entry = { register: RegisterKey; title: string; id?: number; values: Record<string, Value>; fields: FieldSpec[]; note?: ReactNode; withdraw?: { active: boolean }; remove?: boolean };

type Done = (result: SaveResult["change"]) => void;

/** One form for every register: it posts a new row, or only what changed on an existing one. */
export function EntryForm({ entry, approver, onDone, onClose }: { entry: Entry; approver: string | null; onDone: Done; onClose: () => void }) {
  const [values, setValues] = useState(entry.values);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState("");
  const path = `/api/crud/v1/admin/registers/${entry.register}`;
  const save = useMutation({
    mutationFn: (body: Record<string, Value>) => (entry.id ? api<SaveResult>(`${path}/${entry.id}`, { method: "PATCH", body: JSON.stringify(body) }) : api<SaveResult>(path, { method: "POST", body: JSON.stringify(body) })),
    onSuccess: ({ change }) => onDone(change),
    onError: (err) => setProblem(errorText(err)),
  });
  const remove = useMutation({
    mutationFn: () => api(`${path}/${entry.id}`, { method: "DELETE" }),
    onSuccess: () => onDone({ status: "SAVED", id: entry.id ?? null, approver: null }),
    onError: (err) => setProblem(errorText(err)),
  });
  const set = (key: string, value: Value) => setValues((state) => ({ ...state, [key]: value }));

  function submit() {
    setProblem("");
    const gap = entry.fields.find((field) => field.required && (values[field.key] == null || values[field.key] === ""));
    if (gap) return setProblem(`${gap.label} is required.`);
    if (!entry.id) return save.mutate(values);
    const changed = Object.fromEntries(entry.fields.filter((field) => !field.fixed && JSON.stringify(values[field.key] ?? null) !== JSON.stringify(entry.values[field.key] ?? null)).map((field) => [field.key, values[field.key] ?? null]));
    if (!Object.keys(changed).length) return setProblem("Nothing has been changed.");
    return save.mutate(changed);
  }

  async function pickFile(key: string, file?: File) {
    if (!file) return;
    setUploading(true);
    setProblem("");
    try {
      const stored = await uploadFile("/api/crud/v1/wc/files", file);
      set(key, stored.documentId);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setUploading(false);
    }
  }

  function control(field: FieldSpec) {
    const value = values[field.key];
    const text = value == null ? "" : String(value);
    const common = { id: `md-${field.key}`, required: field.required, disabled: Boolean(field.fixed && entry.id) };
    switch (field.kind) {
      case "area":
        return <textarea {...common} rows={4} value={text} onChange={(event) => set(field.key, event.target.value)} />;
      case "select":
        return <select {...common} value={text} onChange={(event) => set(field.key, event.target.value || null)}><option value="">{field.required ? "Choose" : "None"}</option>{field.options?.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>;
      case "bool":
        return <select {...common} value={value === true ? "yes" : value === false ? "no" : ""} onChange={(event) => set(field.key, event.target.value === "yes")}>{value == null ? <option value="">Choose</option> : null}<option value="yes">Yes</option><option value="no">No</option></select>;
      case "number":
        return <input {...common} type="number" min={0} value={text} onChange={(event) => set(field.key, event.target.value === "" ? null : Number(event.target.value))} />;
      case "date":
        return <input {...common} type="date" value={text} onChange={(event) => set(field.key, event.target.value || null)} />;
      case "hours":
        return <Duration id={common.id} label={field.label} value={typeof value === "number" ? value : null} onChange={(hours) => set(field.key, hours)} />;
      case "file":
        return <input id={common.id} type="file" disabled={uploading} onChange={(event) => void pickFile(field.key, event.target.files?.[0])} />;
      default:
        return <input {...common} value={text} list={field.list ? `md-${field.key}-list` : undefined} onChange={(event) => set(field.key, event.target.value)} />;
    }
  }

  const busy = save.isPending || remove.isPending || uploading;
  return (
    <Drawer title={entry.title} onClose={onClose}>
      <form className="md-form" noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
        {entry.note ? <p className="md-hint">{entry.note}</p> : null}
        {entry.fields.map((field) => {
          if (field.kind === "officer") {
            return <OfficerPicker key={field.key} label={field.label} required={field.required} start={field.start} value={(values[field.key] as string) || null} onChange={(cpf) => set(field.key, cpf)} />;
          }
          if (field.kind === "many") {
            const chosen = (values[field.key] as string[]) || [];
            return (
              <fieldset key={field.key} className="md-many">
                <legend>{field.label}</legend>
                {field.options?.map(([id, label]) => <label key={id}><input type="checkbox" checked={chosen.includes(id)} onChange={(event) => set(field.key, (event.target.checked ? [...chosen, id] : chosen.filter((item) => item !== id)).sort())} />{label}</label>)}
              </fieldset>
            );
          }
          return (
            <div key={field.key} className="md-field">
              <label htmlFor={`md-${field.key}`}>{field.label}{field.required && !(field.fixed && entry.id) ? <em> *</em> : null}</label>
              {control(field)}
              {field.list ? <datalist id={`md-${field.key}-list`}>{field.list.map((item) => <option key={item} value={item} />)}</datalist> : null}
              {field.hint ? <small>{field.hint}</small> : null}
            </div>
          );
        })}
        {problem ? <p className="md-problem" role="alert">{problem}</p> : null}
        <div className="md-actions">
          {approver ? <small>{approver} approves this before it takes effect.</small> : null}
          <button className="md-btn primary" type="submit" disabled={busy}>{uploading ? "Uploading…" : save.isPending ? "Sending…" : approver ? "Send for approval" : "Save"}</button>
          {entry.id && entry.withdraw ? (
            <button type="button" className={`md-btn ${entry.withdraw.active ? "danger" : ""}`} disabled={busy} onClick={() => { setProblem(""); save.mutate({ active: !entry.withdraw!.active }); }}>{entry.withdraw.active ? "Withdraw" : "Restore"}</button>
          ) : null}
          {entry.id && entry.remove ? <button type="button" className="md-btn danger" disabled={busy} onClick={() => remove.mutate()}>Delete</button> : null}
        </div>
      </form>
    </Drawer>
  );
}

/** Stored in hours; a whole number of days is shown as working days. */
function Duration({ id, label, value, onChange }: { id: string; label: string; value: number | null; onChange: (hours: number | null) => void }) {
  const [unit, setUnit] = useState<1 | 24>(value != null && value % 24 ? 1 : 24);
  const [amount, setAmount] = useState(value == null ? "" : String(value / unit));
  const push = (nextAmount: string, nextUnit: 1 | 24) => onChange(nextAmount === "" ? null : Number(nextAmount) * nextUnit);
  return (
    <span className="md-duration">
      <input id={id} type="number" min={1} step={1} value={amount} onChange={(event) => { setAmount(event.target.value); push(event.target.value, unit); }} />
      <select aria-label={`${label}, unit`} value={unit} onChange={(event) => { const next = Number(event.target.value) as 1 | 24; setUnit(next); push(amount, next); }}><option value={24}>Working days</option><option value={1}>Hours</option></select>
    </span>
  );
}

export function durationText(hours: number | null) {
  if (hours == null) return null;
  if (hours % 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = hours / 24;
  return `${days} working day${days === 1 ? "" : "s"}`;
}

export function GrantRole({ roles, departments, centres, start, onDone, onClose }: {
  roles: Role[]; departments: Department[]; centres: WorkCentre[]; start?: { officer?: PortalUser; roleCode?: string; centreId?: number }; onDone: Done; onClose: () => void;
}) {
  const [officer, setOfficer] = useState<{ id: number; cpf: string } | null>(start?.officer ? { id: start.officer.id, cpf: start.officer.cpf } : null);
  const [roleCode, setRoleCode] = useState(start?.roleCode || "");
  const [unitId, setUnitId] = useState(start?.centreId ? String(start.centreId) : "");
  const [validTo, setValidTo] = useState("");
  const [problem, setProblem] = useState("");
  const role = roles.find((item) => item.code === roleCode);
  const scope = role?.scope === "DEPARTMENT" ? "department" : role?.scope === "WORK_CENTRE" ? "work_centre" : "global";
  const save = useMutation({
    mutationFn: () =>
      api(`/api/crud/v1/admin/users/${officer!.id}/assignments`, {
        method: "POST",
        body: JSON.stringify({ roleCode, scope, departmentId: scope === "department" ? Number(unitId) : null, workCentreId: scope === "work_centre" ? Number(unitId) : null, validTo: validTo || null }),
      }),
    onSuccess: () => onDone({ status: "SAVED", id: null, approver: null }),
    onError: (err) => setProblem(errorText(err)),
  });
  function submit() {
    setProblem("");
    if (!officer) return setProblem("Fetch the officer by CPF first.");
    if (!roleCode) return setProblem("Choose a role.");
    if (scope !== "global" && !unitId) return setProblem(scope === "department" ? "Choose the department." : "Choose the work centre.");
    return save.mutate();
  }
  return (
    <Drawer title="Grant a role" onClose={onClose}>
      <form className="md-form" noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <OfficerPicker label="Officer" required value={officer?.cpf || null} start={start?.officer ? { name: start.officer.name, cpf: start.officer.cpf } : null} onChange={(_cpf, found) => setOfficer(found)} />
        <div className="md-field">
          <label htmlFor="md-role">Role<em> *</em></label>
          <select id="md-role" value={roleCode} onChange={(event) => { setRoleCode(event.target.value); setUnitId(""); }}><option value="">Choose</option>{roles.filter((item) => item.grantable).map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select>
        </div>
        {scope === "department" ? (
          <div className="md-field"><label htmlFor="md-unit">Department<em> *</em></label><select id="md-unit" value={unitId} onChange={(event) => setUnitId(event.target.value)}><option value="">Choose</option>{departments.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></div>
        ) : null}
        {scope === "work_centre" ? (
          <div className="md-field"><label htmlFor="md-unit">Work centre<em> *</em></label><select id="md-unit" value={unitId} onChange={(event) => setUnitId(event.target.value)}><option value="">Choose</option>{centres.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}</select></div>
        ) : null}
        <div className="md-field"><label htmlFor="md-till">Valid till</label><input id="md-till" type="date" min={today()} value={validTo} onChange={(event) => setValidTo(event.target.value)} /><small>Leave empty to keep the role until it is removed.</small></div>
        {problem ? <p className="md-problem" role="alert">{problem}</p> : null}
        <div className="md-actions"><button className="md-btn primary" type="submit" disabled={save.isPending}>Grant role</button></div>
      </form>
    </Drawer>
  );
}

export function UserDrawer({ user, roles, canEdit, onGrant, onDone, onClose }: { user: PortalUser; roles: Role[]; canEdit: boolean; onGrant: () => void; onDone: Done; onClose: () => void }) {
  const [problem, setProblem] = useState("");
  const [confirm, setConfirm] = useState<number | null>(null);
  const revoke = useMutation({
    mutationFn: (id: number) => api(`/api/crud/v1/admin/users/${user.id}/assignments/${id}`, { method: "DELETE" }),
    onSuccess: () => onDone({ status: "SAVED", id: null, approver: null }),
    onError: (err) => setProblem(errorText(err)),
  });
  return (
    <Drawer title={user.name} onClose={onClose}>
      <div className="md-form">
        <dl className="md-facts"><div><dt>CPF</dt><dd>{user.cpf}</dd></div><div><dt>Designation</dt><dd>{user.designation || "—"}</dd></div><div><dt>Place</dt><dd>{user.place || "—"}</dd></div></dl>
        {user.assignments.length ? (
          <ul className="md-list">
            {user.assignments.map((item) => {
              const locked = roles.find((role) => role.code === item.roleCode)?.grantable === false;
              return (
                <li key={item.id}>
                  <div><b>{item.roleName}</b><small>{[item.unit, item.delegated ? "Delegated" : null, item.till ? `till ${fmtDate(item.till)}` : null].filter(Boolean).join(" · ") || "Whole institute"}</small></div>
                  {canEdit && !locked ? (
                    confirm === item.id
                      ? <span className="md-bar"><button type="button" className="md-btn sm danger" disabled={revoke.isPending} onClick={() => revoke.mutate(item.id)}>Remove role</button><button type="button" className="md-btn sm" onClick={() => setConfirm(null)}>Keep</button></span>
                      : <button type="button" className="md-text" onClick={() => setConfirm(item.id)}>Remove</button>
                  ) : locked ? <Tag>Set by administrator</Tag> : null}
                </li>
              );
            })}
          </ul>
        ) : <p className="md-hint">This officer has no role and sees nothing in the portal yet.</p>}
        {problem ? <p className="md-problem" role="alert">{problem}</p> : null}
        {canEdit ? <div className="md-actions"><button type="button" className="md-btn primary" onClick={onGrant}>Grant a role</button></div> : null}
      </div>
    </Drawer>
  );
}

export function GrantDelegation({ onDone, onClose }: { onDone: Done; onClose: () => void }) {
  const [from, setFrom] = useState<Officer | null>(null);
  const [assignmentId, setAssignmentId] = useState("");
  const [to, setTo] = useState<Officer | null>(null);
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const grant = useMutation({
    mutationFn: () => api("/api/crud/v1/admin/delegations", { method: "POST", body: JSON.stringify({ fromAssignmentId: Number(assignmentId), toUserId: to!.id, until, reason }) }),
    onSuccess: () => onDone({ status: "SAVED", id: null, approver: null }),
    onError: (err) => setProblem(errorText(err)),
  });
  function submit() {
    setProblem("");
    if (!from) return setProblem("Fetch the officer who is away.");
    if (!assignmentId) return setProblem(from.assignments.length ? "Choose the role to hand over." : `${from.name} holds no role to hand over.`);
    if (!to) return setProblem("Fetch the officer who will cover.");
    if (to.id === from.id) return setProblem("Choose a different officer to cover.");
    if (!until) return setProblem("Choose the date the delegation ends.");
    if (until < today()) return setProblem("The end date has already passed.");
    if (!reason.trim()) return setProblem("Give the reason.");
    return grant.mutate();
  }
  return (
    <Drawer title="Add delegation" onClose={onClose}>
      <form className="md-form" noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <OfficerPicker label="From" required value={from?.cpf || null} onChange={(_cpf, officer) => { setFrom(officer); setAssignmentId(officer?.assignments.length === 1 ? String(officer.assignments[0].id) : ""); }} />
        {from ? (
          from.assignments.length ? (
            <div className="md-field"><label htmlFor="md-role">Role<em> *</em></label><select id="md-role" value={assignmentId} onChange={(event) => setAssignmentId(event.target.value)}><option value="">Choose</option>{from.assignments.map((item) => <option key={item.id} value={item.id}>{item.roleName}{item.unit ? ` · ${item.unit}` : ""}</option>)}</select></div>
          ) : <p className="md-problem">{from.name} holds no role to hand over.</p>
        ) : null}
        <OfficerPicker label="Covered by" required value={to?.cpf || null} onChange={(_cpf, officer) => setTo(officer)} />
        <div className="md-field"><label htmlFor="md-until">Until<em> *</em></label><input id="md-until" type="date" min={today()} value={until} onChange={(event) => setUntil(event.target.value)} /><small>Starts today and ends by itself after this date.</small></div>
        <div className="md-field"><label htmlFor="md-reason">Reason<em> *</em></label><textarea id="md-reason" rows={4} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
        {problem ? <p className="md-problem" role="alert">{problem}</p> : null}
        <div className="md-actions"><button className="md-btn primary" type="submit" disabled={grant.isPending}>Add delegation</button></div>
      </form>
    </Drawer>
  );
}

export { YesNo };

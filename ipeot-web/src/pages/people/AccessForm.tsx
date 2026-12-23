import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Lock, Plus } from "lucide-react";
import { cx } from "../../lib/format";
import { Field, wcInput } from "../wc/wcui";
import {
  LEVELS,
  PLACE_LABEL,
  ROLE_NOTES,
  levelOf,
  placeKind,
  tierOf,
  tierRank,
  topLevel,
  withinLevel,
  type AccessDraft,
  type Permission,
  type Places,
  type Role,
  type Tier,
} from "./model";

const TIER_TITLE: Record<Tier, string> = { view: "View", create: "Create & submit", review: "Review & act", manage: "Approve & manage" };

export function blankDraft(role?: Role, workCentreId?: number | null): AccessDraft {
  return {
    roleCode: role?.code || "",
    departmentId: "",
    workCentreId: workCentreId ? String(workCentreId) : "",
    installationIds: [],
    validFrom: "",
    validTo: "",
    effective: role?.permissions || [],
  };
}

/** True when the draft names a role and the place that role needs. */
export function draftReady(draft: AccessDraft, roles: Role[]) {
  const role = roles.find((item) => item.code === draft.roleCode);
  if (!role) return false;
  const kind = placeKind(role);
  if (kind === "work_centre") return Boolean(draft.workCentreId);
  if (kind === "department") return Boolean(draft.departmentId);
  return true;
}

export function AccessForm({
  draft,
  onChange,
  roles,
  permissions,
  places,
  fixed,
  heldCodes = [],
}: {
  draft: AccessDraft;
  onChange: (next: AccessDraft) => void;
  roles: Role[];
  permissions: Permission[];
  places: Places;
  /** Editing a grant: the role and place are shown but not changed. */
  fixed?: { placeName: string; scheduled: boolean };
  /** Roles the person already holds, marked in the list. */
  heldCodes?: string[];
}) {
  const role = roles.find((item) => item.code === draft.roleCode);
  const kind = placeKind(role);
  const rolePerms = role?.permissions || [];
  const level = levelOf(rolePerms, draft.effective);
  const top = topLevel(rolePerms);
  const centre = places.centres.find((item) => String(item.id) === draft.workCentreId);
  const installations = centre?.installations || [];
  const extras = permissions.filter((perm) => !rolePerms.includes(perm.code) && perm.code !== "SYS_ADMIN");
  const addedCount = draft.effective.filter((code) => !rolePerms.includes(code)).length;
  const [showExtras, setShowExtras] = useState(addedCount > 0);
  const describe = useMemo(() => new Map(permissions.map((perm) => [perm.code, perm.description || perm.code])), [permissions]);

  const grouped = useMemo(() => {
    const groups = new Map<string, Role[]>();
    for (const item of roles) {
      const key = item.scope || "INSTITUTE";
      groups.set(key, [...(groups.get(key) || []), item]);
    }
    return ["WORK_CENTRE", "DEPARTMENT", "INSTITUTE"].filter((key) => groups.has(key)).map((key) => ({ key, roles: groups.get(key)! }));
  }, [roles]);

  const set = (patch: Partial<AccessDraft>) => onChange({ ...draft, ...patch });
  const toggle = (code: string, on: boolean) => set({ effective: on ? [...new Set([...draft.effective, code])] : draft.effective.filter((item) => item !== code) });
  const applyLevel = (next: Tier) =>
    set({ effective: [...rolePerms.filter((code) => withinLevel(code, next)), ...draft.effective.filter((code) => !rolePerms.includes(code))] });

  const byTier = (["view", "create", "review", "manage"] as Tier[])
    .map((tier) => ({ tier, codes: rolePerms.filter((code) => tierOf(code) === tier) }))
    .filter((group) => group.codes.length);

  return (
    <div className="flex flex-col gap-5">
      {/* Role and place */}
      {fixed ? (
        <div className="grid gap-3 rounded-[12px] border border-wc-line bg-wc-panel px-4 py-3 text-[13px] sm:grid-cols-2">
          <div>
            <p className="text-[11.5px] font-semibold tracking-wide text-wc-ink3 uppercase">Role</p>
            <p className="font-semibold text-wc-ink">{role?.name || draft.roleCode}</p>
          </div>
          <div>
            <p className="text-[11.5px] font-semibold tracking-wide text-wc-ink3 uppercase">Place</p>
            <p className="font-semibold text-wc-ink">{fixed.placeName}</p>
          </div>
          <p className="text-[11.5px] text-wc-ink3 sm:col-span-2">To move this person to another role or place, revoke this access and grant the new one.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Role" req hint={role ? role.description || ROLE_NOTES[role.code] : "What this person does in the workflow"}>
            <select
              className={wcInput}
              value={draft.roleCode}
              onChange={(e) => {
                const next = roles.find((item) => item.code === e.target.value);
                onChange({ ...draft, roleCode: e.target.value, departmentId: "", installationIds: [], effective: next?.permissions || [] });
              }}
            >
              <option value="">Choose a role…</option>
              {grouped.map((group) => (
                <optgroup key={group.key} label={PLACE_LABEL[group.key] || group.key}>
                  {group.roles.map((item) => (
                    <option key={item.code} value={item.code} disabled={!item.grantable}>
                      {item.name}
                      {heldCodes.includes(item.code) ? " · already held" : ""}
                      {item.holders ? ` (${item.holders})` : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          {kind === "work_centre" ? (
            <Field label="Work centre" req hint={centre?.coordinator ? `Coordinator: ${centre.coordinator}` : undefined}>
              <select className={wcInput} value={draft.workCentreId} onChange={(e) => set({ workCentreId: e.target.value, installationIds: [] })}>
                <option value="">Choose a work centre…</option>
                {places.centres
                  .filter((item) => item.active !== false)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} · {item.name}
                    </option>
                  ))}
              </select>
            </Field>
          ) : kind === "department" ? (
            <Field label="IPEOT department" req hint={places.departments.find((d) => String(d.id) === draft.departmentId)?.head ? `Head: ${places.departments.find((d) => String(d.id) === draft.departmentId)?.head}` : undefined}>
              <select className={wcInput} value={draft.departmentId} onChange={(e) => set({ departmentId: e.target.value })}>
                <option value="">Choose a department…</option>
                {places.departments
                  .filter((item) => item.active !== false)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} · {item.name}
                    </option>
                  ))}
              </select>
            </Field>
          ) : (
            <Field label="Place">
              <div className={cx(wcInput, "flex items-center bg-wc-panel text-wc-ink2")}>{role ? "Whole workflow" : "Choose a role first"}</div>
            </Field>
          )}
        </div>
      )}

      {/* Installation scope */}
      {kind === "work_centre" && draft.workCentreId ? (
        <div>
          <p className="mb-2 text-[12.5px] font-semibold text-wc-ink2">Installation / section scope</p>
          {installations.length ? (
            <div className="flex flex-wrap gap-2">
              <Chip on={!draft.installationIds.length} onClick={() => set({ installationIds: [] })}>
                Whole work centre
              </Chip>
              {installations.map((inst) => (
                <Chip
                  key={inst.id}
                  on={draft.installationIds.includes(inst.id)}
                  onClick={() =>
                    set({
                      installationIds: draft.installationIds.includes(inst.id) ? draft.installationIds.filter((id) => id !== inst.id) : [...draft.installationIds, inst.id],
                    })
                  }
                >
                  {inst.name}
                </Chip>
              ))}
            </div>
          ) : (
            <p className="text-[12.5px] text-wc-ink3">Whole work centre. No installations are recorded for {centre?.name || "this work centre"} yet.</p>
          )}
        </div>
      ) : null}

      {/* Privileges */}
      {role ? (
        <div>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <p className="text-[12.5px] font-semibold text-wc-ink2">Privileges</p>
            {rolePerms.length ? (
              <span className="text-[11.5px] text-wc-ink3">
                {draft.effective.filter((code) => rolePerms.includes(code)).length} of {rolePerms.length} from the role
                {addedCount ? ` · ${addedCount} added` : ""}
              </span>
            ) : null}
          </div>
          {rolePerms.length ? (
            <>
              <div role="radiogroup" aria-label="Privilege level" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {LEVELS.map((item) => {
                  const offered = tierRank(item.id) <= tierRank(top);
                  const on = level === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={!offered}
                      onClick={() => applyLevel(item.id)}
                      className={cx(
                        "rounded-[11px] border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40",
                        on ? "border-wc-gold bg-wc-yellow-soft ring-2 ring-wc-yellow" : "border-wc-line bg-white hover:bg-wc-yellow-soft/60",
                      )}
                    >
                      <span className="block text-[13px] font-semibold text-wc-ink">{item.label}</span>
                      <span className="block text-[11px] leading-snug text-wc-ink3">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
              {level === null ? <p className="mt-1.5 text-[11.5px] text-wc-ink3">Custom selection: the ticks below do not match one level.</p> : null}
              <div className="mt-3 flex flex-col gap-3">
                {byTier.map((group) => (
                  <div key={group.tier}>
                    <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-wc-ink3 uppercase">{TIER_TITLE[group.tier]}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {group.codes.map((code) => (
                        <Check key={code} checked={draft.effective.includes(code)} onChange={(on) => toggle(code, on)} label={describe.get(code) || code} code={code} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="flex items-start gap-2 rounded-[10px] border border-wc-line bg-wc-panel px-3 py-2.5 text-[12.5px] text-wc-ink2">
              <Lock className="mt-0.5 size-4 shrink-0 text-wc-ink3" />
              This role acts through its stage in the approval route, so it has no separate privileges to switch off. You can still add privileges below.
            </p>
          )}
          <button
            type="button"
            className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-wc-gold hover:underline"
            onClick={() => setShowExtras((v) => !v)}
            aria-expanded={showExtras}
          >
            {showExtras ? <ChevronDown className="size-4" /> : <Plus className="size-4" />}
            Privileges beyond this role{addedCount ? ` (${addedCount})` : ""}
          </button>
          {showExtras ? (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {extras.map((perm) => (
                <Check key={perm.code} checked={draft.effective.includes(perm.code)} onChange={(on) => toggle(perm.code, on)} label={perm.description || perm.code} code={perm.code} extra />
              ))}
              {!extras.length ? <p className="text-[12px] text-wc-ink3">This role already has every privilege in the workflow.</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Validity */}
      {role ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Valid from" hint={fixed && !fixed.scheduled ? "Already in force" : draft.validFrom ? undefined : "From today"}>
            <input
              type="date"
              className={wcInput}
              value={draft.validFrom}
              disabled={Boolean(fixed && !fixed.scheduled)}
              onChange={(e) => set({ validFrom: e.target.value })}
            />
          </Field>
          <Field label="Valid till" hint={draft.validTo ? undefined : "Until revoked"}>
            <input type="date" className={wcInput} value={draft.validTo} min={draft.validFrom || undefined} onChange={(e) => set({ validTo: e.target.value })} />
          </Field>
        </div>
      ) : null}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition",
        on ? "border-wc-gold bg-wc-yellow-soft text-wc-ink" : "border-wc-line bg-white text-wc-ink2 hover:bg-wc-yellow-soft/60",
      )}
    >
      {children}
    </button>
  );
}

function Check({ checked, onChange, label, code, extra }: { checked: boolean; onChange: (on: boolean) => void; label: string; code: string; extra?: boolean }) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3 py-2 text-[13px] transition",
        checked ? (extra ? "border-[#c9def2] bg-wc-blue/40" : "border-wc-line bg-white") : "border-wc-line-soft bg-white text-wc-ink2",
      )}
      title={code}
    >
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#a8661a]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="leading-snug">
        <span className="text-wc-ink">{label}</span>
        <span className="block font-mono text-[10.5px] text-wc-ink3">{code}</span>
      </span>
    </label>
  );
}

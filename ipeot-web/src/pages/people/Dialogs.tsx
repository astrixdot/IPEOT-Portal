import { useEffect, useRef, useState, type ReactNode } from "react";
import { BadgeCheck, Building2, KeyRound, Mail, Phone, Search, ShieldCheck, UserPlus, X } from "lucide-react";
import { api, errorText } from "../../api";
import { cx } from "../../lib/format";
import { useToast } from "../../lib/toast";
import { Banner, Btn, Field, Pill, fmtDate, wcInput, wcTextarea } from "../wc/wcui";
import { AccessForm, blankDraft, draftReady } from "./AccessForm";
import {
  diffAgainstRole,
  effectiveOf,
  initials,
  levelLabel,
  levelOf,
  placeKind,
  type AccessDraft,
  type DirectoryPerson,
  type Grant,
  type Permission,
  type Person,
  type Places,
  type Role,
} from "./model";

const ADMIN = "/api/crud/v1/admin";

export function Modal({ title, sub, onClose, children, footer, wide }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; footer: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true">
      <button type="button" className="absolute inset-0 bg-[#3a2a05]/40" onClick={onClose} aria-label="Close" />
      <div className={cx("pop relative flex max-h-[92vh] w-full flex-col rounded-[18px] bg-wc-panel shadow-2xl", wide ? "max-w-[860px]" : "max-w-[680px]")}>
        <header className="relative border-b border-wc-line-soft px-6 pt-5 pb-4">
          <button type="button" onClick={onClose} className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg hover:bg-wc-yellow-soft" aria-label="Close">
            <X className="size-5" />
          </button>
          <h2 className="pr-10 text-[17px] font-bold text-wc-ink">{title}</h2>
          {sub ? <p className="mt-0.5 text-[12.5px] text-wc-ink3">{sub}</p> : null}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-wc-line-soft px-6 py-4">{footer}</footer>
      </div>
    </div>
  );
}

function grantBody(draft: AccessDraft, role: Role) {
  const kind = placeKind(role);
  return {
    roleCode: role.code,
    scope: kind,
    departmentId: kind === "department" ? Number(draft.departmentId) : null,
    workCentreId: kind === "work_centre" ? Number(draft.workCentreId) : null,
    installationIds: kind === "work_centre" ? draft.installationIds : [],
    validFrom: draft.validFrom || null,
    validTo: draft.validTo || null,
    ...diffAgainstRole(role.permissions, draft.effective),
  };
}

function SectionTitle({ n, children, done }: { n: number; children: ReactNode; done?: boolean }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 text-[13.5px] font-bold text-wc-ink">
      <span className={cx("grid size-6 place-items-center rounded-full text-[12px]", done ? "bg-wc-green text-wc-green-ink" : "bg-wc-badge text-[#3a2a05]")}>{done ? "✓" : n}</span>
      {children}
    </h3>
  );
}

type Officer = { cpf: string; name: string; designation: string; department: string; place: string; email: string; mobile: string; account: DirectoryPerson["account"] };

const emptyOfficer: Officer = { cpf: "", name: "", designation: "", department: "", place: "", email: "", mobile: "", account: null };

export function AddOfficerModal({
  workflowName,
  roles,
  permissions,
  places,
  onClose,
  onDone,
}: {
  workflowName: string;
  roles: Role[];
  permissions: Permission[];
  places: Places;
  onClose: () => void;
  onDone: (cpf: string) => void;
}) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState("");
  const [results, setResults] = useState<DirectoryPerson[] | null>(null);
  const [source, setSource] = useState<"ldap" | "portal" | null>(null);
  const [officer, setOfficer] = useState<Officer | null>(null);
  const [manual, setManual] = useState(false);
  const [draft, setDraft] = useState<AccessDraft>(blankDraft());
  const [password, setPassword] = useState("");
  const [directoryPassword, setDirectoryPassword] = useState("");
  const [needsDirectoryPassword, setNeedsDirectoryPassword] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => searchRef.current?.focus(), []);
  useEffect(() => {
    api<{ directorySearch?: "user" | "portal" }>("/api/auth/config")
      .then((cfg) => setNeedsDirectoryPassword(cfg.directorySearch === "user"))
      .catch(() => setNeedsDirectoryPassword(false));
  }, []);

  async function search() {
    const term = q.trim();
    setSearchErr("");
    if (term.length < 3) {
      setSearchErr("Type at least 3 characters of the CPF or name.");
      return;
    }
    if (needsDirectoryPassword == null) {
      setSearchErr("The directory search is still loading. Try again.");
      return;
    }
    if (needsDirectoryPassword && !directoryPassword) {
      setSearchErr("Enter your domain password to search the directory.");
      return;
    }
    setSearching(true);
    try {
      const out = needsDirectoryPassword
        ? await api<{ source: "ldap" | "portal"; results: DirectoryPerson[] }>("/api/auth/directory", {
            method: "POST",
            body: JSON.stringify({ q: term, password: directoryPassword }),
          })
        : await api<{ source: "ldap" | "portal"; results: DirectoryPerson[] }>(`/api/auth/directory?q=${encodeURIComponent(term)}`);
      setSource(out.source);
      setResults(out.results);
    } catch (err) {
      setSearchErr(errorText(err));
      setResults(null);
    } finally {
      setSearching(false);
    }
  }

  function choose(person: DirectoryPerson) {
    setOfficer({
      cpf: person.cpf,
      name: person.name,
      designation: person.designation || "",
      department: person.department || "",
      place: person.place || "",
      email: person.email || "",
      mobile: person.mobile || "",
      account: person.account,
    });
    setManual(false);
  }

  const role = roles.find((item) => item.code === draft.roleCode);
  const ready = Boolean(officer && officer.cpf.trim() && officer.name.trim()) && (!draft.roleCode || draftReady(draft, roles));
  const newAccount = !officer?.account;

  async function save() {
    if (!officer || !ready) return;
    setBusy(true);
    setError("");
    try {
      const kind = placeKind(role);
      await api(`${ADMIN}/users`, {
        method: "POST",
        body: JSON.stringify({
          cpf: officer.cpf.trim(),
          name: officer.name.trim(),
          designation: officer.designation || null,
          email: officer.email || null,
          mobile: officer.mobile || null,
          orgUnitName: officer.department || null,
          workCentreId: kind === "work_centre" && draft.workCentreId ? Number(draft.workCentreId) : null,
          password: password || undefined,
          source: manual ? "manual" : source,
          grants: role ? [grantBody(draft, role)] : [],
        }),
      });
      toast.push(`${officer.name} added to ${workflowName}`, role ? `Granted ${role.name}` : "No role yet. Add one from the person's page.", "success");
      onDone(officer.cpf.trim());
    } catch (err) {
      setError(errorText(err) === "That code is already in use." ? "That officer is already in this workflow. Find them in the list and use Add role." : errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title={
        <span className="inline-flex items-center gap-2">
          <UserPlus className="size-5 text-wc-gold" /> Add officer to {workflowName}
        </span>
      }
      sub="Find the officer in the corporate directory, then choose the role, the place and what they may do."
      onClose={onClose}
      footer={
        <>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-wc-ink3">
            <ShieldCheck className="size-4 text-wc-gold" /> Every addition and grant is logged in the audit trail.
          </span>
          <div className="flex gap-2">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn variant="primary" onClick={save} disabled={!ready || busy}>
              {busy ? "Saving…" : role ? "Add officer & grant access" : "Add officer without a role"}
            </Btn>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {/* 1. Find */}
        <section>
          <SectionTitle n={1} done={Boolean(officer)}>
            Find the officer
          </SectionTitle>
          {officer && !manual ? (
            <OfficerCard officer={officer} onChange={() => setOfficer(null)} />
          ) : manual ? (
            <ManualEntry officer={officer || emptyOfficer} onChange={setOfficer} onCancel={() => { setManual(false); setOfficer(null); }} />
          ) : (
            <>
              <div className="flex gap-2">
                <label className="flex h-10 flex-1 items-center gap-2 rounded-[10px] border border-wc-line bg-white px-3 focus-within:border-wc-gold focus-within:ring-2 focus-within:ring-wc-yellow">
                  <Search className="size-4 text-wc-ink3" />
                  <input
                    ref={searchRef}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && search()}
                    placeholder="CPF number or name, e.g. 100015 or Trivedi"
                    className="w-full bg-transparent text-[13.5px] text-wc-ink outline-none placeholder:text-wc-ink3"
                    aria-label="Search the directory"
                  />
                </label>
                <Btn onClick={search} disabled={searching || needsDirectoryPassword == null} className="shrink-0">
                  {searching ? "Searching…" : "Search directory"}
                </Btn>
              </div>
              {needsDirectoryPassword ? (
                <label className="mt-3 flex flex-col gap-1.5 text-[12.5px] font-semibold text-wc-ink2">
                  Your domain password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={directoryPassword}
                    onChange={(e) => setDirectoryPassword(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && search()}
                    placeholder="Used only for this directory search"
                    className={wcInput}
                  />
                  <span className="font-normal text-wc-ink3">The portal binds as you for this search and does not keep the password.</span>
                </label>
              ) : null}
              {searchErr ? (
                <div className="mt-3">
                  <Banner tone="red">{searchErr}</Banner>
                </div>
              ) : null}
              {source === "portal" ? (
                <div className="mt-3">
                  <Banner tone="blue">
                    The corporate directory is not connected on this server, so these are existing portal accounts. Enter the officer by hand if they are not listed.
                  </Banner>
                </div>
              ) : null}
              {results ? (
                <ul className="mt-3 max-h-[280px] divide-y divide-wc-line-soft overflow-y-auto rounded-[12px] border border-wc-line bg-white">
                  {results.map((person) => {
                    const here = person.account?.inWorkflow;
                    return (
                      <li key={person.cpf}>
                        <button
                          type="button"
                          disabled={here}
                          onClick={() => choose(person)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-wc-yellow-soft/60 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
                        >
                          <Avatar name={person.name} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-semibold text-wc-ink">{person.name}</span>
                            <span className="block truncate text-[12px] text-wc-ink3">
                              CPF {person.cpf}
                              {person.designation ? ` · ${person.designation}` : ""}
                              {person.department ? ` · ${person.department}` : ""}
                              {person.place ? ` · ${person.place}` : ""}
                            </span>
                          </span>
                          {here ? (
                            <Pill tone="gray">Already in this workflow</Pill>
                          ) : person.account ? (
                            <Pill tone="blue">Has a portal account</Pill>
                          ) : (
                            <Pill tone="green">New to the portal</Pill>
                          )}
                        </button>
                      </li>
                    );
                  })}
                  {!results.length ? <li className="px-4 py-6 text-center text-[13px] text-wc-ink3">No one in the directory matches “{q.trim()}”.</li> : null}
                </ul>
              ) : null}
              <button type="button" className="mt-3 text-[12.5px] font-semibold text-wc-gold hover:underline" onClick={() => { setManual(true); setOfficer({ ...emptyOfficer, cpf: /^\d+$/.test(q.trim()) ? q.trim() : "" }); }}>
                Not in the directory? Enter the officer by hand
              </button>
            </>
          )}
        </section>

        {/* 2. Access */}
        <section className={cx(!officer && "pointer-events-none opacity-50")} aria-disabled={!officer}>
          <SectionTitle n={2} done={Boolean(role) && draftReady(draft, roles)}>
            Role, place and privileges
          </SectionTitle>
          <AccessForm draft={draft} onChange={setDraft} roles={roles} permissions={permissions} places={places} />
        </section>

        {/* 3. Sign-in */}
        {officer && newAccount ? (
          <section>
            <SectionTitle n={3}>Sign-in</SectionTitle>
            <p className="mb-3 text-[12.5px] text-wc-ink2">
              {source === "ldap" ? "The officer signs in with their CPF and corporate (LDAP) password." : "When LDAP sign-in is on, the officer signs in with the corporate password and this is ignored."}
            </p>
            <Field label="Local password (optional)" hint="At least 8 characters. Used only where the portal runs without LDAP.">
              <input type="password" autoComplete="new-password" className={cx(wcInput, "max-w-[320px]")} value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          </section>
        ) : null}

        {error ? <Banner tone="red">{error}</Banner> : null}
      </div>
    </Modal>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  return (
    <span className={cx("grid shrink-0 place-items-center rounded-full bg-wc-badge font-bold text-[#3a2a05]", size === "lg" ? "size-14 text-[18px]" : "size-9 text-[12.5px]")}>
      {initials(name) || "?"}
    </span>
  );
}

function OfficerCard({ officer, onChange }: { officer: Officer; onChange: () => void }) {
  return (
    <div className="flex items-start gap-4 rounded-[12px] border border-[#cfe5c2] bg-wc-green/40 px-4 py-3">
      <Avatar name={officer.name} />
      <dl className="grid flex-1 grid-cols-[96px_1fr] gap-x-3 gap-y-1 text-[13px]">
        <dt className="text-wc-ink3">Name</dt>
        <dd className="font-semibold text-wc-ink">
          {officer.name}
          {officer.account ? <span className="ml-2 align-middle"><Pill tone="blue">Joins with existing account</Pill></span> : null}
        </dd>
        <dt className="text-wc-ink3">CPF</dt>
        <dd className="text-wc-ink">{officer.cpf}</dd>
        <dt className="text-wc-ink3">Designation</dt>
        <dd className="text-wc-ink">{officer.designation || "—"}</dd>
        <dt className="text-wc-ink3">Section</dt>
        <dd className="text-wc-ink">{[officer.department, officer.place].filter(Boolean).join(", ") || "—"}</dd>
        <dt className="text-wc-ink3">Contact</dt>
        <dd className="text-wc-ink">{[officer.email, officer.mobile].filter(Boolean).join(" · ") || "—"}</dd>
      </dl>
      <button type="button" className="text-[12.5px] font-semibold text-wc-gold hover:underline" onClick={onChange}>
        Change
      </button>
    </div>
  );
}

function ManualEntry({ officer, onChange, onCancel }: { officer: Officer; onChange: (o: Officer) => void; onCancel: () => void }) {
  const set = (patch: Partial<Officer>) => onChange({ ...officer, ...patch });
  return (
    <div className="rounded-[12px] border border-wc-line bg-white p-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="CPF number" req>
          <input className={wcInput} value={officer.cpf} onChange={(e) => set({ cpf: e.target.value.replace(/[^A-Za-z0-9._-]/g, "") })} placeholder="e.g. 100015" />
        </Field>
        <Field label="Full name" req>
          <input className={wcInput} value={officer.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Designation">
          <input className={wcInput} value={officer.designation} onChange={(e) => set({ designation: e.target.value })} placeholder="e.g. CE (P)" />
        </Field>
        <Field label="Section">
          <input className={wcInput} value={officer.department} onChange={(e) => set({ department: e.target.value })} placeholder="e.g. Corrosion Section" />
        </Field>
        <Field label="Email">
          <input type="email" className={wcInput} value={officer.email} onChange={(e) => set({ email: e.target.value })} />
        </Field>
        <Field label="Mobile">
          <input inputMode="tel" className={wcInput} value={officer.mobile} onChange={(e) => set({ mobile: e.target.value })} />
        </Field>
      </div>
      <button type="button" className="mt-3 text-[12.5px] font-semibold text-wc-gold hover:underline" onClick={onCancel}>
        Back to directory search
      </button>
    </div>
  );
}

export function GrantModal({ person, roles, permissions, places, onClose, onDone }: { person: Person; roles: Role[]; permissions: Permission[]; places: Places; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<AccessDraft>(blankDraft(undefined, person.workCentreId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const role = roles.find((item) => item.code === draft.roleCode);

  async function save() {
    if (!role) return;
    setBusy(true);
    setError("");
    try {
      await api(`${ADMIN}/users/${person.id}/assignments`, { method: "POST", body: JSON.stringify(grantBody(draft, role)) });
      toast.push(`${role.name} granted to ${person.name}`, undefined, "success");
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Add role · ${person.name}`}
      sub={`CPF ${person.cpf}${person.designation ? ` · ${person.designation}` : ""}${person.place ? ` · ${person.place}` : ""}`}
      onClose={onClose}
      footer={
        <>
          <span className="text-[12px] text-wc-ink3">Logged in the audit trail.</span>
          <div className="flex gap-2">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn variant="primary" onClick={save} disabled={!draftReady(draft, roles) || busy}>
              {busy ? "Saving…" : "Grant access"}
            </Btn>
          </div>
        </>
      }
    >
      <AccessForm draft={draft} onChange={setDraft} roles={roles} permissions={permissions} places={places} heldCodes={person.assignments.map((a) => a.roleCode)} />
      {error ? <div className="mt-4"><Banner tone="red">{error}</Banner></div> : null}
    </Modal>
  );
}

export function EditAccessModal({ person, grant, roles, permissions, places, onClose, onDone }: { person: Person; grant: Grant; roles: Role[]; permissions: Permission[]; places: Places; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const role = roles.find((item) => item.code === grant.roleCode);
  const [draft, setDraft] = useState<AccessDraft>({
    roleCode: grant.roleCode,
    departmentId: grant.departmentId ? String(grant.departmentId) : "",
    workCentreId: grant.workCentreId ? String(grant.workCentreId) : "",
    installationIds: grant.installationIds || [],
    validFrom: grant.status === "SCHEDULED" ? grant.from || "" : grant.from || "",
    validTo: grant.till || "",
    effective: effectiveOf(role?.permissions || [], grant),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scheduled = grant.status === "SCHEDULED";

  async function save() {
    setBusy(true);
    setError("");
    try {
      const diff = diffAgainstRole(role?.permissions || [], draft.effective);
      await api(`${ADMIN}/users/${person.id}/assignments/${grant.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          validFrom: scheduled ? draft.validFrom || null : undefined,
          validTo: draft.validTo || null,
          installationIds: grant.workCentreId ? draft.installationIds : undefined,
          ...diff,
        }),
      });
      toast.push("Access updated", `${person.name} · ${grant.roleName}`, "success");
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Edit access · ${person.name}`}
      sub={`CPF ${person.cpf}${person.designation ? ` · ${person.designation}` : ""} · granted ${fmtDate(grant.grantedAt || grant.from)}${grant.grantedBy ? ` by ${grant.grantedBy}` : ""}`}
      onClose={onClose}
      footer={
        <>
          <span className="text-[12px] text-wc-ink3">Changes take effect at the officer's next sign-in.</span>
          <div className="flex gap-2">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn variant="primary" onClick={save} disabled={busy}>
              {busy ? "Saving…" : "Save changes"}
            </Btn>
          </div>
        </>
      }
    >
      <AccessForm
        draft={draft}
        onChange={setDraft}
        roles={roles}
        permissions={permissions}
        places={places}
        fixed={{ placeName: grant.unitName || grant.unit || "Whole workflow", scheduled }}
      />
      {error ? <div className="mt-4"><Banner tone="red">{error}</Banner></div> : null}
    </Modal>
  );
}

export function RevokeModal({ person, grant, onClose, onDone }: { person: Person; grant: Grant; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState("No longer required");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      await api(`${ADMIN}/users/${person.id}/assignments/${grant.id}`, { method: "DELETE", body: JSON.stringify({ reason }) });
      toast.push(`${grant.roleName} revoked`, person.name, "success");
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Revoke ${grant.roleName}`}
      sub={`${person.name} · CPF ${person.cpf}${grant.unitName ? ` · ${grant.unitName}` : ""}`}
      onClose={onClose}
      footer={
        <>
          <span className="text-[12px] text-wc-ink3">The reason is kept in the audit trail.</span>
          <div className="flex gap-2">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn variant="danger" onClick={save} disabled={busy || !reason.trim()}>
              {busy ? "Revoking…" : "Revoke access"}
            </Btn>
          </div>
        </>
      }
    >
      <Field label="Reason" req>
        <textarea className={wcTextarea} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </Field>
      {error ? <div className="mt-4"><Banner tone="red">{error}</Banner></div> : null}
    </Modal>
  );
}

export function ProfileFacts({ person }: { person: Person }) {
  const rows: [ReactNode, ReactNode, ReactNode][] = [
    [<BadgeCheck key="i" className="size-4" />, "Designation", [person.designation, person.grade].filter(Boolean).join(" · ") || "—"],
    [<Building2 key="i" className="size-4" />, "Section / place", [person.departmentName, person.place].filter((v, i, a) => v && a.indexOf(v) === i).join(" · ") || "—"],
    [<Mail key="i" className="size-4" />, "Email", person.email || "—"],
    [<Phone key="i" className="size-4" />, "Mobile", person.mobile || "—"],
    [<KeyRound key="i" className="size-4" />, "Sign-in", person.localPassword ? "CPF + local password (LDAP when enabled)" : "CPF + corporate (LDAP) password"],
  ];
  return (
    <dl className="grid gap-2 text-[13px]">
      {rows.map(([icon, k, v]) => (
        <div key={String(k)} className="grid grid-cols-[22px_110px_1fr] items-start gap-2">
          <span className="mt-0.5 text-wc-ink3">{icon}</span>
          <dt className="text-wc-ink3">{k}</dt>
          <dd className="text-wc-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function grantLevel(grant: Grant, roles: Role[]) {
  const role = roles.find((item) => item.code === grant.roleCode);
  if (!role?.permissions.length) return grant.added.length ? "Custom" : "By route";
  return levelLabel(levelOf(role.permissions, effectiveOf(role.permissions, grant)));
}

import type { Department, WorkCentre } from "../../types";

export type Role = {
  id: number;
  code: string;
  name: string;
  description: string | null;
  scope: string | null;
  permissions: string[];
  holders: number;
  grantable: boolean;
};

export type Permission = { code: string; description: string | null; module: string | null; moduleName: string | null };

export type Grant = {
  id: number;
  roleCode: string;
  roleName: string;
  scope: "global" | "department" | "work_centre";
  departmentId: number | null;
  workCentreId: number | null;
  unit: string | null;
  unitName: string | null;
  from: string | null;
  till: string | null;
  delegated: boolean;
  scopeLabel: string | null;
  installationIds: number[];
  grantedAt: string | null;
  grantedBy: string | null;
  status: "ACTIVE" | "SCHEDULED" | "EXPIRING";
  added: string[];
  removed: string[];
};

export type Person = {
  id: number;
  cpf: string;
  name: string;
  email: string | null;
  mobile: string | null;
  grade: string | null;
  designation: string | null;
  departmentName: string | null;
  place: string | null;
  workCentreId: number | null;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string | null;
  localPassword: boolean;
  assignments: Grant[];
};

export type DirectoryPerson = {
  cpf: string;
  name: string;
  designation: string | null;
  department: string | null;
  place: string | null;
  company: string | null;
  email: string | null;
  mobile: string | null;
  account: { userId: number; active: boolean; inWorkflow: boolean } | null;
};

export type Places = { departments: Department[]; centres: WorkCentre[] };

/** What a grant asks for: role, place, dates and the privileges changed against the role. */
export type AccessDraft = {
  roleCode: string;
  departmentId: string;
  workCentreId: string;
  installationIds: number[];
  validFrom: string;
  validTo: string;
  effective: string[];
};

// Privilege levels. Every permission falls in one tier; a level keeps the tiers up to it.
export type Tier = "view" | "create" | "review" | "manage";

export const LEVELS: { id: Tier; label: string; hint: string }[] = [
  { id: "view", label: "Viewer", hint: "Sees dashboards, proposals, history and reports" },
  { id: "create", label: "Creator", hint: "Also submits, reworks and gives feedback" },
  { id: "review", label: "Reviewer", hint: "Also forwards, vets, assigns and runs TAC" },
  { id: "manage", label: "Full", hint: "Also approves, opens cycles and authorises others" },
];

const ORDER: Tier[] = ["view", "create", "review", "manage"];

export const tierRank = (tier: Tier) => ORDER.indexOf(tier);

const EXPLICIT: Record<string, Tier> = {
  NOTIF_READ: "view",
  PROPOSAL_READ: "view",
  RESTRICTED_DOC_READ: "view",
  WC_ACTION_EXTENSION_REQUEST: "create",
  REVIEW_REQUEST: "review",
  DGC_CLARIFY: "review",
  PLAN_AGREE: "review",
  HANDOVER_INITIATE: "review",
  PCC_WORK_CENTRES: "manage",
  DNT_JOB_RUN: "manage",
  SYS_ADMIN: "manage",
};

export function tierOf(code: string): Tier {
  if (EXPLICIT[code]) return EXPLICIT[code];
  if (/_READ$|DASHBOARD|PORTFOLIO/.test(code)) return "view";
  if (/SUBMIT|REWORK|FEEDBACK/.test(code)) return "create";
  if (/APPROVE|DECIDE|MANAGE|DELEGATE|GRANT|AUTHORI[SZ]E|CONTROL/.test(code)) return "manage";
  return "review";
}

export function withinLevel(code: string, level: Tier) {
  return ORDER.indexOf(tierOf(code)) <= ORDER.indexOf(level);
}

/** The level whose preset matches what is ticked, or null when the ticks are custom. */
export function levelOf(rolePerms: string[], effective: string[]): Tier | null {
  const have = new Set(effective);
  if (effective.some((code) => !rolePerms.includes(code))) return null;
  for (const level of ORDER) {
    if (rolePerms.every((code) => have.has(code) === withinLevel(code, level))) return level;
  }
  return null;
}

/** The highest level a role offers; a coordinator role has nothing above "create" to review, for instance. */
export function topLevel(rolePerms: string[]): Tier {
  return rolePerms.reduce<Tier>((top, code) => (ORDER.indexOf(tierOf(code)) > ORDER.indexOf(top) ? tierOf(code) : top), "view");
}

export function levelLabel(level: Tier | null) {
  return level ? LEVELS.find((item) => item.id === level)!.label : "Custom";
}

export function effectiveOf(rolePerms: string[], grant: Pick<Grant, "added" | "removed">) {
  return [...rolePerms.filter((code) => !grant.removed.includes(code)), ...grant.added];
}

export function diffAgainstRole(rolePerms: string[], effective: string[]) {
  return {
    added: effective.filter((code) => !rolePerms.includes(code)),
    removed: rolePerms.filter((code) => !effective.includes(code)),
  };
}

export const ROLE_NOTES: Record<string, string> = {
  SYS_ADMIN: "Runs the portal: people, master data, workflow and audit.",
  PCC_AWP_CELL: "PCC coordinator. Opens AWP cycles, forwards proposals, runs TAC and keeps the registers.",
  WC_COORDINATOR: "Work-centre coordinator. Submits AWP and unscheduled proposals and authorises officers.",
  WC_L1: "Asset manager / L-1. Approves coordinator handover and sees the work centre's history.",
  WC_L2: "L-2 officer. Submits unscheduled projects for the work centre.",
  L3_PROPOSER: "Unscheduled submitter. Raises unscheduled studies for the work centre.",
  WC_VIEWER: "Read-only access to status and completed reports of the work centre.",
  DEPT_HOD: "Head of an IPEOT department. Endorses studies routed to the department.",
  DEPT_IC: "Department in-charge. Reviews and assigns studies in the department.",
  DIRECTOR: "Director. Decides at the director stage of the approval route.",
  HOI: "Head of Institute. Final approver on the approval route.",
  TAC_MEMBER: "Member of the Technical Advisory Committee.",
};

export const PLACE_LABEL: Record<string, string> = {
  WORK_CENTRE: "Work centre roles",
  DEPARTMENT: "IPEOT department roles",
  INSTITUTE: "Workflow-wide roles",
};

export function placeKind(role: Role | undefined): "work_centre" | "department" | "global" {
  if (role?.scope === "WORK_CENTRE") return "work_centre";
  if (role?.scope === "DEPARTMENT") return "department";
  return "global";
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((part) => /[A-Za-z]/.test(part[0] || ""))
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export function roleTone(code: string) {
  if (code === "SYS_ADMIN" || code === "ADMIN") return "solid" as const;
  if (code === "PCC_AWP_CELL" || code === "WC_COORDINATOR") return "gold" as const;
  if (code === "WC_VIEWER") return "blue" as const;
  if (code === "DEPT_HOD" || code === "DEPT_IC" || code === "DIRECTOR" || code === "HOI") return "green" as const;
  if (code === "L3_PROPOSER" || code === "WC_L2") return "peach" as const;
  return "tan" as const;
}

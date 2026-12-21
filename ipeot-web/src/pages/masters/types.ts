import type { Assignment } from "../../types";

export type Screen =
  | "home" | "approvals" | "users" | "delegation" | "departments" | "centres" | "labs"
  | "categories" | "types" | "templates" | "routes" | "committees"
  | "holidays" | "years" | "lookups" | "log";

export type Role = { code: string; name: string; scope: string | null; grantable: boolean };
export type Delegation = { id: number; fromName: string | null; fromCpf: string | null; toName: string; toCpf: string; role: string; since: string; until: string | null; reason: string | null };
export type FormField = { id: number; code: string; label: string; required: boolean; placeholder: string | null; type: string; page: string; appliesTo: string[] };
export type Stage = {
  id: number; workflow: string; stageCode: string; stageName: string; stageOrder: number; assigneeRoleCode: string; roleName: string | null;
  hours: number | null; remindHours: number | null; escalateRole: string | null; escalateName: string | null; active: boolean;
};
export type AuditRow = { id: number; entity: string; action: string; actorName: string | null; createdAt: string; payload?: { summary?: string; name?: string; remarks?: string | null } | null };
export type Category = { id: number; code: string; name: string; needsCycle: boolean; selectable: boolean; active: boolean; submitters: string; submitterRoles: string[] };
export type Committee = { id: number; code: string; name: string; active: boolean; members: number };
export type Member = { id: number; committee: string; person: string; cpf: string; role: string; starts: string; ends: string | null };
export type Holiday = { id: number; date: string; name: string };
export type Year = { id: number; name: string; start: string; end: string; status: string; window: string };
export type Lookup = { id: number; group: string; code: string; name: string; order: number; active: boolean; shared: boolean };
export type Lab = { id: number; code: string; name: string; active: boolean; departmentCode: string; departmentName: string; incharge: string | null; inchargeCpf: string | null; inchargeDesignation: string | null };
export type LabTest = { id: number; code: string; name: string; standard: string | null; active: boolean; labCode: string; studyCode: string | null; studyName: string | null };
export type TemplateFile = {
  id: number; code: string; name: string; version: number; active: boolean; documentId: number | null; fileName: string | null;
  versions: Array<{ version: number; documentId: number; approvedAt: string; approvedBy: string | null }>;
};
export type Catalogues = {
  categories: Category[]; committees: Committee[]; members: Member[]; holidays: Holiday[]; years: Year[]; lookups: Lookup[];
  labs: Lab[]; tests: LabTest[]; files: TemplateFile[];
};

export type RegisterKey = "departments" | "types" | "labs" | "tests" | "categories" | "fields" | "files" | "stages" | "centres" | "installations" | "holidays" | "lookups" | "committees" | "members" | "years";
export type RegisterColumn = { key: string; label: string; kind: string; required: boolean; sample: string; options: string[] | null };
export type RegisterInfo = { noun: string; approver: string | null; bulk: boolean; columns: RegisterColumn[] };
export type Registers = { canEdit: boolean; registers: Record<RegisterKey, RegisterInfo> };

export type Detail = { key: string; label: string; from: string | null; to: string };
export type ChangeItem = { action: string; entityId: number | null; key: string; name: string; value: Record<string, unknown>; detail: Detail[] };
export type Change = {
  id: number; register: RegisterKey; entityId: number | null; action: string; summary: string; items: ChangeItem[]; fileName: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN"; approver: string | null; requestedByName: string; requestedAt: string;
  decidedByName: string | null; decidedAt: string | null; remarks: string | null; mine: boolean; canDecide: boolean;
};
export type SaveResult = { change: { status: "SAVED" | "PENDING"; id: number | null; approver: string | null } };
export type Officer = { id: number; cpf: string; name: string; designation: string | null; place: string | null; assignments: Array<Assignment & { unit: string | null }> };

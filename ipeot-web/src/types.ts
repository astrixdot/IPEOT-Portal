export type RoleGrant = {
  code: string;
  name: string;
  scope: string;
  departmentId: number | null;
  /** Code of the department the role is held for, such as PCC or TSG. */
  departmentCode?: string | null;
  workCentreId: number | null;
  delegated: boolean;
  delegatedFrom: number | null;
  installationIds?: number[];
  permissionCodes?: string[];
};

export type SessionUser = {
  id: number;
  cpf: string;
  name: string;
  email: string | null;
  departmentId: number | null;
  workCentreId: number | null;
  instituteId?: number | null;
  instituteCode?: string | null;
  instituteName?: string | null;
  mustChooseInstitute?: boolean;
  memberships?: Array<{
    instituteId: number;
    instituteCode: string;
    instituteName: string;
    isDefault: boolean;
  }>;
  designation?: string | null;
  orgUnitName?: string | null;
  persona?: string | null;
  roles: RoleGrant[];
  permissions: string[];
  impersonator?: { id: number; cpf: string; name: string } | null;
  managingInstitute?: { id: number; code: string; name: string; members?: number } | null;
};

export type Assignment = {
  id: number;
  roleCode: string;
  roleName: string;
  scope: string;
  departmentId: number | null;
  workCentreId: number | null;
  unit?: string | null;
  till?: string | null;
  delegated?: boolean;
};

export type Department = { id: number; code: string; name: string; active: boolean; studyCount?: number; labCount?: number; section?: string | null; head?: string | null; headCpf?: string | null };
export type Installation = { id: number; code: string; name: string; kind: string | null };
export type WorkCentre = Department & {
  departmentId: number | null;
  departmentCode: string | null;
  type?: string | null;
  coordinator?: string | null;
  installations?: Installation[];
};
export type ProjectType = Department & {
  departmentId: number | null;
  departmentCode: string | null;
  workCentreId: number | null;
  workCentreCode: string | null;
};
export type PortalUser = {
  id: number;
  cpf: string;
  name: string;
  email: string | null;
  active: boolean;
  departmentId: number | null;
  departmentName: string | null;
  designation?: string | null;
  place?: string | null;
  assignments: Assignment[];
};

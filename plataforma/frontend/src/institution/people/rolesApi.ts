import { request } from '../../http';
import type { Permission } from '../../permissions';
import type { Role } from '../api';

export interface RoleInfo {
  id: string;
  name: string;
  base_role: Role;
  /** De fábrica: no cambia de nombre ni se elimina. */
  system: boolean;
  /** Sus permisos no se cambian. */
  locked: boolean;
  /** Es el de quien mira. */
  mine: boolean;
  people: number;
  permissions: Permission[];
}

export interface PermissionInfo {
  code: Permission;
  label: string;
  group: string;
  only_administrators: boolean;
}

export interface RolesPage {
  data: RoleInfo[];
  created: string | null;
  permissions: PermissionInfo[];
}

export interface AuditPage {
  data: {
    id: string;
    at: string;
    who: string;
    what: string;
    group: string | null;
    ip?: string | null;
  }[];
  groups: Record<string, string>;
  meta: { total: number; page: number; pages: number };
}

export const roles = {
  list: (signal: AbortSignal) => request<RolesPage>('GET', '/roles', { signal }),
  create: (name: string, base_role: Role, permissions: Permission[]) =>
    request<RolesPage>('POST', '/roles', { body: { name, base_role, permissions } }),
  update: (id: string, name: string, permissions: Permission[]) =>
    request<RolesPage>('PUT', `/roles/${id}`, { body: { name, permissions } }),
  remove: (id: string) => request<RolesPage>('DELETE', `/roles/${id}`),
};

export const audit = (
  filter: { group: string; q: string; about: string; day: string },
  page: number,
  signal: AbortSignal,
) =>
  request<AuditPage>(
    'GET',
    `/audit?${new URLSearchParams({ ...filter, page: String(page) }).toString()}`,
    { signal },
  );

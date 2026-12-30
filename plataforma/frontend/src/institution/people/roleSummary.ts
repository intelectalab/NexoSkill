import type { PermissionInfo, RoleInfo } from './rolesApi';
import { texts } from './rolesTexts';

const t = texts.roles;

/** Los permisos que puede tener ese tipo de cuenta. */
export const forKind = (all: PermissionInfo[], kind: string) =>
  kind === 'COORDINATOR'
    ? all
    : kind === 'TEACHER'
      ? all.filter((p) => !p.only_administrators)
      : [];

/** «Cursos 7 de 9 · Ventas 0 de 1»: dónde está recortado. */
export const byGroup = (options: PermissionInfo[], role: RoleInfo) =>
  [...new Set(options.map((p) => p.group))]
    .map((group) => {
      const all = options.filter((p) => p.group === group);
      return t.group(
        group,
        all.filter((p) => role.permissions.includes(p.code)).length,
        all.length,
      );
    })
    .join(' · ');

/** Qué permite un rol, en una línea. */
export function summary(catalog: PermissionInfo[], role: RoleInfo): string {
  const options = forKind(catalog, role.base_role);
  return role.permissions.length < options.length
    ? byGroup(options, role)
    : t.count(options.length, options.length);
}

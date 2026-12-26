import { createContext, useContext } from 'react';

/** Lo que un rol puede tener o no. El servidor lo comprueba siempre; aquí solo se deja de mostrar lo que no serviría. */
export type Permission =
  | 'courses.edit'
  | 'courses.enroll'
  | 'groups.manage'
  | 'attendance.take'
  | 'calendar.edit'
  | 'bank.edit'
  | 'exams.manage'
  | 'grades.change'
  | 'reports.view'
  | 'certificates.manage'
  | 'rewards.manage'
  | 'announcements.send'
  | 'messages.send'
  | 'support.manage'
  | 'sales.manage'
  | 'people.manage'
  | 'roles.manage'
  | 'institution.manage'
  | 'audit.view';

/** Null: su rol no tiene límites. */
export const Permissions = createContext<Permission[] | null>(null);

export const allows = (permissions: Permission[] | null | undefined, permission: Permission) =>
  permissions == null || permissions.includes(permission);

/** Quién está usando la plataforma. Separa lo que cada persona deja a medias en un mismo navegador. */
export const PersonId = createContext('');

/** Si quien mira es de la administración. Las ventas son solo suyas, aunque el rol del docente no tenga límites. */
export const Office = createContext(true);

export function useMay(permission: Permission): boolean {
  const office = useContext(Office);
  const permissions = useContext(Permissions);
  return (permission !== 'sales.manage' || office) && allows(permissions, permission);
}

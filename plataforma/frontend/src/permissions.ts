import { createContext, useContext } from 'react';

/** Lo que un rol puede tener o no. El servidor lo comprueba siempre; aquí solo se deja de mostrar lo que no serviría. */
export type Permission =
  | 'courses.create'
  | 'courses.edit'
  | 'courses.publish'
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

/** Lo que cambia un curso o a su gente. */
const CHANGES: Permission[] = [
  'courses.create',
  'courses.edit',
  'courses.publish',
  'courses.enroll',
  'bank.edit',
  'exams.manage',
  'certificates.manage',
];
const FOR_TEACHERS: Permission[] = [
  ...CHANGES,
  'attendance.take',
  'calendar.edit',
  'grades.change',
  'reports.view',
  'rewards.manage',
  'announcements.send',
  'messages.send',
];
/** Lo que le queda a alguien dentro de un curso según su papel ahí. El mismo recorte que hace el servidor. */
export function within(
  permissions: Permission[] | null,
  role: 'TEACHER' | 'ASSISTANT' | 'TUTOR' | null | undefined,
): Permission[] | null {
  if (role !== 'ASSISTANT' && role !== 'TUTOR') return permissions;
  const left =
    role === 'ASSISTANT'
      ? FOR_TEACHERS.filter((p) => !CHANGES.includes(p))
      : (['reports.view', 'announcements.send', 'messages.send'] satisfies Permission[]);
  return left.filter((p) => allows(permissions, p));
}

/** Quién está usando la plataforma. Separa lo que cada persona deja a medias en un mismo navegador. */
export const PersonId = createContext('');

/** Solo de la administración, aunque el rol del docente no tenga límites. */
const OFFICE_ONLY: Permission[] = ['sales.manage', 'institution.manage'];

/** Si quien mira es de la administración. */
export const Office = createContext(true);

export function useMay(permission: Permission): boolean {
  const office = useContext(Office);
  const permissions = useContext(Permissions);
  return (office || !OFFICE_ONLY.includes(permission)) && allows(permissions, permission);
}

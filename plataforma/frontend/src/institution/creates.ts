import {
  BookOpen,
  CalendarDays,
  FileQuestion,
  ListChecks,
  type LucideIcon,
  Megaphone,
  ShoppingCart,
  Sparkles,
  TicketPercent,
  Timer,
  Upload,
  UserPlus,
} from 'lucide-react';

import { allows, type Permission } from '../permissions';
import { type Feature, PLAIN, say, type Template, uses } from '../template';
import type { Me, Role } from './api';
import { texts } from './texts';

type Kind = keyof typeof texts.shell.creates;

export interface Creation {
  kind: Kind;
  label: string;
  icon: LucideIcon;
  /** A qué pantalla lleva. Null: primero hay que elegir un curso. */
  path: string | null;
  /** A qué parte del curso elegido. */
  tail: string;
  /** Al llegar abre su formulario. */
  open: boolean | string;
}

const all: {
  kind: Kind;
  icon: LucideIcon;
  path: string | null;
  tail?: string;
  need: Permission;
  open?: boolean | string;
  feature?: Feature;
  /** Solo si se puede crear con IA. */
  ai?: true;
  only?: Role;
}[] = [
  { kind: 'course', icon: BookOpen, path: '/cursos/nuevo', need: 'courses.create' },
  {
    kind: 'aiCourse',
    icon: Sparkles,
    path: '/cursos/crear-con-ia',
    need: 'courses.create',
    ai: true,
  },
  {
    kind: 'mock',
    icon: Timer,
    path: null,
    tail: '/evaluaciones/simulacros',
    need: 'exams.manage',
    open: 'mock',
    feature: 'mocks',
  },
  {
    kind: 'person',
    icon: UserPlus,
    path: '/usuarios',
    need: 'people.manage',
    only: 'COORDINATOR',
    open: true,
  },
  {
    kind: 'list',
    icon: Upload,
    path: '/usuarios',
    need: 'people.manage',
    only: 'COORDINATOR',
    open: 'list',
  },
  {
    kind: 'sale',
    icon: ShoppingCart,
    path: '/ventas',
    need: 'sales.manage',
    only: 'COORDINATOR',
    open: true,
    feature: 'sales',
  },
  // La pregunta empieza por elegir su tipo. El administrador la escribe desde el banco.
  { kind: 'question', icon: FileQuestion, path: '/tipos', need: 'bank.edit', only: 'TEACHER' },
  { kind: 'exam', icon: ListChecks, path: null, need: 'courses.edit', only: 'TEACHER' },
  {
    kind: 'announcement',
    icon: Megaphone,
    path: '/anuncios',
    need: 'announcements.send',
    open: true,
  },
  { kind: 'event', icon: CalendarDays, path: '/calendario', need: 'calendar.edit', open: true },
  {
    kind: 'coupon',
    icon: TicketPercent,
    path: '/ventas/cupones',
    need: 'sales.manage',
    only: 'COORDINATOR',
    open: true,
    feature: 'sales',
  },
  { kind: 'exam', icon: ListChecks, path: null, need: 'courses.edit', only: 'COORDINATOR' },
];

/** Lo que esa persona puede crear, en el orden del prototipo. */
export function createsOf(
  { role, permissions }: Pick<Me, 'role' | 'permissions'>,
  template: Template = PLAIN,
): Creation[] {
  if (role !== 'TEACHER' && role !== 'COORDINATOR') return [];
  return all
    .filter(
      (c) =>
        allows(permissions, c.need) &&
        (c.only === undefined || c.only === role) &&
        (!c.ai || template.ai === true) &&
        (c.feature === undefined || uses(template, c.feature)),
    )
    .map(({ kind, icon, path, tail = '', open = false }) => ({
      kind,
      icon,
      path,
      tail,
      open,
      label: say(template, texts.shell.creates[kind]),
    }));
}

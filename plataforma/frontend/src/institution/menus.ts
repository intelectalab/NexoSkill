import {
  Award,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  CalendarCheck,
  ChartColumn,
  ClipboardList,
  Clock,
  Database,
  GraduationCap,
  Home,
  LayoutDashboard,
  Library,
  type LucideIcon,
  Map,
  Megaphone,
  MessageCircle,
  Palette,
  Shapes,
  ShoppingBag,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Upload,
  Users,
  UsersRound,
} from 'lucide-react';

import { allows, type Permission } from '../permissions';
import { type Feature, PLAIN, say, type Template, uses } from '../template';
import type { Me, Role } from './api';

export interface MenuItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Qué muestra, para el inicio. */
  about: string;
  /** Fuera del menú: se llega por los atajos, el buscador y «Crear». */
  aside?: boolean;
}

/** Lo que hace falta para que esa pantalla sirva de algo. */
const needs: Partial<Record<Role, Record<string, Permission>>> = {
  TEACHER: {
    '/por-calificar': 'grades.change',
    '/tipos': 'bank.edit',
    '/alumnos': 'reports.view',
    '/avance': 'reports.view',
  },
  COORDINATOR: {
    '/alumnos': 'people.manage',
    '/docentes': 'people.manage',
    '/secciones': 'groups.manage',
    '/avance': 'reports.view',
    '/apariencia': 'institution.manage',
  },
};

/** De qué opción de la plantilla es cada pantalla. */
const belongs: Partial<Record<Role, Record<string, Feature>>> = {
  STUDENT: {
    '/mi-ruta': 'path',
    '/practicar': 'practice',
    '/retos': 'rewards',
    '/simulacros': 'mocks',
    '/notas': 'grades',
    '/certificados': 'certificates',
    '/catalogo': 'sales',
  },
  TEACHER: { '/retos': 'rewards', '/simulacros': 'mocks', '/mensajes': 'families' },
  COORDINATOR: { '/retos': 'rewards', '/simulacros': 'mocks' },
  PARENT: { '/horario': 'timetable' },
};

const home = (about: string): MenuItem => ({ path: '/', label: 'Inicio', icon: Home, about });
const calendar: MenuItem = {
  path: '/calendario',
  label: 'Calendario',
  icon: CalendarDays,
  about: 'Clases, entregas y evaluaciones del mes.',
};

/** Los cuatro menús aprobados, en su orden. Una opción nueva primero busca dentro de qué pantalla va. */
export const menus: Record<Role, MenuItem[]> = {
  STUDENT: [
    home('Lo que te toca hoy y tu avance.'),
    {
      path: '/cursos',
      label: 'Mis cursos',
      icon: BookOpen,
      about: 'Tus cursos, con su contenido y actividades.',
    },
    {
      path: '/mi-ruta',
      label: 'Mi ruta',
      icon: Map,
      about: 'Tu avance, tema por tema, como un camino.',
    },
    {
      path: '/practicar',
      label: 'Practicar',
      icon: Target,
      about: 'Ejercicios por tema, en cinco niveles.',
    },
    {
      path: '/retos',
      label: 'Retos e insignias',
      icon: Trophy,
      about: 'Tus puntos, los retos con premio y lo que ganaste.',
    },
    {
      path: '/simulacros',
      label: 'Simulacros',
      icon: Timer,
      about: 'Exámenes de práctica con el tiempo y el puntaje de uno real.',
    },
    { path: '/notas', label: 'Mis notas', icon: BadgeCheck, about: 'Tus notas de cada curso.' },
    calendar,
    {
      path: '/certificados',
      label: 'Mis certificados',
      icon: Award,
      about: 'Los certificados de los cursos que terminaste.',
    },
    {
      path: '/catalogo',
      label: 'Comprar cursos',
      icon: ShoppingBag,
      about: 'Los cursos que puedes llevar y tus compras.',
    },
  ],
  TEACHER: [
    {
      path: '/',
      label: 'Panel',
      icon: LayoutDashboard,
      about: 'Lo que espera por ti.',
    },
    { path: '/cursos', label: 'Mis cursos', icon: BookOpen, about: 'Los cursos que dictas.' },
    {
      path: '/por-calificar',
      label: 'Por calificar',
      icon: Upload,
      about: 'Tareas y respuestas abiertas de todos tus cursos.',
    },
    {
      path: '/banco',
      label: 'Banco general',
      icon: Database,
      about: 'Tus preguntas, para usarlas en cualquier curso.',
    },
    {
      path: '/alumnos',
      label: 'Mis alumnos',
      icon: GraduationCap,
      about: 'Quién avanza y quién necesita ayuda.',
    },
    calendar,
    {
      path: '/anuncios',
      label: 'Anuncios',
      icon: Megaphone,
      about: 'Avisa a tus cursos.',
    },
    {
      path: '/mensajes',
      label: 'Mensajes',
      icon: MessageCircle,
      about: 'Lo que hablas con las familias.',
    },
    {
      path: '/avance',
      label: 'Avance del curso',
      icon: ChartColumn,
      about: 'Hasta dónde llega cada grupo.',
    },
    {
      path: '/simulacros',
      label: 'Simulacros',
      icon: Timer,
      about: 'Exámenes de práctica por áreas, para tus alumnos.',
      aside: true,
    },
    {
      path: '/retos',
      label: 'Retos e insignias',
      icon: Trophy,
      about: 'Lo que tus alumnos ganan al aprender.',
      aside: true,
    },
    {
      path: '/tipos',
      label: 'Tipos de actividad',
      icon: Shapes,
      about: 'Los 58 tipos, para probarlos y crear los tuyos.',
      aside: true,
    },
  ],
  COORDINATOR: [
    home('Alumnos, docentes y cursos de la institución.'),
    {
      path: '/cursos',
      label: 'Cursos',
      icon: BookOpen,
      about: 'Todos los cursos de la institución.',
    },
    {
      path: '/banco',
      label: 'Banco de preguntas',
      icon: Library,
      about: 'El banco general, que comparten los cursos.',
    },
    {
      path: '/retos',
      label: 'Retos e insignias',
      icon: Trophy,
      about: 'Lo que los alumnos ganan al aprender.',
    },
    {
      path: '/simulacros',
      label: 'Simulacros',
      icon: Timer,
      about: 'Exámenes de práctica por áreas, para los alumnos.',
    },
    { path: '/alumnos', label: 'Alumnos', icon: GraduationCap, about: '' },
    { path: '/docentes', label: 'Docentes', icon: UsersRound, about: '' },
    {
      path: '/secciones',
      label: 'Secciones',
      icon: Users,
      about: 'Grupos de alumnos con fecha, como «4.º A 2027».',
    },
    {
      path: '/avance',
      label: 'Avance y riesgo',
      icon: TrendingUp,
      about: 'Quién avanza y quién necesita ayuda.',
    },
    { path: '/apariencia', label: 'Apariencia', icon: Palette, about: '' },
  ],
  PARENT: [
    home('Cómo va y qué tiene por entregar.'),
    {
      path: '/avances',
      label: 'Notas y avances',
      icon: TrendingUp,
      about: 'Sus notas y lo que terminó de cada curso.',
    },
    { path: '/asistencia', label: 'Asistencia', icon: CalendarCheck, about: 'Día por día.' },
    {
      path: '/horario',
      label: 'Horario',
      icon: Clock,
      about: 'Sus clases de la semana.',
    },
    { path: '/tareas', label: 'Tareas', icon: ClipboardList, about: 'Lo que tiene por entregar.' },
    {
      path: '/mensajes',
      label: 'Mensajes',
      icon: MessageCircle,
      about: 'Habla con sus docentes y con la institución.',
    },
    {
      path: '/anuncios',
      label: 'Anuncios',
      icon: Megaphone,
      about: 'Lo que avisa la institución.',
    },
  ],
};

type Who = Pick<Me, 'role' | 'permissions'>;

/** El menú de alguien: sus pantallas, sin las que van aparte. */
export const menuOf = (who: Who, template: Template = PLAIN) =>
  screensOf(who, template).filter((item) => !item.aside);

/** Todas las pantallas de su tipo de cuenta, sin lo que su rol no permite ni lo que su institución apagó. */
export function screensOf({ role, permissions }: Who, template: Template = PLAIN): MenuItem[] {
  return menus[role]
    .filter(({ path }) => {
      const need = needs[role]?.[path];
      const feature = belongs[role]?.[path];
      return (
        (need === undefined || allows(permissions, need)) &&
        (feature === undefined || uses(template, feature))
      );
    })
    .map((item) => ({
      ...item,
      label: say(template, item.label),
      about: say(template, item.about),
    }));
}

/**
 * Una dirección que no es de su menú lleva al inicio. Lo que la institución apagó no está en el menú,
 * pero abre igual: puede venir de un aviso o de un correo.
 */
export function itemFor(me: Who, path: string, template: Template = PLAIN): MenuItem {
  const items = screensOf(me, { ...template, off: [] });
  return (
    items.find((item) => item.path === path) ??
    items.find((item) => item.path !== '/' && path.startsWith(`${item.path}/`)) ??
    (items[0] as MenuItem)
  );
}

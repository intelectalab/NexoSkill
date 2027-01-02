import {
  Award,
  BadgeCheck,
  Blocks,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  CircleUserRound,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CreditCard,
  Database,
  FileCheck,
  FileWarning,
  Filter,
  FlaskConical,
  Gamepad2,
  Gauge,
  Globe,
  GraduationCap,
  IdCard,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Link2,
  type LucideIcon,
  Mail,
  Map,
  MapPin,
  Medal,
  Megaphone,
  MessageSquareShare,
  MessageCircle,
  Network,
  Notebook,
  Package,
  PackageOpen,
  Palette,
  Plug,
  Presentation,
  Ruler,
  ScanQrCode,
  ScrollText,
  Settings2,
  Shapes,
  ShoppingCart,
  Sparkles,
  SwatchBook,
  Tag,
  TicketPercent,
  TrendingUp,
  Upload,
  UserRound,
  Users,
  UsersRound,
  Wallet,
} from 'lucide-react';

import { allows, type Permission } from '../permissions';
import { VISIT_SCREENS } from '../support/visit';
import { type Feature, PLAIN, say, type Template, uses } from '../template';
import type { Level } from '../theme/level';
import type { Me, Role } from './api';

/** Los grupos del menú de la administración. Los demás roles ven una lista corta, sin grupos. */
export type Group = 'sell' | 'academic' | 'people' | 'support' | 'settings';

interface Screen {
  icon: LucideIcon;
  label: string;
  /** Qué muestra, para el buscador. */
  about: string;
  /** Lo que hace falta para que esa pantalla sirva de algo. */
  need?: Permission;
  /** De qué opción de la plantilla es. */
  feature?: Feature;
  /** Solo en la cuenta personal de un docente, o solo fuera de ella. */
  only?: 'personal' | 'institution';
  /** En qué tipos de institución existe; sin escribirlo, en todos. */
  levels?: Level[];
  /** Solo donde se puede crear con IA. Quien administra la ve siempre: desde ahí conecta la cuenta propia. */
  ai?: true;
}

export interface MenuItem extends Screen {
  path: string;
  group?: Group;
  /** Fuera del menú: se llega desde otra pantalla, el buscador o «Crear». */
  aside?: boolean;
}

const calendar: Screen = {
  icon: CalendarDays,
  label: 'Calendario',
  about: 'Clases, entregas y evaluaciones del mes.',
};
/** Donde se cobra cada mes: lo paga la familia, o el estudiante. */
const FAMILY_PAYS: Level[] = ['KINDER', 'PRIMARY', 'SCHOOL'];
const STUDENT_PAYS: Level[] = ['HIGHER', 'CENTER'];
const announcements: Screen = {
  icon: Megaphone,
  label: 'Anuncios',
  about: 'Lo que avisa la institución.',
};
const timetable: Screen = {
  icon: Clock,
  label: 'Horario',
  about: 'Las clases de la semana.',
  feature: 'timetable',
};

/** La familia tiene otra, la de su hijo. Un docente la abre desde el buscador: lo de cada curso está dentro del curso. */
const attendance: Screen = {
  icon: CalendarCheck,
  label: 'Asistencia',
  about: 'Quién falta más, y cómo va cada curso y cada docente.',
  need: 'reports.view',
  only: 'institution',
};

/** La abre quien pasa lista, y también el QR de un carné leído con la cámara del teléfono. */
const scan: Screen = {
  icon: ScanQrCode,
  label: 'Escanear carnés',
  about: 'Marca la asistencia de quien llega, con la cámara o con su código.',
  need: 'attendance.take',
  only: 'institution',
};

const credits: Screen = {
  icon: Sparkles,
  label: 'Inteligencia artificial',
  about: 'Crear cursos, material y preguntas con IA, y los créditos que quedan.',
  ai: true,
};

/** Todas las pantallas de cada tipo de cuenta. Una nueva primero busca dentro de cuál de estas va. */
const screens: Record<Role, Record<string, Screen>> = {
  STUDENT: {
    '/': { icon: LayoutDashboard, label: 'Inicio', about: 'Lo que te toca hoy y tu avance.' },
    '/cursos': { icon: BookOpen, label: 'Mis cursos', about: 'Tus cursos y sus actividades.' },
    '/catalogo': {
      icon: Tag,
      label: 'Explorar cursos',
      about: 'Los cursos que puedes llevar.',
      feature: 'sales',
    },
    '/calendario': calendar,
    '/notas': {
      icon: BadgeCheck,
      label: 'Mis notas',
      about: 'Tus notas de cada curso.',
      feature: 'grades',
    },
    '/certificados': {
      icon: Award,
      label: 'Mis certificados',
      about: 'Los certificados de los cursos que terminaste.',
      feature: 'certificates',
    },
    '/anuncios': announcements,
    '/catalogo/compras': {
      icon: CreditCard,
      label: 'Mis compras',
      about: 'Lo que compraste y tus pagos.',
      feature: 'sales',
    },
    '/pagos': {
      icon: Wallet,
      label: 'Mis pagos',
      about: 'Lo que pagas cada mes.',
      levels: STUDENT_PAYS,
    },
    '/mi-ruta': {
      icon: Map,
      label: 'Mis temas',
      about: 'Tu avance, tema por tema, como un camino.',
      feature: 'path',
    },
    '/horario': timetable,
  },
  TEACHER: {
    '/': { icon: LayoutDashboard, label: 'Inicio', about: 'Lo que espera por ti.' },
    '/cursos': { icon: BookOpen, label: 'Mis cursos', about: 'Los cursos que dictas.' },
    '/aulas': {
      icon: Users,
      label: 'Mis aulas',
      about: 'El ingreso con dibujos y los juegos de cada aula.',
    },
    '/por-calificar': {
      icon: Upload,
      label: 'Por calificar',
      about: 'Tareas y respuestas abiertas de todos tus cursos.',
      need: 'grades.change',
    },
    '/banco': {
      icon: Database,
      label: 'Banco de preguntas',
      about: 'Tus preguntas, para usarlas en cualquier curso.',
    },
    '/alumnos': {
      icon: GraduationCap,
      label: 'Mis alumnos',
      about: 'Quién avanza y quién necesita ayuda.',
      need: 'reports.view',
    },
    '/calendario': calendar,
    '/anuncios': { ...announcements, about: 'Avisa a tus cursos.' },
    '/mensajes': {
      icon: MessageCircle,
      label: 'Mensajes',
      about: 'Lo que hablas con las familias.',
      feature: 'families',
    },
    '/avance': {
      icon: ChartColumn,
      label: 'Avance del curso',
      about: 'Hasta dónde llega cada grupo.',
      need: 'reports.view',
    },
    '/retos': {
      icon: Medal,
      label: 'Retos e insignias',
      about: 'Lo que tus alumnos ganan al aprender.',
      feature: 'rewards',
    },
    '/tipos': {
      icon: Shapes,
      label: 'Tipos de actividad',
      about: 'Todos los tipos, para probarlos y crear los tuyos.',
      need: 'bank.edit',
    },
    '/presentar': {
      icon: Presentation,
      label: 'Presentar a mi institución',
      about: 'Una página con lo que lograste con tus alumnos.',
      only: 'personal',
    },
    '/certificados': {
      icon: Award,
      label: 'Mis certificados',
      about: 'Los que recibiste por tu trabajo en un curso.',
      feature: 'certificates',
    },
    '/llevar-cursos': {
      icon: PackageOpen,
      label: 'Llevar mis cursos',
      about: 'Copiarlos a la institución donde enseñas.',
      only: 'personal',
    },
    '/asistencia': { ...attendance, about: 'Quién falta más en tus cursos.' },
    '/escanear': scan,
    '/creditos-ia': credits,
    '/plan-y-consumo': {
      icon: Gauge,
      label: 'Mi plan',
      about: 'Qué trae tu cuenta y cuánto usas.',
      only: 'personal',
    },
    '/horario': timetable,
  },
  PARENT: {
    '/': { icon: LayoutDashboard, label: 'Inicio', about: 'Cómo va y qué tiene por entregar.' },
    '/avances': {
      icon: TrendingUp,
      label: 'Notas y avances',
      about: 'Sus notas y lo que terminó de cada curso.',
    },
    '/agenda': { icon: Notebook, label: 'Agenda del día', about: 'Cómo le fue hoy.' },
    '/tareas': { icon: ClipboardList, label: 'Tareas', about: 'Lo que tiene por entregar.' },
    '/asistencia': { icon: CalendarCheck, label: 'Asistencia', about: 'Día por día.' },
    '/calendario': { ...calendar, about: 'Sus tareas, clases y fechas.' },
    '/horario': { ...timetable, about: 'Sus clases de la semana.' },
    '/pagos': {
      icon: Wallet,
      label: 'Pagos',
      about: 'Lo que se paga cada mes, y lo que ya pagaste.',
      levels: FAMILY_PAYS,
    },
    '/anuncios': announcements,
    '/mensajes': {
      icon: MessageCircle,
      label: 'Mensajes',
      about: 'Habla con sus docentes y con la institución.',
    },
  },
  COORDINATOR: {
    '/': { icon: LayoutDashboard, label: 'Inicio', about: 'Cómo va la institución.' },
    '/calendario': { ...calendar, about: 'Feriados, reuniones y fechas de toda la institución.' },
    '/anuncios': { ...announcements, about: 'Escribe a toda la institución o a un curso.' },
    '/avisos-emergentes': {
      icon: MessageSquareShare,
      label: 'Avisos emergentes',
      about: 'Promociones que salen encima de la pantalla, a quien tú elijas.',
      need: 'announcements.send',
    },
    '/ventas/precios': {
      icon: Tag,
      label: 'Precios de los cursos',
      about: 'Cuánto cuesta cada curso y cuáles se ven.',
      need: 'sales.manage',
      feature: 'sales',
    },
    '/cursos/rutas': {
      icon: Map,
      label: 'Rutas de cursos',
      about: 'Cursos en orden, para quien no sabe por dónde empezar.',
      need: 'courses.edit',
    },
    '/ventas/planes': {
      icon: CreditCard,
      label: 'Suscripciones',
      about: 'Los planes por mes y quién los tiene.',
      need: 'sales.manage',
      feature: 'sales',
    },
    '/ventas/paquetes': {
      icon: Package,
      label: 'Paquetes',
      about: 'Varios cursos por un solo precio.',
      need: 'sales.manage',
      feature: 'sales',
    },
    '/ventas': {
      icon: ShoppingCart,
      label: 'Ventas y pagos',
      about: 'Los pagos por confirmar y lo que se vendió.',
      need: 'sales.manage',
      feature: 'sales',
    },
    '/ventas/cuotas': {
      icon: CalendarClock,
      label: 'Cuotas por cobrar',
      about: 'Las vencidas, las que vienen y las pagadas.',
      need: 'sales.manage',
      feature: 'sales',
    },
    '/ventas/mensualidades': {
      icon: Wallet,
      label: 'Mensualidades',
      about: 'El cobro que se repite cada mes: quién pagó y quién falta.',
      need: 'sales.manage',
      levels: [...FAMILY_PAYS, ...STUDENT_PAYS],
    },
    '/ventas/empresas': {
      icon: Building2,
      label: 'Empresas cliente',
      about: 'Las empresas que inscriben a su personal.',
      need: 'sales.manage',
      feature: 'sales',
    },
    '/ventas/cupones': {
      icon: TicketPercent,
      label: 'Cupones',
      about: 'Descuentos con un código.',
      need: 'sales.manage',
      feature: 'sales',
    },
    '/ventas/prospectos': {
      icon: Filter,
      label: 'Interesados',
      about: 'Quienes preguntaron y todavía no compran.',
      need: 'sales.manage',
      feature: 'sales',
    },
    '/cursos': { icon: BookOpen, label: 'Cursos', about: 'Todos los cursos de la institución.' },
    '/banco': {
      icon: Database,
      label: 'Banco de preguntas',
      about: 'Las preguntas que comparten los cursos.',
    },
    '/capacitacion': {
      icon: ClipboardCheck,
      label: 'Asignaciones',
      about: 'Los cursos que le pides a tu gente, con fecha límite.',
      need: 'courses.enroll',
      feature: 'training',
    },
    '/capacitacion/areas': {
      icon: Network,
      label: 'Cumplimiento',
      about: 'Quién completó la capacitación obligatoria, por área.',
      need: 'courses.enroll',
      feature: 'training',
    },
    '/capacitacion/registro': {
      icon: FileCheck,
      label: 'Registro para inspección',
      about: 'El registro de capacitación, para imprimirlo o llevarlo en Excel.',
      need: 'reports.view',
      feature: 'training',
    },
    '/secciones': {
      icon: Users,
      label: 'Secciones',
      about: 'Grupos de alumnos con fecha, como «4.º A 2027».',
      need: 'groups.manage',
    },
    '/horario': {
      icon: Clock,
      label: 'Horarios',
      about: 'La semana de cada docente.',
      feature: 'timetable',
    },
    '/certificados': {
      icon: Award,
      label: 'Certificados',
      about: 'Cómo se ven y a quiénes se dieron.',
      need: 'certificates.manage',
      feature: 'certificates',
    },
    '/retos/insignias': {
      icon: Medal,
      label: 'Retos e insignias',
      about: 'Lo que los alumnos ganan al aprender.',
      feature: 'rewards',
    },
    '/retos': {
      icon: Gamepad2,
      label: 'Retos',
      about: 'Retos con premio para los alumnos.',
      feature: 'rewards',
    },
    '/alumnos': {
      icon: GraduationCap,
      label: 'Alumnos',
      about: 'Agregarlos uno por uno o con una lista.',
      need: 'people.manage',
    },
    '/docentes': {
      icon: UserRound,
      label: 'Docentes',
      about: 'Quienes dictan los cursos.',
      need: 'people.manage',
    },
    '/familias': {
      icon: UsersRound,
      label: 'Familias',
      about: 'Las madres, los padres y los apoderados.',
      need: 'people.manage',
      feature: 'families',
    },
    '/mensajes': {
      icon: MessageCircle,
      label: 'Mensajes',
      about: 'Lo que las familias le escriben a la institución.',
      feature: 'families',
    },
    '/usuarios': {
      icon: CircleUserRound,
      label: 'Usuarios',
      about: 'Alumnos, docentes y administración en una sola lista, con sus filtros.',
      need: 'people.manage',
    },
    '/carnes': {
      icon: IdCard,
      label: 'Carnés',
      about: 'El carné con QR de cada alumno: imprimirlo, cambiarlo o anularlo.',
      need: 'people.manage',
    },
    '/escanear': scan,
    '/roles': {
      icon: KeyRound,
      label: 'Roles y permisos',
      about: 'Qué puede hacer cada docente y cada administrador.',
      need: 'roles.manage',
    },
    '/traslados': {
      icon: PackageOpen,
      label: 'Cursos de tus docentes',
      about: 'Lo que un docente quiere traer de su cuenta personal.',
      need: 'courses.edit',
    },
    '/avance': {
      icon: ChartColumn,
      label: 'Avance',
      about: 'Quién avanza y quién necesita ayuda.',
      need: 'reports.view',
    },
    '/asistencia': attendance,
    '/auditoria': {
      icon: ScrollText,
      label: 'Historial',
      about: 'Los cambios: quién hizo qué, y cuándo.',
      need: 'audit.view',
    },
    '/soporte': {
      icon: MessageCircle,
      label: 'Consultas',
      about: 'Las consultas de alumnos, familias y docentes.',
      need: 'support.manage',
    },
    '/reclamaciones': {
      icon: FileWarning,
      label: 'Reclamaciones',
      about: 'El libro de reclamaciones.',
      need: 'support.manage',
    },
    '/plantilla': {
      icon: SwatchBook,
      label: 'Tipo de institución',
      about: 'El tipo de institución, el ingreso, las palabras y el inicio de los alumnos.',
      need: 'institution.manage',
    },
    '/modulos': {
      icon: Blocks,
      label: 'Funciones',
      about: 'Enciende solo lo que usa tu institución.',
      need: 'institution.manage',
    },
    '/integraciones': {
      icon: Plug,
      label: 'Conexiones',
      about: 'Con qué está conectada: cobros, Moodle y herramientas externas.',
      need: 'institution.manage',
    },
    '/institucion': {
      icon: Landmark,
      label: 'Institución',
      about: 'El nombre, los datos, quién crea su cuenta y la zona horaria.',
      need: 'institution.manage',
    },
    '/cursos/escala': {
      icon: Ruler,
      label: 'Escala de notas',
      about: 'Sobre 20, sobre 10 o con letras, y con cuánto se aprueba.',
      need: 'institution.manage',
    },
    '/pagina-publica': {
      icon: Globe,
      label: 'Página pública',
      about: 'Lo que ve cualquiera antes de ingresar.',
      need: 'institution.manage',
    },
    '/sedes': {
      icon: MapPin,
      label: 'Sedes',
      about: 'Los locales de la institución.',
      need: 'institution.manage',
      feature: 'campuses',
    },
    '/apariencia': {
      icon: Palette,
      label: 'Logo y colores',
      about: 'El logo, los colores, la letra y el diseño.',
      need: 'institution.manage',
    },
    '/estilos': {
      icon: Shapes,
      label: 'Estilos de las preguntas',
      about:
        'Los colores con que se ven los cuestionarios, las actividades y las partidas en vivo.',
      need: 'institution.manage',
    },
    '/correos': {
      icon: Mail,
      label: 'Correos',
      about: 'Los automáticos, que se envían solos: su texto, y cuáles van apagados.',
      need: 'institution.manage',
    },
    '/herramientas': {
      icon: FlaskConical,
      label: 'Herramientas externas',
      about: 'Laboratorios y simuladores que se abren desde un curso y mandan la nota solas.',
      need: 'institution.manage',
    },
    '/moodle': {
      icon: Link2,
      label: 'Conexión con Moodle',
      about: 'El alumno entra desde su curso de siempre y la nota vuelve sola.',
      need: 'institution.manage',
    },
    '/creditos-ia': credits,
    '/plan-y-consumo': {
      icon: Gauge,
      label: 'Plan y consumo',
      about: 'Qué trae el plan de la institución, cuánto se usa y cuándo se renueva.',
      need: 'institution.manage',
    },
  },
};

/** Una entrada: su dirección o, si en ese tipo de institución se llama distinto, también su nombre. */
type Entry = string | readonly [path: string, label: string];

const student: Record<Level, Entry[]> = {
  KINDER: ['/', '/cursos', '/calendario', '/anuncios'],
  PRIMARY: ['/', '/cursos', '/calendario', '/notas', '/certificados', '/anuncios'],
  SCHOOL: ['/', '/cursos', '/calendario', '/notas', '/certificados', '/anuncios'],
  ACADEMY: [
    ['/', 'Mi ruta'],
    '/cursos',
    '/catalogo',
    '/calendario',
    ['/mi-ruta', 'Mis avances'],
    '/certificados',
    ['/catalogo/compras', 'Mi plan'],
  ],
  CENTER: [
    ['/', 'Mi ruta'],
    '/cursos',
    '/catalogo',
    '/calendario',
    ['/mi-ruta', 'Mis avances'],
    '/certificados',
    '/catalogo/compras',
    '/pagos',
  ],
  HIGHER: [
    '/',
    '/cursos',
    '/calendario',
    '/notas',
    '/certificados',
    '/anuncios',
    '/pagos',
    '/catalogo/compras',
  ],
  COMPANY: [['/', 'Mi capacitación'], '/cursos', '/calendario', '/certificados', '/anuncios'],
};

const teaches = (list: Entry[]): Entry[] => [
  '/',
  '/cursos',
  '/por-calificar',
  '/banco',
  ...list,
  '/creditos-ia',
];
const instructor = teaches([
  '/alumnos',
  '/calendario',
  '/anuncios',
  ['/mensajes', 'Mensajes'],
  '/avance',
]);
const schoolTeacher = teaches(['/alumnos', '/calendario', '/anuncios', '/mensajes', '/avance']);
const teacher: Record<Level, Entry[]> = {
  KINDER: [
    ['/', 'Hoy en el aula'],
    '/cursos',
    '/aulas',
    '/por-calificar',
    '/banco',
    '/calendario',
    '/anuncios',
    ['/mensajes', 'Mensajes'],
    '/creditos-ia',
  ],
  PRIMARY: schoolTeacher,
  SCHOOL: schoolTeacher,
  ACADEMY: teaches(['/calendario', '/anuncios', '/avance']),
  CENTER: instructor,
  HIGHER: instructor,
  COMPANY: instructor,
};

/** Un docente por su cuenta: sus cursos, sus resultados y cómo llevarlos a donde enseña. */
const onTheirOwn: Entry[] = [
  '/',
  '/cursos',
  '/banco',
  '/por-calificar',
  ['/avance', 'Avance de tus alumnos'],
  '/calendario',
  '/presentar',
  '/llevar-cursos',
  '/creditos-ia',
  '/plan-y-consumo',
];

const parentAtSchool: Entry[] = [
  '/',
  '/avances',
  '/tareas',
  '/asistencia',
  '/calendario',
  '/horario',
  '/pagos',
  '/anuncios',
  '/mensajes',
];
const parent = (level: Level): Entry[] =>
  level === 'KINDER'
    ? [
        '/',
        ['/avances', 'Cómo avanza'],
        '/agenda',
        '/asistencia',
        ['/tareas', 'Jugar en casa'],
        '/calendario',
        '/horario',
        '/pagos',
        '/anuncios',
        '/mensajes',
      ]
    : parentAtSchool;

/** Lo que se vende y lo que se cobra, juntos: primero lo de cada día. */
const sells = (level: Level): Entry[] => [
  '/ventas',
  '/ventas/cuotas',
  '/ventas/mensualidades',
  ['/ventas/precios', 'Cursos y precios'],
  // Donde el acceso no se corta por una deuda no hay planes por mes
  ...(FAMILY_PAYS.includes(level) ? [] : ['/ventas/planes']),
  '/ventas/paquetes',
  '/ventas/cupones',
  '/ventas/prospectos',
  '/avisos-emergentes',
  '/ventas/empresas',
];
const attends: Entry[] = ['/soporte', '/reclamaciones'];
/** Moodle y las herramientas externas se abren desde «Conexiones». */
const settings: Entry[] = [
  '/institucion',
  '/apariencia',
  '/pagina-publica',
  '/plantilla',
  '/modulos',
  '/cursos/escala',
  '/sedes',
  '/correos',
  '/integraciones',
  '/creditos-ia',
  '/plan-y-consumo',
  '/auditoria',
];
const accounts: Entry[] = ['/usuarios', '/roles'];
// Alumnos y docentes son la misma lista, con otro filtro puesto: sus direcciones abren igual
const everyone: Entry[] = ['/usuarios', '/familias', '/mensajes', '/carnes', '/escanear', '/roles'];
const assigning: Entry[] = ['/capacitacion', '/capacitacion/areas', '/capacitacion/registro'];
const prizes: Entry[] = ['/certificados', '/retos/insignias'];
type Office = Record<'academic' | 'people', Entry[]>;

const campus = (sections: Entry): Office => ({
  academic: [
    '/cursos',
    '/avance',
    '/asistencia',
    '/banco',
    sections,
    '/horario',
    '/cursos/rutas',
    ...prizes,
  ],
  people: everyone,
});
const courses: Office = {
  academic: ['/cursos', '/avance', '/asistencia', '/banco', '/cursos/rutas', ...prizes],
  people: everyone,
};
const school = campus(['/secciones', 'Grados y secciones']);
const offices: Record<Level, Office> = {
  KINDER: {
    academic: [
      '/cursos',
      ['/secciones', 'Aulas'],
      ['/alumnos', 'Niños y matrícula'],
      '/asistencia',
      '/banco',
      '/retos/insignias',
    ],
    people: ['/mensajes', '/familias', '/docentes', '/carnes', '/escanear', ...accounts],
  },
  PRIMARY: school,
  SCHOOL: school,
  ACADEMY: courses,
  CENTER: courses,
  HIGHER: campus('/secciones'),
  COMPANY: {
    academic: [
      '/cursos',
      ...assigning,
      '/avance',
      '/asistencia',
      '/banco',
      '/cursos/rutas',
      ...prizes,
    ],
    people: everyone,
  },
};
const GROUPS: Group[] = ['sell', 'academic', 'people', 'support', 'settings'];

export const groupIcons: Record<Group, LucideIcon> = {
  sell: ShoppingCart,
  academic: BookOpen,
  people: GraduationCap,
  support: MessageCircle,
  settings: Settings2,
};

export function groupName(group: Group, level: Level): string {
  if (group === 'academic')
    return level === 'KINDER' ? 'Jardín' : level === 'COMPANY' ? 'Capacitación' : 'Académico';
  return {
    sell: 'Ventas y cobros',
    people: 'Personas',
    support: 'Atención',
    settings: 'Configuración',
  }[group];
}

/** El menú aprobado de cada tipo de cuenta en cada tipo de institución, en su orden, y detrás lo que va aparte. */
function menuFor(role: Role, level: Level, personal: boolean): MenuItem[] {
  const all = screens[role];
  const item = (entry: Entry, group?: Group): MenuItem[] => {
    const [path, label] = typeof entry === 'string' ? [entry] : entry;
    const screen = all[path];
    return screen
      ? [{ ...screen, path, ...(label ? { label } : {}), ...(group ? { group } : {}) }]
      : [];
  };
  const entries: Record<Group, Entry[]> = {
    sell: sells(level),
    ...offices[level],
    support: attends,
    settings,
  };
  const shown =
    role === 'COORDINATOR'
      ? [
          ...item('/'),
          ...item('/calendario'),
          ...item('/anuncios'),
          ...GROUPS.flatMap((group) =>
            [
              ...entries[group],
              // Quien no es una empresa también puede asignar cursos, si lo enciende
              ...(group === 'academic' && level !== 'COMPANY' ? assigning : []),
            ].flatMap((e) => item(e, group)),
          ),
        ]
      : (role === 'STUDENT'
          ? student[level]
          : role === 'TEACHER'
            ? personal
              ? onTheirOwn
              : teacher[level]
            : parent(level)
        ).flatMap((e) => item(e));
  const listed = new Set(shown.map((i) => i.path));
  return [
    ...shown,
    ...Object.entries(all)
      .filter(([path]) => !listed.has(path))
      .map(([path, screen]) => ({ ...screen, path, aside: true })),
  ];
}

type Who = Pick<Me, 'role' | 'permissions'>;

/** El menú de alguien: sus pantallas, sin las que van aparte. */
export const menuOf = (who: Who, template: Template = PLAIN) =>
  screensOf(who, template).filter((item) => !item.aside);

/** Todas las pantallas de su tipo de cuenta, sin lo que su rol no permite ni lo que su institución apagó. */
export function screensOf({ role, permissions }: Who, template: Template = PLAIN): MenuItem[] {
  const { personal = false, guest = false, visiting = false } = template;
  return menuFor(role, template.level ?? 'SCHOOL', personal)
    .filter(
      ({ path, need, feature, only, ai, levels }) =>
        (only === undefined || (only === 'personal') === personal) &&
        // Con un apodo se entra a un curso, y nada más
        (!guest || path === '/cursos') &&
        (!visiting || VISIT_SCREENS.includes(path)) &&
        (!ai ||
          template.ai === true ||
          (role === 'COORDINATOR' && allows(permissions, 'institution.manage'))) &&
        (levels === undefined || levels.includes(template.level ?? 'SCHOOL')) &&
        (need === undefined || allows(permissions, need)) &&
        (feature === undefined || uses(template, feature)),
    )
    .map((item) => ({
      ...item,
      label: say(template, item.label),
      about: say(template, item.about),
    }));
}

/**
 * La pantalla de una dirección: la más precisa. Una que no es suya lleva al inicio. Lo que la institución apagó
 * no está en el menú, pero abre igual: puede venir de un aviso o de un correo.
 */
export function itemFor(me: Who, path: string, template: Template = PLAIN): MenuItem {
  const items = screensOf(me, { ...template, off: [] });
  const within = (item: MenuItem) =>
    item.path === path || (item.path !== '/' && path.startsWith(`${item.path}/`));
  // La primera es el inicio; quien mira para ayudar empieza por los cursos
  const first = items.find((item) => item.path === VISIT_SCREENS[0]);
  return (items.filter(within).sort((a, b) => b.path.length - a.path.length)[0] ??
    (template.visiting ? first : undefined) ??
    items[0]) as MenuItem;
}

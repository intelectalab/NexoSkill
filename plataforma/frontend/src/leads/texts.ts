import type { SolutionKind } from '../landing/api';
import type { Origin, Stage } from './api';

const words = {
  institution: {
    about:
      'Personas interesadas en tus cursos. Las que escriben desde tu página de cursos llegan solas.',
    interest: 'Qué le interesa',
    size: null,
    stages: {
      NEW: 'Nuevos',
      TALKING: 'En conversación',
      PROPOSAL: 'Por matricularse',
      WON: 'Se matricularon',
      LOST: 'No se matricularon',
    } satisfies Record<Stage, string>,
    /** La de una sola persona. */
    stage: {
      NEW: 'Nuevo',
      TALKING: 'En conversación',
      PROPOSAL: 'Por matricularse',
      WON: 'Se matriculó',
      LOST: 'No se matriculó',
    } satisfies Record<Stage, string>,
    won: 'Para que entre, crea su cuenta en Estudiantes y registra la venta en Órdenes.',
  },
  platform: {
    about:
      'Instituciones interesadas en NexoSkill. Las que escriben desde la portada llegan solas.',
    interest: 'Institución',
    size: 'Cuántos alumnos, aproximado',
    stages: {
      NEW: 'Nuevos',
      TALKING: 'En conversación',
      PROPOSAL: 'Propuesta enviada',
      WON: 'Ya son clientes',
      LOST: 'No contrataron',
    } satisfies Record<Stage, string>,
    stage: {
      NEW: 'Nuevo',
      TALKING: 'En conversación',
      PROPOSAL: 'Propuesta enviada',
      WON: 'Ya es cliente',
      LOST: 'No contrató',
    } satisfies Record<Stage, string>,
    won: 'Para que empiece, crea su institución en Instituciones.',
  },
};
export type Whose = keyof typeof words;

export const texts = {
  words,
  kinds: {
    company: 'Empresa',
    higher: 'Universidad o instituto',
    academy: 'Academia',
    center: 'Centro de capacitación',
    school: 'Colegio',
    kinder: 'Jardín o nido',
  } satisfies Record<SolutionKind, string>,
  origins: {
    DEMO: 'Pidió una demostración',
    CONTACT: 'Escribió desde Contacto',
    TRIAL: 'Pidió la prueba de 30 días',
    TEACHER: 'Docente que quiere probar',
  } satisfies Record<Origin, string>,
  title: 'Prospectos',
  add: 'Agregar un prospecto',
  search: 'Buscar por nombre, correo o teléfono',
  stage: 'Etapa',
  none: 'No hay prospectos en esta etapa.',
  notFound: 'Nadie coincide con esa búsqueda.',
  open: 'Abrir',
  arrived: (web: boolean, day: string) =>
    web ? `Escribió desde la web el ${day}` : `Lo agregaste el ${day}`,
  next: (step: string, day: string) => `${step}, el ${day}`,
  late: 'Atrasado',
  students: (n: number) => `${String(n)} alumnos`,
  name: 'Nombre',
  email: 'Correo',
  phone: 'Teléfono o WhatsApp',
  message: 'Mensaje (opcional)',
  about: 'Qué quiere saber (opcional)',
  optional: (label: string) => `${label} (opcional)`,
  consented: 'Aceptó que le escriban.',
  notConsented: 'No consta que aceptó que le escriban. Pregúntaselo antes de enviarle publicidad.',
  consentAdd: 'Me dio permiso para escribirle',
  save: 'Guardar',
  saved: 'Guardado.',
  cancel: 'Cancelar',
  close: 'Cerrar',
  follow: 'Seguimiento',
  nextStep: 'Qué harás después (opcional)',
  nextOn: 'Qué día',
  history: 'Historial',
  noNotes: 'Todavía no hay notas.',
  note: 'Nota nueva',
  addNote: 'Agregar nota',
  whatsapp: 'Escribir por WhatsApp',
  remove: 'Borrar sus datos',
  removeAsk: '¿Borrar los datos de esta persona?',
  removeDetail: 'Se borran también sus notas. No se puede deshacer.',
  removeYes: 'Sí, borrar',
  form: {
    consent: 'Acepto que usen estos datos para responderme.',
    reach: 'Escribe tu correo o tu teléfono: el que prefieras.',
    send: 'Enviar',
    done: 'Listo, recibimos tu mensaje',
    doneDetail: 'Te responderemos por el correo o el teléfono que dejaste.',
  },
};

/** Para abrir WhatsApp hace falta el código del país: sin él, se entiende que es de Perú. */
export function whatsappUrl(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (/^9\d{8}$/.test(digits)) return `https://wa.me/51${digits}`;
  return digits.length > 9 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}

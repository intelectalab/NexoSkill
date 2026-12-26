import type { Role } from '../institution/api';
import type { Priority, Status } from './api';

export const BOOK_PATH = '/libro-de-reclamaciones';

export const texts = {
  help: {
    title: 'Ayuda',
    ask: 'Hacer una consulta',
    mine: 'Mis consultas',
    questions: 'Preguntas frecuentes',
    to: {
      COORDINATOR: 'Si no encuentras la respuesta, pregúntale al equipo de NexoSkill.',
      other: 'Si no encuentras la respuesta, pregúntale a tu institución.',
    },
    subject: 'Asunto',
    topic: 'De qué trata',
    body: 'Qué pasa',
    bodyHint: 'Di en qué pantalla estabas y qué esperabas que pasara.',
    send: 'Enviar',
    cancel: 'Cancelar',
    back: 'Volver a la ayuda',
    more: 'Agregar algo',
    reopen: 'Está cerrada. Si escribes, se abre otra vez.',
    solved: 'Ya se resolvió',
    book: 'Libro de Reclamaciones',
  },
  status: {
    OPEN: 'Espera respuesta',
    ANSWERED: 'Respondida',
    CLOSED: 'Cerrada',
  } satisfies Record<Status, string>,
  newAnswer: 'Respuesta nueva',
  you: 'Tú',
  desk: {
    title: 'Soporte',
    institution: 'Lo que preguntan los alumnos, los docentes y las familias.',
    platform: 'Lo que preguntan las instituciones.',
    filter: 'Mostrar',
    tabs: { OPEN: 'Esperan respuesta', ANSWERED: 'Respondidas', CLOSED: 'Cerradas' },
    empty: {
      OPEN: 'Nadie espera respuesta.',
      ANSWERED: 'No hay consultas respondidas sin cerrar.',
      CLOSED: 'Todavía no hay consultas cerradas.',
    },
    priority: 'Prioridad',
    priorities: { HIGH: 'Alta', MEDIUM: 'Media', LOW: 'Baja' } satisfies Record<Priority, string>,
    high: 'Prioridad alta',
    back: 'Todas las consultas',
    answer: 'Tu respuesta',
    send: 'Responder',
    close: 'Cerrar la consulta',
  },
  book: {
    title: 'Libro de Reclamaciones',
    institution: (name: string) => `Para presentar un reclamo o una queja a ${name}.`,
    taxId: (id: string) => `RUC ${id}.`,
    platform:
      'Para quien contrató NexoSkill. Si tu reclamo es con tu institución, preséntalo en el libro de ella: está en su página de ingreso.',
    kind: 'Qué presentas',
    kinds: { CLAIM: 'Reclamo', GRIEVANCE: 'Queja' },
    kindAbout: {
      CLAIM: 'No estás conforme con el servicio que contrataste.',
      GRIEVANCE: 'No estás conforme con la atención que recibiste.',
    },
    you: 'Tus datos',
    what: 'Qué pasó',
    name: 'Nombre completo',
    document: 'DNI u otro documento',
    email: 'Correo',
    emailHint: 'Ahí llega la respuesta.',
    phone: 'Teléfono (opcional)',
    address: 'Dirección',
    guardian: 'Padre, madre o apoderado (si eres menor de edad)',
    service: 'Qué contrataste',
    serviceHint: 'Por ejemplo, un curso o una matrícula.',
    amount: 'Monto en soles (opcional)',
    detail: 'Cuenta qué pasó',
    request: 'Qué pides',
    send: 'Registrar',
    done: (kind: string) => `Registramos tu ${kind}`,
    until: (date: string) =>
      `La respuesta llega a tu correo a más tardar el ${date}. Guarda el número.`,
    copy: 'Te enviamos una copia por correo. También puedes imprimir esta hoja.',
    print: 'Imprimir',
    back: 'Volver al inicio',
    at: 'Fecha',
    number: 'Número',
  },
  complaints: {
    title: 'Reclamaciones',
    institution: 'Lo que llega al Libro de Reclamaciones de tu institución.',
    platform: 'Lo que llega al Libro de Reclamaciones de NexoSkill.',
    address: 'Cualquiera puede escribir en él desde',
    filter: 'Mostrar',
    pending: 'Sin responder',
    answered: 'Respondidas',
    empty: { pending: 'No hay nada por responder.', answered: 'Todavía no se respondió ninguna.' },
    due: (date: string) => `Responde a más tardar el ${date}`,
    late: (date: string) => `El plazo venció el ${date}`,
    legal: 'El plazo es de 15 días hábiles. Confirma con tu asesor legal el que te corresponde.',
    from: 'De',
    asks: 'Pide',
    answer: 'Respuesta',
    answerHint: 'Se envía por correo y no se puede cambiar después.',
    respond: 'Responder',
    respondTo: (code: string) => `Responder ${code}`,
    send: 'Enviar respuesta',
    cancel: 'Cancelar',
    sent: 'Respuesta enviada.',
  },
  previous: 'Anterior',
  next: 'Siguiente',
  pages: 'Páginas',
  page: (page: number, pages: number) => `Página ${String(page)} de ${String(pages)}`,
};

/** Lo que más se pregunta, según quién es. */
export const questions: Record<Role, [string, string][]> = {
  STUDENT: [
    [
      '¿Dónde veo mis notas?',
      'En «Mis notas». Entra a un curso para ver cada actividad y el comentario de tu docente.',
    ],
    [
      'No puedo abrir una actividad',
      'Puede que todavía no empiece, que ya haya vencido o que primero tengas que terminar otra. El curso lo dice al lado de la actividad. Si no es eso, haz una consulta.',
    ],
    [
      '¿Cuándo recibo mi certificado?',
      'Cuando terminas el curso y cumples lo que pide. Aparece en «Mis certificados», y desde ahí lo descargas.',
    ],
    [
      'Olvidé mi contraseña',
      'En el ingreso, elige «Olvidé mi contraseña» y te llega un correo. Si entras con un código en vez de un correo, pídele otra clave a tu institución.',
    ],
    [
      'Me llegan muchos correos',
      'Toca tu nombre, arriba a la derecha, y ahí apagas los avisos por correo.',
    ],
  ],
  TEACHER: [
    [
      'Mis alumnos no ven el curso',
      'Revisa que el curso esté publicado y que ellos estén inscritos: las dos cosas se ven dentro del curso.',
    ],
    [
      '¿Puedo traer preguntas que ya tengo?',
      'Sí. En «Banco de preguntas» puedes traerlas desde Moodle, Excel o CSV.',
    ],
    [
      '¿Dónde está lo que me falta calificar?',
      'En «Por calificar», con las tareas y las respuestas abiertas de todos tus cursos.',
    ],
    [
      'No veo un botón que otros docentes sí tienen',
      'Tu rol no lo permite. Un administrador de tu institución puede cambiarlo.',
    ],
  ],
  PARENT: [
    [
      'No veo a mi hijo o hija',
      'La institución tiene que confirmar que es de tu familia. Apenas lo hace, te llega un aviso.',
    ],
    [
      '¿Cómo justifico una falta?',
      'En «Asistencia», toca la falta y escribe el motivo. El docente la acepta o no, y te avisa.',
    ],
    [
      '¿Cómo hablo con un docente?',
      'En «Mensajes», con «Escribir». Puedes hablar con sus docentes y con la institución.',
    ],
    ['Olvidé mi contraseña', 'En el ingreso, elige «Olvidé mi contraseña» y te llega un correo.'],
  ],
  COORDINATOR: [
    [
      '¿Cómo agrego a muchos alumnos?',
      'En «Alumnos», con «Cargar lista». Ahí mismo descargas la plantilla para llenarla en Excel.',
    ],
    [
      'Un administrador perdió su teléfono',
      'Abre su ficha y quita el teléfono: al ingresar vincula otro. Si es el único administrador, haz una consulta y lo quitamos nosotros.',
    ],
    [
      'Quiero que un docente no pueda cambiar notas',
      'En «Roles y permisos», desde el inicio, crea un rol sin ese permiso y dáselo en su ficha.',
    ],
    [
      '¿Cómo cambio los colores y el logo?',
      'En «Marca». Lo que cambias se ve en todas las pantallas de tu institución.',
    ],
  ],
};

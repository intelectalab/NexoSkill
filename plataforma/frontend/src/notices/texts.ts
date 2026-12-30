import { when } from '../dates';

export const texts = {
  bell: {
    open: (n: number) =>
      n === 0 ? 'Avisos' : n === 1 ? 'Avisos: 1 sin leer' : `Avisos: ${String(n)} sin leer`,
    title: 'Avisos',
    empty: 'No tienes avisos.',
    loading: 'Abriendo…',
    readAll: 'Marcar todos como leídos',
    unread: 'Sin leer',
    all: 'Ver los anuncios',
    close: 'Cerrar',
  },
  email: {
    title: 'Avisos por correo',
    on: 'Recibir también por correo los avisos y las notas nuevas',
    quiet: 'Entre las 8 de la noche y las 8 de la mañana, esperar a la mañana',
  },
  list: {
    title: 'Anuncios',
    empty: 'No hay anuncios por ahora.',
    emptyCourse: 'Todavía no hay anuncios en este curso.',
    create: 'Escribir un anuncio',
    remove: 'Retirar',
    removeTitle: (title: string) => `Retirar «${title}»`,
    removeDetail: 'Desaparece para todos, también de sus avisos. Un correo que ya salió no vuelve.',
    from: (iso: string) => `Se publica el ${when(iso)}`,
    until: (iso: string) => `Se muestra hasta el ${when(iso)}`,
    for: {
      ALL: 'Para todos',
      STUDENTS: 'Para alumnos',
      TEACHERS: 'Para docentes',
      PARENTS: 'Para familias',
    },
    forCourse: { ALL: 'alumnos y familias', STUDENTS: '', TEACHERS: '', PARENTS: 'familias' },
    ack: 'Enterado',
    acked: 'Confirmaste que lo leíste',
    acks: (done: number, of: number, families: boolean) =>
      of === 0
        ? families
          ? 'Todavía no hay familias que confirmen'
          : 'Todavía no hay nadie que confirme'
        : `${String(done)} de ${String(of)} ${families ? (of === 1 ? 'familia ' : 'familias ') : ''}${of === 1 ? 'confirmó' : 'confirmaron'}`,
    missing: 'Ver quién falta',
    missingTitle: 'Falta que confirmen',
    nobodyMissing: 'Ya no falta nadie.',
    noStudents: 'Sin alumnos todavía',
    remind: 'Enviar un recordatorio',
    reminded: 'Recordatorio enviado. Cada persona recibe uno al día como máximo.',
    close: 'Cerrar',
    spoken: (text: string) => `A los niños se les lee: «${text}»`,
    waiting: (n: number) =>
      n === 1
        ? 'Un anuncio espera que confirmes que lo leíste.'
        : `${String(n)} anuncios esperan que confirmes que los leíste.`,
    goConfirm: 'Leer y confirmar',
    latest: 'Últimos anuncios',
    more: 'Ver todos',
  },
  entry: { close: 'Entendido', of: (n: number, all: number) => `${String(n)} de ${String(all)}` },
  form: {
    popup: 'Mostrarlo en una ventana al entrar',
    popupToo: (title: string, until: string | null) =>
      `Ya hay otro anuncio con ventana: «${title}»${until ? `, hasta el ${when(until)}` : ''}. Saldrán uno después de otro.`,
    category: 'Una categoría de cursos',
    course: 'Un curso',
    inCategory: 'Quiénes de la categoría',
    from: 'Publicarlo el',
    fromHint: 'Vacío: sale ahora.',
    goes: 'A dónde lleva',
    goesHint: 'Agrega un botón al anuncio. Tocarlo no cuenta como confirmar que lo leyó.',
    places: {
      nowhere: 'A ninguna parte',
      course: 'A este curso',
      courses: 'A sus cursos',
      catalog: 'A los cursos que puede llevar',
      calendar: 'Al calendario',
      web: 'A otra dirección',
    },
    address: 'Dirección',
    addressHint: 'Pega el enlace completo, de una página web o de aquí mismo.',
    button: 'Qué dice el botón',
    says: {
      course: 'Ir al curso',
      courses: 'Ver mis cursos',
      catalog: 'Ver los cursos',
      calendar: 'Ver el calendario',
      web: 'Ver más',
    },
    title: 'Título',
    body: 'Anuncio',
    who: 'Para quién',
    groups: {
      ALL: 'Toda la institución',
      STUDENTS: 'Todos los alumnos',
      TEACHERS: 'Todos los docentes',
      PARENTS: 'Todas las familias',
    },
    inCourse: 'Quiénes del curso',
    people: {
      STUDENTS: 'Sus alumnos',
      ALL: 'Sus alumnos y sus familias',
      PARENTS: 'Solo sus familias',
    },
    ack: 'Pedir que confirmen que lo leyeron',
    spoken: 'Para que lo escuche el niño (opcional)',
    spokenHint: 'Una frase corta. Se lee en voz alta en su pantalla.',
    noCourses: 'Todavía no dictas ningún curso: no hay a quién escribirle.',
    until: 'Mostrar hasta',
    untilHint: 'Vacío: se queda hasta que lo retires.',
    email: 'Enviarlo también por correo',
    emailHint: 'Llega a quien tiene correo y no lo desactivó.',
    submit: 'Publicar anuncio',
    cancel: 'Cancelar',
  },
};

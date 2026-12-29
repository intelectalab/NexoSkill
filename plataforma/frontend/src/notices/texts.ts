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
    create: 'Escribir un anuncio',
    remove: 'Retirar',
    removeTitle: (title: string) => `Retirar «${title}»`,
    removeDetail: 'Desaparece para todos, también de sus avisos. Un correo que ya salió no vuelve.',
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
    acks: (done: number, of: number) =>
      of === 0
        ? 'Todavía no hay familias que confirmen'
        : `${String(done)} de ${String(of)} ${of === 1 ? 'familia confirmó' : 'familias confirmaron'}`,
    missing: 'Ver quién falta',
    missingTitle: 'Falta que confirmen',
    nobodyMissing: 'Todas las familias confirmaron.',
    noStudents: 'Sin alumnos todavía',
    remind: 'Enviar un recordatorio',
    reminded: 'Recordatorio enviado. Cada familia recibe uno al día como máximo.',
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
  entry: { close: 'Entendido' },
  form: {
    popup: 'Mostrarlo en una ventana al entrar',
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
    ack: 'Pedir a las familias que confirmen que lo leyeron',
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

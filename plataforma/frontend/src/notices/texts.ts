import { when } from '../dates';

export const texts = {
  bell: {
    open: (n: number) =>
      n === 0 ? 'Avisos' : n === 1 ? 'Avisos: 1 sin leer' : `Avisos: ${String(n)} sin leer`,
    title: 'Avisos',
    empty: 'No tienes avisos.',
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
    latest: 'Últimos anuncios',
    more: 'Ver todos',
  },
  form: {
    title: 'Título',
    body: 'Anuncio',
    who: 'Para quién',
    groups: {
      ALL: 'Toda la institución',
      STUDENTS: 'Todos los alumnos',
      TEACHERS: 'Todos los docentes',
      PARENTS: 'Todas las familias',
    },
    noCourses: 'Todavía no dictas ningún curso: no hay a quién escribirle.',
    until: 'Mostrar hasta',
    untilHint: 'Vacío: se queda hasta que lo retires.',
    email: 'Enviarlo también por correo',
    emailHint: 'Llega a quien tiene correo y no lo desactivó.',
    submit: 'Publicar anuncio',
    cancel: 'Cancelar',
  },
};

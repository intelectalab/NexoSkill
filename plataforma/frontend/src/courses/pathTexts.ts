const courses = (n: number) => (n === 1 ? '1 curso' : `${String(n)} cursos`);

export const texts = {
  title: 'Rutas',
  /** El enlace desde los cursos. */
  link: 'Rutas',
  loading: 'Abriendo…',
  cancel: 'Cancelar',
  save: 'Guardar',
  edit: 'Editar',
  of: (action: string, name: string) => `${action}: ${name}`,
  staff: {
    back: 'Todos los cursos',
    about:
      'Cursos en el orden en que conviene llevarlos. El alumno elige una y su inicio le dice cuál le toca. Seguirla no lo inscribe ni le cierra ningún curso.',
    create: 'Nueva ruta',
    editTitle: 'Editar ruta',
    empty: 'Todavía no hay rutas. Arma la primera con los cursos que ya tienes.',
    name: 'Nombre',
    audience: 'Para quién es',
    audienceHint: 'Por ejemplo: «Para quien postula a ingeniería».',
    order: 'Cursos, en su orden',
    noneYet: 'Elige el primer curso.',
    add: 'Agregar un curso',
    pick: 'Elige un curso',
    wholeCategory: (name: string, n: number) =>
      `Toda la categoría ${name} (${n === 1 ? '1 curso' : `${String(n)} cursos`})`,
    noFuture:
      'Una categoría agrega los cursos que tiene hoy. Los que crees después no entran solos.',
    noCourses: 'Primero crea un curso.',
    up: (name: string) => `Subir ${name}`,
    down: (name: string) => `Bajar ${name}`,
    out: (name: string) => `Quitar ${name}`,
    draft: 'Sin publicar: el alumno no lo ve',
    visible: 'Mostrar a los alumnos',
    hidden: 'No se muestra',
    followers: (n: number) =>
      n === 0
        ? 'Nadie la sigue todavía'
        : n === 1
          ? '1 alumno la sigue'
          : `${String(n)} alumnos la siguen`,
    remove: 'Eliminar',
    removeTitle: (name: string) => `¿Eliminar «${name}»?`,
    removeDetail: (n: number) =>
      n === 0
        ? 'Los cursos se quedan como están.'
        : 'Los cursos se quedan como están. Quienes la siguen dejarán de verla en su inicio.',
  },
  mine: {
    back: 'Mis cursos',
    about: 'Cursos en orden, para llegar a una meta. Sigue una y tu inicio te dirá cuál te toca.',
    empty: 'Tu institución todavía no propone rutas.',
    follow: 'Seguir esta ruta',
    change: 'Cambiar a esta ruta',
    leave: 'Dejar de seguirla',
    yours: 'La ruta que sigues',
    count: (done: number, all: number) => `${String(done)} de ${courses(all)} terminados`,
    size: courses,
    finished: 'Terminaste todos sus cursos.',
    now: 'Te toca',
    state: {
      DONE: () => 'Terminado',
      IN: (n: number) => (n === 0 ? 'Sin empezar' : `Llevas ${String(n)} %`),
      TRIAL: () => 'Lo estás probando gratis',
      OUT: () => 'Todavía no lo llevas',
    },
    open: 'Abrir',
    buy: 'Ver cómo llevarlo',
    ask: 'Pide a tu institución que te inscriba.',
  },
  home: {
    next: (path: string) => `Ruta «${path}»`,
    step: (course: string) => `Te toca ${course}`,
    done: 'Terminaste todos sus cursos',
    start: '¿Por dónde empiezo? Mira las rutas',
  },
};

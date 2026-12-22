import type { Role } from './api';

export const texts = {
  loading: 'Abriendo…',
  retry: 'Volver a intentar',
  cancel: 'Cancelar',
  close: 'Cerrar',
  back: 'Volver al ingreso',
  states: {
    missing: ['No encontramos esta institución', 'Revisa que la dirección esté bien escrita.'],
    suspended: [
      'El acceso está suspendido',
      'Consulta con tu institución. Tus cursos y notas siguen guardados.',
    ],
    error: ['No pudimos abrir la página', 'Revisa tu conexión y vuelve a intentar.'],
  },
  signIn: {
    title: 'Ingresa',
    identifier: 'Correo o código',
    password: 'Contraseña',
    submit: 'Ingresar',
    other: 'Ir a otra institución',
    forgot: 'Olvidé mi contraseña',
  },
  phone: {
    why: 'Administras datos de toda la institución: además de tu contraseña, usarás tu teléfono para entrar.',
    lost: '¿Perdiste tu teléfono? Pide a otro administrador que lo quite en Docentes › Administradores, o escribe al equipo de NexoSkill.',
  },
  forgot: {
    title: 'Recupera tu contraseña',
    detail: 'Escribe tu correo y te enviaremos un enlace para elegir otra.',
    email: 'Correo',
    submit: 'Enviar enlace',
    sentTitle: 'Revisa tu correo',
    sent: 'Si ese correo tiene una cuenta, el enlace llegará en unos minutos. Mira también en correo no deseado.',
    noEmail: '¿Ingresas con un código? Pide una clave nueva a tu institución.',
  },
  choose: {
    title: (name: string) => `Hola, ${name}`,
    detail: 'Elige tu contraseña. La usarás cada vez que ingreses.',
    password: 'Contraseña nueva',
    hint: (min: number) => `De ${String(min)} letras o números a más.`,
    show: 'Mostrar lo que escribo',
    submit: 'Guardar y entrar',
    expired: 'Este enlace ya no sirve',
    failed: 'No pudimos abrir el enlace',
  },
  home: {
    hello: (name: string) => `Hola, ${name}`,
    signOut: 'Salir',
    changePassword: 'Cambiar contraseña',
  },
  change: {
    title: 'Cambiar contraseña',
    current: 'Contraseña actual',
    submit: 'Cambiar',
    done: 'Tu contraseña cambió. Se cerraron tus sesiones en otros equipos.',
  },
  shell: {
    menu: 'Menú principal',
    open: 'Abrir el menú',
    close: 'Cerrar el menú',
    account: 'Mi cuenta',
    skip: 'Saltar al contenido',
  },
  account: {
    scheme: 'Colores de la pantalla',
    schemes: { auto: 'Como mi equipo', light: 'Claros', dark: 'Oscuros' },
    roles: { STUDENT: 'Alumno', TEACHER: 'Docente', COORDINATOR: 'Administrador' },
  },
  studentHome: {
    next: 'Sigue con esto',
    noCourses: 'Todavía no estás en ningún curso. Cuando te matriculen, aparecerá aquí.',
    finished: 'Curso terminado',
    waiting: 'Por ahora no hay nada abierto',
    progress: (n: number) => `${String(n)} % completado`,
    streak: (n: number) => `${String(n)} días seguidos practicando`,
    errors: (n: number) =>
      n === 1 ? 'Tienes 1 pregunta por repasar' : `Tienes ${String(n)} preguntas por repasar`,
  },
  teacherHome: {
    queue: 'Por calificar',
    queueCount: (n: number) =>
      n === 0
        ? 'Estás al día'
        : n === 1
          ? '1 entrega te espera'
          : `${String(n)} entregas te esperan`,
    call: 'A quién llamar primero',
    callCount: (n: number) =>
      n === 0 ? 'Nadie por ahora' : n === 1 ? '1 alumno' : `${String(n)} alumnos`,
  },
  adminHome: {
    followUp: 'Avance y riesgo',
    calling: (n: number) =>
      n === 0
        ? 'Nadie por llamar'
        : n === 1
          ? '1 alumno por llamar'
          : `${String(n)} alumnos por llamar`,
    calendar: 'Calendario',
    calendarDetail: 'Feriados, reuniones y fechas de toda la institución.',
    announcements: 'Anuncios',
    announcementsDetail: 'Escribe a toda la institución o a un curso.',
    title: 'Inicio',
    students: 'Alumnos',
    studentCount: ['alumno', 'alumnos'],
    teachers: 'Docentes',
    teacherCount: ['docente', 'docentes'],
    appearance: 'Apariencia',
    appearanceDetail: 'El nivel, el color y el logo de la institución.',
    scale: 'Escala de notas',
    scaleDetail: 'Sobre 20, sobre 10 o con letras, y con cuánto se aprueba.',
  } as const,
  appearance: {
    title: 'Apariencia',
    detail:
      'El nivel decide cómo ven la plataforma los alumnos. El color aparece en botones, enlaces y el menú de todas las personas.',
    level: 'Nivel',
    levelHint: 'Un curso puede usar otro: se elige en sus ajustes.',
    levels: {
      KINDER: 'Letras y botones grandes, colores alegres.',
      SCHOOL: 'Colorido y ordenado.',
      HIGHER: 'Sobrio, con más contenido a la vista.',
    },
    color: 'Color principal',
    suggested: 'O elige uno de estos',
    use: 'Usar el color',
    adjusted:
      'Con este color algunos textos no se leerían bien. Usamos un tono parecido donde hace falta, como muestra la vista previa.',
    schemes: { light: 'Colores claros', dark: 'Colores oscuros' },
    sampleLink: 'Así se ve un enlace',
    sampleButton: 'Así un botón',
    save: 'Guardar apariencia',
    logo: 'Logo',
    logoAlt: 'Logo actual',
    noLogo: 'Todavía no hay logo.',
    logoFile: 'Subir logo',
    logoHint: 'PNG, JPG o WebP, hasta 5 MB. Se ve mejor con fondo blanco o transparente.',
    removeLogo: 'Quitar logo',
    saved: 'Listo. Todas las personas verán el cambio al volver a abrir la página.',
  },
  roles: {
    STUDENT: ['Alumnos', 'Nuevo alumno', 'alumno', 'alumnos'],
    TEACHER: ['Docentes', 'Nuevo docente', 'docente', 'docentes'],
    COORDINATOR: ['Administradores', 'Nuevo administrador', 'administrador', 'administradores'],
  } satisfies Record<Role, [tab: string, create: string, one: string, many: string]>,
  people: {
    title: 'Personas',
    tabs: 'Tipo de persona',
    search: 'Buscar por nombre, correo o código',
    import: 'Cargar lista',
    empty: 'Todavía no hay nadie aquí.',
    noResults: 'Nadie coincide con tu búsqueda.',
    status: { INVITED: 'Invitación pendiente', ACTIVE: 'Activa', SUSPENDED: 'Suspendida' },
    needsAuthorization: 'Falta autorización',
    open: 'Ver',
    previous: 'Anterior',
    next: 'Siguiente',
    pages: 'Páginas',
    page: (page: number, pages: number) => `Página ${String(page)} de ${String(pages)}`,
  },
  person: {
    firstName: 'Nombres',
    lastName: 'Apellidos',
    email: 'Correo',
    emailOptional: 'Correo (opcional si tiene código)',
    code: 'Código (opcional si tiene correo)',
    codeHint: 'Con él ingresa quien no tiene correo. Por ejemplo, A-1024.',
    birthDate: 'Fecha de nacimiento',
    create: 'Agregar',
    save: 'Guardar cambios',
    invited: (email: string) => `Listo. Le enviamos su invitación a ${email}.`,
    waiting: 'Listo. Podrá ingresar cuando registres la autorización de su apoderado.',
    saved: 'Cambios guardados.',
    access: 'Acceso',
    sendLink: 'Enviar enlace para elegir contraseña',
    sendInvitation: 'Enviar la invitación otra vez',
    newKey: 'Dar una clave nueva',
    newKeyWarning: 'Su contraseña actual dejará de servir.',
    linkSent: (email: string) => `Enviamos el enlace a ${email}.`,
    forgetPhone: 'Perdió su teléfono',
    forgetPhoneDetail:
      'Le llegará un correo para elegir otra contraseña y vincular otro teléfono. Se cierran sus sesiones.',
    suspend: 'Suspender cuenta',
    suspendDetail: 'No podrá entrar hasta que la reactives. Sus cursos y notas se conservan.',
    reactivate: 'Reactivar cuenta',
  },
  authorization: {
    title: 'Autorización del apoderado',
    needed: 'Es menor de 14 años: no puede ingresar sin la autorización firmada de su apoderado.',
    by: (name: string, relationship: string, document: string) =>
      `Firmada por ${name} (${relationship.toLowerCase()}), documento ${document}.`,
    name: 'Nombre del apoderado',
    relationship: 'Parentesco',
    relationships: { '': 'Elige', MADRE: 'Madre', PADRE: 'Padre', TUTOR: 'Tutor o tutora' },
    document: 'Documento',
    signed: 'Tengo la autorización firmada y la guardo en la institución.',
    submit: 'Registrar autorización',
    withdraw: 'Retirar autorización',
    withdrawDetail: 'Dejará de poder ingresar de inmediato.',
  },
  key: {
    title: 'Clave para ingresar',
    detail: 'Entrégala en persona. Sirve una vez, durante 30 días, y no se volverá a mostrar.',
    code: 'Código',
    key: 'Clave',
  },
  import: {
    title: 'Cargar lista de alumnos',
    steps: [
      'Descarga la plantilla y ábrela en Excel.',
      'Reemplaza los ejemplos con tus alumnos, hasta 2000 por archivo.',
      'Sube aquí el archivo.',
    ],
    template: 'Descargar plantilla',
    file: 'Archivo de Excel o CSV',
    signed: 'Tengo firmadas las autorizaciones de los apoderados que aparecen en la lista.',
    submit: 'Cargar',
    working: 'Cargando…',
    created: (n: number) =>
      n === 1 ? 'Se agregó 1 alumno.' : `Se agregaron ${String(n)} alumnos.`,
    errors: (n: number) =>
      n === 1
        ? '1 fila no se cargó. Corrígela y súbela otra vez:'
        : `${String(n)} filas no se cargaron. Corrígelas y súbelas otra vez:`,
    row: (n: number) => `Fila ${String(n)}`,
    keys: 'Estos alumnos no tienen correo. Descarga sus claves ahora: no se volverán a mostrar.',
    downloadKeys: 'Descargar claves',
  },
};

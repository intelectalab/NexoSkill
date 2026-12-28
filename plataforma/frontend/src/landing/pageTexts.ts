import type { Origin } from '../leads/api';
import type { Landing } from './api';

/** Lo que dicen las páginas del sitio, además de la portada. Los títulos están en pages.json. */
export const pageTexts = {
  solutions: { see: 'Ver solución' },
  solution: {
    try: 'Probar actividades',
    includes: 'Qué incluye',
    firstDay: 'Lo que tendrás desde el primer día',
    arrival: 'Cómo llegan tus alumnos',
    video: 'En video',
    allVideos: 'Ver todos los videos',
    start: 'Puesta en marcha',
    startTitle: 'De la firma a la primera clase',
    others: 'Otras soluciones',
    closing: (name: string) => `Mira NexoSkill para ${name}`,
  },
  how: {
    doors: 'Dos puertas distintas',
    doorsTitle: 'Tú entras por aquí. Tus alumnos, por tu enlace.',
    pay: 'Los pagos',
    payTitle: 'Quién le paga a quién',
    payList: [
      ['Tú a NexoSkill', 'Un plan mensual o anual, según cuántos alumnos tengas.'],
      [
        'Tus alumnos a ti',
        'La inscripción la cobras como ya lo haces: en caja, por transferencia o en línea. Tú registras el pago y das el acceso.',
      ],
      [
        'Cada mes, si lo activas',
        'El aula prepara el cobro de cada mes y le avisa a quien le toca pagar. El dinero entra a tu cuenta.',
      ],
    ],
  },
  platform: {
    groups: ({ ready, kinds }: Landing): [string, string[]][] => {
      const has = (what: Landing['ready'][number]) => ready.includes(what);
      return [
        [
          'Cursos',
          [
            'Con docente o de autoaprendizaje',
            has('topics')
              ? 'Temas que se abren al aprobar o al pagar'
              : 'Temas que se abren en orden',
            has('levels') ? 'Rutas y cursos por nivel' : 'Rutas de cursos',
            ...(has('ai') ? ['Cursos y preguntas con inteligencia artificial'] : []),
            'Videos con preguntas',
            ...(has('scorm') ? ['Paquetes SCORM'] : []),
            'Foros y encuestas',
            'Clases en vivo con enlace externo',
          ],
        ],
        [
          'Evaluación',
          [
            `${String(kinds)} tipos de actividad`,
            'Banco por curso y banco general',
            'Tiempo, intentos y azar',
            'Simulacros con puntaje y puestos',
            'Tareas con archivos',
            ...(has('proctor') ? ['Vigilancia del examen'] : []),
          ],
        ],
        [
          'Calificaciones',
          [
            'Letras, base 10 o base 20',
            'Pesos por evaluación o grupo',
            'Sustitutorio',
            'Libro de notas en Excel',
          ],
        ],
        [
          'Personas',
          [
            'Alta con lista de Excel',
            'Roles y permisos',
            'Grupos y secciones',
            'Portal para familias',
          ],
        ],
        [
          'Certificados',
          ['Plantillas con tu marca', 'Código de comprobación', 'Vencimiento', 'Insignias'],
        ],
        [
          'Cobros',
          [
            'Inscripciones y cuotas',
            'Mensualidades',
            'Cupones',
            ...(has('invoices') ? ['Boletas y facturas'] : []),
          ],
        ],
      ];
    },
    look: 'Aspecto',
    lookTitle: 'Formal para adultos, con dibujos para niños',
    looks: [
      [
        'Formal',
        'Empresas, universidades y centros de capacitación. Sobrio, compacto y con tus colores.',
      ],
      ['Escolar', 'Colegios y academias. Claro y cercano, sin infantilizar.'],
      ['Infantil', 'Jardines y nidos. Dibujos, voz y botones grandes.'],
    ],
  },
  activities: { opening: 'Abriendo las actividades…', open: 'Probar' },
  plans: {
    compare: 'Compara los planes',
    what: 'Qué incluye',
    yes: 'Incluido',
    no: 'No',
    more: '¿Necesitas algo distinto?',
    talk: 'Conversemos',
    questions: 'Sobre los pagos',
    credits: {
      title: 'Crea cursos y preguntas con créditos',
      about:
        'Un crédito alcanza para una pregunta comprobada. Los planes con IA traen créditos cada mes; si necesitas más, se compran aparte. Tus alumnos no los ven.',
      pack: (n: number) => `${new Intl.NumberFormat('es-PE').format(n)} créditos`,
      each: (price: string, months: number) =>
        `${price} por crédito. Vencen ${months === 1 ? 'al mes' : 'a los 12 meses'}.`,
      spent: 'En qué se gastan',
      cost: (n: number) => (n === 1 ? '1 crédito' : `${String(n)} créditos`),
      free: 'Si la IA falla o una pregunta no pasa la revisión, no se cobra.',
    },
  },
  about: {
    why: 'Por qué NexoSkill',
    text: [
      'Muchos campus terminan como una carpeta de archivos con fechas. Construimos NexoSkill para que el alumno resuelva, se equivoque y entienda por qué, sin que el docente tenga que programar nada.',
      'Mantuvimos la estructura que los equipos ya conocen de Moodle y cambiamos lo que pasa dentro de cada clase.',
    ],
    how: 'Cómo trabajamos',
    list: [
      [
        'Aulas separadas',
        'Cada institución tiene su aula, sus usuarios y sus datos, sin mezclarse con otras.',
      ],
      ['Tu marca primero', 'Tus alumnos ven tu logo y tu dirección.'],
      ['Trato directo', 'Te atiende el mismo equipo que construye la plataforma.'],
    ],
  },
  brand: {
    write: 'Cómo se escribe',
    writeText: 'NexoSkill, en una sola palabra, con N y S mayúsculas.',
    download: 'Descargar logo',
    colors: 'Colores',
    list: [
      ['Ciruela', '#3b1239', 'bg-site-plum'],
      ['Carmín', '#b0124a', 'bg-site-carmine'],
      ['Ámbar', '#f6b91e', 'bg-site-amber'],
      ['Menta', '#35d3b4', 'bg-site-mint'],
      ['Niebla', '#f4eef3', 'bg-site-fog'],
    ],
  },
  contact: {
    write: 'Escríbenos',
    email: 'Correo:',
    phone: 'Teléfono:',
    whatsapp: 'Abrir WhatsApp',
    student: '¿Eres alumno o docente?',
    studentText:
      'Tu institución administra tu cuenta, tus cursos y tus pagos. Escríbele desde la opción Ayuda de tu aula.',
  },
  help: {
    admin: 'Administro una institución',
    adminText: 'Plan, pagos, marca o dudas de configuración.',
    contact: 'Contacto',
    signIn: 'Ingresar',
    student: 'Soy alumno, docente o familiar',
    studentText:
      'Tu cuenta la administra tu institución. Entra por su enlace y usa la opción Ayuda.',
    forgot: {
      title: 'Olvidé mi contraseña',
      text: 'Hazlo desde la pantalla de ingreso de tu institución, en «Olvidé mi contraseña». Si no recuerdas su dirección, búscala en «Recuperar acceso».',
    },
  },
  recover: {
    label: 'Todas las cuentas',
    steps: [
      'Busca tu institución y ábrela.',
      'Toca «Olvidé mi contraseña» y escribe tu correo.',
      'Te llega un enlace para elegir una contraseña nueva.',
    ],
    noEmail: 'Si entras con un código de alumno, pídele una contraseña nueva a tu institución.',
    back: 'Volver a ingresar',
  },
  certificate: {
    code: 'Código',
    placeholder: 'ABCD-2345-EFGH',
    check: 'Comprobar',
    checking: 'Buscando…',
    wrong: 'Son tres grupos de cuatro letras o números, como ABCD-2345-EFGH.',
  },
  form: {
    name: 'Nombre',
    institution: 'Institución',
    email: 'Correo',
    phone: 'WhatsApp (opcional)',
    kind: 'Tipo de institución',
    choose: 'Elige uno',
    size: 'Participantes',
    message: '¿Qué necesitas resolver?',
    subject: 'Qué enseñas y en qué nivel',
    consent: 'Acepto que usen mis datos para responder esta consulta',
    consentPolicy: 'según la',
    policy: 'política de privacidad',
    send: 'Enviar solicitud',
  },
  /** Las páginas que terminan en un formulario. */
  ask: {
    DEMO: {
      label: 'Demostración',
      steps: [
        'Nos cuentas qué enseñas.',
        'Coordinamos una videollamada.',
        'Ves la plataforma con tu material.',
      ],
    },
    TRIAL: {
      label: 'Prueba de 30 días',
      steps: [
        'Nos cuentas cómo es tu institución.',
        'Preparamos tu aula, con tu nombre y tu logo.',
        'La usas 30 días con tus propios cursos. Después decides.',
      ],
    },
    TEACHER: {
      label: 'Prueba para docentes',
      steps: [
        'Nos cuentas qué enseñas.',
        'Te damos una cuenta para subir tu banco de preguntas.',
        'Compartes una actividad con tus alumnos y ves cómo les fue.',
      ],
    },
    TRIAL_NOW: {
      label: 'Prueba de 30 días',
      steps: [
        'Confirmas tu correo y eliges tu contraseña.',
        'Pones tu nombre, tu logo y tus colores.',
        'La usas 30 días con tus propios cursos. Después decides.',
      ],
    },
    TEACHER_NOW: {
      label: 'Cuenta para docentes',
      steps: [
        'Confirmas tu correo y eliges tu contraseña.',
        'Traes tu banco de preguntas, o empiezas con un ejemplo.',
        'Compartes una actividad con tus alumnos y ves cómo les fue.',
      ],
    },
  } satisfies Record<
    Exclude<Origin, 'CONTACT' | 'PRESENT'> | 'TRIAL_NOW' | 'TEACHER_NOW',
    { label: string; steps: string[] }
  >,
  join: {
    first: 'Nombres',
    last: 'Apellidos',
    email: 'Correo',
    level: { TEACHER: 'Nivel en que enseñas', TRIAL: 'Tipo de institución' },
    choose: 'Elige uno',
    teaches: 'Qué enseñas',
    teachesHint: 'Por ejemplo: Matemática de secundaria.',
    name: 'Nombre de tu institución',
    slug: 'Dirección de tu aula',
    accept: 'Acepto los',
    terms: 'términos del servicio',
    and: 'y la',
    policy: 'política de privacidad',
    send: { TEACHER: 'Crear mi cuenta', TRIAL: 'Empezar mi prueba' },
    free: 'Sin tarjeta ni teléfono.',
    sent: 'Revisa tu correo',
    sentText: (email: string) =>
      `Enviamos un enlace a ${email} para que elijas tu contraseña. Sirve por 24 horas. Si no lo ves, busca en no deseados.`,
    hello: (name: string) => `Hola, ${name}. Elige tu contraseña`,
    helloTeacher: 'Con ella y tu correo entrarás a tu aula.',
    helloTrial: (name: string) => `Con ella y tu correo entrarás al aula de ${name}.`,
    password: 'Contraseña',
    passwordHint: (n: number) => `Al menos ${String(n)} caracteres.`,
    open: 'Abrir mi aula',
    opening: 'Abriendo…',
    expired: 'Este enlace no se puede usar',
    noLink: 'Entra con el enlace que te llegó por correo.',
    signIn: 'Ingresar',
  },
};

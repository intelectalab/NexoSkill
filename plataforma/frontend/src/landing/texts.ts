import type { SolutionKind } from './api';

export const texts = {
  brand: 'NexoSkill',
  loading: 'Abriendo…',
  retry: 'Volver a intentar',
  menu: 'Sitio',
  menuButton: 'Menú',
  footer: 'Pie',
  signIn: 'Ingresar',
  demo: 'Solicitar demo',
  plansLink: 'Ver precios',
  whatsapp: 'Escribir por WhatsApp',
  lost: {
    title: 'Esta página no existe',
    text: 'Revisa la dirección o vuelve al inicio.',
    back: 'Ir al inicio',
  },
  nav: {
    solutions: 'Soluciones',
    how: 'Cómo funciona',
    platform: 'Plataforma',
    videos: 'Videos',
    activities: 'Actividades',
    plans: 'Precios',
    blog: 'Blog',
    signIn: 'Ingresar',
    demo: 'Solicitar demo',
    book: 'Libro de Reclamaciones',
    status: 'Estado del servicio',
    home: 'Inicio',
  },
  about:
    'Aulas virtuales interactivas para empresas, universidades, academias y colegios. Hecho en el Perú.',
  columns: {
    solutions: 'Soluciones',
    platform: 'Plataforma',
    company: 'Empresa',
    account: 'Tu cuenta',
    legal: 'Legal',
  },
  latest: 'Últimos artículos',
  team: 'Equipo de NexoSkill',
  worksWith: {
    title: 'Trabaja con lo que ya usas',
    list: ['YouTube, Vimeo y Bunny', 'Zoom, Meet y Teams', 'Excel'],
    moodle: 'Moodle 5.2 o superior',
    scorm: 'SCORM 1.2 y 2004',
  },
  steps: {
    label: 'Cómo funciona',
    title: 'Una aula propia para cada institución',
    list: (domain: boolean) => [
      [
        'Contratas tu plan',
        'Nos dices qué tipo de institución eres y cuántas personas participarán.',
      ],
      [
        'Configuramos tu aula',
        domain
          ? 'Con tu logo, tus colores y tu dirección: un subdominio de NexoSkill o tu propio dominio.'
          : 'Con tu logo, tus colores y su propia dirección.',
      ],
      [
        'Creas a tus usuarios',
        'Registras alumnos y docentes, uno por uno o con una lista, y cobras tú la inscripción.',
      ],
      [
        'Compartes tu enlace',
        'Ellos entran solo por tu dirección. Tu aula es independiente de las demás.',
      ],
    ],
  },
  doors: {
    hire: {
      title: 'Para quien contrata',
      text: 'Dueños y administradores de cada institución.',
      account: ['Plan, pagos y consumo', 'Dominio y marca del aula', 'Soporte'],
      list: ['Marca y colores del aula', 'Personas, permisos y cursos', 'Soporte'],
      enterAccount: 'Ingresar a mi cuenta',
      enter: 'Buscar mi institución',
    },
    learn: {
      title: 'Para quien aprende y enseña',
      text: 'Alumnos, docentes y familias, desde el enlace que tú les das.',
      list: [
        'Cursos, tareas y exámenes',
        'Notas y certificados',
        'Tu logo y tus colores, no los nuestros',
      ],
    },
  },
  course: {
    label: 'Recorrido',
    title: 'Del primer módulo al certificado',
    step: (n: number, all: number) => `Paso ${String(n)} de ${String(all)}`,
    steps: (scorm: boolean) => [
      {
        name: 'Organiza tu curso',
        title: 'Seguridad en el trabajo',
        text: 'Crea secciones y combina materiales.',
        list: [
          'Video con preguntas',
          'Guía en PDF',
          scorm ? 'Paquete SCORM' : 'Tarea con archivos',
        ],
      },
      {
        name: 'Diseña una evaluación',
        title: 'Evaluación del módulo 1',
        text: 'Define las reglas para cada grupo.',
        list: [
          '10 preguntas de tu banco',
          'En orden al azar por persona',
          '20 minutos, 2 intentos',
        ],
      },
      {
        name: 'Revisa los resultados',
        title: 'Libro de calificaciones',
        text: 'Identifica quién necesita reforzar.',
        list: ['Andrea Ruiz: 18 de 20', 'Carlos Díaz: 16 de 20', 'María León: pendiente'],
      },
      {
        name: 'Entrega certificados',
        title: 'Certificado de finalización',
        text: 'Andrea Ruiz terminó Seguridad en el trabajo.',
        list: [
          'Módulos completados: 3 de 3',
          'Nota final: 18 de 20',
          'Código de comprobación emitido',
        ],
      },
    ],
  },
  solutions: {
    label: 'Soluciones',
    title: '¿A quién capacitas?',
    /** Cuando la imagen que subió el equipo no trae descripción, es de adorno. */
    photo: 'Dos profesionales preparan una capacitación',
  },
  panel: {
    label: (kind: string) => `Vista del panel de ${kind.toLowerCase()}, con datos de ejemplo`,
    sample: 'Datos de ejemplo',
    activity: 'Actividad de aprendizaje',
    progress: (kinder: boolean) => `Avance por ${kinder ? 'aula' : 'curso'}`,
    menu: (kind: SolutionKind) => [
      'Resumen',
      'Cursos',
      { company: 'Colaboradores', kinder: 'Aulas', school: 'Alumnos' }[kind as string] ??
        'Participantes',
      'Evaluaciones',
      'Certificados',
      'Informes',
    ],
  },
  tryIt: {
    label: 'Demostración sin registro',
    title: 'Prueba una actividad como alumno',
    text: 'Elige un reto. Al responder ves la explicación.',
    right: 'Correcto.',
    wrong: 'No es esa.',
    again: 'Revisa el enunciado y prueba otra.',
    list: [
      {
        name: 'Decide un caso',
        ask: 'Un cliente recibió un pedido incompleto. ¿Qué haces primero?',
        options: [
          'Ofrecer un descuento sin revisar',
          'Confirmar qué falta y revisar el pedido',
          'Cerrar el reclamo',
        ],
        right: 1,
        why: 'Primero se confirma qué falta. Sin eso, cualquier solución es una suposición.',
      },
      {
        name: 'Circuitos',
        ask: 'Con 12 V y una resistencia de 4 Ω, ¿qué corriente circula?',
        options: ['3 A', '8 A', '48 A'],
        right: 0,
        why: 'Corriente es voltaje entre resistencia: 12 ÷ 4 = 3 A.',
      },
      {
        name: 'Porcentajes',
        ask: 'Un precio sube 20 % y después baja 20 %. ¿Cómo queda?',
        options: ['Igual que antes', '4 % más barato', '4 % más caro'],
        right: 1,
        why: '100 sube a 120. El 20 % de 120 es 24: queda en 96.',
      },
      {
        name: 'Seguridad',
        ask: 'En un almacén hay cajas en el pasillo, etiquetas legibles y estantes ordenados. ¿Qué corriges?',
        options: ['Las etiquetas', 'Los estantes', 'Las cajas'],
        right: 2,
        why: 'Las cajas ocupan la vía de paso y de evacuación.',
      },
    ],
  },
  plans: {
    label: 'Precios',
    title: '¿Cuántos alumnos tendrá tu aula?',
    period: 'Forma de pago',
    monthly: 'Mensual',
    yearly: 'Anual',
    free: (months: number) => (months === 1 ? '1 mes gratis' : `${String(months)} meses gratis`),
    ask: 'Solicitar prueba',
    note: 'Los paga la institución, no sus alumnos.',
  },
  quotes: 'Lo que dicen nuestros clientes',
  blog: {
    title: 'Blog',
    ideas: 'Ideas para tus próximas clases',
    see: 'Ver todos',
    read: 'Leer artículo',
    about: 'Ideas para quien enseña y para quien dirige una institución.',
    empty: 'Todavía no hay artículos.',
    all: 'Todos los artículos',
    minutes: (body: string) =>
      `${String(Math.max(1, Math.round(body.split(/\s+/).length / 200)))} min de lectura`,
  },
  questions: 'Preguntas frecuentes',
  /** Se agregan solas cuando su función ya se anuncia. */
  promised: {
    moodle: {
      title: '¿Tengo que dejar Moodle?',
      text: 'No. Puedes usar NexoSkill como aula completa o conectarlo a tu Moodle 5.2 o superior.',
    },
    scorm: {
      title: '¿Sirven mis paquetes SCORM?',
      text: 'Sí, en versión 1.2 y 2004. Se revisan al subirlos y se guarda el avance de cada persona.',
    },
    domain: {
      title: '¿Puedo usar mi propio dominio?',
      text: 'Sí. Por ejemplo, aula.tuinstitucion.pe. Mientras lo configuras, usas un subdominio de NexoSkill.',
    },
    export: {
      title: '¿Qué pasa con mis datos si me voy?',
      text: 'Te llevas cursos, personas y notas en archivos que puedes abrir en otro sistema.',
    },
  },
  closing: {
    title: 'Conoce NexoSkill con un curso tuyo',
    text: 'Cuéntanos qué enseñas y cuántas personas participan. Preparamos la demostración con tu propio material.',
  },
  tour: {
    title: (seconds: number) => `NexoSkill en ${String(seconds)} segundos`,
    play: 'Reproducir',
    pause: 'Pausar',
    progress: 'Avance del video',
    time: (now: number, all: number) => `${String(now)} / ${String(all)} s`,
    voice: 'Con voz',
    quiet: 'Quitar voz',
    full: 'Ver el video completo',
  },
  enter: {
    label: 'Alumnos, docentes, familias y administradores',
    title: 'Ingresa a tu institución',
    text: 'Cada institución tiene su propia dirección, la que te enviaron al crear tu cuenta. Si no la tienes a la mano, búscala aquí.',
    notYet: '¿Todavía no trabajas con NexoSkill?',
    notYetText: 'Mira la plataforma con un curso tuyo antes de decidir.',
  },
  empty: 'Todavía no hay instituciones aquí.',
  finder: {
    label: 'Nombre o dirección de tu institución',
    placeholder: 'Escribe su nombre',
    hint: 'Si no aparece, escribe la dirección que te dieron, por ejemplo «colegio-san-martin».',
    more: (n: number) => `Hay ${String(n)} más. Escribe parte del nombre.`,
    unlisted: 'No está en la lista, pero puedes abrir su dirección.',
    none: 'Ninguna institución coincide. Revisa el nombre o escribe su dirección.',
    open: 'Abrir esa dirección',
  },
  ask: {
    label: 'Demostración',
    title: 'Mira NexoSkill con un curso tuyo',
    text: 'Te mostramos el recorrido con tu material: qué ve el alumno, cómo califica el docente y qué controlas tú.',
    steps: [
      'Nos cuentas qué enseñas.',
      'Te escribimos para coordinar.',
      'Ves la plataforma con tu material.',
    ],
    contact: 'También puedes escribirnos',
  },
};

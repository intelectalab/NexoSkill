import type { Block, Feature, Word } from '../template';
import type { Level } from '../theme/palette';

export const texts = {
  title: 'Tipo de institución',
  tile: 'Cómo llamas a cada persona, qué opciones usas y qué ve el alumno al entrar.',
  type: (name: string) => `Tipo de institución: ${name}`,
  about: {
    KINDER: 'Los niños entran con dibujos y la familia recibe lo que pasa en el aula.',
    PRIMARY: 'Los alumnos entran con su código y la familia ve notas, asistencia y anuncios.',
    SCHOOL: 'Los alumnos entran con su código y la familia ve notas, asistencia y anuncios.',
    ACADEMY: 'Cada quien elige sus cursos, paga a la academia y aprende a su ritmo.',
    CENTER: 'Los participantes llevan cursos con horario y reciben su certificado.',
    HIGHER: 'Los estudiantes llevan sus cursos por ciclo, con evaluaciones y notas.',
    COMPANY: 'El personal lleva los cursos que la empresa le asigna.',
  } satisfies Record<Level, string>,
  detail: 'Aquí cambias lo que necesites. Tus personas y contenidos no se tocan.',
  close: 'Cerrar',
  seeEntrance: 'Ver el ingreso',
  seeStudent: 'Ver como alumno',
  sample: 'Una muestra con lo que tienes elegido ahora, aunque no lo hayas guardado.',
  sampleEntrance: 'Una muestra con lo que ya guardaste.',
  arrive: 'Cómo llegan tus alumnos',
  enrolls: ['Matricula', 'La institución inscribe a cada persona. Siempre está disponible.'],
  sells: ['Vende', 'La persona crea su cuenta, elige y paga a la institución.'],
  assigns: ['Asigna', 'Pides cursos a toda la institución o a un área, con fecha límite.'],
  on: 'Encendido',
  off: 'Apagado',
  welcome: 'Bienvenida del inicio',
  welcomeHint: 'Lo que tus alumnos ven arriba al entrar. Si la dejas vacía, no aparece.',
  welcomeText: 'Texto (opcional)',
  welcomePhoto: 'Imagen (opcional)',
  welcomePhotoHint:
    'PNG, JPG o WebP, hasta 10 MB. Sin foto, el texto va con un dibujo de tus colores.',
  welcomePhotoAlt: 'Imagen actual del inicio',
  welcomeSave: 'Guardar bienvenida',
  welcomeSaved: 'Listo. Ya se ve en el inicio.',
  changeType: 'Cambiar de plantilla',
  current: 'La que usas ahora',
  otherType: 'Mi institución es de otro tipo',
  changeHint: 'Cambian los menús, las palabras y el inicio.',
  changeTitle: (name: string) => `¿Cambiar a ${name}?`,
  changeYes: 'Cambiar',
  words: 'Cómo los llamas',
  wordsHint: 'Se usa en los menús y en los títulos.',
  word: {
    student: 'Quien aprende',
    teacher: 'Quien enseña',
    course: 'Lo que llevan',
  } satisfies Partial<Record<Word, string>> as Partial<Record<Word, string>>,
  plural: (label: string) => `${label}, en plural`,
  modules: {
    title: 'Funciones',
    about:
      'Enciende solo lo que usas. Lo que apagas no se borra: deja de verse, y vuelve igual cuando lo enciendes.',
    beyond: 'Tu plan no lo incluye.',
    ask: (name: string) => `¿Apagar «${name}»?`,
    kept: 'Deja de verse para todos. Nada se borra.',
    selling: (waiting: number, late: number, amount: string) =>
      [
        waiting > 0 &&
          (waiting === 1
            ? 'Hay 1 pago por confirmar.'
            : `Hay ${String(waiting)} pagos por confirmar.`),
        late > 0 && `Hay cuotas vencidas por ${amount}.`,
      ]
        .filter(Boolean)
        .join(' '),
    turnOff: 'Apagar',
  },
  integrations: {
    title: 'Conexiones',
    about: 'Con qué está conectada tu institución.',
    on: 'Conectado',
    trial: 'En modo de prueba',
    off: 'Sin conectar',
    connected: (n: number) => (n === 1 ? '1 conexión' : `${String(n)} conexiones`),
    connect: 'Conectar',
    manage: 'Administrar',
    list: {
      pay: [
        'Cobro en línea',
        'Tus alumnos pagan en línea y el dinero entra a tu cuenta de Culqi o Mercado Pago.',
      ],
      ai: [
        'Inteligencia artificial',
        'La cuenta de IA de tu institución, para no gastar los créditos del plan.',
      ],
      moodle: ['Moodle', 'El alumno entra desde su curso de siempre y la nota vuelve sola.'],
      tools: ['Herramientas externas', 'Laboratorios y simuladores que se abren desde un curso.'],
      google: [
        'Ingreso con Google',
        'Cada quien entra con su cuenta de Google, sin otra contraseña.',
      ],
      microsoft: [
        'Ingreso con Microsoft 365',
        'Cada quien entra con la cuenta de su Microsoft 365, sin otra contraseña.',
      ],
    } satisfies Record<string, [string, string]>,
  },
  features: 'Qué opciones usas',
  featuresHint:
    'Lo que apagas no se borra: solo deja de verse, y vuelve igual cuando lo enciendes.',
  feature: {
    path: ['Mi ruta', 'El avance de cada curso, como un camino.'],
    practice: ['Practicar', 'Ejercicios por tema y repaso de errores.'],
    rewards: ['Retos e insignias', 'Puntos, retos con premio y medallas.'],
    mocks: ['Simulacros', 'Exámenes de práctica con tiempo y puntaje.'],
    grades: ['Mis notas', 'La opción del menú con las notas de cada curso.'],
    certificates: ['Certificados', 'Los de los cursos terminados.'],
    families: [
      'Familias',
      'Sus cuentas y sus mensajes. Las familias que ya tienen cuenta siguen entrando.',
    ],
    timetable: ['Horarios', 'La semana de clases.'],
    campuses: ['Sedes', 'Los locales de la institución.'],
    sales: ['Venta de cursos', 'Un catálogo con precios, y los pagos que tú confirmas.'],
    training: ['Asignaciones', 'Cursos con fecha límite y cumplimiento por área.'],
  } satisfies Record<Feature, [name: string, detail: string]>,
  home: 'Qué ve el alumno al entrar',
  homeHint: 'En este orden, de arriba abajo.',
  block: {
    next: 'Con qué sigue en cada curso',
    practice: 'Errores por repasar',
    today: 'Horario de hoy',
    soon: 'Lo que viene',
    news: 'Anuncios',
    shop: 'Cursos por descubrir',
    training: 'Lo que le asignaste',
  } satisfies Record<Block, string>,
  up: (name: string) => `Subir «${name}»`,
  down: (name: string) => `Bajar «${name}»`,
  needsOption: (name: string) => `Se ve cuando enciendas «${name}».`,
  children: 'Los niños entran a su propia pantalla, con dibujos y voz. Esa no cambia.',
  menu: 'Así queda su menú',
  save: 'Guardar plantilla',
  saved: 'Listo. Cada persona lo verá al volver a abrir la página.',
  reset: 'Volver a la de su tipo',
  resetTitle: '¿Volver a la plantilla de su tipo?',
  resetDetail: (name: string) =>
    `Se pierden los cambios que hiciste en esta página y queda como viene para ${name}. Tus personas y contenidos se conservan.`,
  resetYes: 'Volver',
  typeChanged:
    'Las palabras, las opciones, los menús y el inicio pasan a ser los de este tipo, y se pierde lo que cambiaste en esta página. Tus personas, tus contenidos, tus colores y tu logo se conservan.',
};

import type { Block, Feature, Word } from '../template';

export const texts = {
  title: 'Plantilla',
  tile: 'Cómo llamas a cada persona, qué opciones usas y qué ve el alumno al entrar.',
  type: (name: string) => `Tipo de institución: ${name}`,
  detail:
    'Cada tipo trae sus palabras, sus opciones y su inicio. Aquí cambias lo que necesites. Tus personas y contenidos no se tocan.',
  changeType: 'Cambiar de tipo',
  words: 'Cómo los llamas',
  wordsHint: 'Se usa en los menús y en los títulos.',
  word: {
    student: 'Quien aprende',
    teacher: 'Quien enseña',
    course: 'Lo que llevan',
  } satisfies Partial<Record<Word, string>> as Partial<Record<Word, string>>,
  plural: (label: string) => `${label}, en plural`,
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
    'Al guardar, las palabras, los menús y el inicio pasan a ser los de este tipo. Tus personas y contenidos se conservan.',
};

/** Para quién es una institución o un curso: decide el aspecto que ve el alumno. */
export type Level = 'KINDER' | 'PRIMARY' | 'SCHOOL' | 'HIGHER' | 'ACADEMY' | 'CENTER' | 'COMPANY';

/** El diseño del sitio de una institución: cuaderno forrado, claro o formal. */
export type SiteStyle = 'COVER' | 'CLEAN' | 'FORMAL';

/** El color de NexoSkill: el sitio principal y su administración son neutros. */
export const NEUTRAL = '#33415c';

/**
 * Los colores fijos. Los de estado (correcto, incorrecto, pendiente, bloqueado) no los cambia ninguna institución: el
 * alumno no tiene que reaprenderlos. El fondo, las cajas, el texto y las líneas de aquí son los del sitio principal;
 * los de una institución se calculan con su color, en brand.ts.
 */
export const palette = {
  light: {
    page: '#f7f7f8',
    surface: '#ffffff',
    soft: '#ececef',
    ink: '#1f2328',
    muted: '#57606a',
    line: '#d3d6db',
    ok: '#0f704a',
    okSoft: '#dff5ea',
    bad: '#bf2c36',
    badSoft: '#fde9ea',
    warn: '#8c5300',
    warnSoft: '#fff0cf',
    lock: '#56647c',
    /** El resaltador: marca lo que sigue, y nada más. */
    mark: '#ffe45c',
    /** Las cosas del calendario. Cada una dice además qué es: el color solo ayuda a encontrarla. */
    dayClass: '#d5e8ff',
    dayDue: '#ffe4d8',
    dayExam: '#e8ddff',
    dayPay: '#fff1cc',
    dayCourse: '#d5f4ec',
    dayEvent: '#eceff1',
    /** El lapicero rojo: corrige, y nada más. */
    pen: '#c41e30',
  },
  dark: {
    page: '#15181c',
    surface: '#1e2227',
    soft: '#2a2f36',
    ink: '#f0f2f4',
    muted: '#b6bdc6',
    line: '#484f58',
    ok: '#86e5b6',
    okSoft: '#1c5641',
    bad: '#ffb0a0',
    badSoft: '#5a2a22',
    warn: '#f6d06f',
    warnSoft: '#4d4117',
    lock: '#bac8c1',
    mark: '#6b5d12',
    dayClass: '#1f3f63',
    dayDue: '#5c3424',
    dayExam: '#433268',
    dayPay: '#4f431a',
    dayCourse: '#1d4b41',
    dayEvent: '#363c43',
    pen: '#ff9d9d',
  },
  /**
   * Las opciones de una pregunta en el estilo «Vivo»: azul, morado, petróleo, ámbar, fucsia y pizarra. Ni verde ni
   * rojo: ahí dicen si acertó. Cada una lleva además su letra.
   */
  options: {
    light: ['#1d5fc4', '#7a3fc0', '#0b6e82', '#9a5b00', '#a3258a', '#4a5a78'],
    dark: ['#8ab8ff', '#c9a5ff', '#6fd3e3', '#f0bd62', '#f59be0', '#b3c2dc'],
    ink: { light: '#ffffff', dark: '#14181d' },
  },
  /** El fondo del estilo «Vivo intenso». Encima van los colores de noche y las opciones, con los de los forros. */
  show: '#2a1a66',
  /** Los demás estilos de pregunta: solo valores. Se dibujan y se comprueban en questions/styles.ts. */
  faces: {
    INTENSE: { accent: '#b9a7ff' },
    /** Para proyectar con la luz apagada. */
    NEON: {
      background: '#0b0d17',
      options: ['#22d3ff', '#ff6fd8', '#b8f53d', '#ffc92e'],
      option_ink: '#0b0d17',
      accent: '#3dffb5',
      ink: '#f5f7ff',
      radius: 16,
      weight: 700,
    },
    /** Para primaria y jardín. */
    PASTEL: {
      background: '#fff8e8',
      options: ['#bfe2ff', '#ffd0dd', '#d2f0c4', '#ffe199'],
      option_ink: '#2b2340',
      accent: '#6b3fb3',
      ink: '#2b2340',
      radius: 24,
      weight: 600,
    },
    GRADIENT: {
      background: '#4c1d95',
      background2: '#a21370',
      card: '#ffffff',
      options: ['#1d5fc4', '#7a3fc0', '#0b6e82', '#9a5b00'],
      option_ink: '#14181d',
      accent: '#ffe08a',
      ink: '#ffffff',
      radius: 20,
      weight: 600,
    },
    /** Para baja visión, proyectores desteñidos e impresión: todo a 7 a 1. */
    CONTRAST: {
      background: '#ffffff',
      card: '#ffffff',
      options: ['#000000', '#000000', '#000000', '#000000'],
      option_ink: '#000000',
      accent: '#00308f',
      ink: '#000000',
      radius: 6,
      weight: 700,
    },
  },
  /** Los forros de los cursos, con letra blanca encima. No los toca la marca. */
  worlds: ['#b8283d', '#1b57ad', '#965200', '#1f7347', '#6b3fb3'],
  /** La etiqueta pegada en cada forro: blanca, con tinta azul, en los dos temas. */
  label: { background: '#ffffff', ink: '#17234f' },
  /** La hoja de un certificado, igual en los dos temas. */
  paper: { background: '#fffdf7', ink: '#2b0f2b', soft: '#6d566c' },
  /** El espacio del niño, siempre claro: los cinco mundos con su sombra, el paisaje y las piezas de los juegos. */
  kid: {
    sky: '#8fdcff',
    bar: '#3e1976',
    ink: '#2a1a3a',
    num: '#e66300',
    'num-deep': '#b04a00',
    let: '#e5338a',
    'let-deep': '#b01565',
    for: '#8b45e6',
    'for-deep': '#6423b8',
    ani: '#12a150',
    'ani-deep': '#0a7438',
    pen: '#1479ee',
    'pen-deep': '#0b55b3',
    gold: '#ffd21f',
    'gold-deep': '#d9a800',
    star: '#f5a300',
    grass: '#4fc25a',
    good: '#22a84a',
    'good-soft': '#d9f7df',
    sand: '#efe2c4',
    trail: '#f1e6cd',
    dots: '#c9b68a',
    album: '#ffd9ec',
    off: '#e6eef2',
    red: '#e8352f',
    yellow: '#ffc61a',
    orange: '#ff7a1a',
    wood: '#a9692c',
    'wood-deep': '#7d4c1d',
    shade: '#fff0cc',
    night: '#2b2170',
  },
  /** El sitio de ventas de NexoSkill, siempre claro. No los usa ninguna aula. */
  site: {
    plum: '#3b1239',
    deep: '#2b0f2b',
    night: '#21091f',
    carmine: '#b0124a',
    amber: '#f6b91e',
    mint: '#35d3b4',
    coral: '#ff5c75',
    violet: '#9b8cff',
    sea: '#0f5c8a',
    leaf: '#0b7d66',
    lilac: '#eadbe8',
    mist: '#f7f3f7',
    veil: '#efe6ee',
    hair: '#eadfe9',
    edge: '#cdbfcc',
    text: '#5c4a5c',
    faint: '#6d566c',
    rust: '#8a2f0b',
    'rust-soft': '#fde3d8',
    'leaf-soft': '#d5f4ec',
    'leaf-ink': '#0b5e4c',
    clay: '#c2410c',
    bone: '#d9cfd8',
  },
} as const;

export type Colors = Record<keyof (typeof palette)['light'], string>;
/** Los que se calculan con el color de cada institución. */
export type Tints = Pick<Colors, 'page' | 'surface' | 'soft' | 'ink' | 'muted' | 'line'>;

/** El acento del marco: «Crear», las cuentas del menú y la marca de lo elegido. Igual en los dos temas. */
export const accents: { base: Accent } & Partial<Record<Level, Accent>> = {
  base: { fill: '#ffd166', ink: '#102a43' },
  KINDER: { fill: '#ffd21f', ink: '#102a43' },
  PRIMARY: { fill: '#f2c230', ink: '#102a43' },
  SCHOOL: { fill: '#f2c230', ink: '#102a43' },
  ACADEMY: { fill: '#ffb703', ink: '#102a43' },
  HIGHER: { fill: '#5fd0c5', ink: '#08203a' },
  COMPANY: { fill: '#ffb35c', ink: '#102a43' },
};
interface Accent {
  fill: string;
  ink: string;
}

export type Scheme = keyof Pick<typeof palette, 'light' | 'dark'>;

/** Dónde aparece cada color de texto, para comprobar que se lee. */
export const textPairs = (s: Colors) => [
  ...[s.ink, s.muted].flatMap((text) => [s.page, s.surface, s.soft].map((bg) => [text, bg])),
  ...[s.ok, s.bad, s.warn, s.lock].flatMap((text) => [s.page, s.surface].map((bg) => [text, bg])),
  [s.ok, s.okSoft],
  [s.bad, s.badSoft],
  [s.warn, s.warnSoft],
  [s.ink, s.mark],
  [s.ink, s.dayClass],
  [s.ink, s.dayDue],
  [s.ink, s.dayExam],
  [s.ink, s.dayPay],
  [s.ink, s.dayCourse],
  [s.ink, s.dayEvent],
  [s.pen, s.surface],
];

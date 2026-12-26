/** Para quién es una institución o un curso: decide el aspecto que ve el alumno. */
export type Level = 'KINDER' | 'PRIMARY' | 'SCHOOL' | 'HIGHER' | 'ACADEMY' | 'CENTER' | 'COMPANY';

/** El diseño del sitio de una institución: cuaderno forrado, claro o formal. */
export type SiteStyle = 'COVER' | 'CLEAN' | 'FORMAL';

/** El color de NexoSkill: el sitio principal y su administración son neutros. */
export const NEUTRAL = '#33415c';

/**
 * Los colores fijos de la plataforma: de día es una hoja de cuaderno y de noche, una pizarra. Los de estado (correcto, incorrecto,
 * pendiente, bloqueado) no los cambia ninguna institución: el alumno no tiene que reaprenderlos.
 * El color de la institución se ajusta solo, en brand.ts.
 */
export const palette = {
  light: {
    page: '#e9edf2',
    surface: '#ffffff',
    soft: '#e4ebf4',
    ink: '#17234f',
    muted: '#4d5b85',
    line: '#c3d2ea',
    ok: '#0f704a',
    okSoft: '#dff5ea',
    bad: '#bf2c36',
    badSoft: '#fde9ea',
    warn: '#8c5300',
    warnSoft: '#fff0cf',
    lock: '#56647c',
    /** El resaltador: marca lo que sigue, y nada más. */
    mark: '#ffe45c',
    /** El lapicero rojo: corrige, y nada más. */
    pen: '#c41e30',
  },
  dark: {
    page: '#11241d',
    surface: '#193229',
    soft: '#234237',
    ink: '#f2f7ef',
    muted: '#b8ccc0',
    line: '#416455',
    ok: '#86e5b6',
    okSoft: '#1c5641',
    bad: '#ffb0a0',
    badSoft: '#5a2a22',
    warn: '#f6d06f',
    warnSoft: '#4d4117',
    lock: '#bac8c1',
    mark: '#6b5d12',
    pen: '#ff9d9d',
  },
  /** Los forros de los cursos, con letra blanca encima. No los toca la marca. */
  worlds: ['#b8283d', '#1b57ad', '#965200', '#1f7347', '#6b3fb3'],
  /** La etiqueta pegada en cada forro: blanca, con tinta azul, en los dos temas. */
  label: { background: '#ffffff', ink: '#17234f' },
} as const;

type Colors = Record<keyof (typeof palette)['light'], string>;

/** Lo que cambia en cada nivel. Los colores de estado son los mismos en todos. */
export const levels: Record<Level, { light: Colors; dark: Colors }> = {
  KINDER: {
    light: {
      ...palette.light,
      page: '#e6f5ff',
      soft: '#fff3c9',
      ink: '#1f1d47',
      muted: '#4f5078',
      line: '#b4daf2',
    },
    dark: {
      ...palette.dark,
      page: '#0d1733',
      surface: '#172142',
      soft: '#212a4d',
      ink: '#f3f6ff',
      muted: '#c0c9ea',
      line: '#46548a',
    },
  },
  PRIMARY: {
    light: {
      ...palette.light,
      page: '#eefaf5',
      soft: '#fff1cc',
      ink: '#1c2b4a',
      muted: '#4b5975',
      line: '#b9dfd0',
    },
    dark: {
      ...palette.dark,
      page: '#0f2430',
      surface: '#17303e',
      soft: '#204052',
      ink: '#f1f8fb',
      muted: '#b7cbd5',
      line: '#3f6376',
    },
  },
  SCHOOL: { light: palette.light, dark: palette.dark },
  HIGHER: {
    light: {
      ...palette.light,
      page: '#ffffff',
      soft: '#f0f2f4',
      ink: '#08203a',
      muted: '#5e6d7e',
      line: '#d5dbe1',
    },
    dark: {
      ...palette.dark,
      page: '#051425',
      surface: '#172434',
      soft: '#263341',
      ink: '#f7f4f7',
      muted: '#cbced1',
      line: '#4b5662',
    },
  },
  ACADEMY: {
    light: {
      ...palette.light,
      page: '#fffaf0',
      soft: '#fdeccb',
      ink: '#2a2140',
      muted: '#5d5472',
      line: '#e8d8b6',
    },
    dark: {
      ...palette.dark,
      page: '#1a1528',
      surface: '#251e37',
      soft: '#352b4c',
      ink: '#f8f4ff',
      muted: '#c6bcda',
      line: '#5b4e7a',
    },
  },
  CENTER: {
    light: {
      ...palette.light,
      page: '#f1f8f8',
      soft: '#dfeef0',
      ink: '#12303a',
      muted: '#476069',
      line: '#bfd8dc',
    },
    dark: {
      ...palette.dark,
      page: '#0e1f26',
      surface: '#162c35',
      soft: '#214049',
      ink: '#eef7f9',
      muted: '#b0c8cf',
      line: '#41626d',
    },
  },
  /** También es el del sitio principal. */
  COMPANY: {
    light: {
      ...palette.light,
      page: '#f7f7f8',
      soft: '#ececef',
      ink: '#1f2328',
      muted: '#57606a',
      line: '#d3d6db',
    },
    dark: {
      ...palette.dark,
      page: '#15181c',
      surface: '#1e2227',
      soft: '#2a2f36',
      ink: '#f0f2f4',
      muted: '#b6bdc6',
      line: '#484f58',
    },
  },
};

/** El acento del marco: «Crear», las cuentas del menú y la marca de lo elegido. Igual en los dos temas. */
export const accents: { base: Accent } & Partial<Record<Level, Accent>> = {
  base: { fill: '#ffd166', ink: '#102a43' },
  HIGHER: { fill: '#5fd0c5', ink: '#08203a' },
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
  [s.pen, s.surface],
];

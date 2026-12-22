/** Para quién es una institución o un curso: decide el aspecto que ve el alumno. */
export type Level = 'KINDER' | 'SCHOOL' | 'HIGHER';

/**
 * Los colores fijos de la plataforma, en claro y en oscuro. Los de estado (correcto, incorrecto,
 * pendiente, bloqueado) no los cambia ninguna institución: el alumno no tiene que reaprenderlos.
 * El color de la institución se ajusta solo, en brand.ts.
 */
export const palette = {
  light: {
    page: '#f7f3f7',
    surface: '#ffffff',
    soft: '#efe7ee',
    ink: '#2b0f2b',
    muted: '#66506a',
    line: '#ddd0db',
    ok: '#117c55',
    okSoft: '#e3f7ee',
    bad: '#c8362f',
    badSoft: '#fdeae8',
    warn: '#a05d0c',
    warnSoft: '#fdf2e2',
    lock: '#606e7f',
  },
  dark: {
    page: '#1c0b1d',
    surface: '#2a142b',
    soft: '#382039',
    ink: '#fbeffa',
    muted: '#cdb6cb',
    line: '#573a57',
    ok: '#54dcc0',
    okSoft: '#123f38',
    bad: '#ffa588',
    badSoft: '#54241a',
    warn: '#f5c26b',
    warnSoft: '#4a3214',
    lock: '#b4bfcc',
  },
  /** Portadas y mundos, con letra blanca encima. No los toca la marca. */
  worlds: ['#c2255c', '#1864ab', '#a14a00', '#2b7a34', '#6741d9'],
  /** Menú lateral: oscuro en los dos temas. */
  side: { background: '#2b0f2b', ink: '#efe2ee', muted: '#cbb8c9' },
} as const;

type Colors = Record<keyof (typeof palette)['light'], string>;

/** Lo que cambia en cada nivel. Los colores de estado son los mismos en los tres. */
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
  SCHOOL: { light: palette.light, dark: palette.dark },
  HIGHER: {
    light: {
      ...palette.light,
      page: '#f6f6f4',
      soft: '#ecebe7',
      ink: '#1c2430',
      muted: '#535d6c',
      line: '#d3d1ca',
    },
    dark: {
      ...palette.dark,
      page: '#12151a',
      surface: '#1c2128',
      soft: '#262b33',
      ink: '#eef0f3',
      muted: '#b8c0cb',
      line: '#434b57',
    },
  },
};

export type Scheme = keyof Pick<typeof palette, 'light' | 'dark'>;

/** Dónde aparece cada color de texto, para comprobar que se lee. */
export const textPairs = (s: Colors) => [
  ...[s.ink, s.muted].flatMap((text) => [s.page, s.surface, s.soft].map((bg) => [text, bg])),
  ...[s.ok, s.bad, s.warn, s.lock].flatMap((text) => [s.page, s.surface].map((bg) => [text, bg])),
  [s.ok, s.okSoft],
  [s.bad, s.badSoft],
  [s.warn, s.warnSoft],
];

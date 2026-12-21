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
  /** Menú lateral: oscuro en los dos temas. */
  side: { background: '#2b0f2b', ink: '#efe2ee', muted: '#cbb8c9' },
} as const;

export type Scheme = keyof Pick<typeof palette, 'light' | 'dark'>;

/** Dónde aparece cada color de texto, para comprobar que se lee. */
export const textPairs = (s: (typeof palette)[Scheme]) => [
  ...[s.ink, s.muted].flatMap((text) => [s.page, s.surface, s.soft].map((bg) => [text, bg])),
  ...[s.ok, s.bad, s.warn, s.lock].flatMap((text) => [s.page, s.surface].map((bg) => [text, bg])),
  [s.ok, s.okSoft],
  [s.bad, s.badSoft],
  [s.warn, s.warnSoft],
];

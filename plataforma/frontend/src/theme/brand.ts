import { adjust, contrast, mix } from './contrast';
import { loadFont, type Look, type OwnColor, PLAIN_LOOK, shapeVariables, sizeOf } from './look';
import { NEUTRAL, palette, type Scheme, type SiteStyle, type Tints } from './palette';

export interface BrandColors {
  /** Botón principal y marcas de lo elegido. */
  fill: string;
  /** Texto sobre ese botón. */
  onFill: string;
  /** Enlaces, títulos y bordes de foco sobre el fondo. */
  text: string;
}

const WHITE = '#ffffff';
const BLACK = '#000000';
const TEXT = 4.5;
const SHAPE = 3;

function forScheme(color: string, backgrounds: string[], darkScheme: boolean): BrandColors {
  // Primero el botón se distingue del fondo; luego se elige el texto que mejor se lee encima.
  let fill = adjust(color, backgrounds, SHAPE, darkScheme ? WHITE : BLACK);
  let onFill = contrast(fill, WHITE) >= contrast(fill, BLACK) ? WHITE : palette.light.ink;
  if (contrast(fill, onFill) < TEXT) {
    // De noche se aclara, y de día se oscurece: así no se acerca al fondo
    onFill = darkScheme ? palette.light.ink : WHITE;
    fill = adjust(fill, [onFill], TEXT, darkScheme ? WHITE : BLACK);
  }
  const text = adjust(color, backgrounds, TEXT, darkScheme ? WHITE : BLACK);
  return { fill, onFill, text };
}

/**
 * El fondo, las cajas, el texto y las líneas de una institución: grises con un toque del color de su marco, para que la
 * página entera se vea suya. De noche salen de ese mismo marco, más oscuro.
 */
export function tints(
  color: string,
  chosen: string | null = null,
  own: Own = {},
): Record<Scheme, Tints> {
  const frame = frameOf(color, chosen);
  const night = mix(frame, BLACK, 0.52);
  const soft = mix(frame, WHITE, 0.92);
  const light = {
    // Un tono apenas más oscuro que las cajas: así se ve qué va junto
    page: mix(frame, WHITE, 0.965),
    surface: WHITE,
    soft,
    ink: adjust(mix(frame, BLACK, 0.25), [soft], 13, BLACK),
    muted: adjust(mix(frame, WHITE, 0.42), [soft], 4.8, BLACK),
    line: mix(frame, WHITE, 0.83),
  };
  return {
    light: withOwn(light, frame, own),
    dark: {
      page: night,
      surface: mix(night, WHITE, 0.07),
      soft: mix(night, WHITE, 0.13),
      ink: '#f7f4f7',
      muted: mix(night, WHITE, 0.79),
      line: mix(night, WHITE, 0.28),
    },
  };
}

type Own = Partial<Record<OwnColor, string | null>>;

/** Los de estado no los cambia nadie: el fondo y las cajas se aclaran hasta que se lean encima. */
const { ok, bad, warn, lock, pen } = palette.light;
export const pale = (color: string) => adjust(color, [ok, bad, warn, lock, pen], TEXT, WHITE);

/** Los que eligió de día, en vez de los que salen de su marco. De noche salen siempre del marco. */
function withOwn(auto: Tints, frame: string, own: Own): Tints {
  const page = own.page ? pale(own.page) : auto.page;
  const surface = own.box ? pale(own.box) : auto.surface;
  const soft = own.box ? mix(surface, frame, 0.08) : auto.soft;
  const all = [page, surface, soft];
  const ink = adjust(own.ink ?? auto.ink, all, 7, BLACK);
  return {
    page,
    surface,
    soft,
    ink,
    muted: adjust(own.ink ? mix(ink, surface, 0.35) : auto.muted, all, 4.8, BLACK),
    line: own.line ?? (own.box || own.page ? mix(surface, frame, 0.17) : auto.line),
  };
}

/** La barra de arriba con su color, igual en los dos temas, y la letra que se lee encima. */
export function barOf(color: string) {
  const dark = '#101418';
  const ink = contrast(color, WHITE) >= contrast(color, dark) ? WHITE : dark;
  const fill = adjust(color, [ink], 6.5, ink === WHITE ? BLACK : WHITE);
  return { fill, ink, soft: mix(fill, ink, 0.14), line: mix(fill, ink, 0.28) };
}

/** Un fondo de cualquier color y la letra que se lee encima. El color casi nunca se mueve: solo un tono medio, y apenas. */
export function groundOf(color: string): { fill: string; ink: string } {
  const ink =
    contrast(color, WHITE) >= contrast(color, palette.light.ink) ? WHITE : palette.light.ink;
  return { fill: adjust(color, [ink], TEXT, ink === WHITE ? BLACK : WHITE), ink };
}

/** El lado del ingreso, si eligió su color: oscuro lo justo para llevar letra blanca. */
export function doorVariables(look: Look): Record<string, string> {
  if (!look.door_color) return {};
  const side = adjust(look.door_color, [WHITE], 6.5, BLACK);
  return {
    '--color-side': side,
    '--color-side-ink': WHITE,
    '--color-side-muted': mix(WHITE, side, 0.14),
  };
}

/** El color que eligió la institución, en las versiones que se leen bien en cada tema. */
export function brandColors(
  color: string,
  frame: string | null = null,
  chosen: Own = {},
): {
  light: BrandColors;
  dark: BrandColors;
  side: string;
} {
  const own = tints(color, frame, chosen);
  // Contra sus fondos y contra los del sitio principal, donde también aparece
  const backgrounds = (scheme: Scheme) =>
    [own[scheme], palette[scheme]].flatMap(({ page, surface, soft }) => [page, surface, soft]);
  return {
    light: forScheme(color, backgrounds('light'), false),
    dark: forScheme(color, backgrounds('dark'), true),
    // Su forro, igual en los dos temas: oscuro lo justo para llevar letra blanca
    side: adjust(color, [WHITE], 6.5, BLACK),
  };
}

/**
 * ¿Hubo que cambiar el tono en el tema claro para que se lea? Se le avisa a quien lo eligió.
 * En el oscuro casi siempre se aclara, y eso no hace falta explicarlo.
 */
export function wasAdjusted(color: string, frame: string | null = null): boolean {
  const { light } = brandColors(color, frame);
  return light.fill !== color || light.text !== color;
}

/** El menú y la entrada de cada diseño: el forro del color de la institución, una hoja clara o un tono sobrio. */
function sideVariables(
  color: string,
  style: SiteStyle,
  chosen: string | null,
): Record<string, string> {
  if (style === 'CLEAN')
    return {
      '--color-side': 'var(--color-surface)',
      '--color-side-ink': 'var(--color-ink)',
      '--color-side-muted': 'var(--color-muted)',
      '--color-side-active': 'var(--color-soft)',
      '--color-side-active-ink': 'var(--color-brand-ink)',
    };
  const side = chosen
    ? frameOf(color, chosen)
    : style === 'FORMAL'
      ? formalSide(color)
      : brandColors(color).side;
  return {
    '--color-side': side,
    '--color-side-ink': WHITE,
    '--color-side-muted': mix(WHITE, side, 0.14),
    '--color-side-active': 'var(--color-page)',
    '--color-side-active-ink': 'var(--color-ink)',
  };
}

/** El marco de quien ya entró. Es más oscuro que el forro del ingreso: se mira todo el día y no compite con el contenido. */
function frameVariables(
  color: string,
  style: SiteStyle,
  chosen: string | null,
): Record<string, string> {
  if (style === 'CLEAN')
    return {
      '--color-frame': 'var(--color-surface)',
      '--color-frame-ink': 'var(--color-ink)',
      '--color-frame-muted': 'var(--color-muted)',
      '--color-frame-active': 'var(--color-soft)',
    };
  const frame = style === 'FORMAL' && !chosen ? formalSide(color) : frameOf(color, chosen);
  return {
    '--color-frame': frame,
    '--color-frame-ink': WHITE,
    '--color-frame-muted': mix(WHITE, frame, 0.22),
    '--color-frame-active': 'rgb(255 255 255 / 0.12)',
  };
}

/** El que eligió, oscuro lo justo para llevar letra blanca; o el que sale de su color. */
export const frameOf = (color: string, chosen: string | null = null) =>
  chosen ? adjust(chosen, [WHITE], 9, BLACK) : adjust(color, [WHITE], 14, BLACK);

/** El acento elegido y la letra que va encima. Se aclara hasta que se lea. */
export function accentOf(color: string, look: Look): { fill: string; ink: string } | null {
  if (!look.accent) return null;
  const ink = tints(color, look.frame).light.ink;
  return { fill: adjust(look.accent, [ink], 5.5, WHITE), ink };
}

export interface Adjusted {
  part: 'color' | 'frame' | 'accent' | OwnColor | 'door_color';
  from: string;
  to: string;
}
/** Qué colores hubo que mover para que se lean. El oscuro de noche no se cuenta: es lo esperado. */
export function adjustments(color: string, look: Look): Adjusted[] {
  const accent = accentOf(color, look);
  const all: Adjusted[] = [
    { part: 'color', from: color, to: brandColors(color, look.frame, look).light.text },
  ];
  if (look.frame) all.push({ part: 'frame', from: look.frame, to: frameOf(color, look.frame) });
  if (look.accent && accent) all.push({ part: 'accent', from: look.accent, to: accent.fill });
  const { light } = tints(color, look.frame, look);
  if (look.page) all.push({ part: 'page', from: look.page, to: light.page });
  if (look.box) all.push({ part: 'box', from: look.box, to: light.surface });
  if (look.ink) all.push({ part: 'ink', from: look.ink, to: light.ink });
  if (look.bar) all.push({ part: 'bar', from: look.bar, to: barOf(look.bar).fill });
  const door = doorVariables(look)['--color-side'];
  if (look.door_color && door) all.push({ part: 'door_color', from: look.door_color, to: door });
  // Un cambio que no se nota no merece aviso
  return all.filter(({ from, to }) => contrast(from, to) > 1.15);
}

/** Casi negro, con un toque del color de la institución. */
export const formalSide = (color: string) =>
  adjust(mix('#1b2430', color, 0.14), [WHITE], 10, BLACK);

/** Sus variables, para la página entera o para una parte de ella. */
export function brandVariables(
  color: string,
  style: SiteStyle = 'COVER',
  frame: string | null = null,
  own: Own = {},
): Record<string, string> {
  const { light, dark } = brandColors(color, frame, own);
  const both = (a: string, b: string) => `light-dark(${a}, ${b})`;
  return {
    '--color-brand': both(light.fill, dark.fill),
    '--color-on-brand': both(light.onFill, dark.onFill),
    '--color-brand-ink': both(light.text, dark.text),
    ...sideVariables(color, style, frame),
    ...frameVariables(color, style, frame),
  };
}

/** Lo mismo, más sus propios fondos, texto y líneas: el aspecto completo de una institución. */
export function lookVariables(
  color: string,
  style: SiteStyle = 'COVER',
  look: Look = PLAIN_LOOK,
): Record<string, string> {
  const { light, dark } = tints(color, look.frame, look);
  const bar = look.bar ? barOf(look.bar) : null;
  const accent = accentOf(color, look);
  const own = (Object.keys(light) as (keyof Tints)[]).map((name) => [
    `--color-${name}`,
    `light-dark(${light[name]}, ${dark[name]})`,
  ]);
  return {
    '--color-hero': frameOf(color, look.frame),
    ...Object.fromEntries(own),
    ...brandVariables(color, style, look.frame, look),
    ...(bar && {
      '--bar': bar.fill,
      '--bar-ink': bar.ink,
      '--bar-soft': bar.soft,
      '--bar-line': bar.line,
    }),
    ...(accent && { '--color-accent': accent.fill, '--color-on-accent': accent.ink }),
    ...(look.areas === 'BRAND' &&
      Object.fromEntries(
        worldsOf(color, look.frame).map((one, i) => [`--color-world-${String(i + 1)}`, one]),
      )),
    ...shapeVariables(look),
  } as Record<string, string>;
}

/** Los cinco forros de los cursos, del color de la institución y su marco. Todos llevan letra blanca. */
export function worldsOf(color: string, frame: string | null = null): string[] {
  const side = brandColors(color, frame).side;
  const dark = frameOf(color, frame);
  return [side, mix(side, dark, 0.5), mix(side, WHITE, 0.16), dark, mix(side, '#5b6470', 0.5)].map(
    (one) => adjust(one, [WHITE], TEXT, BLACK),
  );
}

/** Lo que el estilo no puede decir con una variable: cómo son las cajas y si la barra de arriba tiene su color. */
export const marksOf = (look: Look) => ({
  'data-boxes': look.boxes ?? 'LINE',
  'data-bar': look.bar ? 'OWN' : 'PLAIN',
});
/** En la página, lo de siempre va sin marca: así una vista previa puede llevar la suya. */
function mark(look: Look): void {
  const root = document.documentElement;
  root.toggleAttribute('data-boxes', Boolean(look.boxes));
  root.toggleAttribute('data-bar', Boolean(look.bar));
  if (look.boxes) root.dataset.boxes = look.boxes;
  if (look.bar) root.dataset.bar = 'OWN';
}

let applied: string[] = [];
function apply(variables: Record<string, string>, style: SiteStyle): void {
  const root = document.documentElement;
  root.dataset.style = style;
  for (const name of applied) root.style.removeProperty(name);
  applied = Object.keys(variables);
  for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
}

export function applyBrand(
  color: string,
  style: SiteStyle = 'COVER',
  look: Look = PLAIN_LOOK,
): void {
  const root = document.documentElement;
  delete root.dataset.site;
  loadFont(look.font);
  loadFont(look.titles ?? null);
  apply(lookVariables(color, style, look), style);
  root.style.fontSize = sizeOf(look);
  mark(look);
}

/** El sitio principal, su administración y lo que se ve antes de conocer la institución. */
export function applyNeutral(): void {
  document.documentElement.style.fontSize = '';
  mark(PLAIN_LOOK);
  apply(brandVariables(NEUTRAL, 'FORMAL'), 'FORMAL');
  document.documentElement.dataset.level = 'COMPANY';
  document.documentElement.dataset.site = 'MAIN';
  delete document.documentElement.dataset.classic;
}

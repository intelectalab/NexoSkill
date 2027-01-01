import { type CSSProperties, useEffect, useSyncExternalStore } from 'react';

import { request } from '../http';
import { contrast, mix, parse } from '../theme/contrast';
import { NEUTRAL, palette } from '../theme/palette';

/** Los siete que trae el producto. */
export const BUILT_IN = [
  'PLAIN',
  'VIVID',
  'INTENSE',
  'NEON',
  'PASTEL',
  'GRADIENT',
  'CONTRAST',
] as const;
export type BuiltIn = (typeof BUILT_IN)[number];
/** Uno de los siete o el id de uno propio. */
export type Style = BuiltIn | (string & {});

/** Un estilo son estos valores y nada más: con ellos se dibuja y con ellos se comprueba que se lea. */
export interface Paint {
  background: string;
  /** El otro extremo, si el fondo va de un color a otro. */
  background2: string | null;
  /** El fondo de cada opción cuando no va pintada entera: entonces su color está en el borde y en la letra. */
  card: string | null;
  /** Las opciones A, B, C y D; la quinta vuelve a empezar. La letra las distingue siempre. */
  options: readonly string[];
  option_ink: string;
  /** El reloj, los botones y los detalles. */
  accent: string;
  ink: string;
  radius: number;
  weight: number;
}

const white = palette.light.surface;
const cards = {
  background: white,
  background2: null,
  card: white,
  option_ink: palette.light.ink,
  ink: palette.light.ink,
  accent: NEUTRAL,
  radius: 13,
  weight: 500,
};

/**
 * Los valores de cada uno. Los tres primeros se siguen dibujando con las clases de siempre, que siguen el tema y el
 * color de la institución: aquí están los suyos solo para partir de ellos.
 */
export const paints: Record<BuiltIn, Paint> = {
  PLAIN: { ...cards, options: [NEUTRAL, NEUTRAL, NEUTRAL, NEUTRAL] },
  VIVID: { ...cards, options: palette.options.light.slice(0, 4) },
  INTENSE: {
    background: palette.show,
    background2: null,
    card: null,
    options: [palette.worlds[1], palette.worlds[0], palette.worlds[3], palette.worlds[2]],
    option_ink: white,
    accent: palette.faces.INTENSE.accent,
    ink: white,
    radius: 13,
    weight: 700,
  },
  NEON: { ...palette.faces.NEON, background2: null, card: null },
  PASTEL: { ...palette.faces.PASTEL, background2: null, card: null },
  GRADIENT: palette.faces.GRADIENT,
  CONTRAST: { ...palette.faces.CONTRAST, background2: null },
};

/** Cuánto pide cada uno para leerse. El de baja visión, más. */
export const ratioOf = (base: BuiltIn) => (base === 'CONTRAST' ? 7 : 4.5);

const grounds = ({ background, background2 }: Pick<Paint, 'background' | 'background2'>) =>
  background2 === null
    ? [background]
    : [0, 0.25, 0.5, 0.75, 1].map((at) => mix(background, background2, at));

/** El tono más parecido que cumple, hacia el negro o hacia el blanco. Vacío si no hay ninguno. */
function nearest(color: string, passes: (candidate: string) => boolean): string {
  for (let step = 1; step <= 100; step++)
    for (const toward of ['#000000', '#ffffff']) {
      const candidate = mix(color, toward, step / 100);
      if (passes(candidate)) return candidate;
    }
  return '';
}

/**
 * Los colores que no se leen y, por cada uno, el más cercano que sí. El servidor hace la misma cuenta al guardar
 * (app/Modules/Questions/Domain/Paint.php).
 */
export function unread(paint: Paint, base: BuiltIn): Record<string, string> {
  const ratio = ratioOf(base);
  const { background, background2, card, option_ink, accent, ink } = paint;
  const reads = (text: string, from: string, to: string | null = null) =>
    grounds({ background: from, background2: to }).every((bg) => contrast(text, bg) >= ratio);
  const found: Record<string, string> = {};
  if (!reads(ink, background, background2)) {
    if (background2 !== null && reads(ink, background))
      found.background2 = nearest(background2, (c) => reads(ink, background, c));
    else found.background = nearest(background, (c) => reads(ink, c));
  }
  if (!reads(accent, background, background2))
    found.accent = nearest(accent, (c) => reads(c, background, background2));
  if (card !== null && !reads(option_ink, card))
    found.card = nearest(card, (c) => reads(option_ink, c));
  paint.options.forEach((option, i) => {
    if (!reads(card ?? option_ink, option))
      found[`options.${String(i)}`] = nearest(option, (c) => reads(card ?? option_ink, c));
  });
  return found;
}

/** Verde o rojo: en una tarjeta blanca se confunden con «correcto» e «incorrecto». */
export function looksLikeVerdict(color: string): boolean {
  const [r, g, b] = parse(color);
  const most = Math.max(r, g, b);
  const spread = most - Math.min(r, g, b);
  if (spread < 40) return false;
  const hue =
    most === r
      ? ((g - b) / spread + 6) % 6
      : most === g
        ? (b - r) / spread + 2
        : (r - g) / spread + 4;
  const degrees = hue * 60;
  return degrees < 18 || degrees > 342 || (degrees > 85 && degrees < 165);
}

const dark = ({ ink }: Paint) => contrast(ink, '#000000') > contrast(ink, '#ffffff');
/** La letra que mejor se lee sobre ese color. */
const best = (color: string) =>
  contrast('#ffffff', color) >= contrast('#000000', color) ? '#ffffff' : '#000000';

/**
 * Las variables de color de todo lo que va dentro: no solo las opciones, también los demás tipos de pregunta, el
 * resultado, los avisos y los botones. Lo que el estilo no dice se calcula para que se lea sobre su fondo.
 */
export function variablesOf(paint: Paint, base: BuiltIn): Record<string, string> {
  const ratio = ratioOf(base);
  const { background, background2, card, options, option_ink, accent, ink, radius } = paint;
  const on = dark(paint);
  const state = on ? palette.dark : palette.light;
  const under = grounds(paint);
  /** Un texto que se lee sobre todos esos fondos. */
  const text = (color: string, ...more: string[]) => {
    const passes = (c: string) => [...under, ...more].every((bg) => contrast(c, bg) >= ratio);
    return passes(color) ? color : nearest(color, passes) || ink;
  };
  /** Un fondo sobre el que se lee el texto del estilo. */
  const ground = (color: string) => {
    const passes = (c: string) => contrast(ink, c) >= ratio;
    return passes(color) ? color : nearest(color, passes) || background;
  };
  const soft = ground(mix(background, ink, on ? 0.16 : 0.08));
  const okSoft = ground(state.okSoft);
  const badSoft = ground(state.badSoft);
  const warnSoft = ground(state.warnSoft);
  const line = mix(background, ink, base === 'CONTRAST' ? 1 : 0.35);
  const brandInk = text(accent, soft);
  const colors: Record<string, string> = {
    page: background,
    surface: background,
    show: background,
    box: background,
    'box-line': line,
    chip: soft,
    soft,
    ink,
    muted: text(mix(ink, background, 0.22), soft),
    line,
    ok: text(state.ok, soft, okSoft),
    'ok-soft': okSoft,
    bad: text(state.bad, soft, badSoft),
    'bad-soft': badSoft,
    warn: text(state.warn, soft, warnSoft),
    'warn-soft': warnSoft,
    lock: text(state.lock, soft),
    mark: ground(state.mark),
    pen: text(state.pen, soft),
    brand: accent,
    'on-brand': best(accent),
    'brand-ink': brandInk,
    accent: brandInk,
    'on-accent': best(brandInk),
    hero: soft,
    'hero-ink': ink,
    face: card ?? background,
    'face-ink': card === null ? ink : option_ink,
    'face-on': card === null ? soft : mix(card, option_ink, 0.1),
    'on-opt': card ?? option_ink,
  };
  for (let i = 0; i < 6; i++)
    colors[`opt-${String(i + 1)}`] = options[i % options.length] ?? accent;
  return {
    ...Object.fromEntries(
      Object.entries(colors).map(([name, color]) => [`--color-${name}`, color]),
    ),
    '--face-from': background,
    '--face-to': background2 ?? background,
    '--face-weight': String(paint.weight),
    '--radius-lg': `${String(radius * 0.75)}px`,
    '--radius-xl': `${String(radius)}px`,
    '--radius-2xl': `${String(radius * 1.25)}px`,
  };
}

/** Uno de la institución. Sin valores: ya se quitó, y se ve con el que fue su punto de partida. */
export interface OwnStyle {
  id: string;
  name: string;
  base: BuiltIn;
  paint: Paint | null;
}
export type StyleDraft = Pick<OwnStyle, 'name' | 'base'> & { paint: Paint };

const PATH = '/question-styles';
type Answer = Promise<{ data: OwnStyle[] }>;

let known: OwnStyle[] | null = null;
let asked = false;
const listeners = new Set<() => void>();
function keep(next: OwnStyle[] | null): void {
  known = next;
  listeners.forEach((tell) => tell());
}
const listen = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

/** Los propios se piden una vez, y solo donde se eligen o donde se usa uno. */
export function useOwnStyles(needed = true): OwnStyle[] | null {
  const list = useSyncExternalStore(listen, () => known);
  useEffect(() => {
    if (!needed || asked) return;
    asked = true;
    (request('GET', PATH) as Answer).then(
      ({ data }) => keep(data),
      // Sin ellos se ve el sobrio; la próxima pantalla vuelve a pedirlos
      () => {
        asked = false;
      },
    );
  }, [needed]);
  return list;
}

/** Para las pruebas: como al abrir la página. */
export const forgetStyles = (list: OwnStyle[] | null = null) => {
  asked = list !== null;
  keep(list);
};

export const styles = {
  save: async (id: string | null, draft: StyleDraft) => {
    const { data } = await (request(id ? 'PUT' : 'POST', id ? `${PATH}/${id}` : PATH, {
      body: draft,
    }) as Answer);
    asked = true;
    keep(data);
  },
  remove: async (id: string) => {
    const { data } = await (request('DELETE', `${PATH}/${id}`) as Answer);
    keep(data);
  },
};

/** Cómo se dibuja cada opción. SOLID: pintada entera. CARD: tarjeta con su color en el borde y la letra. */
export type Tone = 'PLAIN' | 'VIVID' | 'INTENSE' | 'SOLID' | 'CARD';

export interface Drawn {
  base: BuiltIn;
  tone: Tone;
  /** Letra grande y el resultado a toda pantalla: con las opciones de colores, el verde y el rojo no bastan. */
  big: boolean;
  /** Para la caja donde va la pregunta. */
  box: { 'data-face': string; 'data-paint'?: 'DARK' | 'LIGHT'; style?: CSSProperties };
}

const isBuiltIn = (style: string): style is BuiltIn =>
  (BUILT_IN as readonly string[]).includes(style);

export function draw(style: Style, own: OwnStyle[] | null): Drawn {
  const mine = isBuiltIn(style) ? null : own?.find((s) => s.id === style);
  const base = isBuiltIn(style) ? style : (mine?.base ?? 'PLAIN');
  const paint = mine?.paint ?? paints[base];
  if (!mine?.paint && (base === 'PLAIN' || base === 'VIVID' || base === 'INTENSE'))
    return { base, tone: base, big: base === 'INTENSE', box: { 'data-face': base } };
  return drawPaint(paint, base);
}

export function drawPaint(paint: Paint, base: BuiltIn): Drawn {
  const on = dark(paint);
  return {
    base,
    tone: paint.card === null ? 'SOLID' : 'CARD',
    big: paint.card === null && on,
    box: {
      'data-face': base,
      'data-paint': on ? 'DARK' : 'LIGHT',
      style: variablesOf(paint, base) as CSSProperties,
    },
  };
}

/** El estilo elegido, ya resuelto: uno propio trae sus colores y uno quitado vuelve al que fue su base. */
export function useDrawn(style: Style): Drawn {
  return draw(style, useOwnStyles(!isBuiltIn(style)));
}

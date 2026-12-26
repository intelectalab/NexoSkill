import { contrast, format, parse, type Rgb } from './contrast';
import { type Corners, type Font, FONTS } from './look';

interface Seen {
  color: string;
  times: number;
  hue: number;
  vivid: number;
  light: number;
}

export interface Found {
  color?: string;
  frame?: string;
  accent?: string;
  font?: Font;
  corners?: Corners;
}

function describe(color: string, times: number): Seen {
  const [r, g, b] = parse(color).map((c) => c / 255) as Rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const light = (max + min) / 2;
  const hue =
    d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return {
    color,
    times,
    hue: hue * 60,
    vivid: d === 0 ? 0 : d / (1 - Math.abs(2 * light - 1)),
    light,
  };
}

function colorsIn(text: string): Seen[] {
  const times = new Map<string, number>();
  const add = (color: string) => times.set(color, (times.get(color) ?? 0) + 1);
  for (const [found] of text.matchAll(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const code = found.slice(1).toLowerCase();
    add(`#${code.length === 3 ? [...code].map((c) => c + c).join('') : code.slice(0, 6)}`);
  }
  for (const [, r, g, b] of text.matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi))
    add(format([r, g, b].map((c) => Math.min(255, Number(c))) as Rgb));
  return [...times].map(([color, n]) => describe(color, n));
}

const best = (list: Seen[], score: (one: Seen) => number) =>
  list.reduce<Seen | undefined>((a, b) => (a && score(a) >= score(b) ? a : b), undefined);

/**
 * Lo que se reconoce en el manual de marca o en el CSS que alguien pega: sus colores, su letra y sus bordes.
 * Solo se leen esos valores: nada de lo pegado se guarda ni se ejecuta.
 */
export function readStyles(text: string): Found {
  const found: Found = {};
  const all = colorsIn(text);
  const vivid = all.filter((c) => c.vivid > 0.22 && c.light > 0.12 && c.light < 0.9);
  const main = best(
    vivid,
    (c) =>
      c.times *
      (0.4 + c.vivid) *
      (1 - Math.abs(c.light - 0.42)) *
      (contrast(c.color, '#ffffff') >= 2.6 ? 1 : 0.2),
  );
  if (main) {
    found.color = main.color;
    const frame = best(
      all.filter((c) => c !== main && c.light < 0.3),
      (c) => c.times * (0.5 + c.vivid),
    );
    if (frame) found.frame = frame.color;
    const away = (c: Seen) => {
      const d = Math.abs(c.hue - main.hue);
      return Math.min(d, 360 - d);
    };
    const accent = best(
      vivid.filter((c) => c !== main && c !== frame && c.light > 0.25),
      (c) => away(c) * c.times ** 0.3,
    );
    if (accent) found.accent = accent.color;
  }

  const families = [...text.matchAll(/font-family\s*:\s*([^;}]+)/gi)].map((m) => m[1] ?? '');
  const font = [...families, text]
    .map((family) => FONTS.find((name) => family.toLowerCase().includes(name.toLowerCase())))
    .find((name) => name !== undefined);
  if (font) found.font = font;

  const sizes = [...text.matchAll(/border-radius\s*:\s*([\d.]+)(px|rem|em)/gi)]
    .map(([, n, unit]) => Number(n) * (unit?.toLowerCase() === 'px' ? 1 : 16))
    .sort((a, b) => a - b);
  const middle = sizes[Math.floor(sizes.length / 2)];
  if (middle !== undefined) found.corners = middle < 5 ? 'SQUARE' : middle < 12 ? 'SOFT' : 'ROUND';
  return found;
}

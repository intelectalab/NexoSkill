/** Contraste según WCAG 2.2. Un texto se lee bien con 4.5 a 1; un borde o un botón se distingue con 3 a 1. */
export type Rgb = [number, number, number];

export function parse(hex: string): Rgb {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (value === undefined) throw new Error(`Color no válido: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
}

export function format([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(color: string): number {
  const [r, g, b] = parse(color).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Mezcla con otro color: 0 deja el original y 1 lo reemplaza. */
export function mix(color: string, toward: string, amount: number): string {
  const a = parse(color);
  const b = parse(toward);
  return format(a.map((c, i) => c + ((b[i] ?? 0) - c) * amount) as Rgb);
}

/**
 * El tono más parecido al original que logra el contraste pedido contra todos los fondos,
 * acercándolo a «toward» (negro para fondos claros, blanco para oscuros).
 */
export function adjust(color: string, against: string[], ratio: number, toward: string): string {
  const passes = (c: string) => against.every((bg) => contrast(c, bg) >= ratio);
  if (passes(color)) return color;
  for (let step = 1; step <= 100; step++) {
    const candidate = mix(color, toward, step / 100);
    if (passes(candidate)) return candidate;
  }
  return toward;
}

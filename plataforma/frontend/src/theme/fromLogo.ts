import { useEffect, useState } from 'react';

import { format, type Rgb } from './contrast';

const MOST = 4;
const STEPS = 24;

/** Tono (0 a 1), viveza y luz de un color. */
function describe([r, g, b]: Rgb): { hue: number; chroma: number; light: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const hue =
    chroma === 0
      ? 0
      : max === r
        ? ((g - b) / chroma + 6) % 6
        : max === g
          ? (b - r) / chroma + 2
          : (r - g) / chroma + 4;
  return { hue: hue / 6, chroma: chroma / 255, light: (max + min) / 510 };
}

/**
 * Los colores que más pesan en una imagen, del más presente al menos. No cuentan el fondo blanco
 * ni los grises; si solo hay negro o gris oscuro, ese es el color.
 */
export function mainColors(pixels: ArrayLike<number>): string[] {
  const groups = Array.from({ length: STEPS }, () => ({ weight: 0, sum: [0, 0, 0] as Rgb }));
  const dark = { weight: 0, sum: [0, 0, 0] as Rgb };
  let seen = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if ((pixels[i + 3] ?? 0) < 128) continue;
    const color: Rgb = [pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0];
    const { hue, chroma, light } = describe(color);
    seen += 1;
    const vivid = chroma > 0.18 && light > 0.08 && light < 0.94;
    const group = vivid ? groups[Math.floor(hue * STEPS) % STEPS] : light < 0.4 ? dark : undefined;
    if (!group) continue;
    const weight = vivid ? 0.4 + chroma : 1;
    group.weight += weight;
    group.sum = group.sum.map((c, k) => c + (color[k] ?? 0) * weight) as Rgb;
  }
  if (seen === 0) return [];
  const average = ({ weight, sum }: typeof dark) => format(sum.map((c) => c / weight) as Rgb);

  const found: string[] = [];
  const taken = new Set<number>();
  for (const at of groups
    .map((_, i) => i)
    .sort((a, b) => (groups[b]?.weight ?? 0) - (groups[a]?.weight ?? 0))) {
    const group = groups[at];
    // Los bordes suavizados dejan un poco de cada tono: no son colores del logo
    if (!group || group.weight < seen * 0.02 || found.length === MOST) break;
    // El tono de al lado es el mismo color con otra luz
    if (!taken.has((at + 1) % STEPS) && !taken.has((at + STEPS - 1) % STEPS))
      found.push(average(group));
    taken.add(at);
  }
  if (found.length === 0 && dark.weight > seen * 0.02) found.push(average(dark));
  return found;
}

async function read(url: string, signal: AbortSignal): Promise<string[]> {
  const image = await createImageBitmap(await (await fetch(url, { signal })).blob());
  const scale = Math.min(1, 96 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return [];
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return mainColors(context.getImageData(0, 0, canvas.width, canvas.height).data);
}

/** Los colores del logo. Vacío mientras no hay logo, se lee o no se puede leer. */
export function useLogoColors(logo: string | null): string[] {
  const [found, setFound] = useState<{ logo: string; colors: string[] } | null>(null);
  useEffect(() => {
    if (logo === null) return;
    const controller = new AbortController();
    read(logo, controller.signal).then(
      (colors) => setFound({ logo, colors }),
      () => undefined,
    );
    return () => controller.abort();
  }, [logo]);
  return found !== null && found.logo === logo ? found.colors : [];
}

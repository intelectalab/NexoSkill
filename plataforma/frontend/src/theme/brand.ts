import { adjust, contrast } from './contrast';
import { levels, palette } from './palette';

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
    fill = adjust(fill, [WHITE], TEXT, BLACK);
    onFill = WHITE;
  }
  const text = adjust(color, backgrounds, TEXT, darkScheme ? WHITE : BLACK);
  return { fill, onFill, text };
}

/** El color que eligió la institución, en las versiones que se leen bien en cada tema. */
export function brandColors(color: string): {
  light: BrandColors;
  dark: BrandColors;
  side: string;
} {
  const { side } = palette;
  // Contra los fondos de los tres niveles: un curso puede tener otro que su institución
  const backgrounds = (scheme: 'light' | 'dark') =>
    Object.values(levels).flatMap((level) => {
      const { page, surface, soft } = level[scheme];
      return [page, surface, soft];
    });
  return {
    light: forScheme(color, backgrounds('light'), false),
    dark: forScheme(color, backgrounds('dark'), true),
    // Marca del elemento elegido en el menú lateral oscuro
    side: adjust(color, [side.background], SHAPE, WHITE),
  };
}

/**
 * ¿Hubo que cambiar el tono en el tema claro para que se lea? Se le avisa a quien lo eligió.
 * En el oscuro casi siempre se aclara, y eso no hace falta explicarlo.
 */
export function wasAdjusted(color: string): boolean {
  const { light } = brandColors(color);
  return light.fill !== color || light.text !== color;
}

export function applyBrand(color: string, root: HTMLElement = document.documentElement): void {
  const { light, dark, side } = brandColors(color);
  const both = (a: string, b: string) => `light-dark(${a}, ${b})`;
  root.style.setProperty('--color-brand', both(light.fill, dark.fill));
  root.style.setProperty('--color-on-brand', both(light.onFill, dark.onFill));
  root.style.setProperty('--color-brand-ink', both(light.text, dark.text));
  root.style.setProperty('--color-brand-side', side);
}

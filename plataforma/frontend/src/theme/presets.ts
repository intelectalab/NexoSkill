import { type Look, PLAIN_LOOK } from './look';
import type { SiteStyle } from './palette';

/** Un estilo entero: el color principal, el menú y lo que cambia del aspecto. */
export interface FullStyle {
  brand_color: string;
  style: SiteStyle;
  look: Look;
}
const make = (brand_color: string, style: SiteStyle, look: Partial<Look>): FullStyle => ({
  brand_color,
  style,
  look: { ...PLAIN_LOOK, ...look },
});

/** Para partir de algo ya armado y ajustarlo. */
export const presets: Record<string, FullStyle> = {
  Cuaderno: make('#14805e', 'COVER', {
    frame: '#12372a',
    accent: '#f2c230',
    font: 'Nunito',
    corners: 'ROUND',
  }),
  Campus: make('#0b5fb3', 'COVER', {
    frame: '#0a2a4d',
    accent: '#5fd0c5',
    font: 'Source Sans 3',
    titles: 'Merriweather',
    corners: 'MEDIUM',
    door: 'RIGHT',
  }),
  Corporativo: make('#1f4fd8', 'CLEAN', {
    accent: '#ffb35c',
    font: 'Inter',
    corners: 'SOFT',
    space: 'COMPACT',
    boxes: 'SHADOW',
    door: 'NONE',
  }),
  Vibrante: make('#7c2ae8', 'COVER', {
    frame: '#2a0f5e',
    accent: '#ffb703',
    font: 'Poppins',
    corners: 'ROUND',
    boxes: 'RAISED',
    page: '#f6f1ff',
  }),
  Cálido: make('#b4430f', 'COVER', {
    frame: '#4a2010',
    accent: '#ffd166',
    font: 'Lato',
    titles: 'Lora',
    corners: 'MEDIUM',
    page: '#fbf4ea',
    line: '#e6d5c0',
  }),
  Clásico: make('#7a1f33', 'FORMAL', {
    frame: '#2b0f16',
    accent: '#d9b25f',
    font: 'Open Sans',
    titles: 'Merriweather',
    corners: 'SQUARE',
    door: 'TOP',
  }),
  Minimalista: make('#22262b', 'CLEAN', {
    accent: '#ffd21f',
    font: 'Work Sans',
    corners: 'SOFT',
    boxes: 'PLAIN',
    space: 'WIDE',
    door: 'NONE',
  }),
  Tecnológico: make('#0e7490', 'COVER', {
    frame: '#0b1f33',
    accent: '#4ade80',
    font: 'Roboto',
    titles: 'Montserrat',
    corners: 'MEDIUM',
    bar: '#0b1f33',
    door_color: '#0b1f33',
  }),
};

import { createContext, useContext } from 'react';

import { ChildContext } from '../theme/child';
import { plain } from '../ui/plain';
import { type BuiltIn, type Drawn, type Style, type Tone, useDrawn } from './styles';

export type { Style } from './styles';

/** Fichas grandes, fichas en columnas o una debajo de otra. */
export type Look = 'TILES' | 'GRID' | 'LIST';

/** Hasta aquí una opción cabe en una ficha sin partirse en muchas líneas. */
const SHORT = 40;
/** Una fórmula se dibuja: su código es mucho más largo que lo que ocupa. */
const FORMULA = 'x'.repeat(12);

const letters = (text: string) =>
  [...plain(text.replace(/\\\(.+?\\\)|`[^`]+`/gs, FORMULA)).trim()].length;

/** Cómo se muestra una pregunta según lo que trae. Se calcula al dibujarla: no cambia el tipo ni la corrección. */
export function lookOf(kind: string, prompt: { options?: unknown; statements?: unknown }): Look {
  if (kind === 'tf')
    return (prompt.statements as unknown[] | undefined)?.length === 1 ? 'TILES' : 'LIST';
  if (kind !== 'single' && kind !== 'multi') return 'LIST';
  const options = (prompt.options ?? []) as { text: string }[];
  return options.every((o) => letters(o.text) <= SHORT) ? 'GRID' : 'LIST';
}

/** En kinder todo sigue como estaba. */
export const PlainContext = createContext(false);

/** Lo que eligió el docente. En AUTO lo decide el largo de las opciones. */
export type Layout = 'AUTO' | Look;
export interface Face {
  layout: Layout;
  style: Style;
}
/** Lo de antes no trae ninguno de los dos: se ve como siempre. */
export const faceOf = (from: Partial<Face> | null | undefined): Face => ({
  layout: from?.layout ?? 'AUTO',
  style: from?.style ?? 'PLAIN',
});
export const FaceContext = createContext<Face>(faceOf(null));
/** Un estilo que se está armando y todavía no se guarda: manda sobre el elegido. */
export const DrawnContext = createContext<Drawn | null>(null);

/** Con qué maqueta y estilo se dibuja aquí una pregunta que, sola, iría con `auto`. */
export function useFace(auto: Look = 'LIST'): {
  look: Look;
  base: BuiltIn;
  tone: Tone;
  /** Letra grande y el resultado a toda pantalla. */
  big: boolean;
  kept: boolean;
} {
  const { layout, style } = useContext(FaceContext);
  const plainly = useContext(PlainContext);
  const child = useContext(ChildContext);
  const same = plainly || child;
  const given = useContext(DrawnContext);
  const chosen = useDrawn(same ? 'PLAIN' : style);
  const { base, tone, big } = same ? chosen : (given ?? chosen);
  return { look: same ? 'LIST' : layout === 'AUTO' ? auto : layout, base, tone, big, kept: same };
}

/** El color de cada opción. En «Vivo» no hay verde ni rojo; en «Vivo intenso» sí: ahí el veredicto ocupa toda la pantalla. En un estilo hecho de valores, `opt-1` a `opt-6` son sus colores. */
const tones = [
  { badge: 'bg-opt-1', edge: 'border-opt-1 has-checked:ring-opt-1' },
  { badge: 'bg-opt-2', edge: 'border-opt-2 has-checked:ring-opt-2' },
  { badge: 'bg-opt-3', edge: 'border-opt-3 has-checked:ring-opt-3' },
  { badge: 'bg-opt-4', edge: 'border-opt-4 has-checked:ring-opt-4' },
  { badge: 'bg-opt-5', edge: 'border-opt-5 has-checked:ring-opt-5' },
  { badge: 'bg-opt-6', edge: 'border-opt-6 has-checked:ring-opt-6' },
];
export const solids = ['bg-world-2', 'bg-world-1', 'bg-world-4', 'bg-world-3', 'bg-world-5'];
/** Las clases de la caja y de la insignia de la opción que va en ese lugar. */
export function toneOf(tone: Tone, at: number): { box: string; badge: string } {
  if (tone === 'INTENSE')
    return {
      box: `${solids[at % solids.length] ?? ''} text-label border-label/40 font-bold has-checked:ring-label has-checked:border-label has-checked:ring-3`,
      badge: 'bg-label text-label-ink',
    };
  const { badge = '', edge = '' } = tones[at % tones.length] ?? {};
  switch (tone) {
    case 'SOLID':
      return {
        box: `${badge} text-on-opt border-on-opt/60 face-weight has-checked:ring-ink has-checked:border-on-opt has-checked:ring-4`,
        badge: 'bg-label text-label-ink',
      };
    case 'CARD':
      return {
        // El marco de la elegida es del color del texto: el de la opción puede perderse sobre el fondo
        box: `${edge.split(' ')[0] ?? ''} bg-face text-face-ink face-weight has-checked:bg-face-on has-checked:ring-ink has-checked:ring-3`,
        badge: `${badge} text-on-opt`,
      };
    case 'VIVID':
      return {
        box: `${edge} has-checked:bg-soft has-checked:ring-2`,
        badge: `${badge} text-on-opt`,
      };
    default:
      return {
        box: 'border-line has-checked:border-brand-ink has-checked:bg-soft',
        badge:
          'border-muted peer-checked:bg-brand peer-checked:text-on-brand border-2 peer-checked:border-transparent',
      };
  }
}

/** Cuántas por fila. Con cuatro, siempre de a dos; y ninguna queda más angosta de lo que se lee. */
export function columnsOf(look: Look, count: number, long: boolean): string {
  if (look === 'LIST') return '';
  if (long)
    return 'grid-cols-[repeat(auto-fit,minmax(max(min(13rem,100%),calc(50%_-_0.75rem)),1fr))]';
  if (look === 'TILES')
    return count === 2 || count === 4
      ? 'grid-cols-[repeat(auto-fit,minmax(max(7.5rem,calc(50%_-_0.75rem)),1fr))]'
      : 'grid-cols-[repeat(auto-fit,minmax(max(7.5rem,calc(33%_-_0.75rem)),1fr))]';
  return count === 4
    ? 'grid-cols-[repeat(auto-fit,minmax(max(11rem,calc(50%_-_0.75rem)),1fr))]'
    : 'grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]';
}

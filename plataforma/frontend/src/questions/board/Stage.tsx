import { type CSSProperties, type ReactNode, type Ref } from 'react';

import { type Image, lookOf } from '../images';
import { Credit } from '../Picture';
import { texts } from '../texts';
import { backgrounds, drawing, inks } from './catalog';

const t = texts.board;

/** Algo de la lámina. «x» e «y» son su centro, de 0 a 100; el tamaño, partes del ancho de la lámina. */
export interface Thing {
  type: 'drawing' | 'text' | 'image';
  drawing?: string;
  text?: string;
  color?: string;
  /** El texto va sobre una tarjeta. */
  plate?: boolean;
  image?: Image | null;
  x: number;
  y: number;
  size: number;
  turn: number;
}

export const nameOf = (thing: Thing): string =>
  thing.type === 'drawing'
    ? drawing(thing.drawing ?? '').name
    : thing.type === 'text'
      ? thing.text || t.emptyText
      : (thing.image && lookOf(thing.image).alt) || t.photo;

/** Dónde va. El giro lo lleva lo de adentro: así arrastrar siempre sigue al dedo. */
export const placed = ({ type, x, y, size }: Thing): CSSProperties => ({
  left: `${String(x)}%`,
  top: `${String(y)}%`,
  translate: '-50% -50%',
  ...(type === 'text' ? { fontSize: `${String(size)}cqw` } : { width: `${String(size)}%` }),
});

/** Cómo se ve, sin su lugar. */
export function Look({ thing, hidden = false }: { thing: Thing; hidden?: boolean }) {
  const turned = { rotate: `${String(thing.turn)}deg` };
  if (thing.type === 'text') {
    const ink = inks[thing.color ?? 'ink'] ?? inks.ink;
    const onDark = thing.color === 'white';
    return (
      <span
        className="block w-max max-w-[92cqw] text-center leading-tight font-bold break-words whitespace-pre-wrap"
        style={{
          ...turned,
          color: ink?.color,
          ...(thing.plate && {
            background: onDark ? inks.ink?.color : inks.white?.color,
            borderRadius: '0.35em',
            padding: '0.12em 0.45em',
          }),
        }}
      >
        {thing.text || ' '}
      </span>
    );
  }
  const { url, alt } =
    thing.type === 'image' && thing.image
      ? lookOf(thing.image)
      : { url: drawing(thing.drawing ?? '').url, alt: nameOf(thing) };
  return url ? (
    <img
      src={url}
      alt={hidden ? '' : alt}
      draggable={false}
      className={`block w-full select-none ${thing.type === 'image' ? 'rounded-xl object-cover' : ''}`}
      style={{ ...turned, aspectRatio: thing.image?.ratio ?? 1 }}
    />
  ) : (
    <span className="bg-surface block rounded-xl p-1 text-center text-[0.9375rem]">{alt}</span>
  );
}

/** El fondo y todo lo que va encima. Mide 4 a 3, y se ve igual en claro y en oscuro. */
export function Stage({
  background,
  image,
  things,
  label,
  ref,
  onPointerDown,
  wide = false,
  credit = true,
  children,
}: {
  background: string;
  image: Image | null;
  /** De aquí salen los autores de las fotos. */
  things: Thing[];
  /** Sin él solo se mira, como en una plantilla. */
  label?: string;
  ref?: Ref<HTMLDivElement>;
  onPointerDown?: (onEmpty: boolean) => void;
  /** Una portada: 16 a 9. */
  wide?: boolean;
  /** En una miniatura no se lee. */
  credit?: boolean;
  children: ReactNode;
}) {
  const scene = backgrounds[background] ?? backgrounds.white;
  const photo = image ? lookOf(image) : null;
  const url = photo ? photo.url : scene?.url;
  const owed = [image, ...things.map((x) => x.image)].filter((x): x is Image => Boolean(x?.author));
  const unique = [...new Map(owed.map((x) => [x.id, x])).values()];
  return (
    <div className="grid gap-1">
      <div
        ref={ref}
        {...(label && { role: 'group', 'aria-label': label })}
        tabIndex={-1}
        onPointerDown={(e) => onPointerDown?.(e.target === e.currentTarget)}
        className={`font-board border-line @container relative w-full overflow-hidden rounded-2xl border select-none ${wide ? 'aspect-video max-w-[calc(75dvh*16/9)]' : 'aspect-4/3 max-w-[calc(75dvh*4/3)]'}`}
        style={{ backgroundColor: scene?.color, colorScheme: 'light' }}
      >
        {url && (
          <img
            src={url}
            alt={photo?.alt ?? ''}
            draggable={false}
            className={`pointer-events-none absolute inset-0 size-full object-cover ${wide && !photo ? 'object-bottom' : ''}`}
          />
        )}
        {children}
      </div>
      {/* La portada suele ir dentro de un enlace: ahí no cabe otro */}
      {credit && unique.map((x) => <Credit key={x.id} image={x} plain={wide} />)}
    </div>
  );
}

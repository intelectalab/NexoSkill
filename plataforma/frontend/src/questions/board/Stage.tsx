import {
  createContext,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type Ref,
  useContext,
} from 'react';

import { type Image, lookOf } from '../images';
import { Credit } from '../Picture';
import { texts } from '../texts';
import { backgrounds, colorOf, drawing, inks, shapes } from './catalog';

const t = texts.board;

/** Algo de la lámina. «x» e «y» son su centro, de 0 a 100; el tamaño, partes del ancho de la lámina. */
export interface Thing {
  type: 'drawing' | 'text' | 'image' | 'shape' | 'field';
  drawing?: string;
  shape?: string;
  /** De una forma: su alto por cada parte de su ancho. */
  tall?: number;
  /** Un dato que cambia, como el nombre de la persona en un certificado. */
  field?: string;
  text?: string;
  color?: string;
  /** El texto va sobre una tarjeta. */
  plate?: boolean;
  /** Sin elegirla, la de la lámina. */
  font?: FontKind;
  /** Sin decirlo, gruesa. */
  bold?: boolean;
  align?: 'left' | 'right';
  /** Hasta dónde llega el renglón, en partes del ancho. Sin él, lo que ocupe. */
  width?: number;
  image?: Image | null;
  x: number;
  y: number;
  size: number;
  turn: number;
}

export type FontKind = 'serif' | 'sans' | 'script';
const families: Record<FontKind, string> = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: '"Inter Variable", system-ui, sans-serif',
  script: '"Playwrite PE Variable", cursive',
};

/** Lo que vale cada dato en esta lámina, y cómo se llama para quien la arma. */
export interface FieldValue {
  name: string;
  /** Un texto, o la dirección de una imagen. Null: aquí no hay. */
  text?: string | null;
  image?: string | null;
  /** Se puede escribir sobre la misma lámina. */
  onWrite?: (text: string) => void;
}
export const Fields = createContext<Record<string, FieldValue>>({});

export const nameOf = (thing: Thing, fields: Record<string, FieldValue> = {}): string => {
  switch (thing.type) {
    case 'drawing':
      return drawing(thing.drawing ?? '').name;
    case 'text':
      return thing.text || t.emptyText;
    case 'shape':
      return shapes[thing.shape ?? '']?.name ?? t.shape;
    case 'field':
      return fields[thing.field ?? '']?.name ?? t.field;
    default:
      return (thing.image && lookOf(thing.image).alt) || t.photo;
  }
};
/** Se mide por su letra y no por su ancho. */
export const isWritten = ({ type, field }: Pick<Thing, 'type' | 'field'>) =>
  type === 'text' || (type === 'field' && field !== 'logo' && field !== 'qr');

/** Dónde va. El giro lo lleva lo de adentro: así arrastrar siempre sigue al dedo. */
export const placed = (thing: Thing): CSSProperties => ({
  left: `${String(thing.x)}%`,
  top: `${String(thing.y)}%`,
  translate: '-50% -50%',
  ...(isWritten(thing)
    ? { fontSize: `${String(thing.size)}cqw` }
    : { width: `${String(thing.size)}%` }),
});

/** Cómo se ve, sin su lugar. */
export function Look({ thing, hidden = false }: { thing: Thing; hidden?: boolean }) {
  const fields = useContext(Fields);
  const turned = { rotate: `${String(thing.turn)}deg` };
  const value = thing.type === 'field' ? fields[thing.field ?? ''] : undefined;
  if (thing.type === 'shape') return <Shape thing={thing} style={turned} />;
  if (thing.type === 'field' && !isWritten(thing)) {
    // Mientras se arma, lo que falta se ve como un recuadro con su nombre; en el papel, no sale
    if (!value?.image)
      return hidden ? (
        <span
          className="border-muted text-paper-soft grid aspect-square w-full place-items-center border-2 border-dashed bg-white/60 text-[2cqw]"
          style={turned}
        >
          {value?.name}
        </span>
      ) : null;
    return (
      <img
        src={value.image}
        alt={hidden ? '' : value.name}
        draggable={false}
        className="block max-h-[40cqw] w-full object-contain select-none"
        style={turned}
      />
    );
  }
  if (isWritten(thing)) {
    const text = thing.type === 'field' ? (value?.text ?? (hidden ? value?.name : '')) : thing.text;
    if (!text && thing.type === 'field') return null;
    const onDark = thing.color === 'white';
    return (
      <span
        className={`block w-max max-w-[96cqw] leading-tight break-words whitespace-pre-wrap ${thing.type === 'field' && value?.text === null ? 'opacity-50' : ''}`}
        style={{
          ...turned,
          color: colorOf(thing.color),
          textAlign: thing.align ?? 'center',
          fontWeight: thing.bold === false ? 400 : 700,
          ...(thing.font && { fontFamily: families[thing.font] }),
          ...(thing.width !== undefined && { width: `${String(thing.width)}cqw` }),
          ...(thing.plate && {
            background: onDark ? inks.ink?.color : inks.white?.color,
            borderRadius: '0.35em',
            padding: '0.12em 0.45em',
          }),
        }}
      >
        {text || ' '}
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

function Shape({ thing, style }: { thing: Thing; style: CSSProperties }) {
  const tall = thing.tall ?? 1;
  const color = colorOf(thing.color);
  const one = shapes[thing.shape ?? ''];
  const box: CSSProperties = { ...style, aspectRatio: `1 / ${String(tall)}` };
  switch (thing.shape) {
    case 'round':
      return (
        <span className="block w-full rounded-[2.5cqw]" style={{ ...box, background: color }} />
      );
    case 'circle':
      return <span className="block w-full rounded-[50%]" style={{ ...box, background: color }} />;
    case 'frame':
    case 'ring':
      return (
        <span
          className={`block w-full border-[0.6cqw] ${thing.shape === 'ring' ? 'rounded-[50%]' : ''}`}
          style={{ ...box, borderColor: color }}
        />
      );
    default:
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="block w-full"
          style={box}
        >
          <path d={one?.draw} fill={color} />
        </svg>
      );
  }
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
  paper = false,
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
  onPointerDown?: (onEmpty: boolean, e: PointerEvent) => void;
  /** Una portada: 16 a 9. */
  wide?: boolean;
  /** Una hoja A4 echada, sin esquinas redondas. */
  paper?: boolean;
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
        onPointerDown={(e) => onPointerDown?.(e.target === e.currentTarget, e)}
        className={`font-board @container relative w-full overflow-hidden select-none ${paper ? 'aspect-[297/210] rounded-sm' : `border-line rounded-2xl border ${wide ? 'aspect-video max-w-[calc(75dvh*16/9)]' : 'aspect-4/3 max-w-[calc(75dvh*4/3)]'}`}`}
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

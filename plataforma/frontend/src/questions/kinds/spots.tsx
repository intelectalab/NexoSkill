import { Crosshair, Search } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { Field } from '../../ui/Field';
import { ImageField } from '../ImageField';
import { type Image, sampleImage } from '../images';
import { texts } from '../texts';
import { type Chip, define, removeAt, replaceAt } from './define';
import { Rows } from './rows';
import { Scenes } from './scenes';
import { type Point, SpotBoard, type Zone } from './SpotBoard';

const t = texts.spots;

interface Spot extends Zone {
  name: string;
  /** Solo en «Rotular un diagrama». */
  feedback?: string;
}
export interface Spots {
  image: Image | null;
  spots: Spot[];
}
const spot = (name: string, x: number, y: number, r: number): Spot => ({ name, x, y, r });

/** Se toca la imagen y aparece un punto; después se le pone nombre. */
export function SpotsForm({
  value,
  onChange,
  errors,
  sized = true,
  below,
}: {
  value: Spots;
  onChange: (next: Spots) => void;
  errors: Record<string, string>;
  /** Sin esto son solo puntos: no hay una zona que tocar. */
  sized?: boolean;
  /** Lo demás que lleva cada punto. */
  below?: (row: Spot, set: (change: Partial<Spot>) => void, i: number) => ReactNode;
}) {
  const { image, spots } = value;
  const [moving, setMoving] = useState<number | null>(null);
  const setSpots = (next: Spot[]) => onChange({ image, spots: next });
  const add = ([x, y]: Point) => setSpots([...spots, spot('', x, y, spots.at(-1)?.r ?? 7)]);

  return (
    <div className="grid gap-5">
      <ImageField
        value={image}
        show={false}
        onChange={(next) => onChange({ image: next, spots })}
        error={errors.image}
      />
      {image && (
        <div className="grid gap-2">
          <p className="text-muted">
            {moving !== null ? t.moveNow(moving + 1) : spots.length < 12 ? t.tap : t.full}
          </p>
          <SpotBoard
            image={image}
            label={t.board}
            marks={spots.map((s, i) => ({
              x: s.x,
              y: s.y,
              ...(sized && { r: s.r }),
              text: String(i + 1),
              look: moving === i ? 'chosen' : 'mine',
            }))}
            onPoint={(point) => {
              const current = moving === null ? undefined : spots[moving];
              if (moving !== null && current) {
                setSpots(replaceAt(spots, moving, { ...current, x: point[0], y: point[1] }));
                setMoving(null);
              } else if (spots.length < 12) add(point);
            }}
          />
        </div>
      )}
      {image && (spots.length > 0 || errors.spots) && (
        <Rows
          label={t.label}
          error={errors.spots}
          count={spots.length}
          min={0}
          max={12}
          add={t.add}
          onAdd={() => {
            add([50, 50]);
            setMoving(spots.length);
          }}
          onRemove={(i) => {
            setMoving(null);
            setSpots(removeAt(spots, i));
          }}
        >
          {(i) => {
            const row = spots[i] ?? spot('', 50, 50, 7);
            const set = (change: Partial<Spot>) =>
              setSpots(replaceAt(spots, i, { ...row, ...change }));
            return (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label={t.name(i + 1)}
                  value={row.name}
                  maxLength={80}
                  onChange={(e) => set({ name: e.target.value })}
                  error={errors[`spots.${String(i)}.name`] ?? errors[`spots.${String(i)}.x`]}
                />
                <div className="flex items-end gap-3">
                  {sized && (
                    <label className="grid flex-1 gap-1">
                      <span className="font-semibold">{t.size(i + 1)}</span>
                      <input
                        type="range"
                        min={2}
                        max={40}
                        value={row.r}
                        onChange={(e) => set({ r: Number(e.target.value) })}
                        className="accent-brand h-12 w-full"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    aria-pressed={moving === i}
                    aria-label={t.move(i + 1)}
                    onClick={() => setMoving(moving === i ? null : i)}
                    className="border-line aria-pressed:border-brand-ink aria-pressed:bg-soft min-h-12 rounded-full border-2 px-4 font-semibold"
                  >
                    {t.moveShort}
                  </button>
                </div>
                {below && <div className="sm:col-span-2">{below(row, set, i)}</div>}
              </div>
            );
          }}
        </Rows>
      )}
    </div>
  );
}

const ZonesList = ({ names }: { names: Chip[] }) => (
  <ol className="list-decimal pl-6">
    {names.map((n) => (
      <li key={n.id}>{n.text}</li>
    ))}
  </ol>
);

const zoneMarks = (names: Chip[], zones: Record<string, Zone>) =>
  names.flatMap((n, i) => {
    const zone = zones[n.id];
    return zone ? [{ ...zone, text: String(i + 1), look: 'right' as const }] : [];
  });

export const touchImage = define<
  Spots,
  { image: Image; parts: Chip[] },
  { points: Record<string, Point> },
  { zones: Record<string, Zone> }
>({
  name: 'Tocar el dibujo',
  detail: 'Señalar dónde está cada parte en una imagen',
  icon: Crosshair,
  empty: { image: null, spots: [] },
  stemHint: 'Por ejemplo: «Señala las partes del corazón».',
  sample: {
    stem: 'Señala cada parte del paisaje.',
    hint: 'El río cruza la parte de abajo.',
    explanation: 'El agua baja de la montaña al río, y de ahí riega el valle.',
    content: {
      image: sampleImage('01'),
      spots: [
        spot('Sol', 84, 18, 8),
        spot('Montaña', 31, 45, 13),
        spot('Nube', 62, 23, 9),
        spot('Casa', 19, 71, 11),
        spot('Árbol', 86, 68, 9),
        spot('Río', 59, 84, 9),
      ],
    },
  },
  Form: SpotsForm,
  Answer: function Answer({ prompt, value, onChange, disabled }) {
    const { image, parts } = prompt;
    const points = value?.points ?? {};
    const [current, setCurrent] = useState(parts[0]?.id ?? '');
    const name = parts.find((p) => p.id === current)?.text ?? '';
    return (
      <div className="grid gap-3">
        {!disabled && (
          <p className="text-muted">
            {t.where} <strong className="text-ink text-xl">{name}</strong>
          </p>
        )}
        <ul className="flex flex-wrap gap-2">
          {parts.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={!disabled && current === p.id}
                onClick={() => setCurrent(p.id)}
                className="border-muted aria-pressed:border-brand-ink aria-pressed:bg-soft flex min-h-12 items-center gap-2 rounded-xl border-2 py-1 pr-4 pl-2 font-semibold"
              >
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full ${points[p.id] ? 'bg-brand text-on-brand' : 'bg-soft'}`}
                >
                  {i + 1}
                </span>
                <span className="break-words">{p.text}</span>
                {points[p.id] && <span className="sr-only">{t.placed}</span>}
              </button>
            </li>
          ))}
        </ul>
        <SpotBoard
          image={image}
          label={t.touch(name)}
          marks={parts.flatMap((p, i) => {
            const at = points[p.id];
            return at
              ? [
                  {
                    x: at[0],
                    y: at[1],
                    text: String(i + 1),
                    look: !disabled && p.id === current ? ('chosen' as const) : ('mine' as const),
                  },
                ]
              : [];
          })}
          onPoint={
            disabled
              ? undefined
              : (point) => {
                  const next = { ...points, [current]: point };
                  onChange({ points: next });
                  // Sigue con la que falta
                  setCurrent(parts.find((p) => !(p.id in next))?.id ?? current);
                }
          }
        />
      </div>
    );
  },
  ready: (prompt, { points }) => prompt.parts.every((p) => p.id in points),
  Solution: ({ prompt: { image, parts }, solution: { zones } }) => (
    <div className="grid gap-2">
      <SpotBoard image={image} marks={zoneMarks(parts, zones)} />
      <ZonesList names={parts} />
    </div>
  ),
});

export const findImage = define<
  Spots,
  { image: Image; total: number },
  { points: Point[] },
  { zones: Record<string, Zone>; names: Chip[] }
>({
  name: 'Encuentra en la imagen',
  detail: 'Buscar lo que está escondido o mal en una imagen',
  icon: Search,
  empty: { image: null, spots: [] },
  stemHint: 'Por ejemplo: «Encuentra los peligros de este taller».',
  sample: {
    stem: 'Encuentra los 3 peligros de esta cocina.',
    hint: 'Mira el piso, el borde de la mesa y la hornilla.',
    explanation:
      'El piso mojado hace resbalar, el cuchillo puede caer y el mango de la olla se engancha con la ropa.',
    content: {
      image: sampleImage('04'),
      spots: [
        spot('Piso mojado', 37.5, 91, 13),
        spot('Cuchillo al borde de la mesa', 9, 42, 9),
        spot('Mango de la olla hacia afuera', 66, 36, 9),
      ],
    },
  },
  Form: (props) => (
    <>
      <Scenes {...props} />
      <SpotsForm {...props} />
    </>
  ),
  Answer: ({ prompt: { image, total }, value, onChange, disabled }) => {
    const points = value?.points ?? [];
    return (
      <div className="grid gap-3">
        {!disabled && (
          <p className="text-muted">{points.length < total ? t.find(total) : t.allUsed}</p>
        )}
        <SpotBoard
          image={image}
          label={t.findBoard}
          marks={points.map(([x, y], i) => ({ x, y, text: String(i + 1) }))}
          onPoint={
            disabled
              ? undefined
              : (point) => {
                  if (points.length < total) onChange({ points: [...points, point] });
                }
          }
        />
        <p role="status" className="font-semibold">
          {t.count(points.length, total)}
        </p>
        {!disabled && points.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {points.map((_, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => onChange({ points: removeAt(points, i) })}
                  className="border-muted min-h-11 rounded-full border-2 px-4 font-semibold"
                >
                  {t.removeMark(i + 1)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  },
  ready: (_, { points }) => points.length > 0,
  Solution: ({ prompt: { image }, solution: { zones, names } }) => (
    <div className="grid gap-2">
      <SpotBoard image={image} marks={zoneMarks(names, zones)} />
      <ZonesList names={names} />
    </div>
  ),
});

import { Tags } from 'lucide-react';

import { type Image, sampleImage } from '../images';
import { Picture } from '../Picture';
import { work } from '../workTexts';
import { Pool, Slot } from './chips';
import { type Chip, define, textOf } from './define';
import { Spares } from './procedure';
import { SpotsForm } from './spots';
import { useChips } from './useChips';

const t = work.label;

interface Content {
  image: Image | null;
  spots: { name: string; x: number; y: number }[];
  extras: string[];
}
interface Labels {
  labels: Record<string, string>;
}
const at = (name: string, x: number, y: number) => ({ name, x, y });

export const labelImage = define<
  Content,
  { image: Image; points: { id: string; x: number; y: number }[]; labels: Chip[] },
  Labels,
  Labels
>({
  name: 'Rotular un diagrama',
  detail: 'Llevar cada nombre a su punto en la imagen',
  icon: Tags,
  empty: { image: null, spots: [], extras: [] },
  stemHint: 'Por ejemplo: «Pon su nombre a cada parte de la máquina».',
  sample: {
    stem: 'Este es el plano de un almacén, visto desde arriba. Pon su nombre a cada zona.',
    hint: 'La mercadería entra por la izquierda y sale por la derecha.',
    explanation:
      'La recepción está junto a la entrada y el despacho junto a la salida: así la mercadería avanza en un solo sentido.',
    content: {
      image: sampleImage('11'),
      spots: [
        at('Recepción', 18.1, 58),
        at('Estantes', 46.9, 39),
        at('Despacho', 81.9, 58),
        at('Oficina', 85, 26),
        at('Extintor', 14.1, 15.6),
      ],
      extras: ['Comedor', 'Taller'],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <SpotsForm
        sized={false}
        value={{ image: value.image, spots: value.spots.map((s) => ({ ...s, r: 7 })) }}
        onChange={({ image, spots }) =>
          onChange({ ...value, image, spots: spots.map(({ name, x, y }) => ({ name, x, y })) })
        }
        errors={errors}
      />
      <Spares
        label={t.extras}
        hint={t.extrasHint}
        add={t.addExtra}
        one={t.extra}
        max={6}
        maxLength={80}
        value={value.extras}
        onChange={(extras) => onChange({ ...value, extras })}
        errors={errors}
      />
    </>
  ),
  Answer: function Answer({ prompt: { image, points, labels }, value, onChange, disabled }) {
    const placed = value?.labels ?? {};
    const chips = useChips(placed, (next) => onChange({ labels: next }));
    return (
      <div className="grid gap-4">
        <Picture image={image}>
          {/* Lo mismo que la lista de abajo, para arrastrar o tocar sobre la imagen. El teclado usa la lista */}
          {points.map((p, i) => (
            <button
              key={p.id}
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              data-slot={p.id}
              disabled={disabled}
              onClick={() => chips.tapSlot(p.id)}
              className="absolute grid min-h-11 min-w-11 -translate-1/2 place-items-center"
              style={{ left: `${String(p.x)}%`, top: `${String(p.y)}%` }}
            >
              <span
                className={`border-surface flex max-w-36 items-center gap-1 rounded-full border-2 px-2.5 py-0.5 font-bold shadow-md ${placed[p.id] ? 'bg-brand text-on-brand' : `bg-surface text-ink ${chips.held ? 'outline-brand-ink outline-3' : ''}`}`}
              >
                {i + 1}
                {placed[p.id] && (
                  <span className="hidden truncate text-[0.9375rem] sm:inline">
                    {textOf(labels, placed[p.id])}
                  </span>
                )}
              </span>
            </button>
          ))}
        </Picture>
        <Pool chips={chips} all={labels} used={Object.values(placed)} disabled={disabled} />
        <ol className="grid gap-2 sm:grid-cols-2">
          {points.map((p, i) => (
            <li key={p.id} className="grid grid-cols-[2rem_1fr] items-center gap-2">
              <span
                aria-hidden="true"
                className="bg-soft grid size-8 place-items-center rounded-full font-bold"
              >
                {i + 1}
              </span>
              <Slot
                chips={chips}
                id={p.id}
                label={t.point(i + 1)}
                chip={placed[p.id]}
                all={labels}
                disabled={disabled}
              />
            </li>
          ))}
        </ol>
      </div>
    );
  },
  ready: (prompt, value) => prompt.points.every((p) => p.id in value.labels),
  Solution: ({ prompt, solution }) => (
    <ol className="list-decimal pl-6">
      {prompt.points.map((p) => (
        <li key={p.id}>{textOf(prompt.labels, solution.labels[p.id])}</li>
      ))}
    </ol>
  ),
});

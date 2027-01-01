import { Tags } from 'lucide-react';

import { type Image, sampleImage } from '../images';
import { SaidField } from '../media/SaidField';
import { Picture } from '../Picture';
import { SoundSwitch } from '../sounding';
import { work } from '../workTexts';
import { Pool, Slot } from './chips';
import { type Chip, define, textOf } from './define';
import { Spares } from './procedure';
import { SoundCheck } from './soundCheck';
import { SpotsForm } from './spots';
import { useChips } from './useChips';
import { PieceNote, usePieces } from './usePieces';

const t = work.label;

interface Content {
  image: Image | null;
  spots: { name: string; x: number; y: number; feedback?: string }[];
  extras: string[];
  sound?: boolean;
}
interface Labels {
  labels: Record<string, string>;
}
const at = (name: string, x: number, y: number) => ({ name, x, y });

export const labelImage = define<
  Content,
  {
    image: Image;
    points: { id: string; x: number; y: number }[];
    labels: Chip[];
    silent?: true;
  },
  Labels,
  Labels
>({
  name: 'Rotular un diagrama',
  detail: 'Una foto, sus puntos y el nombre que va en cada uno',
  icon: Tags,
  sounds: true,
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
      <p className="text-muted">{t.other}</p>
      <SpotsForm
        sized={false}
        value={{ image: value.image, spots: value.spots.map((s) => ({ ...s, r: 7 })) }}
        onChange={({ image, spots }) =>
          onChange({
            ...value,
            image,
            spots: spots.map(({ name, x, y, feedback }) => ({
              name,
              x,
              y,
              ...(feedback && { feedback }),
            })),
          })
        }
        errors={errors}
        below={(row, set, i) => (
          <SaidField
            label={t.feedback}
            hint={t.feedbackHint}
            value={row.feedback ?? ''}
            onChange={(feedback) => set({ feedback })}
            error={errors[`spots.${String(i)}.feedback`]}
          />
        )}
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
      <SoundCheck value={value.sound} onChange={(sound) => onChange({ ...value, sound })} />
    </>
  ),
  Answer: function Answer({
    prompt: { image, points, labels, silent },
    value,
    onChange,
    disabled,
  }) {
    const placed = value?.labels ?? {};
    const { told, place, clear } = usePieces(silent);
    const chips = useChips(placed, (next) => {
      onChange({ labels: next });
      const put = Object.entries(next).find(([point, label]) => placed[point] !== label);
      if (put) place(put[1], put[0]);
      else clear();
    });
    return (
      <div className="grid gap-4">
        {!disabled && !silent && (
          <div className="flex">
            <SoundSwitch />
          </div>
        )}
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
        {!disabled && <PieceNote told={told} name={textOf(labels, told?.piece)} />}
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

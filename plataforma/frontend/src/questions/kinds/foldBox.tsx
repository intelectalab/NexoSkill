import { Package } from 'lucide-react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { texts } from '../texts';
import { define, numberOrEmpty } from './define';
import { Slide } from './Slide';

const t = texts.box;

interface Sheet {
  side: number;
  show_volume: boolean;
}

/** La lámina con sus cuatro cortes y, al lado, la caja que sale. */
function Drawing({ side, cut }: { side: number; cut: number }) {
  const c = (cut / side) * 180;
  const [w, h] = [((side - 2 * cut) / side) * 200, (cut / side) * 200];
  const p = (...points: [number, number][]) =>
    `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
  const [left, floor] = [390 - w / 2, 190];
  const [half, deep] = [w / 2, w * 0.22];
  return (
    <svg
      viewBox="0 0 520 250"
      aria-hidden="true"
      className="bg-soft w-full rounded-xl"
      strokeWidth={2.5}
      strokeLinejoin="round"
    >
      <g transform="translate(40 35)">
        <rect width={180} height={180} className="fill-surface stroke-muted" />
        {[0, 180 - c].flatMap((x) =>
          [0, 180 - c].map((y) => (
            <rect
              key={`${String(x)} ${String(y)}`}
              x={x}
              y={y}
              width={c}
              height={c}
              className="fill-line stroke-muted"
            />
          )),
        )}
        <rect
          x={c}
          y={c}
          width={180 - 2 * c}
          height={180 - 2 * c}
          fill="none"
          className="stroke-brand-ink"
          strokeDasharray="7 5"
        />
      </g>
      <g className="stroke-surface">
        {/* El interior, y después los dos lados de delante */}
        <path
          d={p(
            [left, floor - h],
            [left + half, floor - deep - h],
            [left + w, floor - h],
            [left + w, floor],
            [left + half, floor + deep],
            [left, floor],
          )}
          className="fill-muted"
        />
        <path
          d={p(
            [left, floor],
            [left + half, floor - deep],
            [left + w, floor],
            [left + half, floor + deep],
          )}
          className="fill-line"
        />
        <path
          d={p(
            [left, floor - h],
            [left, floor],
            [left + half, floor + deep],
            [left + half, floor + deep - h],
          )}
          className="fill-brand"
        />
        <path
          d={p(
            [left + w, floor - h],
            [left + w, floor],
            [left + half, floor + deep],
            [left + half, floor + deep - h],
          )}
          className="fill-brand"
          opacity={0.75}
        />
      </g>
    </svg>
  );
}

const volume = (side: number, cut: number) => cut * (side - 2 * cut) ** 2;

export const foldBox = define<
  { side: number | ''; margin: number | ''; show_volume: boolean },
  Sheet,
  { cut: number },
  { cut: number }
>({
  name: 'Armar la caja',
  detail: 'Hallar el corte que da el mayor volumen',
  icon: Package,
  empty: { side: 24, margin: 0.5, show_volume: false },
  sample: {
    stem: 'De una lámina cuadrada de 24 cm se cortan cuatro esquinas iguales y se doblan los lados. ¿Qué corte da la caja con más volumen?',
    hint: 'Si el corte es muy chico, la caja queda baja. Si es muy grande, queda sin base.',
    explanation:
      'El volumen es `x*(24 - 2x)^2`. Su derivada vale cero en x = 4 y en x = 12, pero con 12 no queda base. El mayor volumen sale con 4 cm.',
    content: { side: 24, margin: 0.5, show_volume: false },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <p className="text-muted">{t.rule}</p>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {(
          [
            ['side', t.side, t.sideHint],
            ['margin', t.margin, t.marginHint],
          ] as const
        ).map(([key, label, hint]) => (
          <Field
            key={key}
            label={label}
            hint={hint}
            type="number"
            step="any"
            value={value[key]}
            onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
            error={errors[key]}
          />
        ))}
      </div>
      <Check
        checked={value.show_volume}
        onChange={(e) => onChange({ ...value, show_volume: e.target.checked })}
      >
        {t.show}
      </Check>
    </div>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const cut = value?.cut ?? 0.5;
    return (
      <div className="grid gap-3">
        <Drawing side={prompt.side} cut={cut} />
        {prompt.show_volume && (
          <p aria-live="polite" className="text-lg font-semibold tabular-nums">
            {t.volume(volume(prompt.side, cut))}
          </p>
        )}
        <Slide
          label={t.cut}
          shown={t.cm(cut)}
          value={cut}
          min={0.5}
          max={Math.ceil(prompt.side - 1) / 2}
          step={0.5}
          disabled={disabled}
          onChange={(next) => onChange({ cut: next })}
        />
      </div>
    );
  },
  ready: () => true,
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <p className="font-semibold">
        {t.cm(solution.cut)} · {t.volume(volume(prompt.side, solution.cut))}
      </p>
      <Drawing side={prompt.side} cut={solution.cut} />
    </div>
  ),
});

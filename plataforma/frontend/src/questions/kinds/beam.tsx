import { ChartArea } from 'lucide-react';
import { useRef } from 'react';

import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { define, numberOrEmpty, removeAt, replaceAt } from './define';
import { DragSvg } from './DragSvg';
import { Rows } from './rows';
import { Slide } from './Slide';

const t = texts.beam;
type Diagram = keyof typeof t.diagrams;

interface Load {
  at: number;
  force: number;
}
interface Beam {
  diagram: Diagram;
  length: number;
  loads: Load[];
  step: number;
  max: number;
}

const [LEFT, WIDE] = [40, 440];
const [TOP, HIGH] = [150, 170];
const s = (n: number) => n.toFixed(1);
const tidy = (n: number) => Math.round(n * 1e4) / 1e4;

/** Las partes que se mueven: los tramos de la cortante, o los puntos bajo cada carga. */
const partsOf = ({ diagram, length, loads }: Beam) => {
  const cuts = [0, ...loads.map((l) => l.at), length];
  return diagram === 'shear'
    ? cuts.slice(1).map((to, i) => ({ from: cuts[i] ?? 0, to, label: t.span(cuts[i] ?? 0, to) }))
    : loads.map(({ at }) => ({ from: at, to: at, label: t.under(at) }));
};

/** La viga con sus cargas y, debajo, el diagrama. */
function Drawing({
  beam,
  levels,
  tone,
  onLevel,
}: {
  beam: Beam;
  levels: number[];
  tone: string;
  onLevel?: ((part: number, level: number) => void) | undefined;
}) {
  const held = useRef(0);
  const { diagram, length, loads, max, step } = beam;
  const parts = partsOf(beam);
  const x = (at: number) => LEFT + (at / length) * WIDE;
  // El momento siempre es hacia arriba: usa todo el alto
  const [zero, scale] =
    diagram === 'shear' ? [TOP + HIGH / 2, HIGH / 2 / max] : [TOP + HIGH, HIGH / max];
  const y = (level: number) => zero - level * scale;
  const line = `M${s(x(0))} ${s(zero)}${parts
    .map((p, i) => `L${s(x(p.from))} ${s(y(levels[i] ?? 0))}L${s(x(p.to))} ${s(y(levels[i] ?? 0))}`)
    .join('')}L${s(x(length))} ${s(zero)}`;
  return (
    <DragSvg
      viewBox="0 0 520 345"
      role="img"
      aria-label={t.beam(length, loads.map((l) => t.load(l.force, l.at)).join(' '))}
      className="border-line bg-surface w-full rounded-xl border"
      onMove={
        onLevel &&
        ((px, py, first) => {
          const at = ((px * 520 - LEFT) / WIDE) * length;
          if (first) {
            const away = parts.map((p) => Math.abs(at - (p.from + p.to) / 2) - (p.to - p.from) / 2);
            held.current = away.indexOf(Math.min(...away));
          }
          const level = Math.round((zero - py * 345) / scale / step) * step;
          onLevel(
            held.current,
            tidy(Math.max(diagram === 'shear' ? -max : 0, Math.min(max, level))),
          );
        })
      }
    >
      <g className="fill-muted text-[25px] sm:text-[1.0625rem]" textAnchor="middle">
        <rect x={LEFT} y={82} width={WIDE} height={11} rx={3} className="fill-brand" />
        {[0, length].map((at, i) => (
          <g key={at}>
            <path d={`M${s(x(at))} 94l-12 20h24z`} />
            <text x={x(at) + (i === 0 ? -26 : 26)} y={116} className="fill-ink font-semibold">
              {i === 0 ? 'A' : 'B'}
            </text>
          </g>
        ))}
        {loads.map(({ at, force }) => (
          <g key={at}>
            <path
              d={`M${s(x(at))} 34V76M${s(x(at) - 7)} 66L${s(x(at))} 78L${s(x(at) + 7)} 66`}
              fill="none"
              className="stroke-ink"
              strokeWidth={3.5}
            />
            <text x={x(at)} y={24} className="fill-ink font-semibold">
              {force} kN
            </text>
            <text x={x(at)} y={118}>
              {at} m
            </text>
            <path
              d={`M${s(x(at))} ${s(TOP)}V${s(TOP + HIGH)}`}
              className="stroke-line"
              strokeWidth={1.5}
              strokeDasharray="5 5"
            />
          </g>
        ))}
      </g>
      <path
        d={`M${s(LEFT)} ${s(zero)}H${s(LEFT + WIDE)}`}
        className="stroke-muted"
        strokeWidth={2}
      />
      <g className={tone}>
        <path d={`${line}Z`} opacity={0.2} stroke="none" />
        <path d={line} fill="none" strokeWidth={4} strokeLinejoin="round" />
        {parts.map((p, i) => (
          <circle key={p.label} cx={x((p.from + p.to) / 2)} cy={y(levels[i] ?? 0)} r={9} />
        ))}
      </g>
    </DragSvg>
  );
}

const blank = { at: '', force: '' } as const;

export const beamDiagram = define<
  {
    diagram: Diagram;
    length: number | '';
    loads: { at: number | ''; force: number | '' }[];
  },
  Beam,
  { levels: number[] },
  { levels: number[] }
>({
  name: 'Dibujar el diagrama',
  detail: 'La fuerza cortante o el momento de una viga',
  icon: ChartArea,
  empty: { diagram: 'shear', length: 6, loads: [blank] },
  sample: {
    stem: 'Dibuja el diagrama de fuerza cortante de esta viga.',
    hint: 'Primero halla la reacción en A. Cada carga hace bajar el diagrama lo que ella vale.',
    explanation:
      'La reacción en A es `30*4/6 = 20` kN. Al pasar la carga baja 30 kN y queda en -10 kN, que es lo que devuelve el apoyo B.',
    content: { diagram: 'shear', length: 6, loads: [{ at: 2, force: 30 }] },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <p className="text-muted">{t.rule}</p>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Select
          label={t.diagram}
          options={t.diagrams}
          value={value.diagram}
          onChange={(e) => onChange({ ...value, diagram: e.target.value as Diagram })}
          error={errors.diagram}
        />
        <Field
          label={t.length}
          type="number"
          step="any"
          value={value.length}
          onChange={(e) => onChange({ ...value, length: numberOrEmpty(e.target.value) })}
          error={errors.length}
        />
      </div>
      <Rows
        label={t.loads}
        error={errors.loads}
        count={value.loads.length}
        min={1}
        max={4}
        add={t.add}
        onAdd={() => onChange({ ...value, loads: [...value.loads, blank] })}
        onRemove={(i) => onChange({ ...value, loads: removeAt(value.loads, i) })}
      >
        {(i) => (
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {(['at', 'force'] as const).map((key) => (
              <Field
                key={key}
                label={t[key]}
                type="number"
                step="any"
                value={value.loads[i]?.[key] ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
                    loads: replaceAt(value.loads, i, {
                      ...(value.loads[i] ?? blank),
                      [key]: numberOrEmpty(e.target.value),
                    }),
                  })
                }
                error={errors[`loads.${String(i)}.${key}`]}
              />
            ))}
          </div>
        )}
      </Rows>
    </div>
  ),
  start: (prompt) => ({ levels: partsOf(prompt).map(() => 0) }),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const parts = partsOf(prompt);
    const levels = value?.levels ?? parts.map(() => 0);
    const put = (i: number, level: number) => onChange({ levels: replaceAt(levels, i, level) });
    return (
      <div className="grid gap-3">
        {!disabled && <p className="text-muted">{t.help}</p>}
        <Drawing
          beam={prompt}
          levels={levels}
          tone="fill-brand stroke-brand"
          onLevel={disabled ? undefined : put}
        />
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {parts.map((p, i) => (
            <Slide
              key={p.label}
              label={p.label}
              shown={`${String(levels[i] ?? 0)} ${t.units[prompt.diagram]}`}
              value={levels[i] ?? 0}
              min={prompt.diagram === 'shear' ? -prompt.max : 0}
              max={prompt.max}
              step={prompt.step}
              disabled={disabled}
              onChange={(level) => put(i, tidy(level))}
            />
          ))}
        </div>
      </div>
    );
  },
  ready: (_, value) => value.levels.some((level) => level !== 0),
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <Drawing beam={prompt} levels={solution.levels} tone="fill-ok stroke-ok" />
      <ul>
        {partsOf(prompt).map((p, i) => (
          <li key={p.label}>
            {p.label}:{' '}
            <strong>
              {tidy(solution.levels[i] ?? 0)} {t.units[prompt.diagram]}
            </strong>
          </li>
        ))}
      </ul>
    </div>
  ),
});

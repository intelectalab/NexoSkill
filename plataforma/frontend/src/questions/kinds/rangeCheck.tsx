import { Gauge } from 'lucide-react';
import { useId } from 'react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { More } from '../../ui/More';
import { work } from '../workTexts';
import { type Chip, define, numberOrEmpty, removeAt, replaceAt, under } from './define';
import { type Example, Examples } from './Examples';
import { PartNote } from './mistakes';
import { Rows } from './rows';

const t = work.range;

type Num = number | '';
interface Row {
  name: string;
  case: string;
  value: Num;
  unit: string;
  low: Num;
  high: Num;
  critical_low: Num;
  critical_high: Num;
  why: string;
}
interface Content {
  rows: Row[];
  show_critical: boolean;
}
type State = keyof typeof t.states;
interface Limits {
  critical_low?: number | null;
  critical_high?: number | null;
}
interface Shown extends Chip, Limits {
  case: string;
  value: number;
  unit: string;
  low: number | null;
  high: number | null;
}
const blank: Row = {
  name: '',
  case: '',
  value: '',
  unit: '',
  low: '',
  high: '',
  critical_low: '',
  critical_high: '',
  why: '',
};
const row = (
  name: string,
  of: string,
  value: number,
  unit: string,
  [low, high]: [Num, Num],
  [critical_low, critical_high]: [Num, Num] = ['', ''],
  why = '',
): Row => ({ name, case: of, value, unit, low, high, critical_low, critical_high, why });
const none: Content = { rows: [blank], show_critical: false };
const machines: Content = {
  rows: [
    row('Temperatura del motor', 'Modelo A', 78, '°C', [40, 85], ['', 105]),
    row(
      'Temperatura del motor',
      'Modelo B',
      108,
      '°C',
      [40, 70],
      ['', 95],
      'Pasó de 95: se para la máquina y se avisa. Seguir puede quemar el motor.',
    ),
    row(
      'Presión de aire',
      'Línea 2',
      5.4,
      'bar',
      [6, 8],
      [3, 10],
      'Está baja, pero no obliga a parar.',
    ),
  ],
  show_critical: false,
};
const examples: Example<Content>[] = [
  {
    name: 'Industria',
    stem: 'Lee cada medición y di si está dentro de lo normal, fuera o en nivel crítico.',
    hint: 'El rango cambia con el modelo: mira el de cada fila.',
    explanation: 'El modelo B trabaja más frío que el A: lo que en uno es normal, en el otro no.',
    content: machines,
  },
  {
    name: 'Laboratorio',
    stem: 'Clasifica cada resultado de laboratorio.',
    hint: 'La edad cambia lo que es normal.',
    explanation:
      'Un valor crítico se comunica al médico en el momento, por teléfono si hace falta.',
    content: {
      rows: [
        row('Glucosa en ayunas', 'Adulto', 92, 'mg/dL', [70, 99], [50, 400]),
        row(
          'Potasio',
          'Adulto',
          6.8,
          'mmol/L',
          [3.5, 5],
          [2.5, 6.5],
          'Un potasio así puede detener el corazón: se avisa de inmediato.',
        ),
        row('Hemoglobina', 'Niño de 3 años', 10.6, 'g/dL', [11, 14], [7, 20]),
      ],
      show_critical: false,
    },
  },
  {
    name: 'Calidad',
    stem: 'Clasifica cada pieza según la tolerancia de su lote.',
    hint: 'Cada lote tiene su propia medida.',
    explanation:
      'Una pieza fuera de tolerancia se aparta; en nivel crítico, se detiene la producción.',
    content: {
      rows: [
        row('Diámetro del eje', 'Lote 12', 20.02, 'mm', [19.95, 20.05], [19.8, 20.2]),
        row(
          'Diámetro del eje',
          'Lote 13',
          20.02,
          'mm',
          [24.95, 25.05],
          [24.8, 25.2],
          'La pieza es de otra medida: algo está mal en la línea.',
        ),
        row('Peso de la bolsa', 'Lote 13', 495, 'g', [498, 505], [480, 520]),
      ],
      show_critical: false,
    },
  },
];

const show = String;
const normal = ({ low, high }: Shown) =>
  low !== null && high !== null
    ? t.between(show(low), show(high))
    : low !== null
      ? t.from(show(low))
      : t.upTo(show(high ?? 0));
const critical = ({ critical_low: low, critical_high: high }: Limits) =>
  [
    typeof low === 'number' ? t.orLess(show(low)) : null,
    typeof high === 'number' ? t.orMore(show(high)) : null,
  ]
    .filter((part) => part !== null)
    .join(t.or);
const titleOf = (r: Shown) => (r.case === '' ? r.text : `${r.text} · ${r.case}`);

function Choice({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: State | undefined;
  onChange: (next: State) => void;
  disabled: boolean;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
      {(Object.keys(t.states) as State[]).map((state) => (
        <label
          key={state}
          className={`has-focus-visible:outline-brand-ink has-checked:border-brand-ink has-checked:bg-soft border-muted flex min-h-12 items-center justify-center rounded-xl border-2 px-1 text-center font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 ${disabled ? '' : 'cursor-pointer'}`}
        >
          <input
            type="radio"
            name={name}
            checked={value === state}
            disabled={disabled}
            onChange={() => onChange(state)}
            className="sr-only"
          />
          {t.states[state]}
        </label>
      ))}
    </div>
  );
}

const FIELDS = [
  ['value', t.value],
  ['low', t.low],
  ['high', t.high],
] as const;
const LIMITS = [
  ['critical_low', t.criticalLow],
  ['critical_high', t.criticalHigh],
] as const;

export const rangeCheck = define<
  Content,
  { rows: Shown[] },
  { states: Record<string, State> },
  { states: Record<string, State>; limits: Record<string, Limits> }
>({
  name: 'Comparar con un rango',
  detail: 'Decir si un valor está dentro, fuera o en nivel crítico',
  icon: Gauge,
  empty: none,
  stemHint: 'Por ejemplo: «Clasifica cada medición».',
  sample: {
    stem: 'Lee cada medición y di si está dentro de lo normal, fuera o en nivel crítico.',
    hint: 'El rango cambia con el modelo: mira el de cada fila.',
    explanation: 'El modelo B trabaja más frío que el A: lo que en uno es normal, en el otro no.',
    content: machines,
  },
  Form: ({ value, onChange, errors, onStem }) => (
    <>
      <Examples list={examples} value={value} start={[none]} onChange={onChange} onStem={onStem} />
      <Rows
        label={t.label}
        hint={t.hint}
        error={errors.rows}
        count={value.rows.length}
        min={1}
        max={10}
        add={t.add}
        // La siguiente suele medir lo mismo en otro caso
        onAdd={() =>
          onChange({
            ...value,
            rows: [
              ...value.rows,
              { ...(value.rows.at(-1) ?? blank), case: '', value: '', why: '' },
            ],
          })
        }
        onRemove={(i) => onChange({ ...value, rows: removeAt(value.rows, i) })}
      >
        {(i) => {
          const now = value.rows[i] ?? blank;
          const mine = under(errors, `rows.${String(i)}.`);
          const set = (change: Partial<Row>) =>
            onChange({ ...value, rows: replaceAt(value.rows, i, { ...now, ...change }) });
          const number = (key: (typeof FIELDS | typeof LIMITS)[number][0], label: string) => (
            <Field
              key={key}
              label={label}
              type="number"
              step="any"
              value={now[key]}
              onChange={(e) => set({ [key]: numberOrEmpty(e.target.value) })}
              error={mine[key]}
            />
          );
          return (
            <>
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <Field
                  label={t.name(i + 1)}
                  value={now.name}
                  maxLength={80}
                  onChange={(e) => set({ name: e.target.value })}
                  error={mine.name}
                />
                <Field
                  label={t.case}
                  placeholder={t.caseHint}
                  value={now.case}
                  maxLength={80}
                  onChange={(e) => set({ case: e.target.value })}
                  error={mine.case}
                />
              </div>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
                {FIELDS.map(([key, label]) => number(key, label))}
                <Field
                  label={t.unit}
                  value={now.unit}
                  maxLength={30}
                  autoCapitalize="none"
                  onChange={(e) => set({ unit: e.target.value })}
                  error={mine.unit}
                />
              </div>
              <More
                title={t.limits}
                used={now.critical_low !== '' || now.critical_high !== '' || now.why !== ''}
                wrong={'critical_low' in mine || 'critical_high' in mine || 'why' in mine}
              >
                <div className="grid items-end gap-3 sm:grid-cols-2">
                  {LIMITS.map(([key, label]) => number(key, label))}
                </div>
                <Field
                  label={work.why}
                  hint={work.whyHint}
                  value={now.why}
                  maxLength={500}
                  onChange={(e) => set({ why: e.target.value })}
                  error={mine.why}
                />
              </More>
            </>
          );
        }}
      </Rows>
      <Check
        checked={value.show_critical}
        hint={t.showHint}
        onChange={(e) => onChange({ ...value, show_critical: e.target.checked })}
      >
        {t.show}
      </Check>
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled, notes }) => (
    <div className="grid gap-3">
      {!disabled && <p className="text-muted">{t.help}</p>}
      <ol className="grid gap-3">
        {prompt.rows.map((r) => (
          <li key={r.id} className="border-line grid gap-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <div>
                <p className="font-semibold break-words">{r.text}</p>
                {r.case !== '' && <p className="text-muted break-words">{r.case}</p>}
              </div>
              <p className="text-2xl font-bold tabular-nums">
                {show(r.value)} <span className="text-base font-normal">{r.unit}</span>
              </p>
              <p className="text-muted w-full">
                {t.normal} {normal(r)} {r.unit}
                {critical(r) !== '' && (
                  <>
                    {' · '}
                    {t.critical} {critical(r)}
                  </>
                )}
              </p>
            </div>
            <Choice
              label={titleOf(r)}
              value={value?.states[r.id]}
              disabled={disabled}
              onChange={(state) => onChange({ states: { ...value?.states, [r.id]: state } })}
            />
            <PartNote text={notes?.[r.id]} />
          </li>
        ))}
      </ol>
    </div>
  ),
  ready: (prompt, value) => prompt.rows.every((r) => r.id in value.states),
  Solution: ({ prompt, solution }) => (
    <ul className="grid gap-1">
      {prompt.rows.map((r) => {
        const state = solution.states[r.id];
        const limits = critical(solution.limits[r.id] ?? {});
        return (
          <li key={r.id}>
            {titleOf(r)}: <strong>{state && t.states[state]}</strong>
            {limits !== '' && (
              <span className="text-muted">
                {' '}
                ({t.critical.toLowerCase()} {limits})
              </span>
            )}
          </li>
        );
      })}
    </ul>
  ),
});

import { Calculator } from 'lucide-react';

import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { FormulaField } from '../../ui/FormulaField';
import { More } from '../../ui/More';
import { texts } from '../texts';
import { work } from '../workTexts';
import {
  type Amount,
  AmountForm,
  AmountInput,
  type AmountPrompt,
  type Given,
  isGiven,
  noAmount,
} from './amount';
import { define, numberOrEmpty, removeAt, replaceAt } from './define';
import { type Example, Examples } from './Examples';
import { MistakesMore, type WithMistakes } from './mistakes';
import { Rows } from './rows';
import { fixed, VariablesForm, type Varied } from './variables';

const t = work.calc;

interface TableRow {
  text: string;
  value: number | '';
}
interface Table {
  name: string;
  title: string;
  rows: TableRow[];
}
interface Equal {
  unit: string;
  rate: number | '';
}
interface Content extends Varied, Amount, WithMistakes {
  equal: Equal[];
  /** Entre cuántos se reparte, si el total se confunde con el valor de cada uno. */
  per?: string;
  table?: Table | null;
}
interface Prompt extends AmountPrompt {
  table?: { title: string; rows: { text: string; value: string }[]; mine: string };
}

const none: Content = { ...fixed, ...noAmount, equal: [] };
const letter = (name: string, from: number, to: number, step: number) => ({ name, from, to, step });
const freight: Content = {
  ...none,
  variables: [letter('n', 4, 12, 2), letter('a', 40, 60, 10), letter('b', 30, 50, 10)],
  formula: 'n*a*b*50/f',
  unit: 'kg',
  tolerance: 1,
  per: 'n',
  table: {
    name: 'f',
    title: 'Divisor según el transporte',
    rows: [
      { text: 'Aéreo', value: 6000 },
      { text: 'Mensajería exprés', value: 5000 },
      { text: 'Terrestre', value: 3000 },
    ],
  },
};
const examples: Example<Content>[] = [
  {
    name: 'Comercio exterior',
    stem: 'Se envían {n} cajas iguales de {a} × {b} × 50 cm. ¿Cuál es el peso volumétrico de todo el envío?',
    hint: 'Volumen de una caja en cm³, por la cantidad de cajas, entre el divisor.',
    explanation:
      '`{n}*{a}*{b}*50/{f} = {n*a*b*50/f}` kg. El divisor depende de cómo viaja la carga.',
    content: freight,
  },
  {
    name: 'Salud',
    stem: 'Hay que pasar {v} mL de suero en {h} horas. ¿A cuántas gotas por minuto?',
    hint: 'Volumen por el factor de goteo, entre el tiempo en minutos.',
    explanation:
      '`{v}*{f}/({h}*60) = {v*f/(h*60)}` gotas/min. El factor lo dice el equipo que se usa.',
    content: {
      ...none,
      variables: [letter('v', 250, 1000, 250), letter('h', 4, 8, 2)],
      formula: 'v*f/(h*60)',
      unit: 'gotas/min',
      tolerance: 3,
      equal: [{ unit: 'gtt/min', rate: 1 }],
      table: {
        name: 'f',
        title: 'Factor de goteo, en gotas por mL',
        rows: [
          { text: 'Macrogoteo', value: 20 },
          { text: 'Microgoteo', value: 60 },
          { text: 'Transfusión', value: 15 },
        ],
      },
    },
  },
  {
    name: 'Contabilidad',
    stem: 'Una compra de {n} sillas cuesta S/ {c} en total, sin impuesto. ¿Cuánto cuesta cada silla con el 18 % de IGV?',
    hint: 'Primero el total con impuesto; después, el valor de cada una.',
    explanation: '`{c}*1.18/{n} = {c*1.18/n}` soles por silla.',
    content: {
      ...none,
      variables: [letter('n', 4, 10, 2), letter('c', 800, 2000, 200)],
      formula: 'c*1.18/n',
      unit: 'S/',
      tolerance: 0.1,
      equal: [{ unit: 'soles', rate: 1 }],
      per: 'n',
      wrong: [{ formula: 'c/n', message: 'Falta sumar el IGV.' }],
    },
  },
  {
    name: 'Química',
    stem: 'Se disuelven {m} g de sal común (58.44 g/mol) hasta completar {v} mL. ¿Cuál es la concentración?',
    hint: 'Pasa los gramos a moles y los mililitros a litros.',
    explanation: '`{m}/58.44/({v}/1000) = {m/58.44/(v/1000)}` mol/L.',
    content: {
      ...none,
      variables: [letter('m', 5, 30, 5), letter('v', 250, 1000, 250)],
      formula: 'm/58.44/(v/1000)',
      unit: 'mol/L',
      tolerance: 2,
      equal: [{ unit: 'M', rate: 1 }],
      wrong: [{ formula: 'm/(v/1000)', message: 'Eso son gramos por litro: falta pasar a moles.' }],
    },
  },
];

function TableForm({
  value,
  onChange,
  errors,
}: {
  value: Table;
  onChange: (next: Table | null) => void;
  errors: Record<string, string>;
}) {
  const { rows } = value;
  const put = (next: TableRow[]) => onChange({ ...value, rows: next });
  return (
    <>
      <div className="grid grid-cols-[1fr_5rem] items-start gap-3">
        <Field
          label={t.tableTitle}
          value={value.title}
          maxLength={80}
          onChange={(e) => onChange({ ...value, title: e.target.value })}
          error={errors['table.title']}
        />
        <Field
          label={t.tableName}
          value={value.name}
          maxLength={2}
          autoCapitalize="none"
          onChange={(e) => onChange({ ...value, name: e.target.value.trim() })}
          error={errors['table.name']}
        />
      </div>
      <Rows
        label={t.rows}
        error={errors['table.rows']}
        count={rows.length}
        min={2}
        max={10}
        add={t.addRow}
        onAdd={() => put([...rows, { text: '', value: '' }])}
        onRemove={(i) => put(removeAt(rows, i))}
      >
        {(i) => {
          const row = rows[i] ?? { text: '', value: '' };
          const set = (change: Partial<TableRow>) => put(replaceAt(rows, i, { ...row, ...change }));
          return (
            <div className="grid grid-cols-[1fr_7rem] items-start gap-3">
              <Field
                label={t.row(i + 1)}
                value={row.text}
                maxLength={80}
                onChange={(e) => set({ text: e.target.value })}
                error={errors[`table.rows.${String(i)}.text`]}
              />
              <Field
                label={t.rowValue(i + 1)}
                type="number"
                step="any"
                value={row.value}
                onChange={(e) => set({ value: numberOrEmpty(e.target.value) })}
                error={errors[`table.rows.${String(i)}.value`]}
              />
            </div>
          );
        }}
      </Rows>
      <Button look="plain" className="justify-self-start" onClick={() => onChange(null)}>
        {t.removeTable}
      </Button>
    </>
  );
}

export const unitCalc = define<Content, Prompt, Given, { text: string }>({
  name: 'Cálculo con unidades',
  detail: 'Dosis, fletes, impuestos: la unidad es parte de la respuesta',
  icon: Calculator,
  empty: none,
  stemHint: texts.stages.stemHint,
  sample: {
    stem: 'Se envían {n} cajas iguales de {a} × {b} × 50 cm. ¿Cuál es el peso volumétrico de todo el envío?',
    hint: 'Volumen de una caja en cm³, por la cantidad de cajas, entre el divisor.',
    explanation:
      '`{n}*{a}*{b}*50/{f} = {n*a*b*50/f}` kg. El divisor depende de cómo viaja la carga.',
    content: freight,
  },
  Form: ({ value, onChange, errors, onStem }) => {
    const set = (change: Partial<Content>) => onChange({ ...value, ...change });
    const has = (start: string) => Object.keys(errors).some((name) => name.startsWith(start));
    const table = value.table ?? null;
    const free = [...'fkjgh'].find((name) => !value.variables.some((v) => v.name === name)) ?? 'f';
    return (
      <>
        <Examples
          list={examples}
          value={value}
          start={[none]}
          onChange={onChange}
          onStem={onStem}
        />
        <AmountForm
          value={value}
          onChange={set}
          errors={errors}
          unit={{ label: t.unit, hint: t.unitHint }}
        />
        <VariablesForm value={value} onChange={set} errors={errors} />
        <More title={t.table} used={table !== null} wrong={has('table')}>
          <p className="text-muted">{t.tableHint}</p>
          {table === null ? (
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() =>
                set({
                  table: {
                    name: free,
                    title: '',
                    rows: [
                      { text: '', value: '' },
                      { text: '', value: '' },
                    ],
                  },
                })
              }
            >
              {t.addTable}
            </Button>
          ) : (
            <TableForm value={table} onChange={(next) => set({ table: next })} errors={errors} />
          )}
        </More>
        <More title={t.equal} used={value.equal.length > 0} wrong={has('equal')}>
          <Rows
            label={t.equal}
            hint={t.equalHint}
            error={errors.equal}
            count={value.equal.length}
            min={0}
            max={4}
            add={t.addEqual}
            onAdd={() => set({ equal: [...value.equal, { unit: '', rate: '' }] })}
            onRemove={(i) => set({ equal: removeAt(value.equal, i) })}
          >
            {(i) => {
              const row = value.equal[i] ?? { unit: '', rate: '' };
              const put = (change: Partial<Equal>) =>
                set({ equal: replaceAt(value.equal, i, { ...row, ...change }) });
              return (
                <div className="grid items-start gap-3 sm:grid-cols-2">
                  <Field
                    label={t.equalUnit(i + 1)}
                    value={row.unit}
                    maxLength={30}
                    autoCapitalize="none"
                    onChange={(e) => put({ unit: e.target.value })}
                    error={errors[`equal.${String(i)}.unit`]}
                  />
                  <Field
                    label={t.rate(row.unit, value.unit)}
                    hint={t.rateHint}
                    type="number"
                    step="any"
                    min={0}
                    value={row.rate}
                    onChange={(e) => put({ rate: numberOrEmpty(e.target.value) })}
                    error={errors[`equal.${String(i)}.rate`]}
                  />
                </div>
              );
            }}
          </Rows>
        </More>
        <More title={t.fold} used={(value.per ?? '') !== ''} wrong={has('per')}>
          <p className="text-muted">{t.foldHint}</p>
          <FormulaField
            compact
            label={t.per}
            hint={t.perHint}
            value={value.per ?? ''}
            onValue={(per) => set({ per })}
            error={errors.per}
          />
        </More>
        <MistakesMore value={value.wrong} onChange={set} errors={errors} />
      </>
    );
  },
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-4">
      {prompt.table && (
        <div className="grid gap-2">
          <table className="border-line w-full table-fixed border-2 text-left sm:max-w-md">
            <caption className="pb-1 text-left font-semibold">{prompt.table.title}</caption>
            <tbody>
              {prompt.table.rows.map((r) => (
                <tr key={r.text} className="border-line border-t">
                  <th scope="row" className="px-3 py-2 font-normal break-words">
                    {r.text}
                  </th>
                  <td className="w-2/5 px-3 py-2 text-right font-semibold break-words tabular-nums">
                    {r.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {t.mine} <strong>{prompt.table.mine}</strong>
          </p>
        </div>
      )}
      <AmountInput
        label={texts.stages.answer}
        prompt={prompt}
        value={value ?? undefined}
        onChange={onChange}
        disabled={disabled}
      />
    </div>
  ),
  // Si falta la unidad, el servidor lo avisa sin gastar el intento
  ready: (_, value) => isGiven(value),
  Solution: ({ solution }) => <p className="text-xl font-semibold">{solution.text}</p>,
});

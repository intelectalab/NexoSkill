import { Brackets, Radical, Scaling, SquareEqual } from 'lucide-react';
import { useState } from 'react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Formula } from '../../ui/Formula';
import { FormulaField } from '../../ui/FormulaField';
import { More } from '../../ui/More';
import { texts } from '../texts';
import { AmountForm, AmountInput, type AmountPrompt, type Given, isGiven } from './amount';
import { type Compared, marginField, MarginSelect, type MarginType, PlaceSelect } from './choices';
import { define, numberOrEmpty, removeAt, replaceAt } from './define';
import { MistakesMore, type WithMistakes } from './mistakes';
import { Rows } from './rows';
import { fixed, VariablesForm, type Varied } from './variables';

const v = texts.values;

export const valueSet = define<
  Varied & WithMistakes & { items: string[]; ordered?: boolean; repeats?: boolean },
  { ordered?: boolean; repeats?: boolean },
  { text: string },
  { text: string }
>({
  name: 'Raíces y números complejos',
  detail: 'Uno o varios valores, reales o complejos',
  icon: Radical,
  empty: { ...fixed, items: [''], ordered: false, repeats: false },
  stemHint: texts.formulas.stemHint,
  sample: {
    stem: 'Encuentra las raíces de `s^2 + {2*a}s + {a^2+b^2} = 0`.',
    hint: 'Usa la fórmula general. Si lo que va dentro de la raíz es negativo, las soluciones son complejas.',
    explanation: 'Lo de dentro de la raíz es {-4*b^2}: las raíces son -{a} + {b}i y -{a} - {b}i.',
    content: {
      variables: [
        { name: 'a', from: 1, to: 5, step: 1 },
        { name: 'b', from: 2, to: 6, step: 1 },
      ],
      rules: '',
      items: ['-a + b*i', '-a - b*i'],
      ordered: false,
      repeats: false,
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <Rows
        label={v.items}
        hint={v.itemsHint}
        error={errors.items}
        count={value.items.length}
        min={1}
        max={6}
        add={v.add}
        onAdd={() => onChange({ ...value, items: [...value.items, ''] })}
        onRemove={(i) => onChange({ ...value, items: removeAt(value.items, i) })}
      >
        {(i) => (
          <FormulaField
            compact
            label={v.item(i + 1)}
            value={value.items[i] ?? ''}
            maxLength={100}
            onValue={(text) => onChange({ ...value, items: replaceAt(value.items, i, text) })}
            error={errors[`items.${String(i)}`]}
          />
        )}
      </Rows>
      <Check
        checked={value.ordered ?? false}
        hint={v.orderedHint}
        onChange={(e) => onChange({ ...value, ordered: e.target.checked })}
      >
        {v.ordered}
      </Check>
      <Check
        // Las preguntas de antes de esta opción siempre las contaron
        checked={value.repeats ?? true}
        hint={v.repeatsHint}
        onChange={(e) => onChange({ ...value, repeats: e.target.checked })}
      >
        {v.repeats}
      </Check>
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
      <MistakesMore
        hint={texts.typical.wrongSetHint}
        value={value.wrong}
        onChange={(change) => onChange({ ...value, ...change })}
        errors={errors}
      />
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <FormulaField
      label={v.answer}
      hint={
        disabled
          ? undefined
          : [v.hint, prompt.ordered ? v.inOrder : '', prompt.repeats ? v.eachTime : '']
              .filter(Boolean)
              .join('. ')
              .replace(/\.\. /g, '. ')
      }
      value={value?.text ?? ''}
      maxLength={300}
      disabled={disabled}
      onKeys={[
        ['i', v.imaginary, 'i'],
        ['±', v.plusMinus, '±'],
        [';', v.next, ' ; '],
      ]}
      onValue={(text) => onChange({ text })}
      className="text-xl"
    />
  ),
  ready: (_, value) => value.text.trim() !== '',
  Solution: ({ solution }) => (
    <p className="text-xl">
      <Formula text={solution.text} />
    </p>
  ),
});

const n = texts.interval;

export const interval = define<
  Varied & WithMistakes & { low: string; high: string; with_low: boolean; with_high: boolean },
  object,
  { text: string },
  { text: string }
>({
  name: 'Intervalo',
  detail: 'Dónde empieza, dónde termina y si se incluyen',
  icon: Brackets,
  empty: { ...fixed, low: '', high: '', with_low: false, with_high: false },
  stemHint: texts.formulas.stemHint,
  sample: {
    stem: 'Resuelve la inecuación `{a} <= x + {b} < {a+c}` y escribe el intervalo.',
    hint: 'Resta {b} en las tres partes.',
    explanation:
      'Al restar {b} queda `{a-b} <= x < {a+c-b}`. El primero se incluye y el segundo no.',
    content: {
      variables: [
        { name: 'a', from: 3, to: 9, step: 1 },
        { name: 'b', from: 1, to: 5, step: 1 },
        { name: 'c', from: 2, to: 6, step: 1 },
      ],
      rules: '',
      low: 'a - b',
      high: 'a + c - b',
      with_low: true,
      with_high: false,
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {(
          [
            ['low', n.low, n.lowHint, 'with_low', n.withLow],
            ['high', n.high, n.highHint, 'with_high', n.withHigh],
          ] as const
        ).map(([key, label, hint, included, text]) => (
          <div key={key} className="grid gap-2">
            <Field
              label={label}
              hint={hint}
              value={value[key]}
              maxLength={100}
              autoCapitalize="none"
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
              error={errors[key]}
            />
            <Check
              checked={value[included]}
              onChange={(e) => onChange({ ...value, [included]: e.target.checked })}
            >
              {text}
            </Check>
          </div>
        ))}
      </div>
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
      <MistakesMore
        hint={texts.typical.wrongIntervalHint}
        value={value.wrong}
        onChange={(change) => onChange({ ...value, ...change })}
        errors={errors}
      />
    </>
  ),
  Answer: ({ value, onChange, disabled }) => (
    <FormulaField
      drawn={false}
      label={n.answer}
      hint={disabled ? undefined : n.hint}
      value={value?.text ?? ''}
      disabled={disabled}
      onKeys={[
        ['[', n.open, '['],
        [']', n.close, ']'],
        ['∞', n.endless, '∞'],
        ['≤', n.atMost, ' <= '],
      ]}
      onValue={(text) => onChange({ text })}
      className="text-xl"
    />
  ),
  ready: (_, value) => value.text.trim() !== '',
  Solution: ({ solution }) => <p className="text-xl font-semibold">{solution.text}</p>,
});

const s = texts.split;

export const splitQuantity = define<
  Varied &
    WithMistakes & {
      formula: string;
      unit: string;
      others: string[];
      decimals: number | '';
      tolerance?: number | '';
      tolerance_type?: MarginType;
    },
  AmountPrompt & { decimals: number },
  Given,
  { text: string }
>({
  name: 'Valor y unidad separados',
  detail: 'El número redondeado y su unidad, cada uno con su puntaje',
  icon: Scaling,
  empty: { ...fixed, formula: '', unit: '', others: [''], decimals: 2 },
  stemHint: texts.stages.stemHint,
  sample: {
    stem: 'Una barra de {A} cm² de sección soporta una tracción de {P} kN. Calcula el esfuerzo.',
    hint: 'El esfuerzo es la fuerza entre el área. Recuerda: 1 cm² son 0.0001 m².',
    explanation: '`{P}/{A}*10 = {10*P/A}` MPa. Un MPa es un newton por milímetro cuadrado.',
    content: {
      variables: [
        { name: 'P', from: 20, to: 120, step: 10 },
        { name: 'A', from: 3, to: 12, step: 1 },
      ],
      rules: '',
      formula: '10*P/A',
      unit: 'MPa',
      others: ['kN', 'cm^2', 'kN·m'],
      decimals: 1,
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <AmountForm
        withMargin={false}
        value={{ ...value, tolerance: '' }}
        onChange={({ formula, unit, others }) => onChange({ ...value, formula, unit, others })}
        errors={errors}
      />
      <div className="sm:max-w-xs">
        <Field
          label={s.decimals}
          hint={s.decimalsHint}
          type="number"
          min={0}
          max={6}
          value={value.decimals}
          onChange={(e) => onChange({ ...value, decimals: numberOrEmpty(e.target.value) })}
          error={errors.decimals}
        />
      </div>
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
      <MistakesMore
        value={value.wrong}
        onChange={(change) => onChange({ ...value, ...change })}
        errors={errors}
      />
      <More used={(value.tolerance ?? '') !== ''} wrong={errors.tolerance !== undefined}>
        {marginField(
          value,
          (change) => onChange({ ...value, ...change }),
          errors.tolerance,
          s.toleranceHint,
        )}
        <MarginSelect
          value={value.tolerance_type ?? 'percent'}
          onChange={(tolerance_type) => onChange({ ...value, tolerance_type })}
        />
      </More>
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-2">
      <p className="text-muted">{s.round(prompt.decimals)}</p>
      <AmountInput
        label={texts.stages.answer}
        prompt={prompt}
        value={value ?? undefined}
        onChange={onChange}
        disabled={disabled}
      />
    </div>
  ),
  ready: (_, value) => isGiven(value) && value.unit !== '',
  Solution: ({ solution }) => <p className="text-xl font-semibold">{solution.text}</p>,
});

const q = texts.equation;

/** Varias letras en un solo campo, separadas por comas. */
function LettersField({
  value,
  onChange,
  ...props
}: {
  label: string;
  hint: string;
  error?: string | undefined;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  // Lo escrito se guarda aparte: si no, la coma recién puesta desaparecería
  const [text, setText] = useState(value.join(', '));
  const read = (from: string) => from.split(/[\s,;]+/).filter((letter) => letter !== '');
  const isSame = read(text).join() === value.join();
  return (
    <Field
      {...props}
      value={isSame ? text : value.join(', ')}
      maxLength={30}
      autoComplete="off"
      autoCapitalize="none"
      onChange={(e) => {
        setText(e.target.value);
        onChange(read(e.target.value));
      }}
    />
  );
}

interface Equation {
  function: string;
  letters: string[];
  equation: string;
  conditions: string[];
  constants: string[];
}

/** El primer error de una lista escrita en un solo campo. */
const listError = (errors: Record<string, string>, name: string) =>
  errors[name] ?? Object.entries(errors).find(([key]) => key.startsWith(`${name}.`))?.[1];

export const equationFunction = define<
  Equation & Pick<Compared, 'field'> & WithMistakes & { expected: string },
  Equation & Pick<Compared, 'field'>,
  { text: string },
  { formula: string }
>({
  name: 'Función que cumple una ecuación',
  detail: 'Vale cualquier función que la cumpla',
  icon: SquareEqual,
  empty: {
    function: 'y',
    letters: ['x'],
    equation: '',
    conditions: [],
    constants: [],
    expected: '',
  },
  sample: {
    stem: 'Encuentra una función que cumpla la ecuación y su condición.',
    hint: '¿Qué función, al derivarla, da el triple de sí misma?',
    explanation:
      'La derivada de `e^(3x)` es `3e^(3x)`. Con `2e^(3x)` se cumple la ecuación, y en x = 0 vale 2.',
    content: {
      function: 'y',
      letters: ['x'],
      equation: "y' - 3*y = 0",
      conditions: ['y(0) = 2'],
      constants: [],
      expected: '2*e^(3*x)',
    },
  },
  Form: ({ value, onChange, errors }) => {
    const set = (change: Partial<typeof value>) => onChange({ ...value, ...change });
    return (
      <>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field
            label={q.function}
            value={value.function}
            maxLength={1}
            autoCapitalize="none"
            onChange={(e) => set({ function: e.target.value })}
            error={errors.function}
          />
          <LettersField
            label={q.letters}
            hint={q.lettersHint}
            value={value.letters}
            onChange={(letters) => set({ letters })}
            error={listError(errors, 'letters')}
          />
        </div>
        <Field
          label={q.equation}
          hint={q.equationHint}
          value={value.equation}
          maxLength={200}
          autoCapitalize="none"
          onChange={(e) => set({ equation: e.target.value })}
          error={errors.equation}
        />
        <Rows
          label={q.conditions}
          hint={q.conditionsHint}
          error={errors.conditions}
          count={value.conditions.length}
          min={0}
          max={4}
          add={q.add}
          onAdd={() => set({ conditions: [...value.conditions, ''] })}
          onRemove={(i) => set({ conditions: removeAt(value.conditions, i) })}
        >
          {(i) => (
            <Field
              label={q.condition(i + 1)}
              value={value.conditions[i] ?? ''}
              maxLength={200}
              autoCapitalize="none"
              onChange={(e) => set({ conditions: replaceAt(value.conditions, i, e.target.value) })}
              error={errors[`conditions.${String(i)}`]}
            />
          )}
        </Rows>
        <LettersField
          label={q.constants}
          hint={q.constantsHint}
          value={value.constants}
          onChange={(constants) => set({ constants })}
          error={listError(errors, 'constants')}
        />
        <FormulaField
          label={q.expected}
          hint={q.expectedHint}
          value={value.expected}
          onValue={(expected) => set({ expected })}
          error={errors.expected}
        />
        <MistakesMore
          hint={texts.typical.wrongOwnHint}
          value={value.wrong}
          onChange={set}
          errors={errors}
        />
        <More used={(value.field ?? 'inline') !== 'inline'} wrong={errors.field !== undefined}>
          <PlaceSelect value={value.field} onChange={(field) => set({ field })} />
        </More>
      </>
    );
  },
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-4">
      <div className="bg-soft grid gap-3 overflow-x-auto rounded-xl p-4 text-center">
        <p className="text-2xl">
          <Formula text={prompt.equation} />
        </p>
        {prompt.conditions.length > 0 && (
          <div>
            <p className="text-muted">{q.given}</p>
            <ul className="text-lg">
              {prompt.conditions.map((text) => (
                <li key={text}>
                  <Formula text={text} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <FormulaField
        visual
        place={prompt.field}
        label={`${prompt.function}(${prompt.letters.join(', ')})`}
        hint={disabled ? undefined : q.use(prompt.letters, prompt.constants)}
        value={value?.text ?? ''}
        disabled={disabled}
        onValue={(text) => onChange({ text })}
        className="text-xl"
      />
    </div>
  ),
  ready: (_, value) => value.text.trim() !== '',
  Solution: ({ solution }) => (
    <p className="text-xl">
      <Formula text={solution.formula} />
    </p>
  ),
});

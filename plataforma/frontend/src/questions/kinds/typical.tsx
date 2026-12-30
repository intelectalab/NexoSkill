import { CaseSensitive, CircleHelp, ListX, Sigma } from 'lucide-react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Formula } from '../../ui/Formula';
import { FormulaField } from '../../ui/FormulaField';
import { More } from '../../ui/More';
import { RichText } from '../../ui/RichText';
import { TextArea } from '../../ui/TextArea';
import { texts } from '../texts';
import { type Compared, ComplexCheck, CriterionSelect, howToWrite, PlaceSelect } from './choices';
import { type Chip, define, removeAt, replaceAt } from './define';
import { Chosen, OptionsAnswer } from './options';
import { Rows } from './rows';
import { Pair } from './trueFalse';
import { fixed, VariablesForm, type Varied } from './variables';

const t = texts.typical;

interface Mistake {
  formula: string;
  message: string;
}
const noMistake: Mistake = { formula: '', message: '' };

/** Los cálculos equivocados más comunes, con lo que se le dice a quien cae en uno. */
function Mistakes({
  value,
  onChange,
  errors,
  min,
  hint,
}: {
  value: Mistake[];
  onChange: (next: Mistake[]) => void;
  errors: Record<string, string>;
  min: number;
  hint: string;
}) {
  return (
    <Rows
      label={t.wrong}
      hint={hint}
      error={errors.wrong}
      count={value.length}
      min={min}
      max={5}
      add={t.add}
      onAdd={() => onChange([...value, noMistake])}
      onRemove={(i) => onChange(removeAt(value, i))}
    >
      {(i) => {
        const row = value[i] ?? noMistake;
        const set = (change: Partial<Mistake>) =>
          onChange(replaceAt(value, i, { ...row, ...change }));
        return (
          <>
            <FormulaField
              compact
              label={t.formula(i + 1)}
              value={row.formula}
              onValue={(formula) => set({ formula })}
              error={errors[`wrong.${String(i)}.formula`]}
            />
            <Field
              label={t.message}
              value={row.message}
              maxLength={500}
              onChange={(e) => set({ message: e.target.value })}
              error={errors[`wrong.${String(i)}.message`]}
            />
          </>
        );
      }}
    </Rows>
  );
}

export const typicalOptions = define<
  Varied & { formula: string; unit: string; wrong: Mistake[] },
  { options: Chip[] },
  { selected: string },
  { selected: string }
>({
  name: 'Opciones con errores típicos',
  detail: 'Cada opción incorrecta sale de un error de cálculo real',
  icon: ListX,
  empty: { ...fixed, formula: '', unit: '', wrong: [noMistake, noMistake] },
  stemHint: texts.stages.stemHint,
  sample: {
    stem: 'Una resistencia de {R} ohmios está conectada a {V} voltios. ¿Qué corriente pasa?',
    hint: 'La ley de Ohm: la corriente es el voltaje entre la resistencia.',
    explanation: '`{V}/{R} = {V/R}` amperios.',
    content: {
      variables: [
        { name: 'V', from: 12, to: 48, step: 12 },
        { name: 'R', from: 5, to: 30, step: 5 },
      ],
      rules: '',
      formula: 'V/R',
      unit: 'A',
      wrong: [
        { formula: 'R/V', message: 'Invertiste la división: es voltaje entre resistencia.' },
        { formula: 'V*R', message: 'Se divide, no se multiplica.' },
        { formula: 'V-R', message: 'No se restan: miden cosas distintas.' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <FormulaField
        compact
        label={texts.amount.formula}
        hint={texts.amount.formulaHint}
        value={value.formula}
        onValue={(formula) => onChange({ ...value, formula })}
        error={errors.formula}
      />
      <div className="sm:max-w-xs">
        <Field
          label={texts.amount.unit}
          value={value.unit}
          maxLength={30}
          autoCapitalize="none"
          onChange={(e) => onChange({ ...value, unit: e.target.value })}
          error={errors.unit}
        />
      </div>
      <Mistakes
        min={2}
        hint={t.wrongHint}
        value={value.wrong}
        onChange={(wrong) => onChange({ ...value, wrong })}
        errors={errors}
      />
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
    </>
  ),
  Answer: ({ value, onChange, ...props }) => (
    <OptionsAnswer
      {...props}
      many={false}
      chosen={value ? [value.selected] : []}
      onPick={(selected) => onChange({ selected })}
    />
  ),
  ready: (_, value) => value.selected !== '',
  Solution: ({ prompt, solution }) => <Chosen options={prompt.options} id={solution.selected} />,
});

export const caseTrueFalse = define<
  Varied & { statement: string; condition: string; message: string },
  { statement: string },
  { value: boolean },
  { value: boolean }
>({
  name: 'Verdadero o falso con caso',
  detail: 'La respuesta depende de los números que le tocan a cada uno',
  icon: CircleHelp,
  empty: {
    variables: [{ name: 'a', from: 1, to: 9, step: 1 }],
    rules: '',
    statement: '',
    condition: '',
    message: '',
  },
  stemHint: texts.stages.stemHint,
  sample: {
    stem: 'Una viga de {L} m se apoya en sus extremos, A y B. Tiene una carga a {a} m del apoyo A.',
    hint: 'Compara a qué distancia está la carga de cada apoyo.',
    explanation:
      'La carga está a {a} m de A y a {L-a} m de B. El apoyo más cercano a la carga soporta más.',
    content: {
      variables: [
        { name: 'L', from: 6, to: 12, step: 2 },
        { name: 'a', from: 1, to: 11, step: 1 },
      ],
      rules: 'a < L; a != L/2',
      statement: 'El apoyo A soporta más que el apoyo B.',
      condition: 'a < L/2',
      message: 'El apoyo más cercano a la carga es el que soporta más.',
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <TextArea
        label={t.statement}
        hint={t.statementHint}
        rows={2}
        maxLength={500}
        value={value.statement}
        onChange={(e) => onChange({ ...value, statement: e.target.value })}
        error={errors.statement}
      />
      <Field
        label={t.condition}
        hint={t.conditionHint}
        value={value.condition}
        maxLength={300}
        autoCapitalize="none"
        onChange={(e) => onChange({ ...value, condition: e.target.value })}
        error={errors.condition}
      />
      <Field
        label={t.caseMessage}
        value={value.message}
        maxLength={500}
        onChange={(e) => onChange({ ...value, message: e.target.value })}
        error={errors.message}
      />
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-3">
      <div className="text-lg font-semibold">
        <RichText text={prompt.statement} />
      </div>
      <Pair
        label={prompt.statement}
        value={value?.value ?? null}
        disabled={disabled}
        onChange={(next) => onChange({ value: next })}
      />
    </div>
  ),
  ready: () => true,
  Solution: ({ solution }) => <p>{solution.value ? texts.tf.true : texts.tf.false}</p>,
});

interface Checked extends Varied, Compared {
  expected: string;
  positive: boolean;
  wrong: Mistake[];
}

const Positive = ({
  value,
  onChange,
}: {
  value: Checked;
  onChange: (change: { positive: boolean }) => void;
}) => (
  <Check
    checked={value.positive}
    hint={texts.formulas.positiveHint}
    onChange={(e) => onChange({ positive: e.target.checked })}
  >
    {texts.formulas.positive}
  </Check>
);

export const letterFormula = define<
  Checked,
  Compared & { letters: string[] },
  { text: string },
  { formula: string }
>({
  name: 'Fórmula con varias letras',
  detail: 'Escribirla con los símbolos del problema',
  icon: CaseSensitive,
  empty: { ...fixed, expected: '', positive: true, wrong: [] },
  stemHint: texts.formulas.stemHint,
  sample: {
    stem: 'Una viga de longitud L se apoya en sus extremos y lleva una carga P en el centro. Escribe la fórmula del momento máximo.',
    hint: 'Cada apoyo soporta la mitad de la carga, y está a media viga del centro.',
    explanation: 'La reacción es `P/2` y actúa a `L/2` del centro: `P/2*L/2 = P*L/4`.',
    content: {
      ...fixed,
      expected: 'P*L/4',
      positive: true,
      wrong: [
        { formula: 'P*L/2', message: 'Usaste toda la carga: cada apoyo soporta la mitad.' },
        { formula: 'P*L/8', message: 'Ese 8 es de otra viga, la de carga repartida.' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <FormulaField
        label={t.expected}
        hint={t.expectedHint}
        value={value.expected}
        onValue={(expected) => onChange({ ...value, expected })}
        error={errors.expected}
      />
      <CriterionSelect
        value={value.criterion}
        onChange={(criterion) => onChange({ ...value, criterion })}
        error={errors.criterion}
      />
      <Mistakes
        min={0}
        hint={t.wrongFormulaHint}
        value={value.wrong}
        onChange={(wrong) => onChange({ ...value, wrong })}
        errors={errors}
      />
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
      <More
        used={!value.positive || (value.complex ?? false) || (value.field ?? 'inline') !== 'inline'}
        wrong={errors.field !== undefined}
      >
        <Positive value={value} onChange={(change) => onChange({ ...value, ...change })} />
        <ComplexCheck
          value={value.complex}
          onChange={(complex) => onChange({ ...value, complex })}
        />
        <PlaceSelect value={value.field} onChange={(field) => onChange({ ...value, field })} />
      </More>
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <FormulaField
      visual
      place={prompt.field}
      label={texts.formulas.answer}
      hint={disabled ? undefined : howToWrite(prompt.letters, prompt)}
      value={value?.text ?? ''}
      disabled={disabled}
      onValue={(text) => onChange({ text })}
      className="text-xl"
    />
  ),
  ready: (_, value) => value.text.trim() !== '',
  Solution: ({ solution }) => (
    <p className="text-xl">
      <Formula text={solution.formula} />
    </p>
  ),
});

/** ∫ … dx. Si lo de dentro es una suma, va entre paréntesis. */
function ToIntegrate({ integrand, letter }: { integrand: string; letter: string }) {
  const isSum = /.[+-]/.test(integrand.replace(/\([^()]*\)/g, ''));
  return (
    <p className="bg-soft flex items-center justify-center gap-2 overflow-x-auto rounded-xl p-4 text-2xl">
      <span className="text-4xl leading-none">∫</span>
      <Formula text={isSum ? `(${integrand})` : integrand} />
      <span>
        d<i>{letter}</i>
      </span>
    </p>
  );
}

export const integral = define<
  Checked & { integrand: string; letter: string },
  Pick<Compared, 'field'> & { integrand: string; letter: string; letters: string[] },
  { text: string },
  { formula: string }
>({
  name: 'Integral con constante',
  detail: 'Integrar sin olvidar la C',
  icon: Sigma,
  empty: { ...fixed, integrand: '', letter: 'x', expected: '', positive: false, wrong: [] },
  sample: {
    stem: 'Calcula la integral.',
    hint: 'Sube el exponente en 1 y divide entre el exponente nuevo.',
    explanation:
      'El exponente sube a 3 y se divide entre 3: `{3*a}x^3/3 = {a}x^3`. La derivada de una constante es cero: por eso se agrega C.',
    content: {
      variables: [{ name: 'a', from: 2, to: 9, step: 1 }],
      rules: '',
      integrand: '3*a*x^2',
      letter: 'x',
      expected: 'a*x^3',
      positive: false,
      wrong: [
        { formula: '3*a*x^3', message: 'Falta dividir entre el exponente nuevo.' },
        { formula: '6*a*x', message: 'Derivaste en vez de integrar.' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <FormulaField
        label={t.integrand}
        value={value.integrand}
        onValue={(integrand) => onChange({ ...value, integrand })}
        error={errors.integrand}
      />
      <div className="max-w-40">
        <Field
          label={t.letter}
          value={value.letter}
          maxLength={1}
          autoCapitalize="none"
          onChange={(e) => onChange({ ...value, letter: e.target.value })}
          error={errors.letter}
        />
      </div>
      <FormulaField
        label={t.primitive}
        hint={t.primitiveHint}
        value={value.expected}
        onValue={(expected) => onChange({ ...value, expected })}
        error={errors.expected}
      />
      <Mistakes
        min={0}
        hint={t.wrongFormulaHint}
        value={value.wrong}
        onChange={(wrong) => onChange({ ...value, wrong })}
        errors={errors}
      />
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
      <More
        used={value.positive || (value.field ?? 'inline') !== 'inline'}
        wrong={errors.field !== undefined}
      >
        <Positive value={value} onChange={(change) => onChange({ ...value, ...change })} />
        <PlaceSelect value={value.field} onChange={(field) => onChange({ ...value, field })} />
      </More>
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-4">
      <ToIntegrate integrand={prompt.integrand} letter={prompt.letter} />
      <FormulaField
        visual
        place={prompt.field}
        label={texts.formulas.answer}
        hint={disabled ? undefined : texts.formulas.use(prompt.letters)}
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

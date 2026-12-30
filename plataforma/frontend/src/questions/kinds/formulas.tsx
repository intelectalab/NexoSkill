import { Plus, SquareFunction, SquarePen, Workflow } from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef } from 'react';

import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Formula } from '../../ui/Formula';
import { FormulaField } from '../../ui/FormulaField';
import { More } from '../../ui/More';
import { RichText } from '../../ui/RichText';
import { TextArea } from '../../ui/TextArea';
import { texts } from '../texts';
import { type Compared, ComplexCheck, CriterionSelect, howToWrite, PlaceSelect } from './choices';
import {
  blankCriterion,
  CriteriaForm,
  CriteriaList,
  type Criterion,
  type ShownCriterion,
} from './criteria';
import { define, numberOrEmpty, replaceAt } from './define';
import { MistakesMore, type WithMistakes } from './mistakes';
import { fixed, VariablesForm, type Varied } from './variables';

const t = texts.formulas;

export const symbolic = define<
  Varied & Compared & WithMistakes & { expected: string; positive: boolean; constant: boolean },
  Compared & { letters: string[]; constant: boolean },
  { text: string },
  { formula: string }
>({
  name: 'Fórmula',
  detail: 'Una expresión con letras, escrita de cualquier forma correcta',
  icon: SquareFunction,
  empty: { ...fixed, expected: '', positive: false, constant: false },
  stemHint: t.stemHint,
  sample: {
    stem: 'Desarrolla y simplifica: `(x + {a})^2 - {a*a}`',
    hint: 'El cuadrado de una suma es `(m + n)^2 = m^2 + 2*m*n + n^2`.',
    explanation: '`(x + {a})^2 = x^2 + {2*a}x + {a*a}`. Al restar {a*a} queda `x^2 + {2*a}x`.',
    content: {
      variables: [{ name: 'a', from: 2, to: 9, step: 1 }],
      rules: '',
      expected: 'x^2 + 2*a*x',
      positive: false,
      constant: false,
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
        equations
        value={value.criterion}
        onChange={(criterion) => onChange({ ...value, criterion })}
        error={errors.criterion}
      />
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
      <MistakesMore
        hint={texts.typical.wrongOwnHint}
        value={value.wrong}
        onChange={(change) => onChange({ ...value, ...change })}
        errors={errors}
      />
      <More
        used={
          value.constant ||
          value.positive ||
          (value.complex ?? false) ||
          (value.field ?? 'inline') !== 'inline'
        }
        wrong={errors.constant !== undefined || errors.field !== undefined}
      >
        <Check
          checked={value.constant}
          hint={t.constantHint}
          onChange={(e) => onChange({ ...value, constant: e.target.checked })}
          error={errors.constant}
        >
          {t.constant}
        </Check>
        <Check
          checked={value.positive}
          hint={t.positiveHint}
          onChange={(e) => onChange({ ...value, positive: e.target.checked })}
        >
          {t.positive}
        </Check>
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
      label={t.answer}
      hint={
        disabled
          ? undefined
          : howToWrite([...prompt.letters, ...(prompt.constant ? ['C'] : [])], prompt)
      }
      {...(prompt.criterion === 'equation' && { onKeys: [['=', 'Igual', '=', '=']] })}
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

/** Un renglón debajo de otro, como en el cuaderno. Enter abre el siguiente. */
function Lines({
  lines,
  onChange,
  disabled,
  equations,
}: {
  lines: string[];
  onChange: (next: string[]) => void;
  disabled: boolean;
  equations: boolean;
}) {
  const box = useRef<HTMLOListElement>(null);
  // El renglón nuevo recibe el cursor apenas aparece: no se pierde ninguna tecla
  const next = useRef<number | null>(null);
  useEffect(() => {
    if (next.current === null) return;
    const at = next.current;
    const line = () => box.current?.querySelectorAll<HTMLElement>('input, math-field')[at];
    // El editor visual no toma el foco hasta que el otro termina con su tecla
    if (line()?.localName === 'math-field') setTimeout(() => line()?.focus());
    else line()?.focus();
    next.current = null;
  });
  const focus = (at: number) => {
    next.current = at;
  };
  const onKeyDown = (at: number) => (e: Pick<KeyboardEvent, 'key' | 'preventDefault'>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (lines.length >= 20) return;
      focus(at + 1);
      onChange([...lines.slice(0, at + 1), '', ...lines.slice(at + 1)]);
    }
    if (e.key === 'Backspace' && lines[at] === '' && lines.length > 1) {
      e.preventDefault();
      focus(Math.max(0, at - 1));
      onChange(lines.filter((_, i) => i !== at));
    }
  };
  return (
    <div className="grid gap-3">
      {!disabled && <p className="text-muted">{t.linesHint}</p>}
      <ol ref={box} className="grid gap-3">
        {lines.map((line, i) => (
          <li key={i}>
            <FormulaField
              visual={equations}
              compact
              label={t.line(i + 1)}
              value={line}
              disabled={disabled}
              enterKeyHint="next"
              onKeyDown={onKeyDown(i)}
              onValue={(next) => onChange(replaceAt(lines, i, next))}
              onKeys={
                equations
                  ? [
                      ['=', 'Igual', '=', '='],
                      ['±', 'Más o menos', '±', '\\pm'],
                      ['o', 'O bien', ' o ', '\\text{ o }'],
                    ]
                  : []
              }
            />
          </li>
        ))}
      </ol>
      {!disabled && lines.length < 20 && (
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() => {
            focus(lines.length);
            onChange([...lines, '']);
          }}
        >
          <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.addLine}
        </Button>
      )}
    </div>
  );
}

const written = (lines: string[]) => lines.filter((l) => l.trim() !== '').length;

export const stepwise = define<
  Varied & { equation: string; min_lines: number | '' },
  { equation: string; letter: string; min_lines: number },
  { lines: string[] },
  { letter: string; solutions: string[] }
>({
  name: 'Paso a paso',
  detail: 'Resolver una ecuación línea por línea',
  icon: Workflow,
  empty: { ...fixed, equation: '', min_lines: 2 },
  stemHint: t.stepsStem,
  sample: {
    stem: 'Resuelve la ecuación y muestra cada paso.',
    hint: 'Empieza por quitar el {b} que suma: réstalo en los dos lados.',
    explanation:
      'Restamos {b} en los dos lados: `{a}x = {a*k}`. Luego dividimos entre {a}: `x = {k}`.',
    content: {
      variables: [
        { name: 'a', from: 2, to: 9, step: 1 },
        { name: 'b', from: 1, to: 15, step: 1 },
        { name: 'k', from: 2, to: 9, step: 1 },
      ],
      rules: '',
      equation: 'a*x + b = a*k + b',
      min_lines: 2,
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <FormulaField
        label={t.equation}
        hint={t.equationHint}
        value={value.equation}
        onValue={(equation) => onChange({ ...value, equation })}
        error={errors.equation}
      />
      <div className="sm:max-w-xs">
        <Field
          label={t.minLines}
          type="number"
          min={1}
          max={10}
          value={value.min_lines}
          onChange={(e) => onChange({ ...value, min_lines: numberOrEmpty(e.target.value) })}
          error={errors.min_lines}
        />
      </div>
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
    </>
  ),
  start: () => ({ lines: [''] }),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-4">
      <p className="bg-soft overflow-x-auto rounded-xl p-4 text-center text-2xl">
        <Formula text={prompt.equation} />
      </p>
      <Lines
        equations
        lines={value?.lines ?? ['']}
        disabled={disabled}
        onChange={(lines) => onChange({ lines })}
      />
    </div>
  ),
  ready: (prompt, value) => written(value.lines) >= prompt.min_lines,
  Solution: ({ solution }) => (
    <p className="text-xl">
      <Formula text={solution.solutions.map((s) => `${solution.letter} = ${s}`).join(' o ')} />
    </p>
  ),
});

export const workedSolution = define<
  { min_lines: number | ''; final: string; criteria: Criterion[]; model_answer: string },
  { min_lines: number; final: boolean; letters: string[]; criteria: ShownCriterion[] },
  { lines: string[]; final: string },
  { text: string; formula: string }
>({
  name: 'Desarrollo paso a paso',
  detail: 'El procedimiento completo, que calificas tú',
  byTeacher: true,
  icon: SquarePen,
  stemHint: t.proofs,
  empty: { min_lines: 3, final: '', criteria: [blankCriterion], model_answer: '' },
  sample: {
    stem: 'Halla el área encerrada entre la curva `y = x^2` y el eje x, desde x = 0 hasta x = 3. Muestra tu desarrollo.',
    hint: '',
    explanation: 'El área es la integral de `x^2` entre 0 y 3: `3^3/3 - 0 = 9`.',
    content: {
      min_lines: 3,
      final: '9',
      criteria: [
        { text: 'Plantea la integral con sus límites', points: 2 },
        { text: 'Integra bien', points: 2 },
        { text: 'Evalúa y concluye', points: 1 },
      ],
      model_answer:
        'Área = integral de `x^2` entre 0 y 3.\nUna primitiva es `x^3/3`.\nEvaluamos: `3^3/3 - 0^3/3 = 9`.',
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <CriteriaForm
        value={value.criteria}
        onChange={(criteria) => onChange({ ...value, criteria })}
        errors={errors}
      />
      <FormulaField
        label={t.final}
        hint={t.finalHint}
        value={value.final}
        onValue={(final) => onChange({ ...value, final })}
        error={errors.final}
      />
      <div className="sm:max-w-xs">
        <Field
          label={t.minLines}
          type="number"
          min={1}
          max={20}
          value={value.min_lines}
          onChange={(e) => onChange({ ...value, min_lines: numberOrEmpty(e.target.value) })}
          error={errors.min_lines}
        />
      </div>
      <TextArea
        label={t.model}
        hint={t.modelHint}
        rows={4}
        maxLength={5000}
        value={value.model_answer}
        onChange={(e) => onChange({ ...value, model_answer: e.target.value })}
        error={errors.model_answer}
      />
    </>
  ),
  start: () => ({ lines: [''], final: '' }),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const now = value ?? { lines: [''], final: '' };
    return (
      <div className="grid gap-5">
        <CriteriaList criteria={prompt.criteria} />
        <Lines
          equations={false}
          lines={now.lines}
          disabled={disabled}
          onChange={(lines) => onChange({ ...now, lines })}
        />
        {prompt.final && (
          <FormulaField
            label={t.finalAnswer}
            hint={disabled || prompt.letters.length === 0 ? undefined : t.use(prompt.letters)}
            value={now.final}
            disabled={disabled}
            onValue={(final) => onChange({ ...now, final })}
          />
        )}
      </div>
    );
  },
  ready: (prompt, value) =>
    written(value.lines) >= prompt.min_lines && (!prompt.final || value.final.trim() !== ''),
  Solution: ({ solution }) => (solution.text ? <RichText text={solution.text} /> : null),
});

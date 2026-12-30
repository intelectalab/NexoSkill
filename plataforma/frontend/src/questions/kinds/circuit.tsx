import { ArrowLeftRight, CircuitBoard, Undo2, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Formula } from '../../ui/Formula';
import { FormulaField } from '../../ui/FormulaField';
import { RichText } from '../../ui/RichText';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { AmountInput, type AmountPrompt, type Given } from './amount';
import { CircuitDrawing, type Drawn, type ElementType, type Point } from './CircuitDrawing';
import { marginField, MarginMore, type MarginType } from './choices';
import { define, numberOrEmpty, removeAt, replaceAt, under } from './define';
import { MistakesMore, PartNote, type WithMistakes } from './mistakes';
import { moved, Rows } from './rows';
import { fixed, VariablesForm, type Varied } from './variables';

const t = texts.circuit;

interface Element {
  type: ElementType;
  name: string;
  from: Point;
  to: Point;
  value: string;
  unit: string;
  control: string;
}
type Ask = keyof typeof t.asks;
interface Part extends WithMistakes {
  ask: Ask;
  text: string;
  element: string;
  formula: string;
  unit: string;
  show_unit: boolean;
  tolerance: number | '';
  tolerance_type?: MarginType;
  points: number | '';
}
interface Content extends Varied {
  elements: Element[];
  terminals: Point[] | null;
  parts: Part[];
}
interface PartPrompt extends AmountPrompt {
  id: string;
  text: string;
  points: number;
  /** Se responde con una función del tiempo. */
  wave: boolean;
}
interface PartGiven extends Partial<Given> {
  text?: string;
}

const units: Record<ElementType, string[]> = {
  R: ['Ω', 'kΩ', 'MΩ'],
  L: ['H', 'mH'],
  C: ['F', 'mF', 'µF'],
  V: ['V', 'mV', 'kV'],
  I: ['A', 'mA'],
  VV: [''],
  VI: [''],
  IV: [''],
  II: [''],
  K: [''],
  W: [''],
};
const OF_ELEMENT: Ask[] = ['v', 'i', 'p', 'vt', 'it'];
const isDependent = (type: ElementType) => type.length === 2;

const noPart: Part = {
  ask: 'v',
  text: '',
  element: '',
  formula: '',
  unit: '',
  show_unit: true,
  tolerance: 1,
  points: 1,
};
const element = (
  type: ElementType,
  name: string,
  from: Point,
  to: Point,
  value = '',
  unit = units[type][0] ?? '',
): Element => ({ type, name, from, to, value, unit, control: '' });

const labelOf = (e: Element) =>
  e.type === 'W'
    ? ''
    : e.type === 'K'
      ? e.value
        ? t.switches[e.value as 'closes']
        : ''
      : `${e.value} ${e.unit}`.trim();

const letter = (i: number) => String.fromCharCode(97 + i);

function Builder({
  value,
  onChange,
  errors,
}: {
  value: Content;
  onChange: (change: Partial<Content>) => void;
  errors: Record<string, string>;
}) {
  const [tool, setTool] = useState<ElementType | 'ports'>('V');
  const [picked, setPicked] = useState<Point | null>(null);
  const { elements } = value;
  const names = elements.filter((e) => e.type !== 'W').map((e) => e.name);
  const nameFor = (type: ElementType) => {
    const first = isDependent(type) ? 'D' : type;
    for (let n = 1; ; n++)
      if (!names.includes(`${first}${String(n)}`)) return `${first}${String(n)}`;
  };

  const press = (point: Point) => {
    if (picked === null) return setPicked(point);
    setPicked(null);
    if (picked[0] === point[0] && picked[1] === point[1]) return;
    if (tool === 'ports') return onChange({ terminals: [picked, point] });
    onChange({
      elements: [
        ...elements,
        element(
          tool,
          tool === 'W' ? '' : nameFor(tool),
          picked,
          point,
          tool === 'K' ? 'closes' : '',
        ),
      ],
    });
  };
  const set = (i: number, change: Partial<Element>) => {
    const before = elements[i];
    if (before === undefined) return;
    const renamed = change.name;
    onChange({
      // Si cambia de nombre, lo siguen los que dependen de él y los incisos que lo piden
      elements: replaceAt(elements, i, { ...before, ...change }).map((e) =>
        renamed !== undefined && e.control !== '' && e.control === before.name
          ? { ...e, control: renamed }
          : e,
      ),
      ...(renamed === undefined
        ? {}
        : {
            parts: value.parts.map((p) =>
              p.element !== '' && p.element === before.name ? { ...p, element: renamed } : p,
            ),
          }),
    });
  };

  return (
    <fieldset className="grid gap-4">
      <legend className="mb-1 font-semibold">{t.label}</legend>
      <p className="text-muted">{t.hint}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label={t.tool}
          options={{ ...t.types, ports: t.ports }}
          value={tool}
          onChange={(e) => {
            setTool(e.target.value as ElementType);
            setPicked(null);
          }}
        />
        <Button
          look="plain"
          disabled={elements.length === 0}
          onClick={() => onChange({ elements: elements.slice(0, -1) })}
        >
          <Undo2 aria-hidden="true" className="-ml-1 inline size-5" /> {t.undo}
        </Button>
        {value.terminals && (
          <Button look="plain" onClick={() => onChange({ terminals: null })}>
            {t.noPorts}
          </Button>
        )}
      </div>
      <p aria-live="polite" className="font-semibold">
        {picked === null ? t.firstPoint(tool === 'ports') : t.secondPoint(tool === 'ports')}
      </p>
      <CircuitDrawing
        elements={elements.map((e) => ({ ...e, label: labelOf(e) }))}
        terminals={value.terminals}
        picked={picked}
        onPoint={press}
      />
      {(['elements', 'terminals'] as const).map(
        (key) =>
          errors[key] && (
            <p key={key} aria-invalid="true" className="text-bad font-semibold">
              {errors[key]}
            </p>
          ),
      )}
      <ul className="grid gap-3">
        {elements.map((e, i) => {
          const mine = under(errors, `elements.${String(i)}.`);
          const title = e.type === 'W' ? t.wire(e.from, e.to) : `${t.types[e.type]} ${e.name}`;
          const icon = 'hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full';
          return (
            <li key={i} className="border-line grid gap-2 rounded-xl border p-3">
              <div className="flex items-center gap-1">
                <p className="flex-1 font-semibold">{title}</p>
                {e.type !== 'W' && (
                  <button
                    type="button"
                    className={icon}
                    aria-label={t.turn(title)}
                    title={t.turn(title)}
                    onClick={() => set(i, { from: e.to, to: e.from })}
                  >
                    <ArrowLeftRight aria-hidden="true" className="size-5" />
                  </button>
                )}
                <button
                  type="button"
                  className={icon}
                  aria-label={t.remove(title)}
                  title={t.remove(title)}
                  onClick={() => onChange({ elements: removeAt(elements, i) })}
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>
              {e.type !== 'W' && (
                <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
                  <Field
                    label={t.name}
                    value={e.name}
                    maxLength={5}
                    onChange={(ev) => set(i, { name: ev.target.value.trim() })}
                    error={mine.name}
                  />
                  {e.type === 'K' ? (
                    <Select
                      label={t.switch}
                      options={t.switches}
                      value={e.value}
                      onChange={(ev) => set(i, { value: ev.target.value })}
                      error={mine.value}
                    />
                  ) : (
                    <Field
                      label={isDependent(e.type) ? t.times : t.value}
                      value={e.value}
                      maxLength={60}
                      autoCapitalize="none"
                      onChange={(ev) => set(i, { value: ev.target.value })}
                      error={mine.value}
                    />
                  )}
                  {units[e.type].length > 1 && (
                    <Select
                      label={t.unit}
                      options={Object.fromEntries(units[e.type].map((u) => [u, u]))}
                      value={e.unit}
                      onChange={(ev) => set(i, { unit: ev.target.value })}
                      error={mine.unit}
                    />
                  )}
                  {isDependent(e.type) && (
                    <Select
                      label={t.control[e.type.charAt(1) as 'V' | 'I']}
                      options={{
                        '': t.choose,
                        ...Object.fromEntries(
                          names.filter((n) => n !== '' && n !== e.name).map((n) => [n, n]),
                        ),
                      }}
                      value={e.control}
                      onChange={(ev) => set(i, { control: ev.target.value })}
                      error={mine.control}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function PartForm({
  at,
  value,
  onChange,
  errors,
  names,
}: {
  at: number;
  value: Part;
  onChange: (change: Partial<Part>) => void;
  errors: Record<string, string>;
  names: string[];
}) {
  const isWave = value.ask === 'vt' || value.ask === 'it';
  return (
    <>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Select
          label={t.ask(letter(at))}
          options={t.asks}
          value={value.ask}
          onChange={(e) => onChange({ ask: e.target.value as Ask })}
          error={errors.ask}
        />
        {OF_ELEMENT.includes(value.ask) && (
          <Select
            label={t.ofElement}
            options={{ '': t.choose, ...Object.fromEntries(names.map((n) => [n, n])) }}
            value={value.element}
            onChange={(e) => onChange({ element: e.target.value })}
            error={errors.element}
          />
        )}
      </div>
      <Field
        label={t.text}
        value={value.text}
        maxLength={300}
        onChange={(e) => onChange({ text: e.target.value })}
        error={errors.text}
      />
      {value.ask === 'own' && (
        <FormulaField
          compact
          label={t.formula}
          hint={t.formulaHint}
          value={value.formula}
          onValue={(formula) => onChange({ formula })}
          error={errors.formula}
        />
      )}
      <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3">
        <Field
          label={t.points}
          type="number"
          min={1}
          max={20}
          value={value.points}
          onChange={(e) => onChange({ points: numberOrEmpty(e.target.value) })}
          error={errors.points}
        />
        {!isWave && marginField(value, onChange, errors.tolerance, texts.amount.toleranceHint)}
        {value.ask === 'own' && (
          <Field
            label={texts.amount.unit}
            value={value.unit}
            maxLength={30}
            autoCapitalize="none"
            onChange={(e) => onChange({ unit: e.target.value })}
            error={errors.unit}
          />
        )}
      </div>
      {!isWave && (
        <Check
          checked={!value.show_unit}
          onChange={(e) => onChange({ show_unit: !e.target.checked })}
        >
          {t.askUnit}
        </Check>
      )}
      {!isWave && (
        <MarginMore
          value={value.tolerance_type}
          onChange={(tolerance_type) => onChange({ tolerance_type })}
          error={errors.tolerance_type}
        />
      )}
      <MistakesMore
        {...(isWave && { hint: texts.typical.wrongWaveHint })}
        value={value.wrong}
        onChange={onChange}
        errors={errors}
      />
    </>
  );
}

export const circuit = define<
  Content,
  { elements: Drawn[]; terminals: Point[] | null; parts: PartPrompt[] },
  { parts: Record<string, PartGiven> },
  { parts: { text?: string; formula?: string; unit?: string }[] }
>({
  name: 'Circuito con incisos',
  detail: 'Un circuito que dibujas tú y se resuelve solo',
  icon: CircuitBoard,
  empty: { ...fixed, elements: [], terminals: null, parts: [noPart] },
  stemHint: t.stemHint,
  sample: {
    stem: 'Analiza el circuito de la figura.',
    hint: 'Las dos resistencias en serie se reparten el voltaje de la fuente.',
    explanation:
      'La corriente es `{v}/({r} + {2*r})`, así que R2 recibe dos tercios de los {v} V. Vista desde a y b, la fuente se apaga y las resistencias quedan en paralelo.',
    content: {
      variables: [
        { name: 'v', from: 9, to: 30, step: 3 },
        { name: 'r', from: 2, to: 6, step: 1 },
      ],
      rules: '',
      elements: [
        element('V', 'V1', [0, 0], [0, 2], 'v'),
        element('R', 'R1', [0, 0], [2, 0], 'r', 'kΩ'),
        element('R', 'R2', [2, 0], [2, 2], '2*r', 'kΩ'),
        element('W', '', [0, 2], [2, 2]),
        element('W', '', [2, 0], [4, 0]),
        element('W', '', [2, 2], [4, 2]),
      ],
      terminals: [
        [4, 0],
        [4, 2],
      ],
      parts: [
        { ...noPart, text: 'Voltaje en R2', element: 'R2', points: 2 },
        { ...noPart, ask: 'i', text: 'Corriente que pasa por R1', element: 'R1', show_unit: false },
        { ...noPart, ask: 'rth', text: 'Resistencia de Thévenin entre a y b', show_unit: false },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => {
    const set = (change: Partial<Content>) => onChange({ ...value, ...change });
    const names = value.elements.filter((e) => e.type !== 'W' && e.name !== '').map((e) => e.name);
    return (
      <>
        <Builder value={value} onChange={set} errors={errors} />
        <Rows
          label={t.parts}
          hint={t.partsHint}
          error={errors.parts}
          count={value.parts.length}
          min={1}
          max={8}
          add={t.addPart}
          onAdd={() => set({ parts: [...value.parts, noPart] })}
          onRemove={(i) => set({ parts: removeAt(value.parts, i) })}
          onMove={(from, to) => set({ parts: moved(value.parts, from, to) })}
        >
          {(i) => {
            const row = value.parts[i] ?? noPart;
            return (
              <PartForm
                at={i}
                value={row}
                names={names}
                errors={under(errors, `parts.${String(i)}.`)}
                onChange={(change) =>
                  set({ parts: replaceAt(value.parts, i, { ...row, ...change }) })
                }
              />
            );
          }}
        </Rows>
        <VariablesForm value={value} onChange={set} errors={errors} />
      </>
    );
  },
  Answer: ({ prompt, value, onChange, disabled, notes }) => (
    <div className="grid gap-5">
      <CircuitDrawing elements={prompt.elements} terminals={prompt.terminals} />
      {!disabled && prompt.parts.length > 1 && <p className="text-muted">{t.anyPart}</p>}
      <ol className="grid gap-5">
        {prompt.parts.map((part, i) => {
          const given = value?.parts[part.id];
          const put = (next: PartGiven) =>
            onChange({ parts: { ...value?.parts, [part.id]: next } });
          return (
            <li key={part.id} className="border-line grid gap-2 border-l-4 pl-4">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <strong>{letter(i)})</strong>
                <RichText text={part.text} />
                <span className="text-muted">({texts.essay.pointCount(part.points)})</span>
              </div>
              {part.wave ? (
                <FormulaField
                  compact
                  label={t.waveAnswer(letter(i), part.units[0] ?? '')}
                  hint={disabled ? undefined : t.waveHint}
                  value={given?.text ?? ''}
                  disabled={disabled}
                  onValue={(text) => put({ text })}
                />
              ) : (
                <AmountInput
                  label={t.answer(letter(i))}
                  prompt={part}
                  value={given && { value: given.value ?? '', unit: given.unit ?? '' }}
                  disabled={disabled}
                  onChange={put}
                />
              )}
              <PartNote text={notes?.[part.id]} />
            </li>
          );
        })}
      </ol>
    </div>
  ),
  ready: (_, value) =>
    Object.values(value.parts).some((p) => (p.text ?? p.value ?? '').trim() !== ''),
  Solution: ({ solution }) => (
    <ol className="grid gap-1">
      {solution.parts.map((part, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-2">
          {letter(i)}){' '}
          {part.formula === undefined ? (
            <strong>{part.text}</strong>
          ) : (
            <span className="text-lg">
              <Formula text={part.formula} /> {part.unit}
            </span>
          )}
        </li>
      ))}
    </ol>
  ),
});

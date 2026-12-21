import { Hash, PenLine, TextCursor } from 'lucide-react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { RichText } from '../../ui/RichText';
import { TextArea } from '../../ui/TextArea';
import { texts } from '../texts';
import { define, removeAt, replaceAt } from './define';
import { Rows } from './rows';

const n = texts.numeric;
const s = texts.short;
const e = texts.essay;

export const numeric = define<
  { value: string; tolerance: string },
  object,
  { value: string },
  { value: string }
>({
  name: 'Respuesta numérica',
  detail: 'Un número, con margen de error',
  icon: Hash,
  empty: { value: '', tolerance: '' },
  sample: {
    stem: 'Un terreno mide 12 m de largo y 7.5 m de ancho. ¿Cuántos metros cuadrados tiene?',
    hint: 'El área de un rectángulo es largo por ancho.',
    explanation: '12 × 7.5 = 90 metros cuadrados.',
    content: { value: '90', tolerance: '' },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field
        label={n.value}
        hint={n.valueHint}
        value={value.value}
        maxLength={40}
        onChange={(ev) => onChange({ ...value, value: ev.target.value })}
        error={errors.value}
      />
      <Field
        label={n.tolerance}
        hint={n.toleranceHint}
        value={value.tolerance}
        maxLength={40}
        onChange={(ev) => onChange({ ...value, tolerance: ev.target.value })}
        error={errors.tolerance}
      />
    </div>
  ),
  Answer: ({ value, onChange, disabled }) => (
    <Field
      label={n.answer}
      hint={disabled ? undefined : n.answerHint}
      value={value?.value ?? ''}
      maxLength={40}
      autoComplete="off"
      disabled={disabled}
      onChange={(ev) => onChange({ value: ev.target.value })}
      className="max-w-xs text-xl font-semibold"
    />
  ),
  ready: (_, value) => value.value.trim() !== '',
  Solution: ({ solution }) => <p className="font-semibold">{solution.value}</p>,
});

export const shortText = define<
  { accepted: string[]; case_sensitive: boolean; accent_sensitive: boolean },
  { max_length: number },
  { text: string },
  { texts: string[] }
>({
  name: 'Respuesta corta',
  detail: 'Una palabra o frase breve',
  icon: TextCursor,
  empty: { accepted: [''], case_sensitive: false, accent_sensitive: false },
  sample: {
    stem: '¿Cómo se llama el proceso con el que las plantas fabrican su alimento usando la luz?',
    hint: 'Empieza con «foto», que significa luz.',
    explanation: 'La fotosíntesis usa luz, agua y dióxido de carbono para producir glucosa.',
    content: {
      accepted: ['fotosíntesis', 'la fotosíntesis'],
      case_sensitive: false,
      accent_sensitive: false,
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <Rows
        label={s.accepted}
        hint={s.acceptedHint}
        error={errors.accepted}
        count={value.accepted.length}
        min={1}
        max={10}
        add={s.add}
        onAdd={() => onChange({ ...value, accepted: [...value.accepted, ''] })}
        onRemove={(i) => onChange({ ...value, accepted: removeAt(value.accepted, i) })}
      >
        {(i) => (
          <Field
            label={s.option(i + 1)}
            value={value.accepted[i] ?? ''}
            maxLength={100}
            onChange={(ev) =>
              onChange({ ...value, accepted: replaceAt(value.accepted, i, ev.target.value) })
            }
            error={errors[`accepted.${String(i)}`]}
          />
        )}
      </Rows>
      <Check
        checked={value.accent_sensitive}
        onChange={(ev) => onChange({ ...value, accent_sensitive: ev.target.checked })}
      >
        {s.accents}
      </Check>
      <Check
        checked={value.case_sensitive}
        onChange={(ev) => onChange({ ...value, case_sensitive: ev.target.checked })}
      >
        {s.capitals}
      </Check>
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <Field
      label={s.answer}
      value={value?.text ?? ''}
      maxLength={prompt.max_length}
      autoComplete="off"
      disabled={disabled}
      onChange={(ev) => onChange({ text: ev.target.value })}
    />
  ),
  ready: (_, value) => value.text.trim() !== '',
  Solution: ({ solution }) => (
    <p className="font-semibold break-words">{solution.texts.join(' · ')}</p>
  ),
});

interface Criterion {
  text: string;
  points: number | '';
}
const blank: Criterion = { text: '', points: 1 };

const wordsIn = (text: string) =>
  text.match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
const numberOrEmpty = (text: string) => (text === '' ? '' : Number(text));

export const essay = define<
  {
    min_words: number | '' | null;
    max_words: number | '' | null;
    criteria: Criterion[];
    model_answer: string;
  },
  {
    min_words: number | null;
    max_words: number | null;
    criteria: { id: string; text: string; points: number }[];
  },
  { text: string },
  { text: string }
>({
  name: 'Respuesta abierta',
  detail: 'Un texto que calificas tú',
  icon: PenLine,
  empty: { min_words: null, max_words: null, criteria: [blank], model_answer: '' },
  sample: {
    stem: '¿Por qué es importante cuidar el agua? Escribe tu opinión y da un ejemplo de tu casa o tu barrio.',
    hint: '',
    explanation: 'El agua dulce disponible es muy poca y todos los seres vivos dependen de ella.',
    content: {
      min_words: 20,
      max_words: 150,
      criteria: [
        { text: 'Da una opinión clara', points: 2 },
        { text: 'Incluye un ejemplo propio', points: 2 },
        { text: 'Cuida la ortografía', points: 1 },
      ],
      model_answer:
        'Cuidar el agua es importante porque hay poca agua dulce. En mi casa cerramos el caño al lavarnos los dientes.',
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <Rows
        label={e.criteria}
        hint={e.criteriaHint}
        error={errors.criteria}
        count={value.criteria.length}
        min={1}
        max={8}
        add={e.addCriterion}
        onAdd={() => onChange({ ...value, criteria: [...value.criteria, blank] })}
        onRemove={(i) => onChange({ ...value, criteria: removeAt(value.criteria, i) })}
      >
        {(i) => {
          const row = value.criteria[i] ?? blank;
          const set = (change: Partial<Criterion>) =>
            onChange({ ...value, criteria: replaceAt(value.criteria, i, { ...row, ...change }) });
          return (
            <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
              <Field
                label={e.criterion(i + 1)}
                value={row.text}
                maxLength={300}
                onChange={(ev) => set({ text: ev.target.value })}
                error={errors[`criteria.${String(i)}.text`]}
              />
              <Field
                label={e.points}
                type="number"
                min={1}
                max={20}
                value={row.points}
                onChange={(ev) => set({ points: numberOrEmpty(ev.target.value) })}
                error={errors[`criteria.${String(i)}.points`]}
              />
            </div>
          );
        }}
      </Rows>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={e.min}
          type="number"
          min={1}
          value={value.min_words ?? ''}
          onChange={(ev) => onChange({ ...value, min_words: numberOrEmpty(ev.target.value) })}
          error={errors.min_words}
        />
        <Field
          label={e.max}
          type="number"
          min={1}
          value={value.max_words ?? ''}
          onChange={(ev) => onChange({ ...value, max_words: numberOrEmpty(ev.target.value) })}
          error={errors.max_words}
        />
      </div>
      <TextArea
        label={e.model}
        hint={e.modelHint}
        rows={4}
        maxLength={5000}
        value={value.model_answer}
        onChange={(ev) => onChange({ ...value, model_answer: ev.target.value })}
        error={errors.model_answer}
      />
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-4">
      <div>
        <p className="font-semibold">{e.graded}</p>
        <ul className="list-disc pl-6">
          {prompt.criteria.map((c) => (
            <li key={c.id}>
              {c.text} <span className="text-muted">({e.pointCount(c.points)})</span>
            </li>
          ))}
        </ul>
      </div>
      <TextArea
        label={e.answer}
        hint={e.count(wordsIn(value?.text ?? ''), prompt.min_words, prompt.max_words)}
        rows={8}
        maxLength={20000}
        disabled={disabled}
        value={value?.text ?? ''}
        onChange={(ev) => onChange({ text: ev.target.value })}
      />
    </div>
  ),
  ready: (_, value) => value.text.trim() !== '',
  Solution: ({ solution }) => (solution.text ? <RichText text={solution.text} /> : null),
});

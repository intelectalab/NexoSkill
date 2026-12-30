import { ListTree, Ruler } from 'lucide-react';

import { RichText } from '../../ui/RichText';
import { TextArea } from '../../ui/TextArea';
import { texts } from '../texts';
import {
  type Amount,
  AmountForm,
  AmountInput,
  type AmountPrompt,
  type Given,
  isGiven,
  noAmount,
} from './amount';
import { define, removeAt, replaceAt, under } from './define';
import { MistakesMore, PartNote, type WithMistakes } from './mistakes';
import { moved, Rows } from './rows';
import { fixed, VariablesForm, type Varied } from './variables';

const t = texts.stages;

export const quantity = define<
  Varied & Amount & WithMistakes,
  AmountPrompt,
  Given,
  { text: string }
>({
  name: 'Número con unidad',
  detail: 'Un resultado con su medida: 20 m/s, 5 kg',
  icon: Ruler,
  empty: { ...fixed, ...noAmount },
  stemHint: t.stemHint,
  sample: {
    stem: 'Un auto recorre {d} km en {h} horas a velocidad constante. ¿Cuál es su velocidad?',
    hint: 'Velocidad es distancia entre tiempo.',
    explanation:
      '`{d}/{h} = {d/h}` km/h. También vale en otra unidad: es lo mismo que {d/h/3.6} m/s.',
    content: {
      variables: [
        { name: 'd', from: 60, to: 240, step: 30 },
        { name: 'h', from: 2, to: 5, step: 1 },
      ],
      rules: '',
      formula: 'd/h',
      unit: 'km/h',
      others: [],
      tolerance: 1,
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <AmountForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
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
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <AmountInput
      label={t.answer}
      prompt={prompt}
      value={value ?? undefined}
      onChange={onChange}
      disabled={disabled}
    />
  ),
  // Si falta la unidad, el servidor lo avisa sin gastar el intento
  ready: (_, value) => isGiven(value),
  Solution: ({ solution }) => <p className="text-xl font-semibold">{solution.text}</p>,
});

type Stage = Amount & WithMistakes & { text: string };
const noStage: Stage = { text: '', ...noAmount };

export const multiStage = define<
  Varied & { stages: Stage[] },
  { stages: (AmountPrompt & { id: string; text: string })[] },
  { stages: Record<string, Given> },
  { stages: string[] }
>({
  name: 'Problema por etapas',
  detail: 'Varios resultados, donde uno depende del anterior',
  icon: ListTree,
  empty: { ...fixed, stages: [noStage, noStage] },
  stemHint: t.stemHint,
  sample: {
    stem: 'Un terreno rectangular mide {a} m de largo y {b} m de ancho. Se cercará con 3 vueltas de alambre, que cuesta 2 soles el metro.',
    hint: 'El perímetro es la suma de los cuatro lados.',
    explanation:
      'Perímetro: `2*({a} + {b}) = {2*(a+b)}` m. Con 3 vueltas: {6*(a+b)} m. Costo: {12*(a+b)} soles.',
    content: {
      variables: [
        { name: 'a', from: 20, to: 60, step: 5 },
        { name: 'b', from: 10, to: 40, step: 5 },
      ],
      rules: 'a > b',
      stages: [
        { ...noAmount, text: '¿Cuánto mide el perímetro?', formula: '2*(a+b)', unit: 'm' },
        { ...noAmount, text: '¿Cuánto alambre se necesita?', formula: '3*r1', unit: 'm' },
        { ...noAmount, text: '¿Cuántos soles cuesta?', formula: '2*r2' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <Rows
        label={t.label}
        hint={t.hint}
        error={errors.stages}
        count={value.stages.length}
        min={2}
        max={8}
        add={t.add}
        onAdd={() => onChange({ ...value, stages: [...value.stages, noStage] })}
        onRemove={(i) => onChange({ ...value, stages: removeAt(value.stages, i) })}
        onMove={(from, to) => onChange({ ...value, stages: moved(value.stages, from, to) })}
      >
        {(i) => {
          const row = value.stages[i] ?? noStage;
          const put = (change: Partial<Stage>) =>
            onChange({ ...value, stages: replaceAt(value.stages, i, { ...row, ...change }) });
          const mine = under(errors, `stages.${String(i)}.`);
          return (
            <>
              <TextArea
                label={t.stage(i + 1)}
                rows={2}
                maxLength={500}
                value={row.text}
                onChange={(e) => put({ text: e.target.value })}
                error={mine.text}
              />
              <AmountForm
                value={row}
                onChange={put}
                errors={mine}
                hint={i === 0 ? t.first : t.previous(i)}
              />
              <MistakesMore value={row.wrong} onChange={put} errors={mine} />
            </>
          );
        }}
      </Rows>
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled, notes }) => (
    <ol className="grid gap-5">
      {prompt.stages.map((stage, i) => (
        <li key={stage.id} className="border-line grid gap-2 border-l-4 pl-4">
          <div>
            <p className="text-muted font-semibold">{t.number(i + 1)}</p>
            <RichText text={stage.text} />
          </div>
          <AmountInput
            label={t.result(i + 1)}
            prompt={stage}
            value={value?.stages[stage.id]}
            disabled={disabled}
            onChange={(next) => onChange({ stages: { ...value?.stages, [stage.id]: next } })}
          />
          <PartNote text={notes?.[stage.id]} />
        </li>
      ))}
    </ol>
  ),
  ready: (_, value) => Object.values(value.stages).some(isGiven),
  Solution: ({ solution }) => (
    <ol className="grid gap-1">
      {solution.stages.map((text, i) => (
        <li key={i}>
          {t.number(i + 1)}: <strong>{text}</strong>
        </li>
      ))}
    </ol>
  ),
});

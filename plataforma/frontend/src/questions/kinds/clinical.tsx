import { Stethoscope } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { RichText } from '../../ui/RichText';
import { TextArea } from '../../ui/TextArea';
import { ImageField } from '../ImageField';
import { type Image, sampleImage } from '../images';
import { Picture } from '../Picture';
import { texts } from '../texts';
import { type Chip, defineGame, removeAt, replaceAt, textOf } from './define';
import { option, type OptionList, OptionsAnswer, OptionsForm } from './options';
import { Rows } from './rows';

const t = texts.clinical;

interface Exam {
  name: string;
  result: string;
  useful: boolean;
}
const noExam: Exam = { name: '', result: '', useful: false };

export const clinicalCase = defineGame<
  { image: Image | null; text: string; exams: Exam[] } & OptionList,
  { image: Image | null; text: string; options: Chip[] },
  { selected: string; exams: string[] },
  { decided: string | null; exams: { id: string; name: string; result: string | null }[] }
>({
  name: 'Caso clínico',
  detail: 'Conocer a la persona, pedir exámenes y decidir',
  icon: Stethoscope,
  empty: {
    image: null,
    text: '',
    exams: [{ ...noExam, useful: true }, noExam, noExam],
    options: [option('', true), option(''), option('')],
  },
  stemHint: 'Por ejemplo: «¿Qué tiene Rosa? Pide solo los exámenes que hagan falta».',
  sample: {
    stem: '¿Qué explica mejor el cansancio de Rosa? Pide solo los exámenes que hagan falta.',
    hint: '',
    explanation:
      'La hemoglobina y la ferritina bajas muestran anemia por falta de hierro. La radiografía no aportaba nada.',
    content: {
      image: sampleImage('10'),
      text: 'Rosa tiene 20 años. Hace dos meses se cansa al subir escaleras y la notan pálida. No tuvo fiebre ni golpes.',
      exams: [
        {
          name: 'Hemograma',
          result: 'Hemoglobina: 9 g/dL (lo normal es 12 o más)',
          useful: true,
        },
        {
          name: 'Ferritina en sangre',
          result: 'Baja: quedan pocas reservas de hierro',
          useful: true,
        },
        { name: 'Radiografía de rodilla', result: 'Normal', useful: false },
        { name: 'Prueba de audición', result: 'Normal', useful: false },
      ],
      options: [
        option('Anemia por falta de hierro', true),
        option('Una fractura', false, 'No hubo golpes ni dolor en un hueso.'),
        option('Una infección', false, 'No tuvo fiebre, y el hemograma apunta a otra cosa.'),
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-6">
      <TextArea
        label={t.person}
        hint={t.personHint}
        rows={4}
        maxLength={3000}
        value={value.text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        error={errors.text}
      />
      <ImageField
        value={value.image}
        optional
        onChange={(image) => onChange({ ...value, image })}
        error={errors.image}
      />
      <Rows
        label={t.label}
        hint={t.hint}
        error={errors.exams}
        count={value.exams.length}
        min={2}
        max={12}
        add={t.add}
        onAdd={() => onChange({ ...value, exams: [...value.exams, noExam] })}
        onRemove={(i) => onChange({ ...value, exams: removeAt(value.exams, i) })}
      >
        {(i) => {
          const row = value.exams[i] ?? noExam;
          const set = (change: Partial<Exam>) =>
            onChange({ ...value, exams: replaceAt(value.exams, i, { ...row, ...change }) });
          return (
            <>
              <Field
                label={t.exam(i + 1)}
                value={row.name}
                maxLength={120}
                onChange={(e) => set({ name: e.target.value })}
                error={errors[`exams.${String(i)}.name`]}
              />
              <Field
                label={t.result(i + 1)}
                value={row.result}
                maxLength={500}
                onChange={(e) => set({ result: e.target.value })}
                error={errors[`exams.${String(i)}.result`]}
              />
              <Check checked={row.useful} onChange={(e) => set({ useful: e.target.checked })}>
                {t.useful}
              </Check>
            </>
          );
        }}
      </Rows>
      <h3 className="-mb-3 text-xl font-bold">{t.decision}</h3>
      <OptionsForm
        value={value}
        onChange={({ options }) => onChange({ ...value, options })}
        errors={errors}
        many={false}
        max={6}
      />
    </div>
  ),
  Play: function Play({ prompt, board, onMove, closed }) {
    const [chosen, setChosen] = useState(board.decided ?? '');
    return (
      <div className="grid gap-6">
        <div className={`grid gap-4 ${prompt.image ? 'sm:grid-cols-2 sm:items-center' : ''}`}>
          {prompt.image && <Picture image={prompt.image} />}
          <RichText text={prompt.text} />
        </div>
        <section className="grid gap-3">
          <h3 className="text-xl font-bold">{t.label}</h3>
          {!closed && <p className="text-muted">{t.askHelp}</p>}
          <ul className="grid gap-2">
            {board.exams.map(({ id, name, result }) => (
              <li key={id} className="border-line rounded-xl border-2" role="status">
                {result === null ? (
                  <button
                    type="button"
                    disabled={closed}
                    onClick={() => onMove({ exam: id })}
                    className="enabled:hover:bg-soft disabled:text-muted flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 rounded-xl px-4 py-2 text-left"
                  >
                    <span className="font-semibold">{name}</span>
                    {!closed && <span className="text-brand-ink font-semibold">{t.ask}</span>}
                  </button>
                ) : (
                  <p className="bg-soft rounded-xl px-4 py-3">
                    <strong>{name}</strong>
                    <br />
                    {result}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className="grid gap-3">
          <h3 className="text-xl font-bold">{t.decision}</h3>
          <OptionsAnswer
            prompt={prompt}
            many={false}
            chosen={[chosen]}
            onPick={setChosen}
            disabled={closed}
          />
          {!closed && (
            <Button
              className="justify-self-start"
              disabled={chosen === ''}
              onClick={() => onMove({ decide: chosen })}
            >
              {t.decide}
            </Button>
          )}
        </section>
      </div>
    );
  },
  Solution: ({ prompt, solution }) => (
    <>
      <p>{textOf(prompt.options, solution.selected)}</p>
      <p>
        {t.needed} {solution.exams.join(', ')}
      </p>
    </>
  ),
});

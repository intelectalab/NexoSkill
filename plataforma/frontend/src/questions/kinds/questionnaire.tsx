import { BookOpenText, Headphones, MessagesSquare } from 'lucide-react';
import { Fragment } from 'react';

import { Field } from '../../ui/Field';
import { RichText } from '../../ui/RichText';
import { TextArea } from '../../ui/TextArea';
import { type AudioFile, AudioField, QuestionSound, Transcript } from '../audio';
import { SAMPLE_FILE } from '../stage';
import { texts } from '../texts';
import { type Chip, define, removeAt, replaceAt, textOf } from './define';
import { type Option, option, type OptionList, OptionsAnswer, OptionsForm } from './options';
import { Rows } from './rows';

const t = texts.questionnaire;
const a = texts.audio;
const sampleAudio: AudioFile = { id: SAMPLE_FILE, name: '' };

interface Item {
  text: string;
  feedback: string;
  options: Option[];
}
interface ShownItem {
  id: string;
  text: string;
  options: Chip[];
}
interface Answers {
  answers: Record<string, string>;
}
const blank: Item = { text: '', feedback: '', options: [option('', true), option(''), option('')] };

function QuestionsForm({
  value,
  onChange,
  errors,
}: {
  value: Item[];
  onChange: (next: Item[]) => void;
  errors: Record<string, string>;
}) {
  return (
    <Rows
      label={t.label}
      error={errors.questions}
      count={value.length}
      min={1}
      max={8}
      add={t.add}
      onAdd={() => onChange([...value, blank])}
      onRemove={(i) => onChange(removeAt(value, i))}
    >
      {(i) => {
        const row = value[i] ?? blank;
        const prefix = `questions.${String(i)}.`;
        const set = (change: Partial<Item>) => onChange(replaceAt(value, i, { ...row, ...change }));
        return (
          <>
            <Field
              label={t.question(i + 1)}
              value={row.text}
              maxLength={500}
              onChange={(e) => set({ text: e.target.value })}
              error={errors[`${prefix}text`]}
            />
            <OptionsForm
              value={{ options: row.options }}
              onChange={set}
              errors={Object.fromEntries(
                Object.entries(errors)
                  .filter(([name]) => name.startsWith(prefix))
                  .map(([name, message]) => [name.slice(prefix.length), message]),
              )}
              many={false}
              max={5}
              explain={false}
            />
            <Field
              label={t.feedback}
              value={row.feedback}
              maxLength={500}
              onChange={(e) => set({ feedback: e.target.value })}
              error={errors[`${prefix}feedback`]}
            />
          </>
        );
      }}
    </Rows>
  );
}

function QuestionsAnswer({
  prompt,
  value,
  onChange,
  disabled,
}: {
  prompt: { questions: ShownItem[] };
  value: Answers | null;
  onChange: (next: Answers) => void;
  disabled: boolean;
}) {
  const answers = value?.answers ?? {};
  return (
    <ol className="grid gap-6">
      {prompt.questions.map((q, i) => (
        <li key={q.id}>
          <OptionsAnswer
            prompt={q}
            chosen={[answers[q.id] ?? '']}
            onPick={(id) => onChange({ answers: { ...answers, [q.id]: id } })}
            many={false}
            disabled={disabled}
            legend={
              <span className="text-ink font-semibold">
                {prompt.questions.length > 1 && `${String(i + 1)}. `}
                {q.text}
              </span>
            }
          />
        </li>
      ))}
    </ol>
  );
}

function QuestionsSolution({
  prompt,
  solution,
}: {
  prompt: { questions: ShownItem[] };
  solution: Answers;
}) {
  return (
    <dl className="grid gap-1">
      {prompt.questions.map((q) => (
        <Fragment key={q.id}>
          <dt>{q.text}</dt>
          <dd className="font-semibold">{textOf(q.options, solution.answers[q.id])}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

const allAnswered = (prompt: { questions: ShownItem[] }, value: Answers) =>
  prompt.questions.every((q) => q.id in value.answers);

export const reading = define<
  { passage: string; questions: Item[] },
  { passage: string; questions: ShownItem[] },
  Answers,
  Answers
>({
  name: 'Lectura con preguntas',
  detail: 'Un texto y sus preguntas',
  icon: BookOpenText,
  empty: { passage: '', questions: [blank] },
  stemHint: 'Por ejemplo: «Lee el texto y responde». El texto va más abajo.',
  sample: {
    stem: 'Lee el texto y responde.',
    hint: 'Las respuestas están en el primer párrafo.',
    explanation: 'El cóndor planea: aprovecha el aire que sube para volar casi sin mover las alas.',
    content: {
      passage:
        'El **cóndor andino** es una de las aves voladoras más grandes del mundo. Con las alas abiertas puede medir más de tres metros. Casi no las mueve: aprovecha el aire caliente que sube para planear durante horas.\n\nSe alimenta de animales muertos, y así ayuda a mantener limpio el campo.',
      questions: [
        {
          text: '¿Cómo logra volar durante horas?',
          feedback: 'Busca la parte que habla del aire caliente.',
          options: [
            option('Moviendo muy rápido las alas'),
            option('Aprovechando el aire que sube', true),
            option('Descansando en los árboles'),
          ],
        },
        {
          text: '¿Por qué es útil para el campo?',
          feedback: 'Vuelve a leer la última línea.',
          options: [
            option('Porque come restos de animales', true),
            option('Porque asusta a los insectos'),
            option('Porque reparte semillas'),
          ],
        },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <TextArea
        label={t.passage}
        hint={t.passageHint}
        rows={8}
        maxLength={12000}
        value={value.passage}
        onChange={(e) => onChange({ ...value, passage: e.target.value })}
        error={errors.passage}
      />
      <QuestionsForm
        value={value.questions}
        onChange={(questions) => onChange({ ...value, questions })}
        errors={errors}
      />
    </>
  ),
  Answer: ({ prompt, ...props }) => (
    <div className="grid gap-6">
      <div className="bg-soft rounded-2xl p-4 leading-relaxed sm:p-6">
        <RichText text={prompt.passage} />
      </div>
      <QuestionsAnswer prompt={prompt} {...props} />
    </div>
  ),
  ready: allAnswered,
  Solution: QuestionsSolution,
});

function TranscriptField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (next: string) => void;
  error?: string | undefined;
}) {
  return (
    <TextArea
      label={a.transcript}
      hint={a.transcriptHint}
      rows={4}
      maxLength={6000}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      error={error}
    />
  );
}

export const audioDialog = define<
  { audio: AudioFile | null; questions: Item[]; transcript: string },
  { audio: string | null; questions: ShownItem[] },
  Answers,
  Answers & { transcript: string }
>({
  name: 'Conversación',
  detail: 'Escuchar un diálogo y responder',
  icon: MessagesSquare,
  empty: { audio: null, questions: [blank], transcript: '' },
  stemHint: 'Por ejemplo: «Escucha la conversación y responde».',
  sample: {
    stem: 'Escucha la conversación y responde.',
    hint: 'Pon atención a la hora y al lugar.',
    explanation: 'Quedaron en la biblioteca a las cuatro, para terminar el trabajo de Historia.',
    content: {
      audio: sampleAudio,
      transcript:
        'Hola, Lucía. ¿Terminamos hoy el trabajo de Historia? Sí, claro. ¿Nos vemos en la biblioteca? Perfecto. A las cuatro. Allí estaré.',
      questions: [
        {
          text: '¿Dónde se van a encontrar?',
          feedback: '',
          options: [
            option('En el patio'),
            option('En la biblioteca', true),
            option('En casa de Lucía'),
          ],
        },
        {
          text: '¿A qué hora?',
          feedback: '',
          options: [option('A las tres'), option('A las cuatro', true), option('A las seis')],
        },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <AudioField
        value={value.audio}
        onChange={(audio) => onChange({ ...value, audio })}
        error={errors.audio ?? errors['audio.id']}
      />
      <QuestionsForm
        value={value.questions}
        onChange={(questions) => onChange({ ...value, questions })}
        errors={errors}
      />
      <TranscriptField
        value={value.transcript}
        onChange={(transcript) => onChange({ ...value, transcript })}
        error={errors.transcript}
      />
    </>
  ),
  Answer: ({ prompt, ...props }) => (
    <div className="grid gap-6">
      <QuestionSound source={prompt.audio} />
      <QuestionsAnswer prompt={prompt} {...props} />
    </div>
  ),
  ready: allAnswered,
  Solution: QuestionsSolution,
  Extra: Transcript,
});

export const audioSingle = define<
  OptionList & { audio: AudioFile | null; transcript: string },
  { audio: string | null; options: Chip[] },
  { selected: string },
  { selected: string; transcript: string }
>({
  name: 'Escuchar y elegir',
  detail: 'Un audio y una sola respuesta correcta',
  icon: Headphones,
  empty: { audio: null, options: blank.options, transcript: '' },
  sample: {
    stem: 'Escucha y elige: ¿qué va a comprar?',
    hint: 'Nombra dos cosas, pero una ya la tiene en casa.',
    explanation: 'Tiene leche en casa. Le falta el pan.',
    content: {
      audio: sampleAudio,
      transcript: 'Voy a la tienda. Leche ya tenemos, pero nos falta pan.',
      options: [
        option('Leche', false, 'Dice que leche ya tienen.'),
        option('Pan', true),
        option('Huevos', false, 'Los huevos no se mencionan.'),
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <AudioField
        value={value.audio}
        onChange={(audio) => onChange({ ...value, audio })}
        error={errors.audio ?? errors['audio.id']}
      />
      <OptionsForm
        value={value}
        onChange={({ options }) => onChange({ ...value, options })}
        errors={errors}
        many={false}
        max={6}
      />
      <TranscriptField
        value={value.transcript}
        onChange={(transcript) => onChange({ ...value, transcript })}
        error={errors.transcript}
      />
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled, discarded }) => (
    <div className="grid gap-6">
      <QuestionSound source={prompt.audio} />
      <OptionsAnswer
        prompt={prompt}
        chosen={value ? [value.selected] : []}
        onPick={(selected) => onChange({ selected })}
        many={false}
        disabled={disabled}
        discarded={discarded}
      />
    </div>
  ),
  ready: (_, value) => value.selected !== '',
  Solution: ({ prompt, solution }) => (
    <p className="font-semibold">{textOf(prompt.options, solution.selected)}</p>
  ),
  Extra: Transcript,
});

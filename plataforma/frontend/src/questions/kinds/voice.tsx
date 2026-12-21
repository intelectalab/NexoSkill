import { Ear, Mic } from 'lucide-react';

import { RichText } from '../../ui/RichText';
import { Select } from '../../ui/Select';
import { TextArea } from '../../ui/TextArea';
import { type AudioFile, AudioField, Listen, QuestionSound, Recorder } from '../audio';
import { SAMPLE_FILE, type Stage } from '../stage';
import { texts } from '../texts';
import {
  blankCriterion,
  CriteriaForm,
  CriteriaList,
  type Criterion,
  type ShownCriterion,
} from './criteria';
import { define } from './define';

const d = texts.dictation;
const s = texts.speak;

export const dictation = define<
  { audio: AudioFile | null; text: string },
  { audio: string | null },
  { text: string },
  { text: string }
>({
  name: 'Dictado',
  detail: 'Escribir lo que se oye',
  icon: Ear,
  empty: { audio: null, text: '' },
  stemHint: 'Por ejemplo: «Escucha y escribe lo que oyes».',
  sample: {
    stem: 'Escucha y escribe lo que oyes.',
    hint: 'Hay una palabra con tilde en la última sílaba.',
    explanation: '«Mamá» y «jardín» llevan tilde porque son agudas y terminan en vocal o en n.',
    content: {
      audio: { id: SAMPLE_FILE, name: '' },
      text: 'Mi mamá riega el jardín todas las mañanas.',
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <AudioField
        value={value.audio}
        onChange={(audio) => onChange({ ...value, audio })}
        error={errors.audio ?? errors['audio.id']}
      />
      <TextArea
        label={d.text}
        hint={d.textHint}
        rows={4}
        maxLength={2000}
        value={value.text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        error={errors.text}
      />
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-4">
      <QuestionSound source={prompt.audio} />
      <TextArea
        label={d.answer}
        rows={4}
        maxLength={4000}
        // El corrector del teclado escribiría las tildes por el alumno
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        disabled={disabled}
        value={value?.text ?? ''}
        onChange={(e) => onChange({ text: e.target.value })}
      />
    </div>
  ),
  ready: (_, value) => value.text.trim() !== '',
  Solution: ({ solution }) => <p className="font-semibold">{solution.text}</p>,
});

/** Mientras no se envía es el audio mismo; después, el archivo guardado y su enlace. */
interface Voice {
  recording: Blob | string;
  url?: string;
}
// Si la red falla al enviar, la grabación ya subida no se sube otra vez
const uploaded = new WeakMap<Blob, string>();
const prepare = async ({ recording }: Voice, stage: Stage) => {
  if (typeof recording === 'string') return { recording };
  const id = uploaded.get(recording) ?? (await stage.record(recording));
  uploaded.set(recording, id);
  return { recording: id };
};

export const speak = define<
  { text: string; max_seconds: number; criteria: Criterion[] },
  { text: string; max_seconds: number; criteria: ShownCriterion[] },
  Voice,
  object
>({
  name: 'Hablar',
  detail: 'El alumno se graba y lo calificas tú',
  icon: Mic,
  byTeacher: true,
  empty: { text: '', max_seconds: 60, criteria: [blankCriterion] },
  sample: {
    stem: 'Preséntate: di tu nombre, dónde vives y qué te gusta hacer.',
    hint: '',
    explanation: 'Una buena presentación es corta, clara y termina con algo personal.',
    content: {
      text: '',
      max_seconds: 60,
      criteria: [
        { text: 'Se entiende lo que dice', points: 2 },
        { text: 'Dice las tres cosas', points: 2 },
        { text: 'Habla sin leer', points: 1 },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <TextArea
        label={s.text}
        rows={4}
        maxLength={2000}
        value={value.text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        error={errors.text}
      />
      <Select
        label={s.seconds}
        options={Object.fromEntries([30, 60, 120, 180, 300].map((n) => [String(n), s.duration(n)]))}
        value={String(value.max_seconds)}
        onChange={(e) => onChange({ ...value, max_seconds: Number(e.target.value) })}
        error={errors.max_seconds}
      />
      <CriteriaForm
        value={value.criteria}
        onChange={(criteria) => onChange({ ...value, criteria })}
        errors={errors}
      />
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const source = value?.url ?? (value?.recording instanceof Blob ? value.recording : null);
    return (
      <div className="grid gap-5">
        {prompt.text && (
          <div className="bg-soft rounded-2xl p-4 text-lg leading-relaxed sm:p-6">
            <RichText text={prompt.text} />
          </div>
        )}
        <CriteriaList criteria={prompt.criteria} />
        {source !== null && (
          <div className="grid gap-2">
            <p className="font-semibold">{texts.audio.yours}</p>
            <Listen source={source} label={texts.audio.yours} />
          </div>
        )}
        {!disabled && (
          <Recorder
            maxSeconds={prompt.max_seconds}
            again={value !== null}
            // Mientras graba otra, la anterior ya no se puede enviar por error
            onStart={() => onChange({ recording: '' })}
            onRecorded={(recording) => onChange({ recording })}
          />
        )}
      </div>
    );
  },
  ready: (_, value) => value.recording !== '',
  prepare,
});

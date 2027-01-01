import { useRef, useState } from 'react';

import { Weight } from '../grades/Weight';
import { Drop, FileRow, Upload } from '../courses/form/Uploads';
import { fromLocal, toLocal } from '../dates';
import { asApiError } from '../http';
import { GameFields } from '../live/GameFields';
import { toAdd } from '../live/Questions';
import { numberOrEmpty, removeAt, replaceAt } from '../questions/kinds/define';
import { moved, Rows } from '../questions/kinds/rows';
import { QuestionPicker } from '../questions/QuestionPicker';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import type {
  AnySettings,
  ForumMode,
  PauseSettings,
  SharedSettings,
  SharedType,
  WallAccepts,
  Word,
} from './api';
import { readList } from './api';
import { clock, toSeconds, toWebVtt } from './clock';
import type { Control } from './players';
import { SurveyFields, withIds } from './SurveyFields';
import { blankQuestion } from './surveyStarters';
import { texts } from './texts';
import { Timeline } from './Timeline';
import { useSource } from './useSource';
import { VideoFrame } from './VideoFrame';

const t = texts.form;

const empty: SharedSettings = {
  FORUM: { text: '', attach: true, mode: 'ONE', first: false, complete: 'POST' },
  WALL: { text: '', review: true, social: true, columns: [] },
  GLOSSARY: { text: '', learners_add: true, review: true, words: [] },
  CHOICE: {
    text: '',
    results: 'AFTER',
    change: true,
    options: [
      { label: '', capacity: null },
      { label: '', capacity: null },
    ],
  },
  SURVEY: { text: '', anonymous: true, change: false, results: 'NEVER', questions: [] },
  VIDEO: {
    text: '',
    url: '',
    no_skip: false,
    min: null,
    captions: null,
    duration: null,
    pauses: [],
  },
  LIVE: { text: '', url: '', starts_at: null, minutes: 60, recording_url: null, cancelled: false },
  GAME: { text: '' },
};

/** Lo guardado, o en blanco. Los momentos de un video se escriben «1:30». */
export function startShared(type: SharedType, saved: AnySettings | null | undefined): AnySettings {
  const settings = saved ?? empty[type];
  if (type === 'SURVEY') {
    const survey = withIds(settings as SharedSettings['SURVEY']);
    return survey.questions.length > 0 ? survey : { ...survey, questions: [blankQuestion('ONE')] };
  }
  if (type !== 'VIDEO') return settings;
  const video = settings as SharedSettings['VIDEO'];
  return {
    ...video,
    pauses: video.pauses.map((p) => ({
      ...p,
      at: clock(Number(p.at)),
      rewind: p.rewind === null ? '' : clock(Number(p.rewind)),
    })),
  };
}

export function toSend(type: SharedType, settings: AnySettings): AnySettings {
  if (type === 'FORUM') {
    const forum = settings as SharedSettings['FORUM'];
    return { ...forum, weight: forum.weight === '' ? null : (forum.weight ?? null) };
  }
  if (type === 'GAME') {
    const {
      text,
      mode = 'CLASS',
      seconds,
      questions = [],
      add,
    } = settings as SharedSettings['GAME'];
    if (mode === 'CLASS') return { text, mode };
    const sent = { text, mode, seconds: seconds ?? 20, questions: questions.map((q) => q.id) };
    return { ...sent, ...(add && { add: toAdd(add) }) } as unknown as AnySettings;
  }
  if (type === 'CHOICE') {
    const choice = settings as SharedSettings['CHOICE'];
    return {
      ...choice,
      options: choice.options.map((o) => ({
        ...o,
        capacity: o.capacity === '' ? null : o.capacity,
      })),
    };
  }
  if (type === 'VIDEO') {
    const video = settings as SharedSettings['VIDEO'];
    // Lo que no se entiende viaja como se escribió: el servidor dice en qué campo está
    const second = (v: PauseSettings['at']) => (v === '' ? null : (toSeconds(v) ?? v));
    return {
      ...video,
      // Quedó guardado aparte: basta con su id
      file: null,
      pauses: video.pauses.map((p) => ({
        ...p,
        at: second(p.at),
        rewind: second(p.rewind),
      })),
    };
  }
  return settings;
}

interface Props<T extends SharedType> {
  value: SharedSettings[T];
  onChange: (next: SharedSettings[T]) => void;
  errors: Record<string, string>;
}

export function SharedFields({
  type,
  courseId,
  kinder,
  value,
  onChange,
  errors,
}: {
  type: SharedType;
  courseId: string;
  kinder: boolean;
  value: AnySettings;
  onChange: (next: AnySettings) => void;
  errors: Record<string, string>;
}) {
  const props = { value, onChange, errors } as unknown;
  switch (type) {
    case 'FORUM':
      return <ForumFields {...(props as Props<'FORUM'>)} />;
    case 'WALL':
      return <WallFields {...(props as Props<'WALL'>)} kinder={kinder} />;
    case 'GLOSSARY':
      return <GlossaryFields {...(props as Props<'GLOSSARY'>)} courseId={courseId} />;
    case 'CHOICE':
      return <ChoiceFields {...(props as Props<'CHOICE'>)} />;
    case 'SURVEY':
      return <SurveyFields {...(props as Props<'SURVEY'>)} courseId={courseId} />;
    case 'VIDEO':
      return <VideoFields {...(props as Props<'VIDEO'>)} courseId={courseId} />;
    case 'LIVE':
      return <LiveFields {...(props as Props<'LIVE'>)} />;
    case 'GAME':
      return <Game {...(props as Props<'GAME'>)} courseId={courseId} />;
  }
}

function Instructions({
  value,
  onChange,
  error,
  label = t.instructions,
  hint,
}: {
  value: string;
  onChange: (text: string) => void;
  error: string | undefined;
  label?: string;
  hint?: string;
}) {
  return (
    <TextEditor
      label={label}
      hint={hint}
      rows={3}
      maxLength={5000}
      value={value}
      onChange={(text) => onChange(text)}
      error={error}
    />
  );
}

function ForumFields({ value, onChange, errors }: Props<'FORUM'>) {
  const say = useSay();
  const graded = value.policy === 'TEACHER';
  return (
    <>
      <Instructions
        label={t.prompt}
        hint={t.promptHint}
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <Select
        label={t.mode}
        options={t.modes}
        value={value.mode ?? 'OPEN'}
        onChange={(e) => onChange({ ...value, mode: e.target.value as ForumMode })}
      />
      <Check
        checked={value.first ?? false}
        onChange={(e) => onChange({ ...value, first: e.target.checked })}
      >
        {t.first}
      </Check>
      <Check
        checked={value.attach}
        onChange={(e) => onChange({ ...value, attach: e.target.checked })}
      >
        {say(t.attach)}
      </Check>
      <Check
        checked={graded}
        onChange={(e) =>
          onChange({
            ...value,
            policy: e.target.checked ? 'TEACHER' : 'NONE',
            // Sin nota no pesa: al volver a contarla, el peso de siempre
            weight: e.target.checked && !Number(value.weight) ? 10 : (value.weight ?? 0),
          })
        }
      >
        {t.graded}
      </Check>
      {graded && (
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Weight
            value={value.weight ?? 10}
            onChange={(weight) => onChange({ ...value, weight })}
            error={errors['shared.weight']}
          />
          <p className="bg-soft rounded-xl p-4">{say(t.gradedHint)}</p>
        </div>
      )}
    </>
  );
}

function WallFields({ value, onChange, errors, kinder }: Props<'WALL'> & { kinder: boolean }) {
  const say = useSay();
  const columns = value.columns ?? [];
  const setColumns = (next: typeof columns) => onChange({ ...value, columns: next });
  return (
    <>
      <Instructions
        label={t.prompt}
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <Rows
        label={t.columns}
        hint={t.columnsHint}
        error={errors['shared.columns']}
        count={columns.length}
        min={0}
        max={6}
        add={t.addColumn}
        onAdd={() => setColumns([...columns, { label: '' }])}
        onRemove={(i) => setColumns(removeAt(columns, i))}
        onMove={(from, to) => setColumns(moved(columns, from, to))}
      >
        {(i) => (
          <Field
            label={t.column(i + 1)}
            maxLength={60}
            value={columns[i]?.label ?? ''}
            onChange={(e) =>
              setColumns(replaceAt(columns, i, { ...columns[i], label: e.target.value }))
            }
            error={errors[`shared.columns.${String(i)}.label`]}
          />
        )}
      </Rows>
      {!kinder && columns.length > 1 && (
        <Check
          hint={t.moveHint}
          checked={value.move === 'AUTHOR'}
          onChange={(e) => onChange({ ...value, move: e.target.checked ? 'AUTHOR' : 'TEACHER' })}
        >
          {say(t.move)}
        </Check>
      )}
      {!kinder && (
        <Select
          label={t.accepts}
          options={t.acceptsKinds}
          value={value.accepts ?? 'ALL'}
          onChange={(e) => onChange({ ...value, accepts: e.target.value as WallAccepts })}
        />
      )}
      {!kinder && (
        <Check
          checked={value.social ?? true}
          onChange={(e) => onChange({ ...value, social: e.target.checked })}
        >
          {t.social}
        </Check>
      )}
      {kinder ? (
        <p className="text-muted">{t.kinderReview}</p>
      ) : (
        <Check
          checked={value.review}
          onChange={(e) => onChange({ ...value, review: e.target.checked })}
        >
          {t.review}
        </Check>
      )}
    </>
  );
}

function GlossaryFields({
  value,
  onChange,
  errors,
  courseId,
}: Props<'GLOSSARY'> & { courseId: string }) {
  const say = useSay();
  const words = value.words ?? [];
  const categories = value.categories ?? [];
  const setCategories = (next: string[]) => onChange({ ...value, categories: next });
  const setWords = (next: Word[]) => onChange({ ...value, words: next });
  const [read, setRead] = useState<{ busy: boolean; problem: string | null; note: string | null }>({
    busy: false,
    problem: null,
    note: null,
  });
  const bring = async (file: File) => {
    setRead({ busy: true, problem: null, note: null });
    try {
      const list = await readList<Word>('glossary', courseId, file);
      const known = new Set(words.map((w) => w.term.trim().toLowerCase()));
      const fresh = list.filter((w) => !known.has(w.term.toLowerCase()));
      setWords([...words.filter((w) => w.term || w.meaning), ...fresh].slice(0, 300));
      setRead({ busy: false, problem: null, note: t.broughtWords(fresh.length) });
    } catch (e) {
      const error = asApiError(e);
      setRead({ busy: false, problem: error.fields.file ?? error.message, note: null });
    }
  };
  return (
    <>
      <Instructions
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <Rows
        label={t.categories}
        hint={t.categoriesHint}
        error={errors['shared.categories']}
        count={categories.length}
        min={0}
        max={12}
        add={t.addCategory}
        onAdd={() => setCategories([...categories, ''])}
        onRemove={(i) => setCategories(removeAt(categories, i))}
      >
        {(i) => (
          <Field
            label={t.category(i + 1)}
            maxLength={60}
            value={categories[i] ?? ''}
            onChange={(e) => {
              const name = e.target.value;
              onChange({
                ...value,
                categories: replaceAt(categories, i, name),
                // Las palabras que la tenían siguen en ella
                words: words.map((w) =>
                  w.category && w.category === categories[i] ? { ...w, category: name } : w,
                ),
              });
            }}
            error={errors[`shared.categories.${String(i)}`]}
          />
        )}
      </Rows>
      <Rows
        label={t.words}
        hint={t.wordsHint}
        error={errors['shared.words']}
        count={words.length}
        min={0}
        max={300}
        add={t.addWord}
        onAdd={() => setWords([...words, { term: '', meaning: '' }])}
        onRemove={(i) => setWords(removeAt(words, i))}
      >
        {(i) => {
          const word = words[i] ?? { term: '', meaning: '' };
          return (
            <div className="grid items-start gap-3 sm:grid-cols-[14rem_1fr]">
              <Field
                label={t.word(i + 1)}
                maxLength={120}
                value={word.term}
                onChange={(e) => setWords(replaceAt(words, i, { ...word, term: e.target.value }))}
                error={errors[`shared.words.${String(i)}.term`]}
              />
              <Field
                label={t.meaning}
                maxLength={2000}
                value={word.meaning}
                onChange={(e) =>
                  setWords(replaceAt(words, i, { ...word, meaning: e.target.value }))
                }
                error={errors[`shared.words.${String(i)}.meaning`]}
              />
              {categories.some((c) => c.trim() !== '') && (
                <Select
                  label={t.wordCategory}
                  options={{
                    '': t.noCategory,
                    ...Object.fromEntries(categories.filter((c) => c.trim()).map((c) => [c, c])),
                  }}
                  value={word.category ?? ''}
                  onChange={(e) =>
                    setWords(replaceAt(words, i, { ...word, category: e.target.value || null }))
                  }
                />
              )}
            </div>
          );
        }}
      </Rows>
      <Drop
        label={t.dropWords}
        hint={t.dropWordsHint}
        accept=".xlsx,.csv"
        busy={read.busy ? texts.loading : null}
        error={read.problem}
        onFiles={([file]) => file && void bring(file)}
      />
      <p role="status" className={read.note ? 'text-ok font-semibold' : 'sr-only'}>
        {read.note}
      </p>
      <Check
        checked={value.learners_add}
        onChange={(e) => onChange({ ...value, learners_add: e.target.checked })}
      >
        {say(t.learnersAdd)}
      </Check>
      {value.learners_add && (
        <Check
          checked={value.review}
          onChange={(e) => onChange({ ...value, review: e.target.checked })}
        >
          {t.review}
        </Check>
      )}
    </>
  );
}

function ChoiceFields({ value, onChange, errors }: Props<'CHOICE'>) {
  const say = useSay();
  const c = t.choice;
  const set = (i: number, next: Partial<SharedSettings['CHOICE']['options'][number]>) =>
    onChange({
      ...value,
      options: value.options.map((o, j) => (j === i ? { ...o, ...next } : o)),
    });
  return (
    <>
      <Instructions
        label={c.text}
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <Rows
        label={c.options}
        error={errors['shared.options']}
        count={value.options.length}
        min={2}
        max={12}
        add={c.add}
        onAdd={() =>
          onChange({ ...value, options: [...value.options, { label: '', capacity: null }] })
        }
        onRemove={(i) => onChange({ ...value, options: removeAt(value.options, i) })}
        onMove={(from, to) => onChange({ ...value, options: moved(value.options, from, to) })}
      >
        {(i) => (
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <Field
              label={c.option(i + 1)}
              maxLength={160}
              value={value.options[i]?.label ?? ''}
              onChange={(e) => set(i, { label: e.target.value })}
              error={errors[`shared.options.${String(i)}.label`]}
            />
            <Field
              label={c.capacity}
              type="number"
              min={1}
              max={1000}
              value={value.options[i]?.capacity ?? ''}
              onChange={(e) => set(i, { capacity: numberOrEmpty(e.target.value) })}
              error={errors[`shared.options.${String(i)}.capacity`]}
            />
          </div>
        )}
      </Rows>
      <Select
        label={c.results}
        options={{ ...c.resultsAre, NEVER: say(c.resultsAre.NEVER) }}
        value={value.results}
        onChange={(e) =>
          onChange({ ...value, results: e.target.value as 'AFTER' | 'CLOSED' | 'NEVER' })
        }
      />
      <Check
        checked={value.change ?? true}
        onChange={(e) => onChange({ ...value, change: e.target.checked })}
      >
        {c.change}
      </Check>
    </>
  );
}

function VideoFields({ value, onChange, errors, courseId }: Props<'VIDEO'> & { courseId: string }) {
  const v = t.video;
  const [second, setSecond] = useState(0);
  const player = useRef<Control | null>(null);
  const source = useSource(courseId, value);
  const [problem, setProblem] = useState<string | null>(null);
  const bring = async (file: File) => {
    const captions = toWebVtt(await file.text());
    setProblem(captions === null ? v.captionsBad : null);
    if (captions !== null) onChange({ ...value, captions });
  };
  const set = (i: number, next: Partial<PauseSettings>) =>
    onChange({ ...value, pauses: value.pauses.map((p, j) => (j === i ? { ...p, ...next } : p)) });
  return (
    <>
      {value.file ? (
        <section className="grid gap-2">
          <h3 className="font-semibold">{v.own}</h3>
          <ul>
            <FileRow
              file={value.file}
              onRemove={() => {
                setSecond(0);
                onChange({ ...value, file: null, file_id: null, duration: null });
              }}
            />
          </ul>
          {errors['shared.file_id'] && (
            <p className="text-bad font-semibold">{errors['shared.file_id']}</p>
          )}
        </section>
      ) : (
        <>
          <Field
            label={v.url}
            hint={v.urlHint}
            inputMode="url"
            value={value.url}
            onChange={(e) => {
              setSecond(0);
              onChange({ ...value, url: e.target.value, duration: null });
            }}
            error={errors['shared.url']}
          />
          {value.url.trim() === '' && (
            <Upload
              kind="video"
              label={v.drop}
              hint={v.dropHint}
              error={errors['shared.file_id']}
              onUploaded={(file, chosen) => {
                setSecond(0);
                onChange({
                  ...value,
                  url: '',
                  // Mientras no se guarda, se ve el de la computadora
                  file: { ...file, url: URL.createObjectURL(chosen) },
                  file_id: file.id,
                  duration: null,
                });
              }}
            />
          )}
        </>
      )}
      {source && (
        <VideoFrame
          key={`${source.provider} ${source.ref}`}
          onControl={(made) => (player.current = made)}
          source={source}
          title={v.url}
          onReady={(duration) => {
            const seconds = Math.round(duration);
            if (seconds > 0) onChange({ ...value, duration: seconds });
          }}
          onTime={(at) => setSecond(Math.floor(at))}
        />
      )}
      {source && (value.duration ?? 0) > 0 && (
        <Timeline
          duration={value.duration ?? 0}
          second={second}
          marks={value.pauses.map((p) => ({ at: toSeconds(p.at), kind: p.kind }))}
          onSeek={(at) => {
            setSecond(at);
            player.current?.seek(at);
          }}
          onMove={(i, at) => set(i, { at: clock(at) })}
          onOpen={(i) => {
            player.current?.pause();
            const at = document.getElementById(`pausa-${String(i)}`);
            at?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            at?.focus({ preventScroll: true });
          }}
        />
      )}
      <Instructions
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <Rows
        label={v.pauses}
        hint={v.pausesHint}
        error={errors['shared.pauses']}
        count={value.pauses.length}
        min={0}
        max={50}
        add={second > 0 ? v.addHere(clock(second)) : v.add}
        onAdd={() => {
          player.current?.pause();
          onChange({
            ...value,
            // Con preguntas, lo normal es ver antes de responder. Se apaga abajo
            no_skip: value.no_skip || !value.pauses.some((p) => p.kind === 'QUESTION'),
            pauses: [
              ...value.pauses,
              {
                at: second > 0 ? clock(second) : '',
                kind: 'QUESTION',
                question_id: null,
                question: null,
                text: '',
                required: true,
                rewind: '',
              },
            ],
          });
        }}
        onRemove={(i) => onChange({ ...value, pauses: removeAt(value.pauses, i) })}
      >
        {(i) => {
          const p = value.pauses[i];
          if (!p) return null;
          const at = `shared.pauses.${String(i)}`;
          return (
            <>
              <div
                id={`pausa-${String(i)}`}
                tabIndex={-1}
                className="grid items-start gap-3 sm:grid-cols-2"
              >
                <Field
                  label={v.at}
                  hint={v.atHint}
                  value={p.at ?? ''}
                  onChange={(e) => set(i, { at: e.target.value })}
                  error={errors[`${at}.at`]}
                />
                <Select
                  label={v.kind}
                  options={v.kinds}
                  value={p.kind}
                  onChange={(e) => set(i, { kind: e.target.value as PauseSettings['kind'] })}
                />
              </div>
              {p.kind === 'NOTE' ? (
                <TextArea
                  label={v.note}
                  hint={v.noteHint}
                  rows={3}
                  maxLength={2000}
                  value={p.text}
                  onChange={(e) => set(i, { text: e.target.value })}
                  error={errors[`${at}.text`]}
                />
              ) : (
                <>
                  <QuestionPicker
                    courseId={courseId}
                    label={v.question}
                    games={false}
                    max={1}
                    picked={p.question ? [p.question] : []}
                    onChange={([next]) =>
                      set(i, { question: next ?? null, question_id: next?.id ?? null })
                    }
                    error={errors[`${at}.question_id`]}
                  />
                  <Check
                    checked={p.required}
                    onChange={(e) => set(i, { required: e.target.checked })}
                  >
                    {v.required}
                  </Check>
                  <Field
                    label={v.rewind}
                    value={p.rewind ?? ''}
                    onChange={(e) => set(i, { rewind: e.target.value })}
                    error={errors[`${at}.rewind`]}
                  />
                </>
              )}
            </>
          );
        }}
      </Rows>
      {source?.provider === 'FILE' ? (
        <div className="grid gap-2">
          <Drop
            label={v.captions}
            hint={value.captions ? v.captionsReady : v.captionsHint}
            accept=".vtt,.srt"
            error={problem ?? errors['shared.captions']}
            onFiles={([file]) => file && void bring(file)}
          />
          {value.captions && (
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() => onChange({ ...value, captions: null })}
            >
              {v.captionsRemove}
            </Button>
          )}
        </div>
      ) : (
        source && (
          <p className="text-muted">{v.captionsThere(texts.video.sites[source.provider])}</p>
        )
      )}
      <div>
        <Check
          checked={value.no_skip}
          onChange={(e) => onChange({ ...value, no_skip: e.target.checked })}
        >
          {v.noSkip}
        </Check>
        {value.no_skip && <p className="text-muted">{v.noSkipHint}</p>}
      </div>
    </>
  );
}

function Game({ value, onChange, errors, courseId }: Props<'GAME'> & { courseId: string }) {
  return (
    <>
      <Instructions
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <GameFields courseId={courseId} value={value} onChange={onChange} errors={errors} />
    </>
  );
}

function LiveFields({ value, onChange, errors }: Props<'LIVE'>) {
  const l = t.live;
  return (
    <>
      <Field
        label={l.url}
        hint={l.urlHint}
        type="url"
        inputMode="url"
        value={value.url}
        onChange={(e) => onChange({ ...value, url: e.target.value })}
        error={errors['shared.url']}
      />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          label={l.starts}
          type="datetime-local"
          value={toLocal(value.starts_at)}
          onChange={(e) => onChange({ ...value, starts_at: fromLocal(e.target.value) })}
          error={errors['shared.starts_at']}
        />
        <Field
          label={l.minutes}
          type="number"
          min={5}
          max={600}
          value={value.minutes}
          onChange={(e) => onChange({ ...value, minutes: numberOrEmpty(e.target.value) })}
          error={errors['shared.minutes']}
        />
      </div>
      <Instructions
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <Field
        label={l.recording}
        type="url"
        inputMode="url"
        value={value.recording_url ?? ''}
        onChange={(e) => onChange({ ...value, recording_url: e.target.value || null })}
        error={errors['shared.recording_url']}
      />
      <Check
        checked={value.cancelled}
        onChange={(e) => onChange({ ...value, cancelled: e.target.checked })}
      >
        {l.cancelled}
      </Check>
      <p className="text-muted">{l.now}</p>
    </>
  );
}

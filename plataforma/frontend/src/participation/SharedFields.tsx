import { X } from 'lucide-react';
import { useRef, useState } from 'react';

import { fromLocal, toLocal } from '../dates';
import { numberOrEmpty, removeAt, replaceAt } from '../questions/kinds/define';
import { moved, Rows } from '../questions/kinds/rows';
import { QuestionPicker } from '../questions/QuestionPicker';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import type {
  AnySettings,
  PauseSettings,
  SharedSettings,
  SharedType,
  SurveyKind,
  SurveyQuestion,
} from './api';
import { clock, toSeconds } from './clock';
import { type Control, readSource } from './players';
import { texts } from './texts';
import { VideoFrame } from './VideoFrame';

const t = texts.form;

const emptyQuestion: SurveyQuestion = {
  kind: 'ONE',
  text: '',
  required: true,
  options: [{ text: '' }, { text: '' }],
};

const empty: SharedSettings = {
  FORUM: { text: '', attach: true },
  WALL: { text: '', review: true },
  GLOSSARY: { text: '', learners_add: true, review: true },
  CHOICE: {
    text: '',
    results: 'AFTER',
    options: [
      { label: '', capacity: null },
      { label: '', capacity: null },
    ],
  },
  SURVEY: { text: '', anonymous: true, questions: [emptyQuestion] },
  VIDEO: { text: '', url: '', no_skip: false, duration: null, pauses: [] },
  LIVE: { text: '', url: '', starts_at: null, minutes: 60, recording_url: null, cancelled: false },
};

/** Lo guardado, o en blanco. Los momentos de un video se escriben «1:30». */
export function startShared(type: SharedType, saved: AnySettings | null | undefined): AnySettings {
  const settings = saved ?? empty[type];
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
      return <GlossaryFields {...(props as Props<'GLOSSARY'>)} />;
    case 'CHOICE':
      return <ChoiceFields {...(props as Props<'CHOICE'>)} />;
    case 'SURVEY':
      return <SurveyFields {...(props as Props<'SURVEY'>)} />;
    case 'VIDEO':
      return <VideoFields {...(props as Props<'VIDEO'>)} courseId={courseId} />;
    case 'LIVE':
      return <LiveFields {...(props as Props<'LIVE'>)} />;
  }
}

function Instructions({
  value,
  onChange,
  error,
  label = t.instructions,
}: {
  value: string;
  onChange: (text: string) => void;
  error: string | undefined;
  label?: string;
}) {
  return (
    <TextEditor
      label={label}
      rows={3}
      maxLength={5000}
      value={value}
      onChange={(text) => onChange(text)}
      error={error}
    />
  );
}

function ForumFields({ value, onChange, errors }: Props<'FORUM'>) {
  return (
    <>
      <Instructions
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <Check
        checked={value.attach}
        onChange={(e) => onChange({ ...value, attach: e.target.checked })}
      >
        {t.attach}
      </Check>
    </>
  );
}

function WallFields({ value, onChange, errors, kinder }: Props<'WALL'> & { kinder: boolean }) {
  return (
    <>
      <Instructions
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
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

function GlossaryFields({ value, onChange, errors }: Props<'GLOSSARY'>) {
  return (
    <>
      <Instructions
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <Check
        checked={value.learners_add}
        onChange={(e) => onChange({ ...value, learners_add: e.target.checked })}
      >
        {t.learnersAdd}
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
        options={c.resultsAre}
        value={value.results}
        onChange={(e) => onChange({ ...value, results: e.target.value as 'AFTER' | 'NEVER' })}
      />
    </>
  );
}

function SurveyFields({ value, onChange, errors }: Props<'SURVEY'>) {
  const s = t.survey;
  const set = (i: number, next: Partial<SurveyQuestion>) =>
    onChange({
      ...value,
      questions: value.questions.map((q, j) => (j === i ? { ...q, ...next } : q)),
    });
  return (
    <>
      <Instructions
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <div>
        <Check
          checked={value.anonymous}
          onChange={(e) => onChange({ ...value, anonymous: e.target.checked })}
        >
          {s.anonymous}
        </Check>
        {value.anonymous && <p className="text-muted">{s.anonymousHint}</p>}
      </div>
      <Rows
        label={s.questions}
        error={errors['shared.questions']}
        count={value.questions.length}
        min={1}
        max={30}
        add={s.add}
        onAdd={() => onChange({ ...value, questions: [...value.questions, emptyQuestion] })}
        onRemove={(i) => onChange({ ...value, questions: removeAt(value.questions, i) })}
        onMove={(from, to) => onChange({ ...value, questions: moved(value.questions, from, to) })}
      >
        {(i) => {
          const q = value.questions[i] ?? emptyQuestion;
          const at = `shared.questions.${String(i)}`;
          const chooses = q.kind === 'ONE' || q.kind === 'MANY';
          return (
            <>
              <Field
                label={s.question(i + 1)}
                maxLength={500}
                value={q.text}
                onChange={(e) => set(i, { text: e.target.value })}
                error={errors[`${at}.text`]}
              />
              <Select
                label={s.kind}
                options={s.kinds}
                value={q.kind}
                onChange={(e) => {
                  const kind = e.target.value as SurveyKind;
                  const needs = kind === 'ONE' || kind === 'MANY';
                  set(i, {
                    kind,
                    options: needs && q.options.length < 2 ? emptyQuestion.options : q.options,
                  });
                }}
              />
              {chooses && (
                <fieldset className="grid gap-2">
                  <legend className="mb-1 font-semibold">{s.options}</legend>
                  {errors[`${at}.options`] && (
                    <p className="text-bad font-semibold" aria-invalid="true">
                      {errors[`${at}.options`]}
                    </p>
                  )}
                  {q.options.map((o, j) => (
                    <Field
                      key={j}
                      label={s.option(j + 1)}
                      maxLength={160}
                      value={o.text}
                      onChange={(e) =>
                        set(i, { options: replaceAt(q.options, j, { ...o, text: e.target.value }) })
                      }
                      error={errors[`${at}.options.${String(j)}.text`]}
                      suffix={
                        q.options.length > 2 && (
                          <button
                            type="button"
                            aria-label={s.removeOption(j + 1)}
                            className="hover:bg-soft grid size-11 place-items-center rounded-full"
                            onClick={() => set(i, { options: removeAt(q.options, j) })}
                          >
                            <X aria-hidden="true" className="size-5" />
                          </button>
                        )
                      }
                    />
                  ))}
                  {q.options.length < 10 && (
                    <Button
                      look="plain"
                      className="justify-self-start"
                      onClick={() => set(i, { options: [...q.options, { text: '' }] })}
                    >
                      {s.addOption}
                    </Button>
                  )}
                </fieldset>
              )}
              <Check checked={q.required} onChange={(e) => set(i, { required: e.target.checked })}>
                {s.required}
              </Check>
            </>
          );
        }}
      </Rows>
    </>
  );
}

function VideoFields({ value, onChange, errors, courseId }: Props<'VIDEO'> & { courseId: string }) {
  const v = t.video;
  const [second, setSecond] = useState(0);
  const player = useRef<Control | null>(null);
  const source = readSource(value.url);
  const set = (i: number, next: Partial<PauseSettings>) =>
    onChange({ ...value, pauses: value.pauses.map((p, j) => (j === i ? { ...p, ...next } : p)) });
  return (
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
              <div className="grid items-start gap-3 sm:grid-cols-2">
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

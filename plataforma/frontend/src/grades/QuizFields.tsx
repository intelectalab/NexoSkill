import { useId, useRef, useState } from 'react';

import { branchOf, categoryOptions } from '../questions/categories';
import { numberOrEmpty, removeAt, replaceAt } from '../questions/kinds/define';
import { FaceFields } from '../questions/FaceFields';
import { kinds } from '../questions/kinds';
import { Rows } from '../questions/kinds/rows';
import { FaceContext, faceOf } from '../questions/presentation';
import { QuestionPicker } from '../questions/QuestionPicker';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { More } from '../ui/More';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { exam, type QuizSettings } from './api';
import { type Mode, modeOf, modes, pointsIn, preset, summary, warnings, type Window } from './exam';
import { examTexts } from './examTexts';
import { texts } from './texts';
import { Weight } from './Weight';

const q = texts.quizForm;
const t = examTexts.form;

export const emptyQuiz: QuizSettings = {
  weight: 10,
  questions: [],
  minutes: '',
  attempts: 1,
  policy: 'BEST',
  shuffle: true,
  answers: 'END',
  picks: [],
  behaviour: 'DEFERRED',
  per_page: 1,
  sequential: false,
  layout: 'AUTO',
  style: 'PLAIN',
  question_seconds: null,
  expired: 'SUBMIT',
  grace: null,
  delay: 0,
  wrong_penalty: 0,
  partial: true,
  bands: [],
  has_code: false,
  networks: [],
  max_exits: null,
};

interface Props {
  courseId: string;
  value: QuizSettings;
  onChange: (next: QuizSettings) => void;
  errors: Record<string, string>;
  window: Window;
  /** Lo que se pide antes de abrirlo, ya dicho en frases. */
  opens?: string[] | undefined;
}

/** Lo que está dentro de «Más opciones»: si algo de ahí falla, se abre solo. */
const hidden =
  /^graded\.(behaviour|expired|grace|delay|wrong_penalty|bands|code|networks|max_exits|weight)/;

export function QuizFields({ courseId, value, onChange, errors, window, opens }: Props) {
  const say = useSay();
  const set = (next: Partial<QuizSettings>) => onChange({ ...value, ...next });
  // Un número que se puede dejar escribir a medias
  const number = (
    key: keyof QuizSettings,
    label: string,
    min: number,
    max: number,
    hint?: string,
    empty: '' | null = '',
  ) => (
    <Field
      label={label}
      hint={hint}
      type="number"
      min={min}
      max={max}
      value={(value[key] as number | '' | null) ?? ''}
      onChange={(e) => {
        const next = numberOrEmpty(e.target.value);
        set({ [key]: next === '' ? empty : next });
      }}
      error={errors[`graded.${key}`]}
    />
  );
  const wrong = Object.keys(errors).some((name) => hidden.test(name));
  const { fix, review } = warnings(value, window);
  const timed = Number(value.minutes) > 0;
  const games = value.behaviour === 'IMMEDIATE';
  /** Se eligieron en una práctica y ahora se corrige al entregar: se dice antes de fallar al guardar. */
  const stray = games ? [] : value.questions.filter((x) => kinds[x.kind]?.Play !== undefined);
  // Uno que ya tenía puntajes distintos se abre con sus casillas
  const [same, setSame] = useState(() =>
    value.questions.every((x) => x.points === value.questions[0]?.points),
  );
  /** Los puntajes distintos que había al igualarlos, por si se arrepiente. */
  const own = useRef(new Map<string, number | ''>());
  const each = value.questions[0]?.points ?? 1;
  const turnSame = (on: boolean) => {
    setSame(on);
    const differ = value.questions.some((x) => x.points !== each);
    if (on) own.current = new Map(differ ? value.questions.map((x) => [x.id, x.points]) : []);
    set({
      questions: value.questions.map((x) => ({
        ...x,
        points: on ? each : (own.current.get(x.id) ?? x.points),
      })),
    });
  };
  const pointsError = (at: number) => errors[`graded.questions.${String(at)}.points`];
  const mode = modeOf(value);
  const names = Object.keys(t.presetNames) as (keyof typeof t.presetNames)[];
  return (
    <>
      {/* Lo que vale para todas va antes que la lista: con cien preguntas, lo de abajo no se encuentra */}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Select
          label={t.mode}
          hint={t.modeHints[mode]}
          options={{ ...t.modes, ...(mode === 'OTHER' && { OTHER: t.modeOther }) }}
          value={mode}
          onChange={(e) => {
            if (e.target.value !== 'OTHER') set(modes[e.target.value as Mode]);
          }}
        />
        {number('per_page', t.perPage, 0, 50, t.perPageHint)}
      </div>
      {mode === 'FORWARD' && number('question_seconds', t.seconds, 5, 3600, t.secondsHint, null)}
      <FaceFields
        courseId={courseId}
        picked={value.questions}
        value={faceOf(value)}
        onChange={set}
        errors={{ layout: errors['graded.layout'], style: errors['graded.style'] }}
      />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {number('minutes', q.minutes, 1, 600, say(q.minutesHint))}
        {number('attempts', q.attempts, 1, 10, q.attemptsHint)}
      </div>
      <Check checked={value.shuffle} onChange={(e) => set({ shuffle: e.target.checked })}>
        {say(q.shuffle)}
        <span className="text-muted block">{q.shuffleHint}</span>
      </Check>
      {Number(value.attempts) > 1 && (
        <Select
          label={q.policy}
          hint={q.policyHint}
          options={q.policies}
          value={value.policy}
          onChange={(e) => set({ policy: e.target.value as QuizSettings['policy'] })}
        />
      )}
      <Select
        label={q.answers}
        hint={say(q.answersHint)}
        options={q.answersAre}
        value={value.answers}
        onChange={(e) => set({ answers: e.target.value as QuizSettings['answers'] })}
        error={errors['graded.answers']}
      />
      <More wrong={wrong}>
        <fieldset className="grid gap-3">
          <legend className="mb-1 font-semibold">{t.presets}</legend>
          <p className="text-muted">{t.presetsHint}</p>
          <div className="flex flex-wrap gap-2.5">
            {names.map((name) => (
              <Button
                key={name}
                look="plain"
                onClick={() => onChange(preset(value, name, window.closes_at !== null))}
              >
                {t.presetNames[name]}
              </Button>
            ))}
          </div>
        </fieldset>
        <Select
          label={t.behaviour}
          hint={value.behaviour === 'INTERACTIVE' ? t.tries : t.behaviourHint}
          options={t.behaviours}
          value={value.behaviour}
          onChange={(e) => set({ behaviour: e.target.value as QuizSettings['behaviour'] })}
        />
        {number('wrong_penalty', t.penalty, 0, 100, t.penaltyHint)}
        <Check checked={value.sequential} onChange={(e) => set({ sequential: e.target.checked })}>
          {t.sequential}
          <span className="text-muted block">{t.sequentialHint}</span>
        </Check>
        <Check checked={value.partial} onChange={(e) => set({ partial: e.target.checked })}>
          {t.partial}
          <span className="text-muted block">{t.partialHint}</span>
        </Check>
        {timed && (
          <Select
            label={t.expired}
            hint={say(t.expiredHint)}
            options={t.expireds}
            value={value.expired}
            onChange={(e) =>
              set({
                expired: e.target.value as QuizSettings['expired'],
                grace: value.grace ?? 5,
              })
            }
          />
        )}
        {timed && value.expired === 'GRACE' && number('grace', t.grace, 1, 60, t.graceHint)}
        {Number(value.attempts) > 1 && number('delay', t.delay, 0, 10080, t.delayHint)}
        <Bands value={value} set={set} errors={errors} />
        <Access value={value} set={set} errors={errors}>
          {number('max_exits', t.maxExits, 1, 20, t.maxExitsHint, null)}
        </Access>
        <Weight
          value={value.weight}
          onChange={(weight) => set({ weight })}
          error={errors['graded.weight']}
        />
      </More>
      <FaceContext value={faceOf(value)}>
        <QuestionPicker
          courseId={courseId}
          label={q.questions}
          // En una práctica que corrige al momento, un juego no rompe nada; en un examen, sí
          games={games}
          max={100}
          picked={value.questions}
          onChange={(next) =>
            set({
              questions: next.map((p) => ({
                ...p,
                points: value.questions.find((x) => x.id === p.id)?.points ?? (same ? each : 1),
              })),
            })
          }
          error={errors['graded.questions']}
          above={
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
              <Check
                checked={same}
                hint={same ? q.pointsHint : undefined}
                onChange={(e) => turnSame(e.target.checked)}
              >
                {q.same}
              </Check>
              {same && (
                <div className="w-40">
                  <Field
                    label={q.points}
                    type="number"
                    min={0.25}
                    max={100}
                    step="any"
                    value={each}
                    onChange={(e) => {
                      const points = numberOrEmpty(e.target.value);
                      set({ questions: value.questions.map((x) => ({ ...x, points })) });
                    }}
                    error={value.questions.map((_, i) => pointsError(i)).find(Boolean)}
                  />
                </div>
              )}
            </div>
          }
          beside={(picked, i) =>
            !same && (
              <PointsOf
                at={i}
                value={value.questions[i]?.points ?? 1}
                error={pointsError(i)}
                onChange={(points) =>
                  set({
                    questions: value.questions.map((x) =>
                      x.id === picked.id ? { ...x, points } : x,
                    ),
                  })
                }
              />
            )
          }
        />
        {!games && <p className="text-muted">{q.noGames}</p>}
        {stray.length > 0 && (
          <div role="alert" className="bg-warn-soft grid justify-items-start gap-2 rounded-xl p-4">
            <p>{t.stray(stray.length)}</p>
            <Button
              look="plain"
              onClick={() => set({ questions: value.questions.filter((x) => !stray.includes(x)) })}
            >
              {t.dropStray}
            </Button>
          </div>
        )}
      </FaceContext>
      <Picks courseId={courseId} value={value} set={set} errors={errors} />
      {(value.questions.length > 0 || value.picks.length > 0) && (
        <p className="text-muted">{q.total(pointsIn(value))}</p>
      )}
      <section className="bg-soft grid gap-2 rounded-2xl p-5" aria-label={t.summary}>
        <p className="font-semibold">{t.summary}</p>
        <p>{say(summary(value, window, opens))}</p>
        {fix.map((text) => (
          <p key={text} className="text-bad">
            <b>{t.fix}</b> {text}
          </p>
        ))}
        {review.map((text) => (
          <p key={text} className="text-warn">
            <b>{t.review}</b> {text}
          </p>
        ))}
      </section>
    </>
  );
}

/** Cuánto vale una, en su fila. */
function PointsOf({
  at,
  value,
  error,
  onChange,
}: {
  at: number;
  value: number | '';
  error: string | undefined;
  onChange: (next: number | '') => void;
}) {
  const id = useId();
  return (
    <span className="mr-1 grid justify-items-end">
      <span className="flex items-center gap-2">
        <input
          type="number"
          min={0.25}
          max={100}
          step="any"
          aria-label={q.pointsOf(at + 1)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          value={value}
          onChange={(e) => onChange(numberOrEmpty(e.target.value))}
          className={`bg-surface min-h-11 w-18 rounded-lg border px-2 text-right tabular-nums ${error ? 'border-bad' : 'border-muted'}`}
        />
        <span className="text-muted text-[0.9375rem]">{q.pointsUnit}</span>
      </span>
      {error && (
        <span id={id} className="text-bad text-[0.9375rem] font-semibold">
          {error}
        </span>
      )}
    </span>
  );
}

interface PartProps {
  value: QuizSettings;
  set: (next: Partial<QuizSettings>) => void;
  errors: Record<string, string>;
}

/** «5 de Cinemática, nivel 2». */
function Picks({ courseId, value, set, errors }: PartProps & { courseId: string }) {
  const say = useSay();
  return (
    <Rows
      label={t.picks}
      hint={say(t.picksHint)}
      error={errors['graded.picks']}
      count={value.picks.length}
      min={0}
      max={30}
      add={t.addPick}
      onAdd={() =>
        set({ picks: [...value.picks, { topic: '', level: null, count: 5, points: 1 }] })
      }
      onRemove={(i) => set({ picks: removeAt(value.picks, i) })}
    >
      {(i) => <Pick courseId={courseId} at={i} value={value} set={set} errors={errors} />}
    </Rows>
  );
}

function Pick({ courseId, at, value, set, errors }: PartProps & { courseId: string; at: number }) {
  const say = useSay();
  // Con la corrección al momento también salen juegos: los números son los de lo que se va a sacar
  const games = value.behaviour === 'IMMEDIATE';
  const [topics] = useLoad(
    (signal) => exam.topics(courseId, games, signal),
    `${courseId}:${String(games)}`,
  );
  const pick = value.picks[at];
  if (pick === undefined) return null;
  const change = (next: Partial<typeof pick>) =>
    set({ picks: replaceAt(value.picks, at, { ...pick, ...next }) });
  const list = topics ?? [];
  const subs = pick.subs !== false;
  /** Cuántas hay por nivel en esta categoría y, si se pide, en las que tiene dentro. El nivel 0: las que no tienen. */
  const countsOf = (id: string, deep: boolean) => {
    const ids = deep ? branchOf(list, id) : [id];
    const sum: Record<string, number> = {};
    for (const x of list.filter((one) => ids.includes(one.id)))
      for (const [level, n] of Object.entries(x.counts)) sum[level] = (sum[level] ?? 0) + n;
    return sum;
  };
  const counts = pick.topic === '' ? {} : countsOf(pick.topic, subs);
  const levels = Object.entries(counts).filter(([level]) => level !== '0');
  const all = Object.values(counts).reduce((n, x) => n + x, 0);
  const named = (from: typeof list) =>
    categoryOptions(
      from.map((x) => ({
        ...x,
        all: Object.values(countsOf(x.id, true)).reduce((n, m) => n + m, 0),
      })),
    );
  const [own, general] = [list.filter((x) => x.course), list.filter((x) => !x.course)];
  const here = list.find((x) => x.id === pick.topic);
  const error = (name: string) => errors[`graded.picks.${String(at)}.${name}`];
  if (topics?.length === 0) return <p>{t.noTopics}</p>;
  return (
    <>
      <Select
        label={t.topic}
        // Sin cargar todavía, el número cambia de nombre al llegar la lista
        options={{
          '': topics === null ? texts.loading : t.noTopic,
          // Con las de un solo banco no hay nada que separar
          ...(own.length > 0 && general.length > 0
            ? { [say(t.ofCourse)]: named(own), [t.general]: named(general) }
            : named(list)),
        }}
        value={pick.topic}
        onChange={(e) => change({ topic: e.target.value, level: null })}
        error={error('topic')}
      />
      {list.some((x) => x.parent === pick.topic) && (
        <Check
          checked={subs}
          onChange={(e) => change(e.target.checked ? { subs: true } : { subs: false })}
        >
          {t.subs}
        </Check>
      )}
      <div className="grid items-start gap-3 sm:grid-cols-3">
        {/* Sin niveles en esas preguntas no hay nada que elegir */}
        {(levels.length > 0 || pick.level !== null) && (
          <Select
            label={t.level}
            options={{
              '': t.anyLevel(all),
              ...Object.fromEntries(
                levels.map(([level, n]) => [level, t.levelOf(Number(level), n)]),
              ),
            }}
            value={pick.level ?? ''}
            onChange={(e) =>
              change({ level: e.target.value === '' ? null : Number(e.target.value) })
            }
            error={error('level')}
          />
        )}
        <Field
          label={t.count}
          hint={say(t.countHint)}
          type="number"
          min={1}
          max={100}
          value={pick.count}
          onChange={(e) => change({ count: numberOrEmpty(e.target.value) })}
          error={error('count')}
        />
        <Field
          label={t.each}
          hint={t.eachHint}
          type="number"
          min={0.25}
          max={100}
          step="any"
          value={pick.points}
          onChange={(e) => change({ points: numberOrEmpty(e.target.value) })}
          error={error('points')}
        />
      </div>
      {topics !== null && pick.topic !== '' && here === undefined && (
        <p className="text-warn font-semibold">{t.gone}</p>
      )}
      {here !== undefined && Number(pick.count) > 0 && (
        <p className={Number(pick.count) > all ? 'text-warn font-semibold' : 'text-muted'}>
          {t.pickSum(Number(pick.count), here.title, Number(pick.count) * Number(pick.points), all)}
        </p>
      )}
    </>
  );
}

function Bands({ value, set, errors }: PartProps) {
  return (
    <Rows
      label={t.bands}
      hint={t.bandsHint}
      error={errors['graded.bands']}
      count={value.bands.length}
      min={0}
      max={8}
      add={t.addBand}
      onAdd={() =>
        set({ bands: [...value.bands, { from: value.bands.length ? '' : 0, text: '' }] })
      }
      onRemove={(i) => set({ bands: removeAt(value.bands, i) })}
    >
      {(i) => {
        const band = value.bands[i] ?? { from: 0, text: '' };
        return (
          <div className="grid items-start gap-3 lg:grid-cols-[8rem_minmax(0,1fr)]">
            <Field
              label={t.from}
              type="number"
              min={0}
              max={100}
              value={band.from}
              onChange={(e) =>
                set({
                  bands: replaceAt(value.bands, i, {
                    ...band,
                    from: numberOrEmpty(e.target.value),
                  }),
                })
              }
              error={errors[`graded.bands.${String(i)}.from`]}
            />
            <TextEditor
              label={t.message}
              rows={2}
              maxLength={4000}
              value={band.text}
              onChange={(text) => set({ bands: replaceAt(value.bands, i, { ...band, text }) })}
              error={errors[`graded.bands.${String(i)}.text`]}
            />
          </div>
        );
      }}
    </Rows>
  );
}

function Access({ value, set, errors, children }: PartProps & { children: React.ReactNode }) {
  const [kept] = useState(value.has_code);
  const network = Object.entries(errors).find(([name]) => name.startsWith('graded.networks'));
  return (
    <fieldset className="grid gap-4">
      <legend className="mb-1 font-semibold">{t.access}</legend>
      <p className="text-muted">{t.accessNow}</p>
      <Check checked={value.has_code} onChange={(e) => set({ has_code: e.target.checked })}>
        {t.hasCode}
        <span className="text-muted block">{t.hasCodeHint}</span>
      </Check>
      {value.has_code && (
        <Field
          label={t.code}
          hint={kept ? t.codeKept : t.codeHint}
          maxLength={40}
          autoComplete="off"
          value={value.code ?? ''}
          onChange={(e) => set({ code: e.target.value })}
          error={errors['graded.code']}
        />
      )}
      <TextArea
        label={t.networks}
        hint={t.networksHint}
        rows={2}
        value={value.networks.join('\n')}
        onChange={(e) => set({ networks: e.target.value === '' ? [] : e.target.value.split('\n') })}
        error={network?.[1]}
      />
      {children}
    </fieldset>
  );
}

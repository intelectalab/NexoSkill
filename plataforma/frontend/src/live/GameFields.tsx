import { X } from 'lucide-react';
import { useContext } from 'react';

import type { SharedSettings } from '../participation/api';
import { allows, Permissions } from '../permissions';
import { useSay } from '../template';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { live, type Sources } from './api';
import { MOST, noPicks, QuestionSource, usePicked } from './Questions';
import { SECONDS } from './StartGame';
import { texts } from './texts';

const t = texts.setup;
type Value = SharedSettings['GAME'];
interface Props {
  courseId: string;
  value: Value;
  onChange: (next: Value) => void;
  errors: Record<string, string>;
}

/** Cómo se juega la partida de un módulo: en clase con su docente, o programada para que cada alumno la juegue solo. */
export function GameFields({ courseId, value, onChange, errors }: Props) {
  const say = useSay();
  const mode = value.mode ?? 'CLASS';
  return (
    <>
      <fieldset className="grid gap-3">
        <legend className="mb-2 font-semibold">{t.how}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(['CLASS', 'SCHEDULED'] as const).map((one) => (
            <label
              key={one}
              className="border-line has-checked:border-brand-ink bg-surface flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
            >
              <input
                type="radio"
                name="game-mode"
                checked={mode === one}
                onChange={() => onChange({ ...value, mode: one, seconds: value.seconds ?? 20 })}
                className="accent-brand mt-1 size-5 shrink-0"
              />
              <span className="grid gap-1">
                <b className="text-lg">{t.modes[one].name}</b>
                <span className="text-muted">{say(t.modes[one].detail)}</span>
              </span>
            </label>
          ))}
        </div>
        {errors['shared.mode'] && <p className="text-bad">{errors['shared.mode']}</p>}
      </fieldset>
      {mode === 'SCHEDULED' && (
        <Scheduled courseId={courseId} value={value} onChange={onChange} errors={errors} />
      )}
    </>
  );
}

function Scheduled({ courseId, value, onChange, errors }: Props) {
  const say = useSay();
  const [sources, error] = useLoad((signal) => live.sources(courseId, signal), courseId);
  const kept = value.questions ?? [];
  return (
    <>
      <Select
        label={texts.start.seconds}
        value={value.seconds ?? 20}
        error={errors['shared.seconds']}
        onChange={(e) => onChange({ ...value, seconds: Number(e.target.value) })}
        options={Object.fromEntries(SECONDS.map((n) => [String(n), texts.start.each(n)]))}
      />
      {kept.length > 0 && (
        <section className="grid gap-2">
          <h3 className="font-semibold">{t.chosen(kept.length)}</h3>
          <ol className="border-line divide-line max-h-96 divide-y overflow-y-auto rounded-xl border px-4">
            {kept.map((q, i) => (
              <li key={q.id} className="flex min-h-12 items-center gap-3 py-1">
                <span className="text-muted tabular-nums">{i + 1}.</span>
                <span className="min-w-0 flex-1 break-words">{q.stem}</span>
                <button
                  type="button"
                  aria-label={t.takeOut(q.stem)}
                  onClick={() =>
                    onChange({ ...value, questions: kept.filter((x) => x.id !== q.id) })
                  }
                  className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-xl"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
      <Loaded value={sources} error={error}>
        {(found) => (
          <Adding
            course={courseId}
            sources={found}
            value={value}
            onChange={onChange}
            errors={errors}
          />
        )}
      </Loaded>
      {errors['shared.questions'] && (
        <p role="alert" className="text-bad font-semibold">
          {errors['shared.questions']}
        </p>
      )}
      <p className="text-muted">{say(t.note)}</p>
    </>
  );
}

function Adding({
  course,
  sources,
  value,
  onChange,
  errors,
}: {
  course: string;
  sources: Sources;
  value: Value;
  onChange: Props['onChange'];
  errors: Props['errors'];
}) {
  const writes = allows(useContext(Permissions), 'bank.edit');
  const picks = value.add ?? noPicks;
  const picked = usePicked(course, sources, picks);
  const kept = value.questions?.length ?? 0;
  const inside = (
    <>
      <QuestionSource
        sources={sources}
        picks={picks}
        onChange={(add) => onChange({ ...value, add })}
        picked={picked}
        errors={errors}
        prefix="shared.add."
      />
      <p role="status" className="font-semibold empty:hidden">
        {picked.entering > 0 && t.adds(Math.min(picked.entering, MOST - kept), kept)}
      </p>
    </>
  );
  // Con las preguntas ya elegidas, sumar otras espera plegado
  return kept > 0 && (writes || sources.quizzes.length + sources.topics.length > 0) ? (
    <More
      title={t.more}
      used={value.add !== undefined}
      wrong={Object.keys(errors).some((key) => key.startsWith('shared.add.'))}
    >
      {inside}
    </More>
  ) : (
    inside
  );
}

import { Empty } from '../ui/Empty';
import { ArrowLeft, ChevronRight, Volume2 } from 'lucide-react';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { when } from '../dates';
import { Listen } from '../questions/audio';
import { CriteriaList } from '../questions/kinds/criteria';
import { Stem } from '../questions/Stem';
import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Formula } from '../ui/Formula';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { PenScore, TeacherNote } from '../ui/Pen';
import { plain } from '../ui/plain';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type AnswerReview, grading, type Pending, type Work } from './api';
import { GradeInput } from './GradeInput';
import { nameOf, pathOf } from './pending';
import { Marks } from './Rubric';
import { proposed, total } from './scoring';
import { FileLine } from './Task';
import { texts } from './texts';
import { Cut } from '../ui/Cut';

const q = texts.queue;
const t = texts.work;
const card = 'border-line bg-surface grid gap-5 rounded-2xl border p-5 sm:p-8';

/** Lo que sigue: primero lo de la misma tarea, después de la que está abierta. */
const following = (list: Pending[], id: string, item?: string) => {
  const at = list.findIndex((p) => p.id === id);
  const others = [...list.slice(at + 1), ...list.slice(0, Math.max(at, 0))].filter(
    (p) => p.id !== id,
  );
  return others.find((p) => p.item_id === item) ?? others[0];
};

/** Sigue con lo próximo que espera; si no queda nada, vuelve a la lista. */
const goOn = async (done: string, item?: string) => {
  const next = following(await grading.queue().catch(() => []), done, item);
  navigate(next ? pathOf(next) : '/por-calificar');
};

/** Cuántos se dibujan de una vez. */
const STEP = 100;

export function ToGrade() {
  const [list, error] = useLoad((signal) => grading.queue(signal), 'queue');
  const [course, setCourse] = useState('');
  const [most, setMost] = useState(STEP);
  const named = Object.fromEntries((list ?? []).map((p) => [p.course.id, p.course.title]));
  const shown = (list ?? []).filter((p) => course === '' || p.course.id === course);

  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <PageTitle>{q.title}</PageTitle>
        <PageNote>{q.detail}</PageNote>
      </header>
      {error && <Notice>{error}</Notice>}
      {list === null && !error && <p role="status">{texts.loading}</p>}
      {list?.length === 0 && <Empty>{q.empty}</Empty>}
      {list !== null && list.length > 0 && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p className="font-semibold">{q.count(shown.length)}</p>
            {Object.keys(named).length > 1 && (
              <Select
                label={q.course}
                options={{ '': q.all, ...named }}
                value={course}
                onChange={(e) => setCourse(e.target.value)}
              />
            )}
          </div>
          <ul className="sheet divide-line divide-y">
            {shown.slice(0, most).map((p) => {
              return (
                <li key={p.id}>
                  <Link
                    to={pathOf(p)}
                    className="hover:bg-soft flex min-h-16 items-center gap-4 px-2 py-3 no-underline"
                  >
                    <span className="min-w-0 flex-1 items-center gap-x-6 xl:grid xl:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,3fr)_minmax(0,1fr)]">
                      <span className="block text-lg leading-snug font-bold break-words">
                        {p.team ?? nameOf(p.student)}
                      </span>
                      <span className="block break-words">{p.title}</span>
                      <span className="text-muted block text-[0.9375rem]">
                        {p.course.title} · {when(p.at)}
                        {p.answers !== null && ` · ${q.answers(p.answers)}`}
                      </span>
                      {p.late_days > 0 && (
                        <span className="text-warn block font-semibold">{q.late(p.late_days)}</span>
                      )}
                    </span>
                    <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {shown.length > most && (
            <div className="grid justify-items-start gap-2">
              <Cut shown={most} total={shown.length} />
              <Button look="plain" onClick={() => setMost(most + STEP)}>
                {q.more}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Back() {
  return (
    <Link
      to="/por-calificar"
      className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
    >
      <ArrowLeft aria-hidden="true" className="size-5" /> {q.back}
    </Link>
  );
}

export function TaskWork({ id }: { id: string }) {
  const [work, error, setWork] = useLoad((signal) => grading.work(id, signal), id);
  const [queue] = useLoad((signal) => grading.queue(signal), id);
  const next = work && following(queue ?? [], id, work.item_id);
  const left = (queue ?? []).filter((p) => p.item_id === work?.item_id && p.id !== id).length;
  return (
    <section className="grid gap-6">
      <Back />
      {error && <Notice>{error}</Notice>}
      {work === null
        ? !error && <p role="status">{texts.loading}</p>
        : [
            <header key="h">
              <PageTitle>{nameOf(work.student)}</PageTitle>
              <p className="text-lg">{work.title}</p>
              <p className="text-muted">{t.handed(when(work.submitted_at))}</p>
              {work.team && (
                <p className="font-semibold">
                  {t.team(work.team.name, work.team.members.join(', '))}
                </p>
              )}
              {work.status === 'SUBMITTED' && next && (
                <p className="mt-1 flex flex-wrap items-center gap-x-4">
                  {left > 0 && <span>{t.left(left)}</span>}
                  <Link
                    to={pathOf(next)}
                    className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
                  >
                    {t.skip}
                  </Link>
                </p>
              )}
            </header>,
            <details key="i" className="border-line border-y py-3">
              <summary className="min-h-11 cursor-pointer font-semibold">{t.instructions}</summary>
              <RichText text={work.instructions} />
            </details>,
            <div key="w" className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
              <section className={card}>
                {work.text ? (
                  <p className="text-lg break-words whitespace-pre-wrap">{work.text}</p>
                ) : (
                  work.files.length === 0 && <Empty>{t.empty}</Empty>
                )}
                {work.files.length > 0 && (
                  <ul className="grid gap-3">
                    {work.files.map((f) => (
                      <FileLine key={f.id} file={f} />
                    ))}
                  </ul>
                )}
                {work.files
                  .filter((f) => f.mime.startsWith('image/') && f.url)
                  .map((f) => (
                    <img
                      key={f.id}
                      src={f.view ?? f.url ?? undefined}
                      alt={f.name}
                      className="border-line w-full rounded-xl border"
                    />
                  ))}
                {/* En un celular el navegador no muestra un PDF dentro de la página: ahí queda el botón «Ver» */}
                {work.files
                  .filter((f) => f.mime === 'application/pdf' && f.view)
                  .map((f) => (
                    <iframe
                      key={f.id}
                      src={`${String(f.view)}#navpanes=0`}
                      title={f.name}
                      className="border-line hidden h-[80dvh] w-full rounded-xl border lg:block"
                    />
                  ))}
              </section>
              <div className="lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
                {work.status === 'SUBMITTED' ? (
                  <GradeForm work={work} onReturned={setWork} />
                ) : (
                  <section className={card}>
                    {work.status === 'GRADED' ? (
                      <PenScore>{t.graded(work.final ?? '')}</PenScore>
                    ) : (
                      <p className="text-xl font-bold">{t.returned}</p>
                    )}
                    {work.feedback && <TeacherNote text={work.feedback} />}
                    {work.status === 'GRADED' && (
                      <>
                        <Marks marks={work.marks} />
                        <p className="text-muted">{t.changeIn}</p>
                      </>
                    )}
                  </section>
                )}
              </div>
            </div>,
          ]}
    </section>
  );
}

function GradeForm({ work, onReturned }: { work: Work; onReturned: (next: Work) => void }) {
  const say = useSay();
  const [grade, setGrade] = useState(work.grade);
  const [feedback, setFeedback] = useState(work.feedback);
  const [marks, setMarks] = useState(work.marks);
  const [mine] = useLoad((signal) => grading.comments(signal), 'comments');
  const sum = total(marks);
  const gives = proposed(marks, work.scale);
  const save = useSubmit(async () => {
    await grading.gradeWork(work.id, {
      grade,
      feedback,
      met: marks.flatMap((m, i) => (m.met ? [i] : [])),
      levels: Object.fromEntries(
        marks.flatMap((m, i) => (m.chosen === null ? [] : [[i, m.chosen]])),
      ),
    });
    await goOn(work.id, work.item_id);
  });
  const choose = (at: number, level: number) => {
    const next = marks.map((m, i) =>
      i === at ? { ...m, chosen: m.chosen === level ? null : level } : m,
    );
    setMarks(next);
    setGrade(proposed(next, work.scale) ?? grade);
  };
  const giveBack = useSubmit(async () => onReturned(await grading.returnWork(work.id, feedback)));
  const message = save.message ?? giveBack.message;
  return (
    <form className={card} onSubmit={save.onSubmit} noValidate>
      {work.team && <p className="bg-soft rounded-xl p-4">{t.teamNote}</p>}
      {marks.map((m, i) =>
        m.levels.length === 0 ? null : (
          <fieldset key={i} className="grid gap-2">
            <legend className="mb-2 font-semibold">{m.name}</legend>
            <div className="flex flex-wrap gap-2">
              {m.levels.map((level, n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={m.chosen === n}
                  onClick={() => choose(i, n)}
                  className={`min-h-11 rounded-xl border-2 px-3 py-1.5 text-left ${m.chosen === n ? 'border-brand bg-brand-tint font-semibold' : 'border-line hover:bg-soft'}`}
                >
                  {level.label}{' '}
                  <span className="text-muted">{texts.task.points(Number(level.points))}</span>
                </button>
              ))}
            </div>
          </fieldset>
        ),
      )}
      {sum && (
        <p role="status" className="font-semibold">
          {t.sum(sum.points, sum.max)} {gives === null ? t.sumMissing : t.sumGives(gives)}
        </p>
      )}
      {marks.some((m) => m.levels.length === 0) && (
        <fieldset>
          <legend className="mb-2 font-semibold">{t.met}</legend>
          {marks.map((m, i) =>
            m.levels.length > 0 ? null : (
              <Check
                key={i}
                checked={m.met}
                onChange={(e) =>
                  setMarks(marks.map((x, n) => (n === i ? { ...x, met: e.target.checked } : x)))
                }
              >
                {m.name}
              </Check>
            ),
          )}
        </fieldset>
      )}
      <GradeInput
        label={t.grade}
        scale={work.scale}
        value={grade}
        onChange={setGrade}
        error={save.fields.grade}
      />
      {work.late_days > 0 && work.penalty > 0 && (
        <p className="text-warn font-semibold">{t.penalty(work.late_days, work.penalty)}</p>
      )}
      <TextEditor
        media
        label={say(t.feedback)}
        hint={`${t.feedbackHint} ${t.giveBackHint}`}
        rows={5}
        maxLength={4000}
        value={feedback}
        onChange={(text) => setFeedback(text)}
        error={save.fields.feedback ?? giveBack.fields.feedback}
      />
      {mine !== null && mine.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            {t.comments}
          </summary>
          <ul className="grid gap-2 pt-2">
            {mine.map((text) => (
              <li key={text}>
                <button
                  type="button"
                  className="border-line hover:bg-soft min-h-11 w-full rounded-xl border px-3 py-2 text-left break-words"
                  onClick={() =>
                    setFeedback((now) => (now.trim() === '' ? text : `${now.trimEnd()}\n${text}`))
                  }
                >
                  {plain(text)}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {message && <Notice>{message}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={save.busy || giveBack.busy}>
          {t.save}
        </Button>
        <Button look="plain" onClick={giveBack.run} disabled={save.busy || giveBack.busy}>
          {t.giveBack}
        </Button>
      </div>
    </form>
  );
}

export function OpenAnswers({ id }: { id: string }) {
  const [review, error] = useLoad((signal) => grading.answers(id, signal), id);
  return (
    <section className="grid gap-6">
      <Back />
      {error && <Notice>{error}</Notice>}
      {review === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : (
        <AnswersForm review={review} />
      )}
    </section>
  );
}

function AnswersForm({ review }: { review: AnswerReview }) {
  const say = useSay();
  const [rows, setRows] = useState(() =>
    review.answers.map((a) => ({
      id: a.id,
      points: a.points ?? ('' as number | ''),
      comment: a.comment,
      met: a.criteria.filter((c) => c.met).map((c) => c.id),
    })),
  );
  const [reason, setReason] = useState('');
  const released = review.answers.some((a) => a.released);
  const save = useSubmit(async () => {
    await grading.gradeAnswers(review.id, { answers: rows, reason });
    await goOn(review.id);
  });
  const set = (at: number, next: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((r, i) => (i === at ? { ...r, ...next } : r)));

  return (
    <form className="grid gap-6" onSubmit={save.onSubmit} noValidate>
      <header>
        <PageTitle>{nameOf(review.student)}</PageTitle>
        <p className="text-lg">{review.title}</p>
        <p className="text-muted">
          {t.attempt(review.attempt)} · {t.handed(when(review.at))}
        </p>
        {review.percent !== null && released && (
          <p className="font-semibold">{t.already(texts.percent(review.percent))}</p>
        )}
      </header>
      {review.answers.map((a, i) => {
        const row = rows[i];
        if (!row) return null;
        return (
          <section key={a.id} className={`${card} items-start lg:grid-cols-[3fr_2fr] lg:gap-8`}>
            <div className="grid min-w-0 gap-5">
              <div className="text-lg">
                <Stem prompt={a.prompt} />
              </div>
              <div className="bg-soft grid gap-2 rounded-xl p-4">
                <p className="font-semibold">{t.answer}</p>
                <Given response={a.response} />
              </div>
              {a.model && (
                <details>
                  <summary className="min-h-11 cursor-pointer font-semibold">{t.model}</summary>
                  <RichText text={a.model} />
                </details>
              )}
            </div>
            <div className="grid min-w-0 gap-5">
              {a.criteria.length === 0 ? (
                <CriteriaList criteria={[]} />
              ) : (
                <fieldset>
                  <legend className="mb-2 font-semibold">{t.met}</legend>
                  {a.criteria.map((c) => (
                    <Check
                      key={c.id}
                      checked={row.met.includes(c.id)}
                      onChange={(e) => {
                        const met = e.target.checked
                          ? [...row.met, c.id]
                          : row.met.filter((x) => x !== c.id);
                        // Propone la suma; el docente puede escribir otro puntaje
                        const points = a.criteria
                          .filter((x) => met.includes(x.id))
                          .reduce((sum, x) => sum + x.points, 0);
                        set(i, { met, points });
                      }}
                    >
                      {t.criterion(c.text, c.points)}
                    </Check>
                  ))}
                </fieldset>
              )}
              <Field
                label={t.points(a.max)}
                type="number"
                min={0}
                max={a.max}
                step="any"
                className="max-w-40 text-xl font-semibold tabular-nums"
                value={row.points}
                onChange={(e) =>
                  set(i, { points: e.target.value === '' ? '' : Number(e.target.value) })
                }
                error={save.fields[`answers.${String(i)}.points`] ?? save.fields[`points.${a.id}`]}
              />
              <TextEditor
                media
                label={say(t.feedback)}
                hint={t.feedbackHint}
                rows={3}
                maxLength={2000}
                value={row.comment}
                onChange={(text) => set(i, { comment: text })}
                error={save.fields[`answers.${String(i)}.comment`]}
              />
            </div>
          </section>
        );
      })}
      {released && (
        <Field
          label={t.reason}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={save.fields.reason}
        />
      )}
      {(save.message ?? save.fields.answers) && (
        <Notice>{save.message ?? save.fields.answers}</Notice>
      )}
      <Button type="submit" className="justify-self-start" disabled={save.busy}>
        {t.save}
      </Button>
    </form>
  );
}

/** Lo que respondió: un texto, un desarrollo paso a paso o su voz. */
function Given({ response }: { response: Record<string, unknown> }) {
  if (typeof response.recording === 'string') return <Recording file={response.recording} />;
  if (Array.isArray(response.lines)) {
    return (
      <>
        <ol className="grid list-decimal gap-1 pl-6 text-lg">
          {response.lines.map((line, i) => (
            <li key={i}>
              <Formula text={String(line)} />
            </li>
          ))}
        </ol>
        {typeof response.final === 'string' && response.final !== '' && (
          <p className="text-lg">
            <span className="font-semibold">{t.final}:</span> <Formula text={response.final} />
          </p>
        )}
      </>
    );
  }
  return (
    <p className="text-lg break-words whitespace-pre-wrap">
      {typeof response.text === 'string' ? response.text : ''}
    </p>
  );
}

function Recording({ file }: { file: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const open = useSubmit(async () => setUrl(await grading.recording(file)));
  if (url) return <Listen source={url} label={t.answer} />;
  return (
    <>
      <Button
        look="plain"
        className="flex items-center gap-2 justify-self-start"
        onClick={open.run}
        disabled={open.busy}
      >
        <Volume2 aria-hidden="true" className="size-6" /> {t.listen}
      </Button>
      {open.message && <Notice>{open.message}</Notice>}
    </>
  );
}

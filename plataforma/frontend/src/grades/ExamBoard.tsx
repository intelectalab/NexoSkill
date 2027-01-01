import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useEffect, useState } from 'react';

import { fromLocal, toLocal, when } from '../dates';
import { useMay } from '../permissions';
import { numberOrEmpty } from '../questions/kinds/define';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { clock } from '../ui/useClock';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { exam, type ExamPerson, type ExamState } from './api';
import { examTexts } from './examTexts';
import { texts } from './texts';
import { WriteMissing } from './WriteMissing';

const t = examTexts.board;
const cell = 'border-line border-b px-3 py-3 align-middle';
/** Mientras alguien rinde, cada cuánto se vuelve a mirar. */
const EVERY = 10_000;

interface At {
  course: string;
  item: string;
}

/** Un examen para su docente: cómo va cada quien, y después qué dice cada pregunta. */
export function ExamBoard({ courseId, itemId }: { courseId: string; itemId: string }) {
  const say = useSay();
  const at = { course: courseId, item: itemId };
  const [state, error, setState] = useLoad((signal) => exam.get(courseId, itemId, signal), itemId);
  const [tab, setTab] = useState<keyof typeof t.tabs>('people');
  const live = state?.students.some((s) => s.last?.status === 'IN_PROGRESS') ?? false;
  useEffect(() => {
    if (!live || tab !== 'people') return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      // Si una vuelta falla, la siguiente lo intenta otra vez
      exam.get(courseId, itemId, controller.signal).then(setState, () => undefined);
    }, EVERY);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, tab, courseId, itemId, setState]);
  return (
    <Loaded value={state} error={error}>
      {(shown) => (
        <div className="grid gap-5">
          <div className="flex flex-wrap gap-2.5">
            {(Object.keys(t.tabs) as (keyof typeof t.tabs)[]).map((name) => (
              <Button
                key={name}
                look={tab === name ? 'main' : 'plain'}
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {say(t.tabs[name])}
              </Button>
            ))}
          </div>
          {tab === 'people' ? (
            <People state={shown} onChange={setState} at={at} />
          ) : (
            <Analysis at={at} />
          )}
        </div>
      )}
    </Loaded>
  );
}

type Open =
  { what: 'except' | 'code' } | { what: 'close' | 'log'; person: ExamPerson; attempt: string };

function People({
  state,
  onChange,
  at,
}: {
  state: ExamState;
  onChange: (next: ExamState) => void;
  at: At;
}) {
  const say = useSay();
  const may = useMay('grades.change');
  const edits = useMay('courses.edit');
  const [chosen, setChosen] = useState<string[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const { students } = state;
  const running = students.filter((s) => s.last?.status === 'IN_PROGRESS').length;
  const done = students.filter((s) => s.last && s.last.status !== 'IN_PROGRESS').length;
  const close = () => setOpen(null);
  const saved = (next: ExamState) => {
    onChange(next);
    setChosen([]);
    close();
  };
  if (students.length === 0) return <Empty>{say(t.empty)}</Empty>;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-lg font-semibold">{say(t.done(done, students.length))}</p>
          {running > 0 && <p>{t.running(running)}</p>}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <WriteMissing {...at} left={students.length - done} />
          {may && (
            <Button
              look="plain"
              disabled={chosen.length === 0}
              aria-describedby="excepcion"
              onClick={() => setOpen({ what: 'except' })}
            >
              {t.except(chosen.length)}
            </Button>
          )}
          {edits && (
            <Button look="plain" onClick={() => setOpen({ what: 'code' })}>
              {state.has_code ? t.changeCode : t.setCode}
            </Button>
          )}
        </div>
      </div>
      {may && (
        <p id="excepcion" className="text-muted">
          {say(t.exceptHint)}
        </p>
      )}
      <div
        role="region"
        aria-label={say(t.title)}
        tabIndex={0}
        className="sheeted relative overflow-x-auto"
      >
        <table className="w-full min-w-3xl border-separate border-spacing-0 text-left">
          <thead className="text-muted text-[0.9375rem]">
            <tr>
              {may && (
                <th scope="col" className={`${cell} w-12`}>
                  <input
                    type="checkbox"
                    aria-label={say(t.all)}
                    className="accent-brand size-5"
                    checked={chosen.length === students.length}
                    onChange={(e) => setChosen(e.target.checked ? students.map((s) => s.id) : [])}
                  />
                </th>
              )}
              {[say(t.student), t.state, t.answered, t.time, t.outs, t.grade].map((name) => (
                <th key={name} scope="col" className={`${cell} font-semibold`}>
                  {name}
                </th>
              ))}
              {may && (
                <th scope="col" className={cell}>
                  <span className="sr-only">{t.actions}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {students.map((s) => (
              <Row
                key={s.id}
                person={s}
                may={may}
                chosen={chosen.includes(s.id)}
                onChoose={(on) =>
                  setChosen(on ? [...chosen, s.id] : chosen.filter((id) => id !== s.id))
                }
                onOpen={(what, attempt) => setOpen({ what, person: s, attempt })}
              />
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted">{t.clue}</p>
      {open?.what === 'except' && (
        <Except state={state} chosen={chosen} at={at} onClose={close} onDone={saved} />
      )}
      {open?.what === 'code' && <Code state={state} at={at} onClose={close} onDone={saved} />}
      {open?.what === 'close' && (
        <Shut person={open.person} attempt={open.attempt} at={at} onClose={close} onDone={saved} />
      )}
      {open?.what === 'log' && (
        <Log person={open.person} attempt={open.attempt} at={at} onClose={close} />
      )}
    </>
  );
}

function Row({
  person,
  may,
  chosen,
  onChoose,
  onOpen,
}: {
  person: ExamPerson;
  may: boolean;
  chosen: boolean;
  onChoose: (on: boolean) => void;
  onOpen: (what: 'close' | 'log', attempt: string) => void;
}) {
  const say = useSay();
  const { last, exception: own } = person;
  const why = last?.reason ? t.reasons[last.reason] : undefined;
  const outs = last ? last.exits + last.cuts : 0;
  return (
    <tr>
      {may && (
        <td className={cell}>
          <input
            type="checkbox"
            aria-label={t.choose(person.name)}
            className="accent-brand size-5"
            checked={chosen}
            onChange={(e) => onChoose(e.target.checked)}
          />
        </td>
      )}
      <th scope="row" className={`${cell} font-semibold break-words`}>
        {person.name}
        {own && (
          <span className="text-muted block text-[0.9375rem] font-normal">
            {[
              own.extra_percent > 0 && t.own.percent(own.extra_percent),
              own.extra_attempts > 0 && t.own.attempts(own.extra_attempts),
              own.closes_at && t.own.until(when(own.closes_at)),
              own.reason,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        )}
      </th>
      <td className={cell}>
        <span className={last?.status === 'IN_PROGRESS' ? 'text-brand-ink font-semibold' : ''}>
          {t.states[last?.status ?? 'NONE']}
        </span>
        {last && (why ?? last.number > 1) && (
          <span className="text-muted block text-[0.9375rem]">
            {say([last.number > 1 && t.attempt(last.number), why].filter(Boolean).join(', '))}
          </span>
        )}
      </td>
      <td className={`${cell} tabular-nums`}>
        {last ? `${String(last.answered)} / ${String(last.total)}` : '—'}
      </td>
      <td className={`${cell} tabular-nums`}>
        {last?.seconds_left != null
          ? t.left(clock(last.seconds_left))
          : last?.finished_at
            ? when(last.finished_at)
            : '—'}
      </td>
      <td className={cell}>
        {last === null || outs === 0 ? (
          '—'
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            {[last.exits > 0 && t.exits(last.exits), last.cuts > 0 && t.cuts(last.cuts)]
              .filter(Boolean)
              .join(', ')}
            <Button
              look="plain"
              aria-label={t.logOf(person.name)}
              onClick={() => onOpen('log', last.id)}
            >
              {t.log}
            </Button>
          </span>
        )}
      </td>
      <td className={`${cell} tabular-nums`}>
        {last?.percent != null ? texts.quiz.good(last.percent) : '—'}
      </td>
      {may && (
        <td className={cell}>
          {last?.status === 'IN_PROGRESS' && (
            <Button
              look="plain"
              aria-label={t.closeOf(person.name)}
              onClick={() => onOpen('close', last.id)}
            >
              {t.close}
            </Button>
          )}
        </td>
      )}
    </tr>
  );
}

interface DialogProps {
  at: At;
  onClose: () => void;
  onDone: (next: ExamState) => void;
}

function Except({
  state,
  chosen,
  at,
  onClose,
  onDone,
}: DialogProps & { state: ExamState; chosen: string[] }) {
  const people = state.students.filter((s) => chosen.includes(s.id));
  const first = people[0]?.exception;
  const [percent, setPercent] = useState<number | ''>(first?.extra_percent ?? 0);
  const [attempts, setAttempts] = useState<number | ''>(first?.extra_attempts ?? 0);
  const [until, setUntil] = useState(first?.closes_at ?? null);
  const [reason, setReason] = useState(first?.reason ?? '');
  const send = async (nothing: boolean) =>
    onDone(
      await exam.except(at.course, at.item, {
        student_ids: chosen,
        extra_percent: nothing ? 0 : Number(percent),
        extra_attempts: nothing ? 0 : Number(attempts),
        closes_at: nothing ? null : until,
        reason: nothing ? '' : reason,
      }),
    );
  const save = useSubmit(() => send(false));
  const clear = useSubmit(() => send(true));
  const busy = save.busy || clear.busy;
  const message = save.message ?? clear.message ?? save.fields.student_ids;
  return (
    <Dialog title={t.exceptTitle} onClose={onClose}>
      <form className="grid gap-5" noValidate onSubmit={save.onSubmit}>
        <p className="break-words">{people.map((s) => s.name).join('; ')}</p>
        {(state.minutes !== null || state.question_seconds) && (
          <Field
            label={t.percent}
            hint={
              state.minutes === null
                ? t.percentEach(state.question_seconds ?? 0)
                : t.percentHint(state.minutes)
            }
            type="number"
            min={0}
            max={300}
            value={percent}
            onChange={(e) => setPercent(numberOrEmpty(e.target.value))}
            error={save.fields.extra_percent}
          />
        )}
        <Field
          label={t.moreAttempts}
          type="number"
          min={0}
          max={10}
          value={attempts}
          onChange={(e) => setAttempts(numberOrEmpty(e.target.value))}
          error={save.fields.extra_attempts}
        />
        {state.closes_at !== null && (
          <Field
            label={t.until}
            hint={t.untilHint(when(state.closes_at))}
            type="datetime-local"
            value={toLocal(until)}
            onChange={(e) => setUntil(fromLocal(e.target.value))}
            error={save.fields.closes_at}
          />
        )}
        <Field
          label={t.reason}
          hint={t.reasonHint}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={save.fields.reason}
        />
        {message && <Notice>{message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            disabled={busy || (!Number(percent) && !Number(attempts) && until === null)}
          >
            {t.save}
          </Button>
          {people.some((s) => s.exception) && (
            <Button look="plain" onClick={clear.run} disabled={busy}>
              {t.clear}
            </Button>
          )}
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

function Code({ state, at, onClose, onDone }: DialogProps & { state: ExamState }) {
  const [code, setCode] = useState('');
  const save = useSubmit(async () => onDone(await exam.code(at.course, at.item, code)));
  const remove = useSubmit(async () => onDone(await exam.code(at.course, at.item, null)));
  return (
    <Dialog title={t.codeTitle} onClose={onClose}>
      <form className="grid gap-5" noValidate onSubmit={save.onSubmit}>
        <Field
          label={examTexts.form.code}
          hint={`${examTexts.form.codeHint} ${t.codeHint}`}
          maxLength={40}
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={save.fields.code}
        />
        {(save.message ?? remove.message) && <Notice>{save.message ?? remove.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={code.trim() === '' || save.busy || remove.busy}>
            {t.saveCode}
          </Button>
          {state.has_code && (
            <Button look="plain" onClick={remove.run} disabled={save.busy || remove.busy}>
              {t.noCode}
            </Button>
          )}
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

function Shut({
  person,
  attempt,
  at,
  onClose,
  onDone,
}: DialogProps & { person: ExamPerson; attempt: string }) {
  const [reason, setReason] = useState('');
  const save = useSubmit(async () => onDone(await exam.close(at.course, at.item, attempt, reason)));
  return (
    <Dialog title={t.closeTitle(person.name)} onClose={onClose}>
      <form className="grid gap-5" noValidate onSubmit={save.onSubmit}>
        <p>{t.closeDetail}</p>
        <Field
          label={t.closeReason}
          required
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={save.fields.reason}
        />
        {save.message && <Notice>{save.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={reason.trim() === '' || save.busy}>
            {t.closeYes}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

function Log({
  person,
  attempt,
  at,
  onClose,
}: Omit<DialogProps, 'onDone'> & { person: ExamPerson; attempt: string }) {
  const [events, error] = useLoad(
    (signal) => exam.events(at.course, at.item, attempt, signal),
    attempt,
  );
  return (
    <Dialog title={t.logTitle(person.name)} onClose={onClose}>
      <Loaded value={events} error={error}>
        {(list) => (
          <ol className="divide-line divide-y">
            {list.map((e, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-3 py-2">
                <span className="font-semibold">{t.events[e.kind]}</span>
                <span className="text-muted tabular-nums">
                  {new Date(e.at).toLocaleTimeString('es-PE')}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Loaded>
      <p className="text-muted mt-4">{t.clue}</p>
    </Dialog>
  );
}

const a = examTexts.analysis;

function Analysis({ at }: { at: At }) {
  const say = useSay();
  const [data, error] = useLoad((signal) => exam.analysis(at.course, at.item, signal), at.item);
  return (
    <Loaded value={data} error={error}>
      {({ enough, questions }) =>
        questions.length === 0 ? (
          <Empty>{a.none}</Empty>
        ) : (
          <>
            <p>{say(a.first)}</p>
            <div
              role="region"
              aria-label={t.tabs.questions}
              tabIndex={0}
              className="sheeted relative overflow-x-auto"
            >
              <table className="w-full min-w-3xl border-separate border-spacing-0 text-left">
                <thead className="text-muted text-[0.9375rem]">
                  <tr>
                    {[a.question, a.answers, a.right, a.tells, a.chosen].map((name) => (
                      <th key={name} scope="col" className={`${cell} font-semibold`}>
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {questions.map((x) => (
                    <tr key={x.id}>
                      <th scope="row" className={`${cell} max-w-sm font-normal`}>
                        <span className="line-clamp-2 break-words">{plain(x.stem)}</span>
                      </th>
                      <td className={`${cell} tabular-nums`}>{x.answers}</td>
                      {x.right === null || x.tells === null ? (
                        <td className={`${cell} text-muted`} colSpan={3}>
                          <b className="text-ink">{a.wrong(x.wrong, x.answers)}</b>
                          <span className="block text-[0.9375rem]">{a.few(enough)}</span>
                        </td>
                      ) : (
                        <>
                          <td className={`${cell} tabular-nums`}>{x.right} %</td>
                          <td className={cell}>
                            <span
                              className={x.tells < 10 ? 'text-bad font-semibold' : 'font-semibold'}
                            >
                              {a.level(x.tells)}
                            </span>
                            <span className="text-muted block text-[0.9375rem] tabular-nums">
                              {a.points(x.tells)}
                            </span>
                          </td>
                          <td className={`${cell} break-words`}>
                            {x.chosen
                              ? `${plain(x.chosen.text)} (${String(x.chosen.percent)} %)`
                              : '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-muted">{a.help}</p>
          </>
        )
      }
    </Loaded>
  );
}

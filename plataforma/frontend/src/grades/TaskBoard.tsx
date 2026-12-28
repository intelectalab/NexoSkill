import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { fromLocal, toLocal, when } from '../dates';
import { useMay } from '../permissions';
import { numberOrEmpty } from '../questions/kinds/define';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Status, type Tone } from '../ui/Status';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Board, taskBoard, type Team } from './api';
import { texts } from './texts';
import { WriteMissing } from './WriteMissing';

const t = texts.board;
const workTone: Record<keyof typeof t.states, Tone> = {
  NONE: 'plain',
  DRAFT: 'plain',
  SUBMITTED: 'warn',
  RETURNED: 'bad',
  GRADED: 'ok',
};

/** Una tarea para su docente: quién entregó, quién tiene más plazo y con quién trabaja cada uno. */
export function TaskBoard({ courseId, itemId }: { courseId: string; itemId: string }) {
  const [board, error, setBoard] = useLoad(
    (signal) => taskBoard.get(courseId, itemId, signal),
    itemId,
  );
  return (
    <Loaded value={board} error={error}>
      {(shown) => (
        <Shown board={shown} onChange={setBoard} at={{ course: courseId, item: itemId }} />
      )}
    </Loaded>
  );
}

interface At {
  course: string;
  item: string;
}

function Shown({ board, onChange, at }: { board: Board; onChange: (next: Board) => void; at: At }) {
  const say = useSay();
  const may = useMay('grades.change');
  const [chosen, setChosen] = useState<string[]>([]);
  const [open, setOpen] = useState<'more' | 'teams' | null>(null);
  const teamOf = Object.fromEntries(
    board.teams.flatMap((team) => team.members.map((m) => [m, team.name])),
  );
  const handed = board.students.filter((s) => s.work_id !== null).length;
  const alone = board.students.filter((s) => teamOf[s.id] === undefined).length;
  const cell = 'border-line border-b px-3 py-3 align-middle';
  const extends_ = may && board.due_at !== null;
  const done = (next: Board) => {
    onChange(next);
    setOpen(null);
    setChosen([]);
  };

  if (board.students.length === 0) return <Empty>{say(t.empty)}</Empty>;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-lg font-semibold">
            {board.due_at ? t.due(when(board.due_at)) : texts.task.noDue}
          </p>
          <p>{say(t.handed(handed, board.students.length))}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <WriteMissing {...at} left={board.students.length - handed} />
          {may && (
            <>
              {extends_ && (
                <Button
                  look="plain"
                  disabled={chosen.length === 0}
                  aria-describedby="prorroga"
                  onClick={() => setOpen('more')}
                >
                  {t.more(chosen.length)}
                </Button>
              )}
              {board.by_team && <Button onClick={() => setOpen('teams')}>{t.makeTeams}</Button>}
            </>
          )}
        </div>
      </div>
      {extends_ && (
        <p id="prorroga" className="text-muted">
          {say(t.moreHint)}
        </p>
      )}
      {board.by_team && alone > 0 && (
        <p className="bg-soft rounded-xl p-4">{say(t.alone(alone))}</p>
      )}
      <div
        role="region"
        aria-label={say(t.title)}
        tabIndex={0}
        className="sheeted relative overflow-x-auto"
      >
        <table className="w-full min-w-2xl border-separate border-spacing-0 text-left">
          <thead className="text-muted text-[15px]">
            <tr>
              {extends_ && (
                <th scope="col" className={`${cell} w-12`}>
                  <input
                    type="checkbox"
                    aria-label={say(t.all)}
                    className="accent-brand size-5"
                    checked={chosen.length === board.students.length}
                    onChange={(e) =>
                      setChosen(e.target.checked ? board.students.map((s) => s.id) : [])
                    }
                  />
                </th>
              )}
              <th scope="col" className={`${cell} font-semibold`}>
                {say(t.student)}
              </th>
              {board.by_team && (
                <th scope="col" className={`${cell} font-semibold`}>
                  {t.team}
                </th>
              )}
              <th scope="col" className={`${cell} font-semibold`}>
                {t.work}
              </th>
              <th scope="col" className={`${cell} font-semibold`}>
                {t.until}
              </th>
              <th scope="col" className={cell}>
                <span className="sr-only">{t.actions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {board.students.map((s) => (
              <tr key={s.id}>
                {extends_ && (
                  <td className={cell}>
                    <input
                      type="checkbox"
                      aria-label={t.choose(s.name)}
                      className="accent-brand size-5"
                      checked={chosen.includes(s.id)}
                      onChange={(e) =>
                        setChosen(
                          e.target.checked ? [...chosen, s.id] : chosen.filter((x) => x !== s.id),
                        )
                      }
                    />
                  </td>
                )}
                <th scope="row" className={`${cell} font-semibold break-words`}>
                  {s.name}
                </th>
                {board.by_team && <td className={cell}>{teamOf[s.id] ?? '—'}</td>}
                <td className={cell}>
                  <Status tone={workTone[s.status ?? 'NONE']}>
                    {t.states[s.status ?? 'NONE']}
                  </Status>
                  {s.work_id !== null && s.late_days > 0 && (
                    <span className="text-warn block font-semibold">
                      {texts.queue.late(s.late_days)}
                    </span>
                  )}
                </td>
                <td className={cell}>
                  {s.extension ? (
                    <>
                      <span className="block font-semibold">{when(s.extension.due_at)}</span>
                      {s.extension.reason && (
                        <span className="text-muted block text-[15px] break-words">
                          {s.extension.reason}
                        </span>
                      )}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td className={cell}>
                  {s.work_id !== null && (
                    <Link
                      to={`/por-calificar/tarea/${s.work_id}`}
                      aria-label={`${s.status === 'SUBMITTED' ? t.grade : t.see}: ${s.name}`}
                      className={`rounded-button inline-flex min-h-11 items-center px-4 font-semibold no-underline ${s.status === 'SUBMITTED' ? 'bg-brand text-on-brand' : 'border-line hover:bg-soft border-2'}`}
                    >
                      {s.status === 'SUBMITTED' ? t.grade : t.see}
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open === 'more' && (
        <MoreTime
          board={board}
          chosen={chosen}
          at={at}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      )}
      {open === 'teams' && (
        <Teams board={board} at={at} onClose={() => setOpen(null)} onDone={done} />
      )}
    </div>
  );
}

interface DialogProps {
  board: Board;
  at: At;
  onClose: () => void;
  onDone: (next: Board) => void;
}

function MoreTime({ board, chosen, at, onClose, onDone }: DialogProps & { chosen: string[] }) {
  const say = useSay();
  const people = board.students.filter((s) => chosen.includes(s.id));
  const [first] = people;
  const [until, setUntil] = useState(first?.extension?.due_at ?? null);
  const [reason, setReason] = useState(first?.extension?.reason ?? '');
  const save = useSubmit(async () =>
    onDone(
      await taskBoard.extend(at.course, at.item, { student_ids: chosen, due_at: until, reason }),
    ),
  );
  const remove = useSubmit(async () =>
    onDone(
      await taskBoard.extend(at.course, at.item, { student_ids: chosen, due_at: null, reason: '' }),
    ),
  );
  return (
    <Dialog title={t.moreTitle} onClose={onClose}>
      <form
        className="grid gap-5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (until !== null) save.onSubmit(e);
        }}
      >
        <p className="break-words">{people.map((s) => s.name).join('; ')}</p>
        <Field
          label={t.newDate}
          hint={board.due_at ? t.dateHint(when(board.due_at)) : undefined}
          type="datetime-local"
          required
          value={toLocal(until)}
          onChange={(e) => setUntil(fromLocal(e.target.value))}
          error={save.fields.due_at ?? save.fields.student_ids}
        />
        <Field
          label={t.reason}
          hint={say(t.reasonHint)}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={save.fields.reason}
        />
        {(save.message ?? remove.message) && <Notice>{save.message ?? remove.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={until === null || save.busy || remove.busy}>
            {t.give}
          </Button>
          {people.some((s) => s.extension) && (
            <Button look="plain" onClick={remove.run} disabled={save.busy || remove.busy}>
              {t.takeBack}
            </Button>
          )}
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Reparte a todos en grupos parejos: con 10 y grupos de 4 salen de 4, 3 y 3. */
export function shuffled(ids: string[], size: number, random = Math.random): Team[] {
  const left = [...ids];
  for (let i = left.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [left[i], left[j]] = [left[j] ?? '', left[i] ?? ''];
  }
  const count = Math.max(1, Math.ceil(left.length / Math.max(1, size)));
  return Array.from({ length: count }, (_, n) => ({
    name: t.teamName(n + 1),
    members: left.filter((_, i) => i % count === n),
  }));
}

function Teams({ board, at, onClose, onDone }: DialogProps) {
  const say = useSay();
  const ids = board.students.map((s) => s.id);
  // Quien ya no está en el curso sale de su grupo
  const [teams, setTeams] = useState<Team[]>(
    board.teams.map((team) => ({ ...team, members: team.members.filter((m) => ids.includes(m)) })),
  );
  const [size, setSize] = useState<number | ''>(4);
  const place = (student: string, to: number | null) =>
    setTeams(
      teams.map((team, n) => ({
        ...team,
        members: [...team.members.filter((m) => m !== student), ...(n === to ? [student] : [])],
      })),
    );
  const save = useSubmit(async () =>
    onDone(
      await taskBoard.group(
        at.course,
        at.item,
        teams.map(({ name, members }) => ({ name, members })),
      ),
    ),
  );
  const options = {
    '': t.noTeam,
    ...Object.fromEntries(teams.map((team, n) => [String(n), team.name || t.teamName(n + 1)])),
  };
  return (
    <Dialog title={t.makeTeams} size="wide" onClose={onClose}>
      <form className="grid gap-5" noValidate onSubmit={save.onSubmit}>
        <p className="text-muted">{say(t.teamsHint)}</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field
            label={t.size}
            type="number"
            min={2}
            max={20}
            className="max-w-32"
            value={size}
            onChange={(e) => setSize(numberOrEmpty(e.target.value))}
          />
          <Button
            look="plain"
            disabled={Number(size) < 1}
            onClick={() => setTeams(shuffled(ids, Number(size)))}
          >
            {t.random}
          </Button>
          <Button
            look="plain"
            onClick={() =>
              setTeams([...teams, { name: t.teamName(teams.length + 1), members: [] }])
            }
          >
            {t.addTeam}
          </Button>
        </div>
        {teams.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {teams.map((team, n) => (
              <Field
                key={n}
                label={t.nameOf(n + 1, team.members.length)}
                maxLength={60}
                value={team.name}
                onChange={(e) =>
                  setTeams(teams.map((x, i) => (i === n ? { ...x, name: e.target.value } : x)))
                }
              />
            ))}
          </div>
        )}
        <ul className="sheet divide-line divide-y">
          {board.students.map((s) => {
            const now = teams.findIndex((team) => team.members.includes(s.id));
            return (
              <li key={s.id} className="py-2">
                <Select
                  label={s.name}
                  options={options}
                  value={now === -1 ? '' : String(now)}
                  onChange={(e) =>
                    place(s.id, e.target.value === '' ? null : Number(e.target.value))
                  }
                />
              </li>
            );
          })}
        </ul>
        {(save.message ?? save.fields.teams) && (
          <Notice>{save.message ?? save.fields.teams}</Notice>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={save.busy}>
            {t.saveTeams}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

import { useState } from 'react';

import { plainDay } from '../dates';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import type { Classroom, RoomTask } from './api';
import { kids } from './api';
import { gameNames } from './games/generators';
import { stopsOf, type WorldId, worldIds, worlds } from './games/worlds';
import { staffTexts } from './texts';

const t = staffTexts.games;
const box = 'bg-surface border-muted min-h-12 w-full rounded-xl border px-4';

/** Los juegos que quien enseña deja a su aula. */
export function RoomGames({ classroom, onClose }: { classroom: Classroom; onClose: () => void }) {
  const { id, name } = classroom;
  const [data, error, setData] = useLoad((signal) => kids.games(id, signal), id);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = useSubmit(async () => {
    if (removing) setData(await kids.unassign(id, removing));
    setRemoving(null);
  });
  const nameOf = (task: RoomTask, age: number) => {
    const game = stopsOf(age, task.world)[task.stop - 1]?.game;
    return `${worlds[task.world]}: ${game ? gameNames[game] : t.game(task.stop)}`;
  };
  return (
    <Dialog title={`${t.title}: ${name}`} onClose={onClose} wide>
      <Loaded value={data} error={error}>
        {(room) => (
          <div className="grid gap-5">
            <p className="text-muted">{t.detail}</p>
            {remove.message && <Notice>{remove.message}</Notice>}
            {room.tasks.length === 0 && <p>{t.empty}</p>}
            <ul className="divide-line grid divide-y">
              {room.tasks.map((task) => (
                <li key={task.id} className="grid gap-2 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold">{nameOf(task, room.age_group)}</h3>
                      <p className="text-muted text-[15px]">{t.until(plainDay(task.due_on))}</p>
                    </div>
                    {removing === task.id ? (
                      <Button onClick={remove.run} disabled={remove.busy}>
                        {t.removeYes}
                      </Button>
                    ) : (
                      <Button
                        look="plain"
                        aria-label={`${t.remove}: ${nameOf(task, room.age_group)}`}
                        onClick={() => setRemoving(task.id)}
                      >
                        {t.remove}
                      </Button>
                    )}
                  </div>
                  <p>{t.done(task.children - task.missing.length, task.children)}</p>
                  {task.missing.length > 0 && (
                    <details>
                      <summary className="text-brand-ink min-h-11 cursor-pointer content-center font-semibold">
                        {t.missing}
                      </summary>
                      <p className="break-words">{task.missing.join(', ')}</p>
                    </details>
                  )}
                </li>
              ))}
            </ul>
            {adding ? (
              <Assign
                room={id}
                age={room.age_group}
                today={room.today}
                onDone={(next) => {
                  setData(next);
                  setAdding(false);
                }}
                onCancel={() => setAdding(false)}
              />
            ) : (
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => setAdding(true)}>{t.add}</Button>
                <Button look="plain" onClick={onClose}>
                  {staffTexts.finish}
                </Button>
              </div>
            )}
          </div>
        )}
      </Loaded>
    </Dialog>
  );
}

const inDays = (day: string, days: number) => {
  const at = new Date(`${day}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

function Assign({
  room,
  age,
  today,
  onDone,
  onCancel,
}: {
  room: string;
  age: number;
  today: string;
  onDone: (next: Awaited<ReturnType<typeof kids.assign>>) => void;
  onCancel: () => void;
}) {
  const [world, setWorld] = useState<WorldId>('num');
  const [stop, setStop] = useState(1);
  const [due, setDue] = useState(() => inDays(today, 3));
  const form = useSubmit(async () => onDone(await kids.assign(room, { world, stop, due_on: due })));
  return (
    <form onSubmit={form.onSubmit} className="bg-soft grid gap-4 rounded-xl p-4" noValidate>
      {(form.message ?? form.fields.stop) && <Notice>{form.fields.stop ?? form.message}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 font-semibold">
          {t.world}
          <select
            className={`${box} font-normal`}
            value={world}
            onChange={(e) => {
              setWorld(e.target.value as WorldId);
              setStop(1);
            }}
          >
            {worldIds.map((w) => (
              <option key={w} value={w}>
                {worlds[w]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 font-semibold">
          {t.which}
          <select
            className={`${box} font-normal`}
            value={stop}
            onChange={(e) => setStop(Number(e.target.value))}
          >
            {stopsOf(age, world).map((s) => (
              <option key={s.stop} value={s.stop}>
                {s.stop}. {gameNames[s.game]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Field
        label={t.dueOn}
        type="date"
        min={today}
        value={due}
        onChange={(e) => setDue(e.target.value)}
        error={form.fields.due_on}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.busy}>
          {t.assign}
        </Button>
        <Button look="plain" onClick={onCancel}>
          {staffTexts.back}
        </Button>
      </div>
    </form>
  );
}

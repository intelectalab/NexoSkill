import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { dayOf } from '../dates';
import { asApiError } from '../http';
import { platformLeads } from '../leads/api';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { clientsApi, type TeamTask } from './clientsApi';
import { TaskForm, TaskLine } from './ClientTasks';
import { clientsTexts } from './clientsTexts';

const t = clientsTexts.tasks;
const kinds = { ALL: t.all, CLIENT: t.clients, LEAD: t.leads };
const box = 'border-line bg-surface rounded-2xl border p-5';

/** Lo prometido a clientes y a prospectos, por cuándo toca. */
export function TeamTasks() {
  const [data, error, setData] = useLoad(clientsApi.tasks, 'tasks');
  const [clients] = useLoad(clientsApi.all, 'clients');
  const [whose, setWhose] = useState<keyof typeof kinds>('ALL');
  const [now] = useState(() => new Date());
  const week = dayOf(new Date(now.getTime() + 7 * 86_400_000));
  const [adding, setAdding] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const again = async () => setData(await clientsApi.tasks(new AbortController().signal));
  const toggle = async (task: TeamTask) => {
    setDoing(task.id);
    setProblem(null);
    const body = { done: !task.done };
    try {
      await (task.whose === 'CLIENT'
        ? clientsApi.task(task.of.id, task.id, body)
        : platformLeads.put(task.of.id, 'tasks', task.id, body));
      await again();
    } catch (e) {
      setProblem(asApiError(e).message);
    }
    setDoing(null);
  };
  const list = (tasks: TeamTask[]) => (
    <ul className="divide-line divide-y">
      {tasks.map((task) => (
        <li key={task.id} className="flex items-center justify-between gap-3 py-3">
          <TaskLine
            task={task}
            busy={doing !== null}
            detail={`${task.of.name}, ${(task.whose === 'CLIENT' ? t.client : t.lead).toLowerCase()}`}
            onToggle={() => void toggle(task)}
          />
          <Link
            to={`/${task.whose === 'CLIENT' ? 'clientes' : 'prospectos'}/${task.of.id}`}
            aria-label={t.openOf(task.of.name)}
            className="text-brand-ink inline-flex min-h-11 items-center px-2 font-semibold underline"
          >
            {t.open}
          </Link>
        </li>
      ))}
    </ul>
  );
  const add = (
    <Button disabled={clients === null} onClick={() => setAdding(true)}>
      {t.add}
    </Button>
  );
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.about}</PageNote>
        </div>
        {add}
      </header>
      <div role="group" aria-label={t.show} className="flex flex-wrap gap-2">
        {(Object.keys(kinds) as (keyof typeof kinds)[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === whose}
            onClick={() => setWhose(k)}
            className="bg-soft aria-pressed:bg-side aria-pressed:text-side-ink rounded-button min-h-11 px-4 font-semibold"
          >
            {kinds[k]}
          </button>
        ))}
      </div>
      {problem && <Notice>{problem}</Notice>}
      <Loaded value={data} error={error}>
        {(all) => {
          const mine = all.filter((x) => whose === 'ALL' || x.whose === whose);
          const open = mine.filter((x) => !x.done);
          const done = mine.filter((x) => x.done);
          const today = dayOf(now);
          const groups: [string, TeamTask[]][] = [
            [t.late, open.filter((x) => x.on < today)],
            [t.today, open.filter((x) => x.on === today)],
            [t.week, open.filter((x) => x.on > today && x.on <= week)],
            [t.after, open.filter((x) => x.on > week)],
          ];
          return (
            <>
              {open.length === 0 && <Empty action={add}>{t.none}</Empty>}
              {groups
                .filter(([, tasks]) => tasks.length > 0)
                .map(([name, tasks]) => (
                  <section key={name} className={box}>
                    <h2 className="text-2xl font-bold">
                      {name} <span className="text-muted font-normal">{tasks.length}</span>
                    </h2>
                    {list(tasks)}
                  </section>
                ))}
              {done.length > 0 && (
                <details className={box}>
                  <summary className="min-h-11 cursor-pointer content-center font-semibold">
                    {t.done} ({done.length})
                  </summary>
                  {list(done)}
                </details>
              )}
            </>
          );
        }}
      </Loaded>
      {adding && clients && (
        <TaskForm
          client={null}
          choices={clients}
          onSaved={() => void again()}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
}

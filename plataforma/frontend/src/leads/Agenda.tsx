import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { dayOf, plainDay, shortDay } from '../dates';
import { asApiError } from '../http';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import type { LeadsApi, Todo } from './api';
import { titleOf } from './look';
import { texts, type Whose } from './texts';

const t = texts.agenda;

/** Lo que hay que hacer, por día: lo atrasado primero. */
export function Agenda({
  todos,
  api,
  whose,
  onChanged,
}: {
  todos: Todo[];
  api: LeadsApi;
  whose: Whose;
  onChanged: () => void;
}) {
  const [now] = useState(() => new Date());
  const [doing, setDoing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const done = async (todo: Todo) => {
    setDoing(todo.id);
    setProblem(null);
    try {
      await api.put(todo.lead.id, 'tasks', todo.id, { done: true });
      onChanged();
    } catch (e) {
      setProblem(asApiError(e).message);
    }
    setDoing(null);
  };
  if (todos.length === 0) return <Empty>{t.empty}</Empty>;
  return (
    <div className="border-line bg-surface grid gap-2 rounded-2xl border p-4 sm:p-5">
      {problem && <Notice>{problem}</Notice>}
      <ul className="divide-line divide-y">
        {todos.map((todo) => {
          const late = todo.on < dayOf(now);
          const who =
            whose === 'platform' && todo.lead.interest
              ? `${todo.lead.name}, ${todo.lead.interest}`
              : todo.lead.name;
          return (
            <li
              key={todo.id}
              className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-2 py-1.5 sm:grid-cols-[2.75rem_9rem_minmax(0,1fr)_auto]"
            >
              <label className="grid size-11 cursor-pointer place-items-center max-sm:row-span-2">
                <input
                  type="checkbox"
                  aria-label={t.done(t.with(todo.title, titleOf(todo.lead, whose)))}
                  className="accent-brand size-5"
                  checked={doing === todo.id}
                  disabled={doing !== null}
                  onChange={() => void done(todo)}
                />
              </label>
              <span className="font-bold" title={plainDay(todo.on)}>
                {shortDay(todo.on, now)}
                {todo.time && ` ${todo.time}`}
                {late && <span className="text-bad block text-[0.9375rem]">{t.late}</span>}
              </span>
              <Link
                to={`${api.path}/${todo.lead.id}`}
                className="flex min-h-11 items-center break-words no-underline hover:underline"
              >
                {t.with(todo.title, who)}
              </Link>
              {todo.url && (
                <a
                  href={todo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-ink inline-flex min-h-11 items-center px-2 font-semibold underline max-sm:col-start-2"
                >
                  {t.join}
                </a>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-muted">{t.about}</p>
    </div>
  );
}

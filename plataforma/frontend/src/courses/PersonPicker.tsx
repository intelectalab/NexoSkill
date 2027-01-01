import { useEffect, useState } from 'react';

import { api } from '../institution/api';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { courses, type Person } from './api';
import { texts } from './texts';
import { Cut } from '../ui/Cut';
import type { Listed } from '../ui/listed';

/** Buscar a alguien por nombre, correo o código y elegirlo. */
export function PersonPicker({
  role,
  label,
  exclude,
  action,
  onPick,
}: {
  role: 'STUDENT' | 'TEACHER';
  label: string;
  exclude: string[];
  action: string;
  onPick: (person: Person) => void;
}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Listed<Person> | null>(null);
  const [asking, setAsking] = useState<Person | null>(null);
  const say = useSay();

  useEffect(() => {
    if (query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      courses.people(role, query, controller.signal).then(setFound, () => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, role]);

  // Con menos de dos letras no se busca: lo encontrado antes ya no aplica
  const shown =
    query.trim().length < 2 ? null : (found?.filter((p) => !exclude.includes(p.id)) ?? null);

  return (
    <div className="grid gap-2">
      <Field
        label={label}
        type="search"
        value={query}
        maxLength={100}
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown !== null &&
        (shown.length === 0 ? (
          <p className="text-muted" role="status">
            {say(texts.people.noMatch)}
          </p>
        ) : (
          <>
            <ul className="border-line divide-line max-h-64 divide-y overflow-y-auto rounded-xl border">
              {shown.map((person) => (
                <li
                  key={person.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold break-words">
                      {person.last_name}, {person.first_name}
                    </span>
                    <span className="text-muted block break-all">
                      {person.code ?? person.email}
                    </span>
                    {person.needs_role && (
                      <span className="text-muted block">{say(texts.people.onlyStudent)}</span>
                    )}
                  </span>
                  <Button
                    look="plain"
                    aria-label={`${action}: ${person.first_name} ${person.last_name}`}
                    onClick={() => (person.needs_role ? setAsking(person) : onPick(person))}
                  >
                    {action}
                  </Button>
                </li>
              ))}
            </ul>
            <Cut shown={found?.length ?? 0} total={found?.total} narrows />
          </>
        ))}
      {asking && (
        <Confirm
          title={say(texts.people.giveRole)}
          detail={say(texts.people.giveRoleDetail(`${asking.first_name} ${asking.last_name}`))}
          action={say(texts.people.giveRoleYes)}
          onConfirm={async () => {
            await api.giveRole(asking.id, 'TEACHER');
            const chosen = { ...asking, needs_role: false };
            setFound((now) => now?.map((p) => (p.id === asking.id ? chosen : p)) ?? null);
            onPick(chosen);
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}

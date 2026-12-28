import { Empty } from '../../ui/Empty';
import { useState } from 'react';

import { PersonPicker } from '../../courses/PersonPicker';
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { asApiError } from '../../http';
import { api, type Child, type Person } from '../api';
import { texts } from '../texts';

const t = texts.family;

/** A quién mira una familia. Agregar no da acceso: falta que alguien confirme el parentesco. */
export function Children({
  person,
  onChanged,
}: {
  person: Person;
  onChanged: (next: Person) => void;
}) {
  const [relationship, setRelationship] = useState('');
  const [asking, setAsking] = useState<{ what: 'confirm' | 'remove'; child: Child } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const name = `${person.first_name} ${person.last_name}`;

  const add = (student: string) => {
    setProblem(null);
    api.addChild(person.id, student, relationship).then(onChanged, (e: unknown) => {
      const { fields, message } = asApiError(e);
      setProblem(Object.values(fields)[0] ?? message);
    });
  };

  return (
    <section className="border-line grid gap-4 border-b pb-6">
      <div>
        <h3 className="text-xl font-bold">{t.title}</h3>
        <p className="text-muted">{t.detail}</p>
      </div>
      {person.children.length === 0 ? (
        <Empty>{t.empty}</Empty>
      ) : (
        <ul className="border-line divide-line divide-y rounded-xl border">
          {person.children.map((child) => (
            <li key={child.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-semibold break-words">{child.name}</p>
                <p className="text-muted">
                  {t.relationships[child.relationship]} ·{' '}
                  <span className={child.confirmed ? 'text-ok' : 'text-warn font-semibold'}>
                    {child.confirmed ? t.confirmed : t.pending}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!child.confirmed && (
                  <Button
                    aria-label={`${t.confirm}: ${child.name}`}
                    onClick={() => setAsking({ what: 'confirm', child })}
                  >
                    {t.confirm}
                  </Button>
                )}
                <Button
                  look="plain"
                  aria-label={`${t.remove}: ${child.name}`}
                  onClick={() => setAsking({ what: 'remove', child })}
                >
                  {t.remove}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {problem && <Notice>{problem}</Notice>}
      <Select
        label={t.as}
        options={{ '': t.choose, ...t.relationships }}
        value={relationship}
        onChange={(e) => setRelationship(e.target.value)}
      />
      <PersonPicker
        role="STUDENT"
        label={t.find}
        exclude={person.children.map((c) => c.id)}
        action={t.add}
        onPick={(student) => add(student.id)}
      />
      {asking?.what === 'confirm' && (
        <Confirm
          title={t.confirmTitle(asking.child.name)}
          detail={[
            t.confirmDetail(name, asking.child.name),
            asking.child.adult && t.confirmAdult(asking.child.name),
          ]
            .filter(Boolean)
            .join(' ')}
          action={t.confirm}
          onConfirm={async () => onChanged(await api.confirmChild(person.id, asking.child.id))}
          onClose={() => setAsking(null)}
        />
      )}
      {asking?.what === 'remove' && (
        <Confirm
          title={t.removeTitle(asking.child.name)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => onChanged(await api.removeChild(person.id, asking.child.id))}
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
}

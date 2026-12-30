import { useState } from 'react';

import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { certificates } from './api';
import { MissingList } from './MyCertificates';
import { texts } from './texts';

const t = texts.course;

/** Desde Participantes: los que se entregan a mano y esta persona todavía no tiene. */
export function GiveByHand({
  courseId,
  person,
  onClose,
}: {
  courseId: string;
  person: { id: string; name: string };
  onClose: () => void;
}) {
  const [data, error, setData] = useLoad(
    (signal) => certificates.course(courseId, signal),
    courseId,
  );
  const [state, setState] = useState<{ busy: boolean; done: boolean; problem: string | null }>({
    busy: false,
    done: false,
    problem: null,
  });
  const give = (setting: string) => {
    setState({ busy: true, done: false, problem: null });
    certificates.give(courseId, setting, [person.id]).then(
      (next) => {
        setData(next);
        setState({ busy: false, done: true, problem: null });
      },
      (e: unknown) => setState({ busy: false, done: false, problem: asApiError(e).message }),
    );
  };
  return (
    <Dialog title={t.handTitle(person.name)} onClose={onClose}>
      <div className="grid gap-5">
        {state.problem && <Notice>{state.problem}</Notice>}
        <Loaded value={data} error={error}>
          {(shown) => {
            const left = shown.gives.flatMap((g) => {
              const row = shown.waiting.find(
                (w) => w.setting === g.id && w.student_id === person.id,
              );
              return g.delivery === 'HAND' && row ? [{ ...g, missing: row.missing }] : [];
            });
            return left.length === 0 ? (
              !state.done && <p className="text-muted">{t.handNone}</p>
            ) : (
              <ul className="sheet divide-line divide-y">
                {left.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-3 px-2 py-3">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="font-semibold break-words">{g.name}</p>
                      <MissingList missing={g.missing} />
                    </div>
                    {g.missing.length === 0 && (
                      <Button disabled={state.busy} onClick={() => give(g.id)}>
                        {t.give}
                        <span className="sr-only">: {g.name}</span>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            );
          }}
        </Loaded>
        <p role="status" className={state.done ? 'text-ok font-semibold' : 'sr-only'}>
          {state.done && t.handed}
        </p>
        <Cancel onClose={onClose}>{t.close}</Cancel>
      </div>
    </Dialog>
  );
}

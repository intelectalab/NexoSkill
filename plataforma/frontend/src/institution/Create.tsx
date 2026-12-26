import { useState } from 'react';

import { courses } from '../courses/api';
import { navigate } from '../router';
import type { Template } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import type { Me } from './api';
import { createsOf } from './creates';
import { texts } from './texts';

const t = texts.shell;
const row =
  'border-line hover:bg-soft rounded-xl border p-3 text-left font-semibold leading-tight break-words';

/** «+ Crear»: lo que esa persona puede crear. Una evaluación pregunta antes en qué curso va. */
export function Create({
  me,
  template,
  choosing = false,
  onClose,
}: {
  me: Me;
  template: Template | undefined;
  /** Empieza ya en «¿En qué curso?». */
  choosing?: boolean;
  onClose: () => void;
}) {
  const [asking, setAsking] = useState(choosing);
  const go = (path: string, open: boolean | string) => {
    onClose();
    navigate(path, { open });
  };
  return (
    <Dialog key={String(asking)} title={asking ? t.whichCourse : t.create} onClose={onClose}>
      <div className="grid gap-5">
        {asking ? (
          <Courses onPick={(id) => go(`/cursos/${id}`, false)} />
        ) : (
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {createsOf(me, template).map(({ kind, label, icon: Icon, path, open }) => (
              <li key={kind} className="grid">
                <button
                  type="button"
                  onClick={() => (path === null ? setAsking(true) : go(path, open))}
                  className={`grid min-h-20 content-start gap-2 ${row}`}
                >
                  <Icon aria-hidden="true" className="text-brand-ink size-6" strokeWidth={1.8} />
                  {label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-3">
          {asking && !choosing && (
            <Button look="plain" onClick={() => setAsking(false)}>
              {t.back}
            </Button>
          )}
          <Button look="plain" onClick={onClose}>
            {t.done}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Courses({ onPick }: { onPick: (id: string) => void }) {
  const [list, error] = useLoad((signal) => courses.list('', signal), 'crear');
  return (
    <Loaded value={list} error={error}>
      {(all) =>
        all.length === 0 ? (
          <p className="text-muted">{t.noCourses}</p>
        ) : (
          <ul className="grid gap-2">
            {all.map((c) => (
              <li key={c.id} className="grid">
                <button type="button" onClick={() => onPick(c.id)} className={row}>
                  {c.title}
                </button>
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

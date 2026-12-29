import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { when } from '../dates';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { scorm } from './api';
import { OpenPackage } from './PackageLook';
import { texts } from './texts';

const t = texts.results;

/** Para su docente: quién lo terminó, con qué puntaje y cuánto tardó. */
export function PackageResults({
  courseId,
  itemId,
  packageId,
  title,
}: {
  courseId: string;
  itemId: string;
  packageId: string | null;
  title: string;
}) {
  const say = useSay();
  const [looking, setLooking] = useState(false);
  const [people, error] = useLoad((signal) => scorm.results(courseId, itemId, signal), itemId);
  const cell = 'border-line border-b px-3 py-3';
  if (looking && packageId !== null)
    return (
      <OpenPackage
        courseId={courseId}
        packageId={packageId}
        title={title}
        onLeave={() => setLooking(false)}
      />
    );
  return (
    <div className="grid gap-5">
      {packageId !== null && (
        <Button look="plain" className="justify-self-start" onClick={() => setLooking(true)}>
          {t.look}
        </Button>
      )}
      <Loaded value={people} error={error}>
        {(list) => {
          const over = list.filter((p) => p.status === 'COMPLETED' || p.status === 'PASSED').length;
          return list.length === 0 ? (
            <Empty>{say(t.empty)}</Empty>
          ) : (
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{say(t.title)}</h2>
              <p>{say(t.count(over, list.length))}</p>
              <div
                role="region"
                aria-label={say(t.title)}
                tabIndex={0}
                className="sheeted overflow-x-auto"
              >
                <table className="w-full min-w-2xl border-separate border-spacing-0 text-left">
                  <thead className="text-muted text-[0.9375rem]">
                    <tr>
                      {t.columns.map((name) => (
                        <th key={name} scope="col" className={`${cell} font-semibold`}>
                          {say(name)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((p) => (
                      <tr key={p.id}>
                        <th scope="row" className={`${cell} font-semibold break-words`}>
                          {p.name}
                        </th>
                        <td className={cell}>{p.status ? texts.status[p.status] : t.none}</td>
                        <td className={`${cell} tabular-nums`}>
                          {p.percent === null ? '—' : `${String(Math.round(p.percent))} %`}
                        </td>
                        <td className={`${cell} tabular-nums`}>
                          {p.attempts === 0 ? '—' : texts.minutes(p.seconds)}
                        </td>
                        <td className={`${cell} tabular-nums`}>{p.attempts}</td>
                        <td className={cell}>{p.at ? when(p.at) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        }}
      </Loaded>
    </div>
  );
}

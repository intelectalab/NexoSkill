import { Empty } from '../ui/Empty';
import { useEffect, useState } from 'react';

import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { moodle, type Options } from './api';
import { texts } from './texts';

const t = texts.choose;

/** Un docente llegó desde su curso de Moodle a elegir qué poner ahí. */
export function ChooseForMoodle({ code, onLeave }: { code: string; onLeave: () => void }) {
  const [options, setOptions] = useState<Options | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    let here = true;
    moodle.options(code).then(
      (o) => here && setOptions(o),
      (e: unknown) => {
        const { fields, message } = asApiError(e);
        if (here) setError(fields['code'] ?? message);
      },
    );
    return () => {
      here = false;
    };
  }, [code]);

  return (
    <main className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] content-start gap-6 px-4 py-10 sm:px-6">
      {done ? (
        <div role="status" className="grid justify-items-start gap-4">
          <h1 className="text-3xl font-bold">{t.done}</h1>
          <p className="text-lg">{t.doneAbout}</p>
          <Button look="plain" onClick={onLeave}>
            {t.toCourses}
          </Button>
        </div>
      ) : (
        <>
          <h1 className="text-3xl font-bold">{t.title}</h1>
          <Loaded value={options} error={error}>
            {({ moodle: name, courses }) => (
              <>
                <p className="text-muted max-w-[66ch]">{t.about(name)}</p>
                {courses.length === 0 && <Empty>{t.none}</Empty>}
                {courses.map((course) => (
                  <section key={course.id} className="grid gap-2">
                    <h2 className="text-xl font-bold">{course.title}</h2>
                    <ul className="sheet divide-line divide-y">
                      {course.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                        >
                          <div className="min-w-0 flex-1 basis-48">
                            <p className="font-semibold break-words">{item.title}</p>
                            <p className="text-muted">
                              {(t.kinds as Record<string, string>)[item.type]}
                            </p>
                          </div>
                          <Use
                            title={item.title}
                            choose={() => moodle.choose(code, course.id, item.id)}
                            onDone={() => setDone(true)}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </>
            )}
          </Loaded>
          {error && (
            <Button look="plain" className="justify-self-start" onClick={onLeave}>
              {t.toCourses}
            </Button>
          )}
        </>
      )}
    </main>
  );
}

function Use({
  title,
  choose,
  onDone,
}: {
  title: string;
  choose: () => Promise<unknown>;
  onDone: () => void;
}) {
  const form = useSubmit(async () => {
    await choose();
    onDone();
  });
  const problem = form.message ?? Object.values(form.fields)[0];
  return (
    <>
      <Button
        look="plain"
        aria-label={`${t.use}: ${title}`}
        disabled={form.busy}
        onClick={form.run}
      >
        {t.use}
      </Button>
      {problem && <Notice>{problem}</Notice>}
    </>
  );
}

import { Check, Minus } from 'lucide-react';

import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type CompletionGrid as Data, reports, type Whose } from './api';
import { texts } from './texts';

const t = texts.grid;

type State = 'done' | 'skips' | 'missing';
const stateOf = (person: Data['people'][number], item: string): State =>
  person.done.includes(item) ? 'done' : person.skips.includes(item) ? 'skips' : 'missing';
const total = ({ finished, required }: Data['people'][number]) =>
  texts.report.done(finished, required);

/** De cada actividad, cuántos la terminaron y a cuántos les toca. */
const counted = (data: Data, item: string) => {
  const states = data.people.map((p) => stateOf(p, item));
  return texts.report.done(
    states.filter((s) => s === 'done').length,
    states.filter((s) => s !== 'skips').length,
  );
};

const sheet = (data: Data) =>
  csv([
    [t.student, ...data.items.map((i) => i.title), t.total],
    ...data.people.map((p) => [
      p.name,
      ...data.items.map((i) => t.states[stateOf(p, i.id)]),
      total(p),
    ]),
    [t.finished, ...data.items.map((i) => counted(data, i.id)), ''],
  ]);

/** Cada alumno contra cada actividad. Se desliza de lado; el nombre no se mueve. */
export function Grid({ courseId, whose }: { courseId: string; whose: Whose }) {
  const [data, error] = useLoad(
    (signal) => reports.grid(courseId, whose, signal),
    courseId + JSON.stringify(whose),
  );
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-2xl font-bold">{t.title}</h2>
          <p className="text-muted">{t.detail}</p>
        </div>
        {data && data.items.length > 0 && (
          <Button look="plain" onClick={() => download(t.file, sheet(data))}>
            {texts.report.download}
          </Button>
        )}
      </header>
      <Loaded value={data} error={error}>
        {(grid) =>
          grid.items.length === 0 ? (
            <p className="text-muted">{texts.report.noItems}</p>
          ) : (
            <div
              role="region"
              aria-label={t.title}
              tabIndex={0}
              className="border-line bg-surface relative max-h-[75dvh] overflow-auto rounded-xl border"
            >
              <table className="min-w-full border-separate border-spacing-0 text-left">
                <thead>
                  <tr>
                    <th scope="col" className={`${corner} top-0 z-20 align-bottom`}>
                      {t.student}
                    </th>
                    {grid.items.map((item) => (
                      <th
                        key={item.id}
                        scope="col"
                        className="border-line bg-soft sticky top-0 z-10 max-w-40 min-w-28 border-b px-3 py-2 text-center align-bottom text-[0.9375rem] font-semibold"
                      >
                        <span className="line-clamp-3 break-words" title={item.title}>
                          {item.title}
                        </span>
                        {!item.required && (
                          <span className="text-muted block font-normal">
                            {texts.report.optional}
                          </span>
                        )}
                      </th>
                    ))}
                    <th
                      scope="col"
                      className="border-line bg-soft sticky top-0 z-10 border-b px-3 py-2 text-center align-bottom"
                    >
                      {t.total}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {grid.people.map((person) => (
                    <tr key={person.id}>
                      <th scope="row" className={`${corner} z-10 font-semibold`}>
                        {person.name}
                      </th>
                      {grid.items.map((item) => (
                        <td key={item.id} className="border-line border-b px-3 py-2 text-center">
                          <Mark state={stateOf(person, item.id)} />
                        </td>
                      ))}
                      <td className="border-line border-b px-3 py-2 text-center font-semibold whitespace-nowrap tabular-nums">
                        {total(person)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" className={`${corner} z-10`}>
                      {t.finished}
                    </th>
                    {grid.items.map((item) => (
                      <td
                        key={item.id}
                        className="bg-soft px-3 py-2 text-center font-semibold whitespace-nowrap tabular-nums"
                      >
                        {counted(grid, item.id)}
                      </td>
                    ))}
                    <td className="bg-soft" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )
        }
      </Loaded>
    </section>
  );
}

const corner =
  'border-line bg-soft sticky left-0 min-w-36 max-w-48 sm:max-w-72 break-words border-r border-b px-3 py-2';

function Mark({ state }: { state: State }) {
  return (
    <span className="inline-grid size-7 place-items-center" title={t.states[state]}>
      {state === 'done' ? (
        <span className="bg-ok text-surface grid size-7 place-items-center rounded-full">
          <Check aria-hidden="true" className="size-4" strokeWidth={3} />
        </span>
      ) : state === 'skips' ? (
        <Minus aria-hidden="true" className="text-muted size-4" />
      ) : (
        <span aria-hidden="true" className="border-muted size-5 rounded-full border-2" />
      )}
      <span className="sr-only">{t.states[state]}</span>
    </span>
  );
}

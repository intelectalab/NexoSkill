import { Empty } from '../ui/Empty';
import { when } from '../dates';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { tools } from './api';
import { newWindow } from './newWindow';
import { texts } from './texts';

const t = texts.results;

/** Para su docente: quién la abrió y qué nota mandó. */
export function ToolResults({ courseId, itemId }: { courseId: string; itemId: string }) {
  const say = useSay();
  const [people, error] = useLoad((signal) => tools.results(courseId, itemId, signal), itemId);
  const look = useSubmit(() => newWindow(() => tools.look(courseId, itemId)));
  const cell = 'border-line border-b px-3 py-3';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {look.message && <Notice>{look.message}</Notice>}
      <Button look="plain" className="justify-self-start" disabled={look.busy} onClick={look.run}>
        {say(t.look)}
      </Button>
      <Loaded value={people} error={error}>
        {(list) =>
          list.length === 0 ? (
            <Empty>{say(t.empty)}</Empty>
          ) : (
            <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
              <h2 className="text-2xl font-bold">{say(t.title)}</h2>
              <div
                role="region"
                aria-label={say(t.title)}
                tabIndex={0}
                className="sheeted overflow-x-auto"
              >
                <table className="w-full min-w-xl border-separate border-spacing-0 text-left">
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
                        <td className={cell}>{p.state ? t.states[p.state] : t.never}</td>
                        <td className={`${cell} tabular-nums`}>
                          {p.percent === null ? '—' : `${String(Math.round(p.percent))} %`}
                        </td>
                        <td className={cell}>{p.at ? when(p.at) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )
        }
      </Loaded>
    </div>
  );
}

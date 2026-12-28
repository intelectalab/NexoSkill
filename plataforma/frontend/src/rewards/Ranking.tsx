import { Empty } from '../ui/Empty';
import { useLoad } from '../ui/useLoad';
import { rewards } from './api';
import { texts } from './texts';

const t = texts.ranking;

/** La tabla de posiciones, si su docente la encendió: la persona y quienes la rodean. */
export function Ranking({ course }: { course: string }) {
  const [table] = useLoad((signal) => rewards.ranking(course, signal), course);
  if (!table) return null;
  return (
    <section className="grid max-w-md gap-2">
      <h3 className="text-xl font-bold">{t.title(table.days)}</h3>
      {table.rows.length === 0 ? (
        <Empty>{t.empty}</Empty>
      ) : (
        <ol className="border-line divide-line divide-y rounded-xl border">
          {table.rows.map((row, i) => (
            <li
              key={i}
              aria-current={row.me || undefined}
              className="aria-[current]:bg-brand-tint flex items-center gap-3 px-4 py-2.5 aria-[current]:font-bold"
            >
              <span className="w-9 shrink-0 tabular-nums">
                {row.place !== null && t.place(row.place)}
              </span>
              <span className="min-w-0 flex-1 break-words">{row.me ? t.me : row.name}</span>
              <span className="tabular-nums">{texts.points(row.points)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

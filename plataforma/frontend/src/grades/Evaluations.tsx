import { when } from '../dates';
import type { Draft, DraftItem } from '../courses/api';
import { useMay } from '../permissions';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import { grading, type TaskSettings } from './api';
import { texts } from './texts';
import { shareOf } from './Weights';

const t = texts.evaluations;
const link =
  'border-line hover:bg-soft rounded-button inline-flex min-h-12 items-center border-2 px-5 font-semibold no-underline';

/** Lo que evalúa el curso: cuándo cierra, qué entregaron, qué falta calificar y cuánto pesa. */
export function Evaluations({
  course,
  onCreate,
  onEdit,
}: {
  course: Draft;
  /** Null: no tiene permiso para cambiar el curso. */
  onCreate: ((type: 'QUIZ' | 'TASK') => void) | null;
  onEdit: (section: string, item: DraftItem) => void;
}) {
  const mocks = useMay('exams.manage');
  const rows = course.sections.flatMap((section) =>
    section.items
      .filter((item) => item.type === 'QUIZ' || item.type === 'TASK')
      .map((item) => ({ section, item })),
  );
  const key = `${course.id}/${rows.map((r) => r.item.id).join()}`;
  const [weights] = useLoad((signal) => grading.weights(course.id, signal), key);
  const [book] = useLoad((signal) => grading.book(course.id, signal), key);
  const cells = (id: string) => {
    const all = book?.students.flatMap((s) => s.cells[id] ?? []) ?? [];
    return {
      sent: all.filter((c) => c.state === 'REVIEW' || c.state === 'RETURNED' || c.state === 'DONE')
        .length,
      waiting: all.filter((c) => c.state === 'REVIEW').length,
      known: book?.items.some((i) => i.id === id) ?? false,
    };
  };
  const cell = 'border-line border-b px-3 py-3 align-middle';

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="mr-auto text-2xl font-bold">{t.title}</h2>
        {onCreate && (
          <>
            <Button onClick={() => onCreate('QUIZ')}>{t.newQuiz}</Button>
            <Button look="plain" onClick={() => onCreate('TASK')}>
              {t.newTask}
            </Button>
          </>
        )}
        {mocks && (
          <Link to="/simulacros" className={link}>
            {t.mocks}
          </Link>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="bg-soft rounded-2xl p-5">
          <p className="text-lg font-bold">{t.empty}</p>
          <p>{t.emptyDetail}</p>
        </div>
      ) : (
        <>
          <div role="region" aria-label={t.title} tabIndex={0} className="overflow-x-auto">
            <table className="w-full min-w-3xl border-separate border-spacing-0 text-left">
              <thead className="text-muted text-[15px]">
                <tr>
                  {t.columns.map((name) => (
                    <th key={name} scope="col" className={`${cell} font-semibold`}>
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ section, item }) => {
                  const closes =
                    item.type === 'TASK'
                      ? (item.graded as TaskSettings | null | undefined)?.due_at
                      : item.rule.closes_at;
                  const { sent, waiting, known } = cells(item.id);
                  return (
                    <tr key={item.id}>
                      <th scope="row" className={`${cell} font-normal`}>
                        <span className="block font-bold break-words">{item.title}</span>
                        <span className="text-muted text-[15px]">
                          {texts.kinds[item.type as 'QUIZ' | 'TASK']}
                        </span>
                      </th>
                      <td className={cell}>{section.title}</td>
                      <td className={cell}>{closes ? when(closes) : t.noDate}</td>
                      <td className={`${cell} whitespace-nowrap tabular-nums`}>
                        {known ? sent : '—'}
                        {waiting > 0 && (
                          <span className="text-warn block font-semibold">
                            {t.waiting(waiting)}
                          </span>
                        )}
                      </td>
                      <td className={`${cell} whitespace-nowrap tabular-nums`}>
                        {weights ? `${String(Math.round(shareOf(weights, item.id)))} %` : '—'}
                      </td>
                      <td className={cell}>
                        <span className="flex gap-2">
                          {waiting > 0 && (
                            <Link
                              to="/por-calificar"
                              aria-label={`${t.grade}: ${item.title}`}
                              className="bg-brand text-on-brand rounded-button inline-flex min-h-11 items-center px-4 font-semibold no-underline"
                            >
                              {t.grade}
                            </Link>
                          )}
                          {onCreate && (
                            <Button
                              look="plain"
                              className="min-h-11 px-4"
                              aria-label={`${t.edit}: ${item.title}`}
                              onClick={() => onEdit(section.id, item)}
                            >
                              {t.edit}
                            </Button>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-muted">{t.where}</p>
        </>
      )}
    </div>
  );
}

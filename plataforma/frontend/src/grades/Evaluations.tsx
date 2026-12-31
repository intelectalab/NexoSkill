import { Empty } from '../ui/Empty';
import { ArrowLeft } from 'lucide-react';

import type { Draft, DraftItem } from '../courses/api';
import { TabOff } from '../courses/TabOff';
import { when } from '../dates';
import { Manage } from '../mocks/Manage';
import { Results } from '../mocks/Results';
import type { SharedSettings } from '../participation/api';
import { useMay } from '../permissions';
import { usePath } from '../router';
import { useFeature } from '../template';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import { grading, type TaskSettings } from './api';
import { texts } from './texts';
import { shareOf } from './Weights';

const t = texts.evaluations;
const link =
  'border-line hover:bg-soft rounded-button inline-flex min-h-12 items-center border-2 px-5 font-semibold no-underline';

/** Las evaluaciones del curso y, aparte, sus simulacros: esos no cuentan para la nota. */
export function Evaluations({
  creating = false,
  onChange,
  ...props
}: Parameters<typeof Graded>[0] & {
  onChange: (next: Draft) => void;
  /** Llega desde «Crear» para armar un simulacro. */
  creating?: boolean | string;
}) {
  const { course } = props;
  const grades = useMay('grades.change');
  const [, , , , part, mock] = usePath().split('/');
  // Quien solo arma simulacros y el curso que es solo de simulacros empiezan por ellos
  const only = course.mode === 'MOCKS' || !grades;
  if (part === 'simulacros' && mock) return <Results key={mock} course={course.id} id={mock} />;
  if (part !== 'simulacros' && !only) return <Graded {...props} />;
  return (
    <div className="grid gap-4">
      {!only && (
        <Link
          to={`/cursos/${course.id}/evaluaciones`}
          className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
        >
          <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
        </Link>
      )}
      <TabOff course={course} tab="mocks" onChange={onChange} />
      <Manage key={String(creating)} course={course.id} begin={creating} />
    </div>
  );
}

/** Lo que evalúa el curso: cuándo cierra, qué entregaron, qué falta calificar y cuánto pesa. */
function Graded({
  course,
  onCreate,
  onEdit,
}: {
  course: Draft;
  /** Null: no tiene permiso para cambiar el curso. */
  onCreate: ((type: 'QUIZ' | 'TASK') => void) | null;
  onEdit: (section: string, item: DraftItem) => void;
}) {
  const mocks = [useFeature('mocks'), useMay('exams.manage')].every(Boolean);
  const rewards = useFeature('rewards');
  const rows = course.sections.flatMap((section) =>
    section.items
      .filter(
        (item) =>
          item.type === 'QUIZ' ||
          item.type === 'TASK' ||
          (item.type === 'SCORM' && item.scorm?.policy !== 'NONE') ||
          (item.type === 'EXTERNAL' && item.external?.policy !== 'NONE') ||
          (item.type === 'FORUM' &&
            (item.shared as SharedSettings['FORUM'] | null | undefined)?.policy === 'TEACHER'),
      )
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

  const create = onCreate && <Button onClick={() => onCreate('QUIZ')}>{t.newQuiz}</Button>;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="mr-auto text-2xl font-bold">{t.title}</h2>
        {onCreate && (
          <>
            {create}
            <Button look="plain" onClick={() => onCreate('TASK')}>
              {t.newTask}
            </Button>
          </>
        )}
        {mocks && (
          <Link to={`/cursos/${course.id}/evaluaciones/simulacros`} className={link}>
            {t.mocks}
          </Link>
        )}
        {rewards && (
          <Link to="/retos" className={link}>
            {t.rewards}
          </Link>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty title={t.empty} action={create}>
          {t.emptyDetail}
        </Empty>
      ) : (
        <>
          <div role="region" aria-label={t.title} tabIndex={0} className="sheeted overflow-x-auto">
            <table className="w-full min-w-3xl border-separate border-spacing-0 text-left">
              <thead className="text-muted text-[0.9375rem]">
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
                        {(item.type === 'TASK' || item.type === 'QUIZ' || item.type === 'FORUM') &&
                        known ? (
                          <Link
                            to={`/cursos/${course.id}/${item.id}${item.type === 'FORUM' ? '/calificar' : ''}`}
                            className="text-brand-ink block font-bold break-words"
                          >
                            {item.title}
                          </Link>
                        ) : (
                          <span className="block font-bold break-words">{item.title}</span>
                        )}
                        <span className="text-muted text-[0.9375rem]">
                          {texts.kinds[item.type as keyof typeof texts.kinds]}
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

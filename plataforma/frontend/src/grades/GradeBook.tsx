import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { type ReactNode, useState } from 'react';

import { when } from '../dates';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { Ring } from '../ui/Pen';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Book, type Cell, grading } from './api';
import { GradeInput } from './GradeInput';
import { texts } from './texts';

const t = texts.book;

/** Las notas del curso: una fila por alumno. La primera columna se queda quieta al desplazarse. */
export function GradeBook({ courseId }: { courseId: string }) {
  const say = useSay();
  const [book, error, setBook] = useLoad((signal) => grading.book(courseId, signal), courseId);
  const [open, setOpen] = useState<{ student: string; item: string } | null>(null);
  const [saved, setSaved] = useState(false);

  if (book === null) return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  const empty = !book.published
    ? t.unpublished
    : book.items.length === 0
      ? t.noItems
      : book.students.length === 0
        ? t.noStudents
        : null;
  if (empty) return <Empty>{say(empty)}</Empty>;

  const student = book.students.find((s) => s.id === open?.student);
  const item = book.items.find((i) => i.id === open?.item);
  const cell = item && student?.cells[item.id];
  const head = 'border-line border-b px-3 py-3 align-bottom font-semibold';
  return (
    <div className="grid gap-4">
      <p className="text-muted">
        {say(t.detail)} {book.scale && t.pass(book.scale.pass)}
      </p>
      <Button
        look="plain"
        className="justify-self-start"
        onClick={() => download(t.file, sheet(book))}
      >
        {t.download}
      </Button>
      <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
        {saved && t.saved}
      </p>
      <div
        role="region"
        aria-label={t.region}
        tabIndex={0}
        className="border-line bg-surface overflow-x-auto rounded-2xl border"
      >
        <table className="w-full border-separate border-spacing-0 text-left">
          <thead>
            <tr>
              <th scope="col" className={`bg-surface sticky left-0 z-1 min-w-32 ${head}`}>
                {say(t.student)}
              </th>
              <th scope="col" className={head}>
                {t.final}
              </th>
              {book.items.map((i) => (
                <th key={i.id} scope="col" className={`min-w-32 ${head}`}>
                  <span className="line-clamp-3 break-words">{i.title}</span>
                  <span className="text-muted block font-normal">
                    {i.substitute ? t.substitute : t.share(i.share)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {book.students.map((s) => (
              <tr key={s.id}>
                <th
                  scope="row"
                  className="border-line bg-surface sticky left-0 z-1 max-w-40 border-b px-3 py-2 font-semibold break-words sm:max-w-64"
                >
                  {s.last_name}, {s.first_name}
                </th>
                <td className="border-line border-b px-3 py-2 font-bold tabular-nums">
                  {s.final === null ? (
                    '—'
                  ) : (
                    <Mark low={!s.final.passes}>
                      {s.final.shown}
                      {!s.final.passes && <span className="sr-only">, {t.low}</span>}
                    </Mark>
                  )}
                </td>
                {book.items.map((i) => {
                  const c = s.cells[i.id];
                  if (!c) return <td key={i.id} />;
                  const shown = c.shown ?? t.states[c.state];
                  const note = s.notes[i.id];
                  const low = c.shown !== null && !c.passes && !note;
                  // Se corrige en sus listas, que dicen de qué día sale cada falta
                  if (i.type === 'ATTENDANCE')
                    return (
                      <td key={i.id} className="border-line border-b px-1 py-1">
                        <Link
                          to={`/cursos/${courseId}/asistencia`}
                          title={t.fromLists}
                          aria-label={t.cell(
                            `${s.first_name} ${s.last_name}`,
                            i.title,
                            [shown, low && t.low, t.fromLists].filter(Boolean).join(', '),
                          )}
                          className="hover:bg-soft flex min-h-11 items-center rounded-lg px-2 py-1 tabular-nums no-underline"
                        >
                          <Mark low={low}>{shown}</Mark>
                        </Link>
                      </td>
                    );
                  return (
                    <td key={i.id} className="border-line border-b px-1 py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSaved(false);
                          setOpen({ student: s.id, item: i.id });
                        }}
                        aria-label={t.cell(
                          `${s.first_name} ${s.last_name}`,
                          i.title,
                          [shown, low && t.low, c.changed && t.changed, note && t[note]]
                            .filter(Boolean)
                            .join(', '),
                        )}
                        className="hover:bg-soft min-h-11 w-full rounded-lg px-2 py-1 text-left tabular-nums"
                      >
                        <span className={note ? 'text-muted line-through' : ''}>
                          <Mark low={low}>{shown}</Mark>
                        </span>
                        {(c.changed || note) && (
                          <span className="text-muted block text-[0.9375rem]">
                            {note ? t[note] : t.changed}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {student && item && cell && book.scale && (
        <ChangeGrade
          courseId={courseId}
          book={book}
          student={student}
          item={item}
          cell={cell}
          onSaved={(next) => {
            setBook(next);
            setSaved(true);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** Las mismas notas de la pantalla: los números sin «de 20», para poder sumarlos. */
export const sheet = (book: Book) =>
  csv([
    [t.lastName, t.firstName, t.final, ...book.items.map((i) => i.title)],
    ...book.students.map((s) => [
      s.last_name,
      s.first_name,
      bare(s.final?.shown ?? ''),
      ...book.items.map((i) => {
        const c = s.cells[i.id];
        return c ? bare(c.shown ?? t.states[c.state]) : '';
      }),
    ]),
  ]);
const bare = (shown: string) => shown.replace(/^([\d.,]+) de \d+$/, '$1');

/** La nota que no aprueba va encerrada, como en el registro de papel. */
function Mark({ low, children }: { low: boolean; children: ReactNode }) {
  return low ? <Ring>{children}</Ring> : children;
}

function ChangeGrade({
  courseId,
  book,
  student,
  item,
  cell,
  onSaved,
  onClose,
}: {
  courseId: string;
  book: Book;
  student: Book['students'][number];
  item: Book['items'][number];
  cell: Cell;
  onSaved: (next: Book) => void;
  onClose: () => void;
}) {
  const [grade, setGrade] = useState(cell.input);
  const [reason, setReason] = useState('');
  const [history] = useLoad(
    (signal) => grading.history(courseId, student.id, item.id, signal),
    `${student.id}/${item.id}`,
  );
  const change = async (to: string) =>
    onSaved(await grading.change(courseId, student.id, item.id, { grade: to, reason }));
  const save = useSubmit(() => change(grade));
  const undo = useSubmit(() => change(''));
  const fields = { ...undo.fields, ...save.fields };
  const message = save.message ?? undo.message;
  const busy = save.busy || undo.busy;

  return (
    <Dialog title={`${student.first_name} ${student.last_name} · ${item.title}`} onClose={onClose}>
      <form onSubmit={save.onSubmit} className="grid gap-5" noValidate>
        {message && <Notice>{message}</Notice>}
        {book.scale && (
          <GradeInput
            label={t.grade}
            scale={book.scale}
            value={grade}
            onChange={setGrade}
            error={fields.grade}
          />
        )}
        <Field
          label={t.reason}
          hint={t.reasonHint}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={fields.reason}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy || grade === ''}>
            {t.change}
          </Button>
          {cell.changed && (
            <Button look="plain" onClick={undo.run} disabled={busy}>
              {t.original}
            </Button>
          )}
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
        {history !== null && history.length > 0 && (
          <section className="grid gap-2">
            <h3 className="font-semibold">{t.history}</h3>
            <ul className="divide-line divide-y">
              {history.map((h) => (
                <li key={h.at} className="py-2">
                  <p className="font-semibold tabular-nums">{t.from(h.from, h.to)}</p>
                  <p className="break-words">{h.reason}</p>
                  <p className="text-muted">
                    {h.by} · {when(h.at)}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </form>
    </Dialog>
  );
}

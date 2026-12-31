import { UserPlus, X } from 'lucide-react';
import { useState } from 'react';

import { GiveByHand } from '../certificates/GiveByHand';
import { briefDay, day, toLocal } from '../dates';
import { asApiError } from '../http';
import { useMay } from '../permissions';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Empty } from '../ui/Empty';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Menu } from '../ui/Menu';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { Status, type Tone } from '../ui/Status';
import { useLoad } from '../ui/useLoad';
import { type AddResult, courses, type CourseRole, type Draft, type Participant } from './api';
import { AddPeople } from './people/AddPeople';
import { useByHand } from './people/ByHand';
import { DatesDialog } from './people/DatesDialog';
import { Ways } from './people/Ways';
import { peopleTexts as t } from './people/texts';
import { texts } from './texts';

const tones: Record<Participant['status'], Tone> = {
  ACTIVE: 'ok',
  PENDING: 'warn',
  PAUSED: 'warn',
  TRIAL: 'plain',
  ENDED: 'plain',
  CANCELLED: 'plain',
};
type Role = CourseRole | 'STUDENT';
interface Row {
  id: string;
  name: string;
  under: string;
  role: Role;
  /** Null: es del personal. */
  student: Participant | null;
}

const bare = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** De quien ya no está solo se guarda su historia. */
const inside = (row: Row) => row.student?.status !== 'CANCELLED';

/** Todas las personas del curso, con su papel, cómo entraron y sus fechas. Debajo, las formas de entrar. */
export function Participants({
  course,
  onChange,
}: {
  course: Draft;
  onChange: (next: Draft) => void;
}) {
  const say = useSay();
  const [version, setVersion] = useState(0);
  const [data, error] = useLoad(
    (signal) => courses.participants(course.id, signal),
    `${course.id}/${String(version)}`,
  );
  const [filter, setFilter] = useState({ q: '', role: '', status: 'IN' });
  const [result, setResult] = useState<AddResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<
    { kind: 'add' } | { kind: 'dates' | 'remove' | 'certificate'; row: Row } | null
  >(null);
  const enrolls = useMay('courses.enroll');
  const certifies = useMay('certificates.manage');
  const [ask, asking] = useByHand(data?.in_parts, course.id);
  const refresh = () => setVersion((n) => n + 1);
  const run = (work: Promise<unknown>) => {
    setProblem(null);
    work.then(refresh, (e: unknown) => {
      const { fields, message } = asApiError(e);
      setProblem(Object.values(fields)[0] ?? message);
    });
  };

  return (
    <div className="grid gap-8">
      <Loaded value={data} error={error}>
        {(all) => {
          const rows: Row[] = [
            ...all.staff.map((p) => ({
              id: p.id,
              name: `${p.last_name}, ${p.first_name}`,
              under: p.email ?? p.code ?? '',
              role: p.role,
              student: null,
            })),
            ...all.students.map((p) => ({
              id: p.id,
              name: `${p.last_name}, ${p.first_name}`,
              under: p.code ?? p.email ?? '',
              role: 'STUDENT' as const,
              student: p,
            })),
          ];
          const wanted = bare(filter.q.trim());
          const shown = rows.filter(
            (r) =>
              (filter.role === '' || r.role === filter.role) &&
              (filter.status === 'IN'
                ? inside(r)
                : filter.status === '' || (r.student?.status ?? 'ACTIVE') === filter.status) &&
              bare(`${r.name} ${r.under}`).includes(wanted),
          );
          const actionsOf = (row: Row) => {
            const { student } = row;
            if (student === null)
              return all.can_choose_staff
                ? [
                    ...(['TEACHER', 'ASSISTANT', 'TUTOR'] as const)
                      .filter((role) => role !== row.role)
                      .map((role) => ({
                        label: say(t.makeIt(t.roles[role])),
                        run: () => run(courses.setStaff(course.id, row.id, role)),
                      })),
                    { label: t.remove, run: () => setOpen({ kind: 'remove', row }) },
                  ]
                : [];
            if (!enrolls || student.status === 'TRIAL' || student.status === 'PAUSED') return [];
            return student.status === 'CANCELLED'
              ? [
                  {
                    label: t.back,
                    run: () =>
                      ask(
                        (paying) =>
                          run(courses.enroll(course.id, { student_ids: [row.id], ...paying })),
                        student,
                      ),
                  },
                ]
              : [
                  { label: t.dates, run: () => setOpen({ kind: 'dates', row }) },
                  { label: t.remove, run: () => setOpen({ kind: 'remove', row }) },
                ];
          };
          const add = (enrolls || all.can_choose_staff) && (
            <Button onClick={() => setOpen({ kind: 'add' })}>
              <UserPlus aria-hidden="true" className="-ml-1 inline size-5" /> {t.add}
            </Button>
          );
          return (
            <section className="grid content-start gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl font-bold">{t.title}</h2>
                {add}
              </div>
              <div className="tools">
                <Field
                  label={t.search}
                  type="search"
                  value={filter.q}
                  onChange={(e) => setFilter({ ...filter, q: e.target.value })}
                />
                <Select
                  label={t.role}
                  options={{
                    '': t.anyRole,
                    ...Object.fromEntries(
                      Object.entries(t.roles).map(([key, name]) => [key, say(name)]),
                    ),
                  }}
                  value={filter.role}
                  onChange={(e) => setFilter({ ...filter, role: e.target.value })}
                />
                <Select
                  label={t.status}
                  options={{ IN: t.current, '': t.anyStatus, ...t.statuses }}
                  value={filter.status}
                  onChange={(e) => setFilter({ ...filter, status: e.target.value })}
                />
              </div>
              <p role="status" className={result ? 'text-ok font-semibold' : 'sr-only'}>
                {result && say(texts.people.added(result.added))}
              </p>
              {result && result.unknown.length > 0 && (
                <div className="bg-warn-soft text-warn rounded-xl p-4">
                  <p className="font-semibold">{say(texts.people.unknown)}</p>
                  <p className="break-all">{result.unknown.join(', ')}</p>
                </div>
              )}
              {problem && <Notice>{problem}</Notice>}
              <p className="text-muted">{t.count(shown.length)}</p>
              {shown.length === 0 ? (
                <Empty action={rows.length === 0 && add}>
                  {rows.length === 0 ? t.empty : t.noMatch}
                </Empty>
              ) : (
                <ul className="sheet divide-line divide-y">
                  {shown.map((row) => (
                    <One
                      key={`${row.role}/${row.id}`}
                      row={row}
                      trackable={course.version !== null}
                      menu={[
                        ...(all.hands_certificate &&
                        certifies &&
                        ['ACTIVE', 'ENDED'].includes(row.student?.status ?? 'ACTIVE')
                          ? [
                              {
                                label: t.certificate,
                                run: () => setOpen({ kind: 'certificate', row }),
                              },
                            ]
                          : []),
                        ...actionsOf(row),
                      ]}
                    />
                  ))}
                </ul>
              )}
              {(all.waiting ?? []).length > 0 && (
                <section className="mt-4 grid gap-3">
                  <h3 className="text-xl font-bold">{texts.people.waiting}</h3>
                  <p className="text-muted">{texts.people.waitingHint}</p>
                  <ol className="sheet divide-line divide-y">
                    {all.waiting?.map((w) => (
                      <li key={w.id} className="flex items-center justify-between gap-3 px-2 py-3">
                        <span className="grid min-w-0">
                          <span className="font-semibold break-words">
                            {w.last_name}, {w.first_name}
                          </span>
                          <span className="text-muted">
                            {w.told_at
                              ? texts.people.told(day(w.told_at))
                              : texts.people.since(day(w.at))}
                          </span>
                        </span>
                        {enrolls && (
                          <button
                            type="button"
                            aria-label={texts.people.unwait(`${w.first_name} ${w.last_name}`)}
                            className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
                            onClick={() => run(courses.unwait(course.id, w.id))}
                          >
                            <X aria-hidden="true" className="size-5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {open?.kind === 'add' && (
                <AddPeople
                  courseId={course.id}
                  staff={all.can_choose_staff}
                  students={enrolls}
                  inParts={all.in_parts}
                  inside={rows
                    .filter((r) => inside(r) && r.student?.status !== 'ENDED')
                    .map((r) => r.id)}
                  onAdded={(added) => {
                    setResult(added);
                    refresh();
                  }}
                  onClose={() => setOpen(null)}
                />
              )}
              {open?.kind === 'dates' && open.row.student && (
                <DatesDialog
                  courseId={course.id}
                  name={open.row.name}
                  student={open.row.student}
                  onSaved={() => {
                    setOpen(null);
                    refresh();
                  }}
                  onClose={() => setOpen(null)}
                />
              )}
              {open?.kind === 'certificate' && (
                <GiveByHand courseId={course.id} person={open.row} onClose={() => setOpen(null)} />
              )}
              {open?.kind === 'remove' && (
                <Confirm
                  title={t.removeTitle(open.row.name)}
                  detail={say(open.row.student ? t.removeDetail : t.removeStaffDetail)}
                  action={t.removeAction}
                  onConfirm={async () => {
                    await (open.row.student
                      ? courses.unenroll(course.id, open.row.id)
                      : courses.dropStaff(course.id, open.row.id));
                    setResult(null);
                    refresh();
                  }}
                  onClose={() => setOpen(null)}
                />
              )}
            </section>
          );
        }}
      </Loaded>
      {data && enrolls && (
        <Ways
          course={course}
          groups={data.groups}
          inParts={data.in_parts}
          onChange={onChange}
          onLinked={(added) => {
            setResult({ added, unknown: [] });
            refresh();
          }}
          onUnlinked={refresh}
        />
      )}
      {asking}
    </div>
  );
}

function One({
  row,
  trackable,
  menu,
}: {
  row: Row;
  trackable: boolean;
  menu: { label: string; run: () => void }[];
}) {
  const say = useSay();
  const { student } = row;
  const pair = (label: string, value: string) => (
    <span className="min-w-0">
      <span className="text-muted text-[0.9375rem] xl:sr-only">{label}: </span>
      {value}
    </span>
  );
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="grid min-w-0 flex-1 items-center gap-x-5 gap-y-0.5 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.5fr)]">
        <span className="min-w-0">
          <span className="block font-semibold break-words">{row.name}</span>
          <span className="text-muted block text-[0.9375rem] break-all">{row.under}</span>
        </span>
        {pair(t.role, say(t.roles[row.role]))}
        {student ? (
          pair(t.method, student.method ? t.methods[student.method] : t.unknownMethod)
        ) : (
          <span className="max-xl:hidden" />
        )}
        {student ? pair(t.period, periodOf(student)) : <span className="max-xl:hidden" />}
        <span className="flex flex-wrap items-center gap-2 max-xl:mt-1">
          <Status tone={tones[student?.status ?? 'ACTIVE']}>
            {t.statuses[student?.status ?? 'ACTIVE']}
          </Status>
          {student?.no_order && <Status tone="plain">{t.noOrder}</Status>}
          {student?.up_to_date === false && <Status tone="warn">{texts.people.behind}</Status>}
          {student && trackable && student.status !== 'CANCELLED' && (
            <span className="text-muted text-[0.9375rem] tabular-nums">
              {texts.people.progress(student.progress)}
            </span>
          )}
        </span>
      </div>
      {menu.length > 0 ? (
        <Menu label={t.actions(row.name)} actions={menu} />
      ) : (
        <span className="w-11 shrink-0" />
      )}
    </li>
  );
}

const periodOf = ({ starts_on, ends_on, since }: Participant) =>
  starts_on && ends_on
    ? t.fromTo(briefDay(starts_on), briefDay(ends_on))
    : ends_on
      ? t.until(briefDay(ends_on))
      : t.from(briefDay(starts_on ?? toLocal(since).slice(0, 10)));

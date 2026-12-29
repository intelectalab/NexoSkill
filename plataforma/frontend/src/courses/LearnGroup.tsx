import { Week } from '../agenda/Week';
import { dayOf, soon } from '../dates';
import { useFeature, useSay } from '../template';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { initials } from '../ui/initials';
import { useLoad } from '../ui/useLoad';
import { type CourseClass, learn } from './api';
import { texts } from './texts';

const t = texts.learn.group;

/** Las clases del curso: las que vienen, el horario de la semana y las que ya pasaron, con su grabación. */
export function MyClasses({ courseId }: { courseId: string }) {
  const timetable = useFeature('timetable');
  const [shown, error] = useLoad((signal) => learn.classes(courseId, signal), courseId);
  return (
    <Loaded value={shown} error={error}>
      {({ live, week }) => {
        const today = dayOf();
        const over = (c: CourseClass) => dayOf(new Date(c.starts_at)) < today;
        const next = live.filter((c) => !over(c));
        const past = live.filter(over).reverse();
        return (
          <div className="grid gap-8">
            {next.length > 0 && <ClassList title={t.next} courseId={courseId} list={next} />}
            {timetable && week.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{t.week}</h2>
                <Week blocks={week} showTeacher />
              </section>
            )}
            {past.length > 0 && <ClassList title={t.past} courseId={courseId} list={past} past />}
          </div>
        );
      }}
    </Loaded>
  );
}

function ClassList({
  title,
  courseId,
  list,
  past = false,
}: {
  title: string;
  courseId: string;
  list: CourseClass[];
  past?: boolean;
}) {
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{title}</h2>
      <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
        {list.map((c) => {
          const note = c.cancelled
            ? t.cancelled
            : c.locked
              ? t.locked
              : past && (c.recording ? t.recorded : t.noRecording);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3">
              <div className="min-w-0 flex-1 basis-60">
                {c.locked ? (
                  <p className="font-semibold break-words">{c.title}</p>
                ) : (
                  <Link
                    to={`/cursos/${courseId}/${c.id}`}
                    className="text-brand-ink inline-flex min-h-11 items-center font-semibold break-words"
                  >
                    {c.title}
                  </Link>
                )}
                <p className="text-muted">{t.at(soon(c.starts_at), c.minutes)}</p>
              </div>
              {note && <p className={c.cancelled ? 'text-warn font-semibold' : ''}>{note}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Con quién estudia. Solo nombres. */
export function MyClassmates({ courseId }: { courseId: string }) {
  const say = useSay();
  const [shown, error] = useLoad((signal) => learn.people(courseId, signal), courseId);
  return (
    <Loaded value={shown} error={error}>
      {({ teachers, students }) => (
        <section className="grid gap-3">
          <h2 className="text-2xl font-bold">{say(t.count(students.length))}</h2>
          <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
            {teachers.map((name, i) => (
              <Person key={`docente ${String(i)}`} name={name} tag={say(t.teacher)} />
            ))}
            {students.map((p, i) => (
              <Person key={i} name={p.name} tag={p.me ? t.me : null} />
            ))}
          </ul>
        </section>
      )}
    </Loaded>
  );
}

function Person({ name, tag }: { name: string; tag: string | null }) {
  return (
    <li className="flex items-center gap-4 px-5 py-3">
      <span
        aria-hidden="true"
        className="bg-chip text-brand-ink grid size-10 shrink-0 place-items-center rounded-full font-bold"
      >
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1 font-semibold break-words">{name}</span>
      {tag && (
        <span className="bg-chip text-brand-ink rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold">
          {tag}
        </span>
      )}
    </li>
  );
}

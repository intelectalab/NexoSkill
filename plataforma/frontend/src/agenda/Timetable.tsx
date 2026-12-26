import { Plus } from 'lucide-react';
import { useState } from 'react';

import type { Role } from '../institution/api';
import { useMay } from '../permissions';
import { useFeature } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Block, campuses, timetable } from './schedule';
import { texts as t } from './scheduleTexts';
import { Week } from './Week';
import { minutes, weekdayOf } from './lanes';

/** El horario de quien entró: el alumno lo mira y el docente lo arma. */
export function MyTimetable({ role }: { role: Role }) {
  const teacher = role !== 'STUDENT';
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <Link to="/calendario" className="text-brand-ink justify-self-start font-semibold">
          {t.calendar}
        </Link>
        <h1 className="text-4xl font-bold">{t.mine}</h1>
        {teacher && <p className="text-muted text-lg">{t.detail}</p>}
      </header>
      {teacher ? <Editable teacher={null} /> : <Mine />}
    </section>
  );
}

function Mine() {
  const [blocks, error] = useLoad((signal) => timetable.week(null, signal), 'mine');
  return (
    <Loaded value={blocks} error={error}>
      {(all) => <ReadOnly blocks={all} />}
    </Loaded>
  );
}

export function ReadOnly({ blocks }: { blocks: Block[] }) {
  return blocks.length === 0 ? (
    <p className="text-muted text-lg">{t.empty}</p>
  ) : (
    <Week blocks={blocks} showTeacher />
  );
}

/** El administrador elige de quién. */
export function Timetables() {
  const [teachers, error] = useLoad((signal) => timetable.teachers(signal), 'teachers');
  const [chosen, setChosen] = useState<string | null>(null);
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold">{t.all}</h1>
        <p className="text-muted text-lg">{t.adminDetail}</p>
      </header>
      <Loaded value={teachers} error={error}>
        {(all) => {
          const id = chosen ?? all[0]?.id;
          if (!id) return <p className="text-muted text-lg">{t.noTeachers}</p>;
          return (
            <>
              <div className="max-w-md">
                <Select
                  label={t.teacher}
                  options={Object.fromEntries(all.map((p) => [p.id, p.name]))}
                  value={id}
                  onChange={(e) => setChosen(e.target.value)}
                />
              </div>
              <Editable key={id} teacher={id} />
            </>
          );
        }}
      </Loaded>
    </section>
  );
}

function Editable({ teacher }: { teacher: string | null }) {
  const edits = useMay('calendar.edit');
  const [blocks, error, setBlocks] = useLoad(
    (signal) => timetable.week(teacher, signal),
    teacher ?? 'mine',
  );
  const [open, setOpen] = useState<Block | number | null>(null);
  const [removing, setRemoving] = useState<Block | null>(null);
  return (
    <Loaded value={blocks} error={error}>
      {(all) => (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-lg font-semibold">
              {t.hours(all.reduce((sum, b) => sum + minutes(b.ends) - minutes(b.starts), 0))}
            </p>
            {edits && (
              <Button onClick={() => setOpen(Math.min(6, weekdayOf(new Date())))}>
                <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.add}
              </Button>
            )}
          </div>
          {edits ? <Week blocks={all} onAdd={setOpen} onOpen={setOpen} /> : <Week blocks={all} />}
          {open !== null && (
            <BlockForm
              teacher={teacher}
              block={typeof open === 'number' ? null : open}
              weekday={typeof open === 'number' ? open : open.weekday}
              after={typeof open === 'number' ? all.filter((b) => b.weekday === open) : []}
              onSaved={(next) => {
                setBlocks(next);
                setOpen(null);
              }}
              onRemove={(b) => {
                setOpen(null);
                setRemoving(b);
              }}
              onClose={() => setOpen(null)}
            />
          )}
          {removing && (
            <Confirm
              title={t.removeTitle(removing.name)}
              detail={t.removeDetail}
              action={t.remove}
              onConfirm={async () => setBlocks(await timetable.remove(removing.id))}
              onClose={() => setRemoving(null)}
            />
          )}
        </div>
      )}
    </Loaded>
  );
}

const clock = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** `only`: el curso ya está elegido. */
export function BlockForm({
  teacher,
  only,
  block,
  weekday,
  after,
  onSaved,
  onRemove,
  onClose,
}: {
  teacher: string | null;
  only?: { id: string; title: string };
  block: Block | null;
  weekday: number;
  /** Lo que ya hay ese día: el nuevo empieza donde termina lo último. */
  after: Block[];
  onSaved: (next: Block[]) => void;
  onRemove: (block: Block) => void;
  onClose: () => void;
}) {
  const [courses, error] = useLoad(
    (signal) => (only ? Promise.resolve([only]) : timetable.courses(teacher, signal)),
    'courses',
  );
  const [places] = useLoad((signal) => campuses.list(signal), 'campuses');
  const first = Math.min(22 * 60, Math.max(8 * 60, ...after.map((b) => minutes(b.ends))));
  const [course, setCourse] = useState<string | null>(block ? (block.course_id ?? '') : null);
  const [title, setTitle] = useState(block?.title ?? '');
  const [day, setDay] = useState(String(weekday));
  const [starts, setStarts] = useState(block?.starts ?? clock(first));
  const [ends, setEnds] = useState(block?.ends ?? clock(first + 90));
  const [campus, setCampus] = useState(block?.campus_id ?? '');
  const [room, setRoom] = useState(block?.room ?? '');
  const inCourse = course ?? courses?.[0]?.id ?? '';
  const form = useSubmit(async () => {
    onSaved(
      await timetable.save(block?.id ?? null, teacher, {
        course_id: inCourse || null,
        title: inCourse ? null : title,
        weekday: Number(day),
        starts,
        ends,
        campus_id: campus || null,
        room: room || null,
      }),
    );
  });
  // Una sede cerrada solo se muestra si este bloque ya la tenía
  const shown = (places ?? []).filter((p) => p.open || p.id === block?.campus_id);
  return (
    <Dialog title={block ? t.edit : t.add} onClose={onClose}>
      <Loaded value={courses} error={error}>
        {(all) => (
          <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
            {form.message && <Notice>{form.message}</Notice>}
            {!only && all.length > 0 && (
              <Select
                label={t.what}
                options={{ ...Object.fromEntries(all.map((c) => [c.id, c.title])), '': t.other }}
                value={inCourse}
                onChange={(e) => setCourse(e.target.value)}
                error={form.fields.course_id}
              />
            )}
            {inCourse === '' && (
              <Field
                label={t.name}
                hint={t.nameHint}
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                error={form.fields.title}
              />
            )}
            <Select
              label={t.day}
              options={Object.fromEntries(t.days.map((name, i) => [String(i + 1), name]))}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              error={form.fields.weekday}
            />
            <div className="grid grid-cols-2 items-start gap-3">
              <Field
                label={t.starts}
                type="time"
                value={starts}
                onChange={(e) => setStarts(e.target.value)}
                error={form.fields.starts}
              />
              <Field
                label={t.ends}
                type="time"
                value={ends}
                onChange={(e) => setEnds(e.target.value)}
                error={form.fields.ends}
              />
            </div>
            {shown.length > 0 && (
              <Select
                label={t.campus}
                options={{
                  '': t.noCampus,
                  ...Object.fromEntries(shown.map((p) => [p.id, p.name])),
                }}
                value={campus}
                onChange={(e) => setCampus(e.target.value)}
                error={form.fields.campus_id}
              />
            )}
            <Field
              label={t.room}
              maxLength={40}
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              error={form.fields.room}
            />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={form.busy}>
                {t.save}
              </Button>
              {block && (
                <Button look="plain" onClick={() => onRemove(block)}>
                  {t.remove}
                </Button>
              )}
              <Button look="plain" onClick={onClose}>
                {t.cancel}
              </Button>
            </div>
          </form>
        )}
      </Loaded>
    </Dialog>
  );
}

/** Lo de hoy, para el inicio. Si hoy no hay nada, no ocupa sitio. */
export function TodayBlocks({ student }: { student?: string }) {
  const [blocks] = useLoad(
    (signal) => (student ? timetable.ofChild(student, signal) : timetable.week(null, signal)),
    student ?? 'today',
  );
  const shown = useFeature('timetable');
  const today = (blocks ?? []).filter((b) => b.weekday === weekdayOf(new Date()));
  if (!shown || today.length === 0) return null;
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-2xl font-bold">{student ? t.today.child : t.today.mine}</h2>
        <Link to="/horario" className="text-brand-ink font-semibold">
          {t.today.more}
        </Link>
      </div>
      <ul className="divide-line border-line divide-y border-y">
        {today.map((b) => (
          <li key={b.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-2 py-4">
            <span className="font-semibold tabular-nums">{t.range(b.starts, b.ends)}</span>
            <span className="min-w-0 flex-1 basis-40 font-bold break-words">{b.name}</span>
            <span className="text-muted break-words">
              {[b.room, b.campus].filter(Boolean).join(' · ')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

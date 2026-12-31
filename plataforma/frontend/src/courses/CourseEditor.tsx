import { useContext, useEffect, useState } from 'react';

import { Attendance } from '../agenda/Attendance';
import { StaffChat } from '../ai/chat/StaffChat';
import { CourseReview } from '../ai/CourseReview';
import { CourseCertificate } from '../certificates/CourseCertificate';
import { grading } from '../grades/api';
import { Evaluations } from '../grades/Evaluations';
import { GradeBook } from '../grades/GradeBook';
import { Weights } from '../grades/Weights';
import { asApiError } from '../http';
import { Areas } from '../kinder/Areas';
import { DayAgenda } from '../kinder/DayAgenda';
import { StartButton } from '../live/StartGame';
import { Announcements } from '../notices/Announcements';
import { allows, type Permission, Permissions, within } from '../permissions';
import { BankView } from '../questions/BankView';
import { CourseReport } from '../reports/CourseReport';
import { useOpening, usePath } from '../router';
import { Share } from '../teachers/Share';
import { EmptyParts } from '../sales/EmptyParts';
import { TemplateContext, useFeature, useSay } from '../template';
import { levelOfStudents } from '../theme/level';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { Switch } from '../ui/Switch';
import { TextCourse } from '../ui/text/place';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { courses, type Draft, type DraftItem, type ItemType } from './api';
import { CourseBand } from './CourseBand';
import { CourseContent } from './CourseContent';
import { CoursePreview } from './CoursePreview';
import { ItemForm } from './ItemForm';
import { Participants } from './Participants';
import { Setup } from './setup/Setup';
import { texts as setupTexts } from './setup/texts';
import { Visible } from './setup/Visible';
import { TabOff } from './TabOff';
import { useCourseTab } from './tabs';
import { texts } from './texts';

const t = texts.editor;
type Tab = keyof typeof t.tabs;

/** Lo que se abre cada tanto va en «Más». */
type View = keyof typeof t.views;
const ASIDE: Tab[] = ['bank', 'attendance', 'certificate', 'report'];

/** Lo que falta calificar, las notas y con qué peso salen: todo en una sola pestaña, como el libro de calificaciones de Moodle. */
function Views({
  now,
  waiting,
  onPick,
}: {
  now: View;
  waiting: number;
  onPick: (next: View) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label={t.tabs.grades}
      className="border-line flex gap-1 overflow-x-auto border-b"
    >
      {(Object.keys(t.views) as View[]).map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={now === key}
          onClick={() => onPick(key)}
          className="aria-selected:border-brand-ink aria-selected:text-ink text-muted flex min-h-12 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 font-semibold"
        >
          {t.views[key]}
          {key === 'waiting' && waiting > 0 && (
            <span className="bg-brand text-on-brand rounded-full px-2 text-sm">{waiting}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Lo que hace falta para abrir cada pestaña. */
const needs: Partial<Record<Tab, Permission>> = {
  grades: 'grades.change',
  announcements: 'announcements.send',
  attendance: 'attendance.take',
  day: 'attendance.take',
  areas: 'attendance.take',
  report: 'reports.view',
  settings: 'courses.edit',
};

export function CourseEditor({ id, admin = false }: { id: string; admin?: boolean }) {
  const say = useSay();
  const [course, setWhole] = useState<Draft | null>(null);
  // Al guardar no vuelven los docentes ni lo que más usa, que solo vienen al abrir el curso
  const setCourse = (next: Draft) => {
    setNotice(null);
    setWhole((now) => ({ ...now, ...next }));
  };
  const [error, setError] = useState<string | null>(null);
  const certificates = useFeature('certificates');
  const [pick, setTab] = useCourseTab<Tab>(id);
  // «/evaluaciones» y sus simulacros siguen valiendo como dirección: abren Calificaciones en «Por calificar»
  const waitingAddress = usePath().split('/')[3] === 'evaluaciones';
  const [book, setBook] = useState<Exclude<View, 'waiting'>>('book');
  const [editing, setEditing] = useState(false);
  const [seeing, setSeeing] = useState(false);
  const [form, setForm] = useState<{
    section: string;
    type: ItemType;
    item: DraftItem | null;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Llegó desde «Crear» para armar un simulacro. */
  const [creating, setCreating] = useState<boolean | string>(false);
  /** Leyendo lo que creó la IA. */
  const [reviewing, setReviewing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const mine = useContext(Permissions);
  const permissions = within(mine, course?.my_role);
  const { personal = false, visiting = false, ai = false } = useContext(TemplateContext);
  const edits = allows(permissions, 'courses.edit');
  const publishes = allows(permissions, 'courses.publish');
  const grades = allows(permissions, 'grades.change');
  const mocks = [useFeature('mocks'), allows(permissions, 'exams.manage')].every(Boolean);
  const [queue] = useLoad(
    // La lista de lo que falta calificar es de quien enseña
    (signal) => (grades && !admin && !visiting ? grading.queue(signal) : Promise.resolve([])),
    id,
  );

  useEffect(() => {
    const controller = new AbortController();
    courses.get(id, controller.signal).then(setWhole, (e: unknown) => {
      if (!controller.signal.aborted) setError(asApiError(e).message);
    });
    return () => controller.abort();
  }, [id, attempt]);
  // Desde el panel se llega directo a la asistencia o a la agenda
  useOpening(course !== null, (what) => {
    // Recién creado: se abre listo para ponerle contenido
    if (what === 'edit') return setEditing(true);
    if (what === 'mock') return setCreating(true);
    if (what === 'ai-review') return setReviewing(true);
    // Desde el calendario: «Crear y completar»
    if (typeof what === 'string' && what.startsWith('mock:')) return setCreating(what.slice(5));
    if (typeof what === 'string' && what.startsWith('item:')) {
      const at = course?.sections.find((s) => s.items.some((i) => i.id === what.slice(5)));
      const item = at?.items.find((i) => i.id === what.slice(5));
      if (at && item) setForm({ section: at.id, type: item.type, item });
      return;
    }
    if (typeof what === 'string' && what in t.tabs) setTab(what as Tab, true);
  });

  const show = useSubmit(async () => {
    const { problem: why } = await courses.publish(id);
    setCourse(await courses.get(id));
    if (why === null) setNotice(say(t.shownNow));
  });

  if (course === null) {
    return error ? (
      <div className="grid justify-items-start gap-3">
        <Notice>{error}</Notice>
        <Button look="plain" onClick={() => setAttempt((n) => n + 1)}>
          {texts.retry}
        </Button>
      </div>
    ) : (
      <p role="status">{texts.loading}</p>
    );
  }

  const problem = show.fields.publish ?? show.message;
  const level = course.level ?? levelOfStudents();
  // En kínder no hay partidas en vivo
  const plays =
    course.version !== null &&
    level !== 'KINDER' &&
    !visiting &&
    course.mode !== 'MOCKS' &&
    allows(permissions, 'attendance.take');
  const waiting = (queue ?? []).filter((p) => p.course.id === id).length;
  const teachers = (course.teachers ?? []).map((p) => `${p.first_name} ${p.last_name}`.trim());
  // El que es solo de simulacros no tiene clases, notas, asistencia ni certificado
  const only = course.mode === 'MOCKS';
  // Sin libro de notas que abrir, sus simulacros conservan su pestaña
  const apart = only || !grades;
  const tabs = (Object.keys(t.tabs) as Tab[])
    .filter(
      (key) =>
        !only || ['evaluations', 'people', 'announcements', 'bank', 'settings'].includes(key),
    )
    // Con libro de notas, «Evaluaciones» es una vista dentro de «Calificaciones»
    .filter((key) => key !== 'evaluations' || (apart && (grades || mocks)))
    .filter((key) => key !== 'certificate' || certificates)
    // Quien ayuda a distancia no ve a nadie ni sus notas
    .filter((key) => !visiting || key === 'content' || key === 'settings')
    // Con invitados no se pasa lista
    .filter((key) => !personal || key !== 'attendance')
    .filter((key) => level === 'KINDER' || (key !== 'day' && key !== 'areas'))
    .filter((key) => {
      const need = needs[key];
      return need === undefined || allows(permissions, need);
    })
    .map((key) => ({
      key,
      label: personal && key === 'people' ? t.share : t.tabs[key],
      aside: !only && ASIDE.includes(key),
      ...(key === 'grades' ? { count: waiting } : {}),
    }));
  const atWaiting = waitingAddress && !apart && !visiting;
  const tab = atWaiting ? 'grades' : pick(tabs);

  // Las etiquetas se leen en el curso y no tienen página propia
  const parts = course.sections.flatMap((s) => s.items.filter((i) => i.type !== 'LABEL'));
  // A pantalla completa: ocupa el lugar del curso hasta guardar o cancelar
  if (form)
    return (
      <Permissions value={permissions}>
        <TextCourse value={parts}>
          <ItemForm
            key={form.item?.id ?? form.type}
            course={course}
            sectionId={form.section}
            type={form.type}
            item={form.item}
            kinder={level === 'KINDER'}
            onSaved={(next) => {
              setCourse(next);
              setForm(null);
            }}
            onClose={() => setForm(null)}
          />
        </TextCourse>
      </Permissions>
    );
  return (
    <Permissions value={permissions}>
      <TextCourse value={parts}>
        <section className="grid gap-5">
          <CourseBand
            title={course.title}
            back={t.back}
            art={course}
            lines={[
              ...(teachers.length > 0 ? [teachers.join(', ')] : []),
              ...(course.version === null ? [say(t.hiddenNow)] : []),
            ]}
            aside={
              edits &&
              !only && (
                <Switch
                  label={t.mode}
                  on={editing}
                  onChange={(on) => {
                    setEditing(on);
                    setSeeing(false);
                    if (on) setTab('content');
                  }}
                />
              )
            }
            tabs={tabs}
            tab={tab}
            onTab={(next) => {
              setSeeing(false);
              setTab(next);
            }}
          />

          {tab === (only ? 'evaluations' : 'content') && (edits || plays) && (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              {edits && <Visible brief course={course} onSaved={setCourse} />}
              {!seeing && (
                <div className="flex flex-wrap gap-3">
                  {plays && <StartButton course={id} />}
                  {edits && ai && !visiting && <StaffChat course={id} />}
                  {!only && edits && (
                    <Button look="plain" onClick={() => setSeeing(true)}>
                      {say(t.seeCourse)}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
          <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
            {notice}
          </p>
          {problem && <Notice>{problem}</Notice>}
          {/* Lo visible muestra solo cada cambio. Queda algo esperando si está a medias, o si lo cambió quien no puede mostrarlo */}
          {edits &&
            !course.archived &&
            (course.publish_problem ?? (course.version !== null && course.has_changes)) &&
            (tab === 'content' || tab === 'evaluations') && (
              <div className="bg-warn-soft flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                <p className="min-w-0 break-words" role="status">
                  {say(
                    course.publish_problem
                      ? setupTexts.visible.held(course.publish_problem)
                      : publishes
                        ? setupTexts.visible.waiting
                        : t.waits,
                  )}
                </p>
                {publishes && course.version !== null && (
                  <Button look="plain" onClick={show.run} disabled={show.busy}>
                    {course.publish_problem
                      ? setupTexts.visible.again
                      : setupTexts.visible.showChanges}
                  </Button>
                )}
              </div>
            )}

          {tab === 'content' && seeing && (
            <CoursePreview course={course} onClose={() => setSeeing(false)} />
          )}
          {tab === 'content' && !seeing && edits && ai && (
            <CourseReview
              courseId={id}
              visible={course.version !== null}
              open={reviewing}
              onOpen={setReviewing}
              onAdded={() => void courses.get(id).then(setCourse, () => undefined)}
              onShow={publishes ? show.run : null}
            />
          )}
          {tab === 'content' && !seeing && (
            <EmptyParts course={course} edits={edits} onChange={setCourse} />
          )}
          {tab === 'content' && !seeing && (
            <CourseContent
              course={course}
              level={level}
              edits={edits}
              editing={editing}
              onEditing={() => setEditing(true)}
              onForm={(section, type, item) => setForm({ section, type, item })}
              onChange={setCourse}
            />
          )}
          {(tab === 'grades' || tab === 'evaluations') && (
            <div className="grid gap-6">
              {tab === 'grades' && (
                <Views
                  now={atWaiting ? 'waiting' : book}
                  waiting={waiting}
                  onPick={(next) => {
                    if (next !== 'waiting') setBook(next);
                    setTab(next === 'waiting' ? 'evaluations' : 'grades');
                  }}
                />
              )}
              {atWaiting || tab === 'evaluations' ? (
                <Evaluations
                  course={course}
                  creating={creating}
                  onChange={setCourse}
                  onCreate={
                    edits && course.sections.length > 0
                      ? (type) =>
                          setForm({ section: course.sections.at(-1)?.id ?? '', type, item: null })
                      : null
                  }
                  onEdit={(section, item) => setForm({ section, type: item.type, item })}
                />
              ) : book === 'book' ? (
                <GradeBook courseId={id} />
              ) : (
                <Weights
                  courseId={id}
                  onSaved={() => void courses.get(id).then(setCourse, () => undefined)}
                />
              )}
            </div>
          )}
          {tab === 'bank' && (
            <div className="grid gap-4">
              {edits && <TabOff course={course} tab="practice" onChange={setCourse} />}
              <BankView courseId={course.id} />
            </div>
          )}
          {tab === 'people' &&
            (personal ? (
              <Share courseId={course.id} published={course.version !== null} />
            ) : (
              <Participants course={course} onChange={setCourse} />
            ))}
          {tab === 'announcements' && (
            <Announcements role={admin ? 'COORDINATOR' : 'TEACHER'} course={course} />
          )}
          {tab === 'attendance' && <Attendance courseId={course.id} />}
          {tab === 'day' && <DayAgenda courseId={course.id} />}
          {tab === 'areas' && <Areas courseId={course.id} />}
          {tab === 'certificate' && <CourseCertificate courseId={course.id} />}
          {tab === 'report' && <CourseReport courseId={course.id} />}
          {tab === 'settings' && <Setup course={course} onSaved={setCourse} />}
        </section>
      </TextCourse>
    </Permissions>
  );
}

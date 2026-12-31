import { Cancel } from '../ui/Cancel';
import { useContext, useEffect, useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { courseTexts } from '../ai/courseTexts';
import { CreateCourse } from '../ai/CreateCourse';
import { asApiError } from '../http';
import { useMay } from '../permissions';
import { navigate } from '../router';
import { teacher } from '../teachers/api';
import { texts as teacherTexts } from '../teachers/texts';
import { TemplateContext, useSay } from '../template';
import { levelOfStudents } from '../theme/level';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Menu } from '../ui/Menu';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { Status } from '../ui/Status';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type CourseSummary, courses } from './api';
import { Categories } from './Categories';
import { CourseCard } from './CourseCard';
import { cardGrid, factsOf } from './facts';
import { texts as pathTexts } from './pathTexts';
import { texts } from './texts';

const t = texts.list;

type State = keyof typeof t.states;

export function CourseList({
  admin,
  creating = false,
}: {
  admin: boolean;
  /** Con la ventana de crear un curso con IA abierta. */
  creating?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState<CourseSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState<string[]>([]);
  const [category, setCategory] = useState('');
  const [state, setState] = useState<State>('');
  const [error, setError] = useState<string | null>(null);
  const [copying, setCopying] = useState<CourseSummary | null>(null);
  const [archiving, setArchiving] = useState<CourseSummary | null>(null);
  const [destroying, setDestroying] = useState<CourseSummary | null>(null);
  const [grouping, setGrouping] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const edits = useMay('courses.edit');
  const creates = useMay('courses.create');
  const publishes = useMay('courses.publish');
  const say = useSay();
  const { personal = false, visiting = false, ai = false } = useContext(TemplateContext);
  // Quien enseña aquí y tiene además su cuenta personal puede traer lo que armó en ella
  const [own] = useLoad(
    (signal) => (admin || personal ? Promise.resolve({ url: null }) : teacher.personal(signal)),
    'personal',
  );
  const reload = () => setAttempt((n) => n + 1);
  const templates = state === 'TEMPLATE';

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        courses.cards(query, controller.signal, { templates }).then(
          (next) => {
            setList(next.data);
            setTotal(next.total ?? next.data.length);
            setCategories(next.categories ?? []);
            setError(null);
          },
          (e: unknown) => {
            if (!controller.signal.aborted) setError(asApiError(e).message);
          },
        );
      },
      query === '' ? 0 : 250,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, attempt, templates]);

  const shown = list?.filter(
    (c) =>
      (templates
        ? c.is_template === true
        : state === 'WEB'
          ? onWeb(c)
          : state === ''
            ? c.state !== 'OVER'
            : c.state === state) &&
      (category === '' || c.category === category),
  );
  const nothing =
    list?.length === 0
      ? query
        ? t.noResults
        : templates
          ? t.noTemplates
          : admin
            ? t.empty
            : t.emptyTeacher
      : t.noFilter;

  return (
    <section className="grid gap-6">
      {creating && <CreateCourse onClose={() => navigate('/cursos')} />}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <PageTitle>{say(admin ? t.title : t.mine)}</PageTitle>
          <PageNote>{t.howTo}</PageNote>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {admin && edits && levelOfStudents() !== 'KINDER' && (
            <Link
              to="/cursos/rutas"
              className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
            >
              {pathTexts.link}
            </Link>
          )}
          {admin && edits && !visiting && (
            <button
              type="button"
              onClick={() => setGrouping(true)}
              className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
            >
              {texts.categories.link}
            </button>
          )}
          {own?.url && (
            <a
              href={`${own.url}/llevar-cursos`}
              className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
            >
              {teacherTexts.carry.bring}
            </a>
          )}
          {creates && ai && !visiting && (
            <Button look="plain" onClick={() => navigate('/cursos/crear-con-ia')}>
              {courseTexts.open}
            </Button>
          )}
          {creates && !visiting && (
            <Button onClick={() => navigate('/cursos/nuevo')}>{say(t.create)}</Button>
          )}
        </div>
      </div>
      <div className="tools">
        <Field
          label={say(t.search)}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          label={t.category}
          options={{
            '': t.allCategories,
            ...Object.fromEntries(categories.map((name) => [name, name])),
          }}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
        <Select
          label={t.state}
          options={t.states}
          value={state}
          onChange={(e) => setState(e.target.value as State)}
        />
      </div>
      {error && (
        <div className="grid justify-items-start gap-3">
          <Notice>{error}</Notice>
          <Button look="plain" onClick={reload}>
            {texts.retry}
          </Button>
        </div>
      )}
      <p role="status" className={!shown || shown.length === 0 ? 'text-muted' : 'sr-only'}>
        {!shown ? !error && texts.loading : shown.length === 0 && say(nothing)}
      </p>
      {list && total > list.length && (
        <p className="text-muted">{say(t.some(list.length, total))}</p>
      )}
      {shown && shown.length > 0 && (
        <ul className={cardGrid}>
          {shown.map((course) => (
            <li key={course.id}>
              <StaffCard
                course={course}
                actions={
                  edits
                    ? [
                        {
                          label: t.editIt,
                          run: () => navigate(`/cursos/${course.id}/ajustes`),
                        },
                        ...(creates ? [{ label: t.duplicate, run: () => setCopying(course) }] : []),
                        ...(publishes && !personal && course.state !== 'OVER'
                          ? [
                              {
                                label: course.is_public ? t.takeOffWeb : t.putOnWeb,
                                run: () =>
                                  void courses
                                    .settings(course.id, { is_public: !course.is_public })
                                    .then(reload, (e: unknown) => setError(asApiError(e).message)),
                              },
                            ]
                          : []),
                        {
                          label: course.is_template ? t.dropTemplate : t.makeTemplate,
                          run: () =>
                            void courses
                              .settings(course.id, { is_template: !course.is_template })
                              .then(reload, (e: unknown) => setError(asApiError(e).message)),
                        },
                        course.archived
                          ? {
                              label: t.restore,
                              run: () =>
                                void courses
                                  .archive(course.id, false)
                                  .then(reload, (e: unknown) => setError(asApiError(e).message)),
                            }
                          : { label: t.archive, run: () => setArchiving(course) },
                        { label: t.destroy, run: () => setDestroying(course) },
                      ]
                    : []
                }
              />
            </li>
          ))}
        </ul>
      )}
      {grouping && (
        <Categories
          onClose={() => {
            setGrouping(false);
            // Pudo cambiar el nombre de la que se está mirando
            setCategory('');
            reload();
          }}
        />
      )}
      {copying && <CopyCourse course={copying} onClose={() => setCopying(null)} />}
      {destroying && (
        <Confirm
          title={t.destroyTitle(destroying.title)}
          detail={say(t.destroyDetail)}
          action={t.destroyAction}
          onConfirm={async () => {
            await courses.destroy(destroying.id);
            reload();
          }}
          onClose={() => setDestroying(null)}
        />
      )}
      {archiving && (
        <Confirm
          title={t.archiveTitle(archiving.title)}
          detail={say(t.archiveDetail)}
          action={t.archiveAction}
          onConfirm={async () => {
            await courses.archive(archiving.id, true);
            reload();
          }}
          onClose={() => setArchiving(null)}
        />
      )}
    </section>
  );
}

/** Hoy sale en la página pública: marcado, visible y sin terminar. */
const onWeb = (c: CourseSummary) => c.is_public === true && c.state === 'ACTIVE';

function StaffCard({
  course: c,
  actions,
}: {
  course: CourseSummary;
  actions: { label: string; run: () => void }[];
}) {
  const say = useSay();
  const [label, tone] = c.archived
    ? [t.archived, 'plain' as const]
    : c.state === 'OVER'
      ? [t.over, 'plain' as const]
      : !c.published
        ? [t.draft, 'warn' as const]
        : c.has_changes
          ? [t.changes, 'warn' as const]
          : [t.published, 'ok' as const];
  return (
    <CourseCard
      course={c}
      to={`/cursos/${c.id}`}
      tag={<Status tone={tone}>{label}</Status>}
      menu={actions.length > 0 && <Menu label={t.actions(c.title)} actions={actions} />}
    >
      {(c.short_name || c.is_template) && (
        <span className="flex flex-wrap items-center gap-2">
          {c.short_name && <span className="font-semibold break-words">{c.short_name}</span>}
          {c.is_template && <Status>{t.template}</Status>}
        </span>
      )}
      {(c.teachers ?? []).length > 0 && (
        <span className="text-muted break-words">{c.teachers?.join(', ')}</span>
      )}
      <span className="text-[0.9375rem]">{say(factsOf(c))}</span>
      {onWeb(c) && (
        <span className="text-[0.9375rem] font-semibold">
          {c.is_featured ? t.onWebFirst : t.onWeb}
        </span>
      )}
      {c.publish_at && !c.published && (
        <span className="text-[0.9375rem] font-semibold">{t.scheduled(c.publish_at)}</span>
      )}
      {c.progress != null && (
        <span className="mt-1 grid gap-1">
          <Bar label={t.group} value={c.progress} max={100} />
          <span className="text-muted text-[0.9375rem] tabular-nums">
            {t.groupProgress(c.progress)}
          </span>
        </span>
      )}
    </CourseCard>
  );
}

/** Empezar un curso desde otro. */
function CopyCourse({ course, onClose }: { course: CourseSummary; onClose: () => void }) {
  const say = useSay();
  const c = texts.copy;
  const [title, setTitle] = useState(c.suggested(course.title));
  const [starts, setStarts] = useState('');
  const form = useSubmit(async () => {
    const { id } = await courses.copy(course.id, title, starts || null);
    navigate(`/cursos/${id}`, { open: 'edit' });
  });
  return (
    <Dialog title={c.title(course.title)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p className="text-muted">{say(c.detail)}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={say(c.name)}
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
        />
        {course.starts_on && (
          <Field
            label={c.starts}
            hint={c.startsHint(course.starts_on)}
            type="date"
            value={starts}
            onChange={(e) => setStarts(e.target.value)}
            error={form.fields.starts_on}
          />
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {c.action}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

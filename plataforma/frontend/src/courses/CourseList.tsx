import { useEffect, useState } from 'react';

import { asApiError } from '../http';
import { navigate, useOpening } from '../router';
import { useMay } from '../permissions';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { type CourseSummary, courses } from './api';
import { CourseRow } from './CourseRow';
import { texts as pathTexts } from './pathTexts';
import { texts } from './texts';
import { levelOfStudents } from '../theme/level';

const t = texts.list;

export function CourseList({ admin }: { admin: boolean }) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState<CourseSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const edits = useMay('courses.edit');
  const say = useSay();
  useOpening(edits, () => setCreating(true));

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        courses.list(query, controller.signal).then(
          (next) => {
            setList(next);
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
  }, [query, attempt]);

  return (
    <section className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-bold">{say(admin ? t.title : t.mine)}</h1>
        {admin && edits && levelOfStudents() !== 'KINDER' && (
          <Link
            to="/cursos/rutas"
            className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
          >
            {pathTexts.link}
          </Link>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <Field
            label={t.search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {edits && <Button onClick={() => setCreating(true)}>{t.create}</Button>}
      </div>
      {error && (
        <div className="grid justify-items-start gap-3">
          <Notice>{error}</Notice>
          <Button look="plain" onClick={() => setAttempt((n) => n + 1)}>
            {texts.retry}
          </Button>
        </div>
      )}
      <p role="status" className={list === null || list.length === 0 ? 'text-muted' : 'sr-only'}>
        {list === null
          ? !error && texts.loading
          : list.length === 0 && (query ? t.noResults : admin ? t.empty : t.emptyTeacher)}
      </p>
      {list !== null && list.length > 0 && (
        <ul className="divide-line border-line divide-y border-y">
          {list.map((course) => (
            <CourseRow
              key={course.id}
              course={course}
              end={
                <span className="flex flex-wrap gap-x-4 sm:grid sm:justify-items-end">
                  <span className="tabular-nums">{t.students(course.students)}</span>
                  <span
                    className={
                      course.published && !course.has_changes
                        ? 'text-muted'
                        : 'text-warn font-semibold'
                    }
                  >
                    {!course.published ? t.draft : course.has_changes ? t.changes : t.published}
                  </span>
                </span>
              }
            />
          ))}
        </ul>
      )}
      {creating && <CreateCourse onClose={() => setCreating(false)} />}
    </section>
  );
}

function CreateCourse({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const form = useSubmit(async () => {
    const course = await courses.create(title);
    navigate(`/cursos/${course.id}`);
  });
  return (
    <Dialog title={t.createTitle} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.name}
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
          autoFocus
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.create}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

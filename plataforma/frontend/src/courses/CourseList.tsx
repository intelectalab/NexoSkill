import { BookOpen } from 'lucide-react';
import { useEffect, useState } from 'react';

import { asApiError } from '../http';
import { hrefOf, navigate } from '../router';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { type CourseSummary, courses } from './api';
import { Cover } from './Cover';
import { texts } from './texts';

const t = texts.list;

export function CourseList({ admin }: { admin: boolean }) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState<CourseSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [attempt, setAttempt] = useState(0);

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
      <h1 className="text-4xl font-bold">{admin ? t.title : t.mine}</h1>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <Field
            label={t.search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button onClick={() => setCreating(true)}>{t.create}</Button>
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
        <ul className="grid gap-4 sm:grid-cols-2">
          {list.map((course) => (
            <li key={course.id}>
              <a
                href={hrefOf(`/cursos/${course.id}`)}
                onClick={(event) => {
                  event.preventDefault();
                  navigate(`/cursos/${course.id}`);
                }}
                className="border-line bg-surface hover:border-brand-ink grid h-full content-start gap-2 rounded-2xl border-2 p-5 no-underline"
              >
                {course.cover ? (
                  <Cover id={course.id} title={course.title} cover={course.cover} />
                ) : (
                  <BookOpen aria-hidden="true" className="text-brand-ink size-6" />
                )}
                <span className="text-xl font-bold break-words">{course.title}</span>
                {course.summary && <span className="text-muted">{course.summary}</span>}
                <span className="text-muted flex flex-wrap gap-x-3">
                  <span>{t.students(course.students)}</span>
                  <span
                    className={course.published && !course.has_changes ? 'text-ok' : 'text-warn'}
                  >
                    {!course.published ? t.draft : course.has_changes ? t.changes : t.published}
                  </span>
                </span>
              </a>
            </li>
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

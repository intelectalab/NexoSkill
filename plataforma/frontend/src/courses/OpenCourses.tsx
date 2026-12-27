import { useState } from 'react';

import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { useSubmit } from '../ui/useSubmit';
import { learn, type OpenCourse, type Waiting } from './api';
import { CourseCard } from './CourseCard';
import { cardGrid } from './facts';
import { texts } from './texts';

const t = texts.learn;

/** Los cursos gratuitos donde todavía no está: se inscribe por su cuenta. */
export function OpenCourses({
  courses,
  waiting,
  onWait,
}: {
  courses: OpenCourse[];
  waiting: Waiting[];
  onWait: (waiting: Waiting[]) => void;
}) {
  const say = useSay();
  if (courses.length === 0) return null;
  return (
    <section className="grid gap-4">
      <h2 className="text-2xl font-bold">{say(t.others)}</h2>
      <ul className={cardGrid}>
        {courses.map((c) => (
          <li key={c.id}>
            <CourseCard course={c} to={null}>
              {c.summary && (
                <p className="text-muted line-clamp-3 break-words">{plain(c.summary)}</p>
              )}
              <Enroll
                course={c}
                closed={c.closed}
                full={c.full}
                waits={waiting.some((w) => w.id === c.id)}
                onWait={onWait}
              />
            </CourseCard>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Entrar a un curso gratuito, con su clave si la pide, o esperar un cupo. */
export function Enroll({
  course,
  closed,
  full,
  waits,
  onWait,
}: {
  course: { id: string; title: string; with_key?: boolean | null };
  closed: string | null;
  full: boolean;
  /** Ya está en su lista de espera. */
  waits: boolean;
  onWait: (waiting: Waiting[]) => void;
}) {
  const say = useSay();
  const [asking, setAsking] = useState(false);
  const [key, setKey] = useState('');
  const withKey = course.with_key === true;
  const enter = useSubmit(async () => {
    await learn.enter(course.id, key);
    navigate(`/cursos/${course.id}`);
  });
  const wait = useSubmit(async () => {
    onWait(await (withKey ? learn.wait(key) : learn.waitOpen(course.id)));
    setAsking(false);
  });
  const go = full ? wait : enter;
  const action = full ? t.wait : t.enroll;
  const problem = go.message ?? go.fields.course;
  if (waits) return <p className="font-semibold">{t.waits}</p>;
  return (
    <div className="grid justify-items-start gap-2">
      {closed && <p className="font-semibold">{closed}</p>}
      {(closed === null || full) && (
        <>
          {!asking && problem && <Notice>{problem}</Notice>}
          <Button
            look={full ? 'plain' : 'main'}
            disabled={go.busy}
            aria-label={`${action}: ${course.title}`}
            onClick={withKey ? () => setAsking(true) : go.run}
          >
            {action}
          </Button>
        </>
      )}
      {asking && (
        <Dialog title={course.title} onClose={() => setAsking(false)}>
          <form onSubmit={go.onSubmit} className="grid gap-5" noValidate>
            <p className="text-muted">{say(t.joinDetail)}</p>
            {problem && <Notice>{problem}</Notice>}
            <Field
              label={t.key}
              value={key}
              maxLength={40}
              autoComplete="off"
              onChange={(e) => {
                setKey(e.target.value);
                go.clear();
              }}
              error={go.fields.key}
            />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={go.busy || key.trim() === ''}>
                {action}
              </Button>
              <Button look="plain" onClick={() => setAsking(false)}>
                {texts.cancel}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}

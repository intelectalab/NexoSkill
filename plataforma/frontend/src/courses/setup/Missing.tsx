import type { CourseOffer } from '../../sales/api';
import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Link } from '../../ui/Link';
import type { Draft } from '../api';
import { checks } from './checks';
import { texts } from './texts';

const t = texts.missing;

/** Lo que está y lo que falta. Es una ayuda: nada de esto impide mostrar el curso. */
export function Missing({
  course,
  offer,
  onPublish,
}: {
  course: Draft;
  offer: CourseOffer | null;
  /** Null: ya se ve, o no le toca mostrarlo. */
  onPublish: (() => void) | null;
}) {
  const say = useSay();
  const all = checks(course, offer);
  const done = all.every(([ready]) => ready);
  return (
    <>
      <ul className="grid gap-3">
        {all.map(([ready, text]) => (
          <li key={text} className="flex items-start gap-3">
            <span
              className={`mt-0.5 shrink-0 rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold ${ready ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}
            >
              {ready ? `✓ ${t.ready}` : t.lacks}
            </span>
            <span className="min-w-0 break-words">{say(text)}</span>
          </li>
        ))}
      </ul>
      {onPublish && (
        <div className="grid justify-items-start gap-2">
          {!done && <p className="text-muted">{t.publishHint}</p>}
          <Button onClick={onPublish}>{say(done ? texts.publish : t.publish)}</Button>
        </div>
      )}
      <Link
        to={`/cursos/${course.id}`}
        className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
      >
        {course.mode === 'MOCKS' ? t.goMocks : t.goContent}
      </Link>
    </>
  );
}

import { ArrowLeft, ArrowRight, Check, Lock } from 'lucide-react';

import { hrefOf, navigate } from '../router';
import { texts as moduleTexts } from '../sales/moduleTexts';
import { goToPay, isMineToPay } from '../sales/PayModule';
import { useFeature } from '../template';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import type { LearnCourse, LearnItem } from './api';
import { resumeAt, type Place } from './steps';
import { texts } from './texts';

const t = texts.learn;

/** En qué paso de la sección está. */
export function StepsBar({ place }: { place: Place }) {
  const { steps, at, section } = place;
  return (
    <div className="grid gap-2">
      <p className="text-muted">
        <span className="text-ink font-semibold">{section.title}</span>
        <span className="block tabular-nums">{t.stepOf(at, steps.length)}</span>
      </p>
      <ol aria-hidden="true" className="flex gap-1">
        {steps.map((step, i) => (
          <li
            key={step.id}
            className={`h-1.5 flex-1 rounded-full ${step.done ? 'bg-ok' : i === at - 1 ? 'bg-brand' : 'bg-line'}`}
          />
        ))}
      </ol>
    </div>
  );
}

/** Al pie de cada elemento: lo que sigue. Al cerrar una sección, la siguiente; al cerrar el curso, su final. */
export function StepNav({
  course,
  place,
  done,
  onDone,
  busy,
}: {
  course: LearnCourse;
  place: Place;
  done: boolean;
  /** Si el alumno mismo lo marca como terminado, y todavía no lo hizo. */
  onDone: ((then: LearnItem | null) => void) | null;
  busy: boolean;
}) {
  // No basta con que la institución dé certificados: este curso tiene que darlo
  const certificates = useFeature('certificates') && course.gives_certificate === true;
  const sells = useFeature('sales');
  const { previous, next, nextSection, pending, section } = place;
  const path = (item: LearnItem) => `/cursos/${course.id}/${item.id}`;
  const sectionDone = done && pending.length === 0;
  const courseDone = course.progress === 100 && done;
  const closing = nextSection !== null || next === null;
  // Al marcarlo se abre lo que solo esperaba a este
  const waitsForThis = onDone !== null && next?.lock?.reason === 'AFTER';
  const opens = next !== null && (next.lock === null || waitsForThis);
  // Al final de todo, con algo pendiente atrás: se vuelve a eso
  const left = next === null && !courseDone && !onDone ? resumeAt(course) : null;

  // Terminó y lo único que falta es el pago: se le ofrece aquí mismo
  const pays = sells && sectionDone && isMineToPay(next?.lock) ? next.lock : null;

  const forward = nextSection ? t.toSection(nextSection.title) : next ? t.nextStep(next.title) : '';
  const go = (item: LearnItem) => navigate(path(item));

  return (
    <nav aria-label={t.steps} className="border-line grid gap-5 border-t pt-6">
      {closing && sectionDone && (
        <div role="status" className="bg-ok-soft text-ok flex items-start gap-3 rounded-2xl p-5">
          <Check aria-hidden="true" className="mt-1 size-6 shrink-0" />
          <div className="grid gap-1">
            <p className="font-display text-xl font-bold break-words">
              {courseDone && next === null
                ? t.courseDone(course.title)
                : t.sectionDone(section.title)}
            </p>
            <p>
              {courseDone && next === null
                ? certificates && t.courseDoneDetail
                : nextSection && t.comesNext(nextSection.title)}
            </p>
          </div>
        </div>
      )}
      {closing && done && pending.length > 0 && (
        <div className="grid gap-1">
          <p className="font-semibold">{t.pending(section.title)}</p>
          <ul className="grid">
            {pending.map((item) => (
              <li key={item.id}>
                {item.lock ? (
                  <span className="text-lock flex min-h-11 items-center">{item.title}</span>
                ) : (
                  <Link
                    to={path(item)}
                    className="text-brand-ink flex min-h-11 items-center underline"
                  >
                    {item.title}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {next?.lock && !waitsForThis && (
        <p className="text-lock flex items-center gap-2">
          <Lock aria-hidden="true" className="size-5 shrink-0" />
          {t.nextLocked(next.title, t.locked(next.lock))}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {previous && !previous.lock && (
          <Button look="plain" className="flex items-center gap-2" onClick={() => go(previous)}>
            <ArrowLeft aria-hidden="true" className="size-5 shrink-0" />
            {t.previousStep}
          </Button>
        )}
        {onDone ? (
          <Button
            disabled={busy}
            className="flex max-w-full items-center gap-2 text-left sm:ml-auto"
            onClick={() => onDone(opens ? next : null)}
          >
            {nextSection || !opens ? t.finish(nextSection !== null) : t.doneAndGo}
            {opens && !nextSection && <ArrowRight aria-hidden="true" className="size-5 shrink-0" />}
          </Button>
        ) : opens ? (
          <a
            href={hrefOf(path(next))}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.preventDefault();
              go(next);
            }}
            className={`rounded-button flex min-h-12 max-w-full items-center gap-2 px-6 py-2 font-semibold no-underline sm:ml-auto ${done ? 'bg-brand text-on-brand hover:brightness-110' : 'border-line hover:bg-soft border-2'}`}
          >
            <span className="min-w-0 break-words">{forward}</span>
            <ArrowRight aria-hidden="true" className="size-5 shrink-0" />
          </a>
        ) : (
          <>
            {left && (
              <Button className="sm:ml-auto" onClick={() => go(left)}>
                {t.resume(left.title)}
              </Button>
            )}
            {courseDone && certificates && (
              <Button className="sm:ml-auto" onClick={() => navigate('/certificados')}>
                {t.certificates}
              </Button>
            )}
            {pays && (
              <Button className="sm:ml-auto" onClick={() => goToPay(pays)}>
                {moduleTexts.learn.payAndGo(pays.amount)}
              </Button>
            )}
            <Button look="plain" onClick={() => navigate(`/cursos/${course.id}`)}>
              {t.back}
            </Button>
          </>
        )}
      </div>
    </nav>
  );
}

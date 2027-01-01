import { Check, ChevronDown, Lock } from 'lucide-react';

import { isMineToPay, ModuleToPay, PayButton } from '../sales/PayModule';
import { useFeature } from '../template';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import type { LearnCourse } from './api';
import { openItem, SectionItems } from './SectionItems';
import { countOf, resumeAt } from './steps';
import { texts } from './texts';

const t = texts.learn;
const s = t.self;
type Section = LearnCourse['sections'][number];

/** Un curso a su ritmo: cada módulo es una caja con un solo botón, o con lo que falta para abrirla. */
export function SelfModules({
  course,
  onLook,
}: {
  course: LearnCourse;
  onLook?: ((item: string) => void) | undefined;
}) {
  const resume = resumeAt(course);
  return (
    <ol className="grid items-start gap-4 sm:grid-cols-2">
      {course.sections.map((section, n) => (
        <Module
          key={section.id}
          course={course}
          section={section}
          n={n + 1}
          current={resume?.id}
          onLook={onLook}
        />
      ))}
    </ol>
  );
}

function Module({
  course,
  section,
  n,
  current,
  onLook,
}: {
  course: LearnCourse;
  section: Section;
  n: number;
  current: string | undefined;
  onLook: ((item: string) => void) | undefined;
}) {
  const sells = useFeature('sales');
  const { done, total } = countOf(section);
  const steps = section.items.filter((i) => i.type !== 'LABEL');
  const next = steps.find((i) => !i.done && !i.lock);
  const { module = null, earn = null } = section;
  // Cerrada: por el módulo entero o porque nada de lo que falta se abre todavía
  const whole = module?.reason === 'MODULE' || module?.reason === 'PREVIOUS' ? module : null;
  const lock = whole ?? (total > 0 && steps.every((i) => i.lock) ? (steps[0]?.lock ?? null) : null);
  const passed = module?.reason === 'DONE' || (total > 0 && done === total);
  const go = next ?? steps.find((i) => !i.lock);
  const label = passed ? s.again : done > 0 ? s.resume : s.start;
  return (
    <li
      className={`border-box-line grid gap-3 rounded-2xl border p-5 ${lock ? 'bg-soft' : 'bg-box'}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted font-semibold">{s.number(n)}</span>
        {passed ? (
          <span className="bg-ok-soft text-ok inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold">
            <Check aria-hidden="true" className="size-4" /> {t.module.DONE}
          </span>
        ) : (
          lock && <Lock aria-label={s.closed} className="text-muted size-5" />
        )}
      </div>
      <h2 className="text-xl font-bold break-words">{section.title}</h2>
      {total > 0 && !lock && (
        <div className="grid gap-1">
          <Bar label={s.progress(section.title)} value={done} max={total} />
          <p className="text-muted text-[0.9375rem] tabular-nums">{t.counted(done, total)}</p>
        </div>
      )}
      {lock?.reason === 'MODULE' ? (
        <ModuleToPay lock={lock} more={t.alsoAsks(lock)} of={null} />
      ) : (
        lock && <p>{lock.reason === 'TRIAL' && earn ? s.earn(earn, sells) : t.locked(lock)}</p>
      )}
      {lock ? (
        sells && isMineToPay(lock) ? (
          <PayButton lock={lock} of={section.title} />
        ) : sells && lock.reason === 'TRIAL' ? (
          <Link
            to="/catalogo"
            aria-label={`${s.buy}: ${section.title}`}
            className="rounded-button bg-brand text-on-brand inline-flex min-h-12 items-center justify-self-start px-5 font-semibold no-underline hover:brightness-110"
          >
            {s.buy}
          </Link>
        ) : null
      ) : go ? (
        <Button
          look={passed ? 'plain' : 'main'}
          className="justify-self-start"
          aria-label={`${label}: ${section.title}`}
          onClick={() => openItem(course.id, go.id, onLook)}
        >
          {label}
        </Button>
      ) : null}
      {section.items.length > 0 && (
        // Sin nada que abrir, lo que trae es solo para leer: se ve de una vez
        <details open={total === 0} className="group">
          <summary className="text-brand-ink flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
            {s.content}
            <ChevronDown
              aria-hidden="true"
              className="size-5 transition-transform group-open:rotate-180"
            />
          </summary>
          <SectionItems
            courseId={course.id}
            section={section}
            current={current}
            quiet={lock !== null}
            onLook={onLook}
          />
        </details>
      )}
    </li>
  );
}

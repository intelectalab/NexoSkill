import { hrefOf } from '../router';
import type { ActiveMonth } from './api';
import { monthName, texts } from './texts';

const t = texts.active;

/** Cuántos alumnos entraron cada mes, y sus nombres en un Excel: lo que se revisa antes de facturar. */
export function StudentMonths({
  months,
  sheet,
}: {
  months: ActiveMonth[];
  /** De dónde se descarga la lista de un mes. Null: no puede verla. */
  sheet: ((month: string) => string) | null;
}) {
  if (months.length === 0) return null;
  return (
    <section className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <p className="text-muted">{t.about}</p>
      </div>
      <ul className="sheet divide-line divide-y">
        {months.map(({ month, students, unnamed = 0 }, i) => (
          <li
            key={month}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3"
          >
            <span className="grid">
              <strong>{monthName(month)}</strong>
              <span className="text-muted tabular-nums">
                {t.count(students)}
                {i === 0 && ` ${t.soFar}`}
                {unnamed > 0 && `. ${t.unnamed(unnamed)}`}
              </span>
            </span>
            {sheet && students > 0 && (
              <a
                href={hrefOf(sheet(month))}
                download
                aria-label={t.downloadOf(monthName(month))}
                className="text-brand-ink inline-flex min-h-11 items-center font-semibold underline"
              >
                {t.download}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

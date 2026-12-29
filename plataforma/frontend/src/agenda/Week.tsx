import { Plus } from 'lucide-react';
import type { CSSProperties } from 'react';

import type { Block } from './schedule';
import { texts as t } from './scheduleTexts';
import { lanes, minutes, weekdayOf } from './lanes';

const PER_HOUR = 6.5; // rem

/** La semana. En un teléfono, un día debajo del otro; con espacio, las horas a la izquierda y un día por columna. */
export function Week({
  blocks,
  onAdd,
  onOpen,
  showTeacher = false,
}: {
  blocks: Block[];
  onAdd?: (weekday: number) => void;
  onOpen?: (block: Block) => void;
  showTeacher?: boolean;
}) {
  const last = Math.max(5, ...blocks.map((b) => b.weekday), onAdd ? 6 : 5);
  const from = Math.floor(Math.min(8 * 60, ...blocks.map((b) => minutes(b.starts))) / 60);
  const to = Math.ceil(Math.max(13 * 60, ...blocks.map((b) => minutes(b.ends))) / 60);
  const today = weekdayOf(new Date());
  const place = (clock: string) => `${String((minutes(clock) / 60 - from) * PER_HOUR)}rem`;
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <div
      className="grid gap-5 xl:grid-cols-[3.5rem_repeat(var(--days),minmax(0,1fr))] xl:gap-2"
      style={{ '--days': last, '--tall': `${String((to - from) * PER_HOUR)}rem` } as CSSProperties}
    >
      <div aria-hidden="true" className="text-muted relative mt-14 hidden text-right xl:block">
        {hours.map((h) => (
          <span
            key={h}
            className="absolute right-1 -translate-y-1/2 text-[0.9375rem] tabular-nums"
            style={{ top: `${String((h - from) * PER_HOUR)}rem` }}
          >
            {String(h).padStart(2, '0')}:00
          </span>
        ))}
      </div>
      {t.days.slice(0, last).map((name, i) => {
        const day = lanes(blocks.filter((b) => b.weekday === i + 1));
        return (
          <section key={name} className="grid content-start gap-2">
            <header className="flex min-h-12 items-center justify-between gap-1">
              <h2 className={`text-lg font-bold ${today === i + 1 ? 'text-brand-ink' : ''}`}>
                {name}
              </h2>
              {onAdd && (
                <button
                  type="button"
                  aria-label={t.addOn(name)}
                  onClick={() => onAdd(i + 1)}
                  className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
                >
                  <Plus aria-hidden="true" className="size-5" />
                </button>
              )}
            </header>
            <div className="xl:border-line xl:bg-surface relative xl:h-[var(--tall)] xl:rounded-2xl xl:border">
              {day.length === 0 && <p className="text-muted xl:sr-only">{t.free}</p>}
              <ul className="grid gap-2 xl:block">
                {day.map(({ block, lane, lanes: n }) => {
                  const inside = (
                    <>
                      <span className="block leading-snug font-bold break-words hyphens-auto">
                        {block.name}
                      </span>
                      <span className="block text-[0.9375rem] whitespace-nowrap tabular-nums">
                        {t.range(block.starts, block.ends)}
                      </span>
                      {[showTeacher && block.teacher, block.room, block.campus]
                        .filter(Boolean)
                        .map((line) => (
                          <span
                            key={String(line)}
                            className="block text-[0.9375rem] leading-snug break-words"
                          >
                            {line}
                          </span>
                        ))}
                    </>
                  );
                  const look =
                    'bg-soft border-brand-ink block w-full rounded-xl border-l-4 px-3 py-2 text-left xl:flex xl:h-full xl:flex-col xl:justify-start xl:overflow-hidden xl:py-1 xl:pr-1 xl:pl-2';
                  return (
                    <li
                      key={block.id}
                      className="xl:absolute xl:top-[var(--top)] xl:left-[var(--left)] xl:h-[var(--height)] xl:w-[var(--width)] xl:p-0.5"
                      style={
                        {
                          '--top': place(block.starts),
                          '--height': `${String(((minutes(block.ends) - minutes(block.starts)) / 60) * PER_HOUR)}rem`,
                          '--left': `${String((lane / n) * 100)}%`,
                          '--width': `${String(100 / n)}%`,
                        } as CSSProperties
                      }
                    >
                      {onOpen ? (
                        <button
                          type="button"
                          onClick={() => onOpen(block)}
                          className={`${look} hover:outline-brand-ink hover:outline-2`}
                        >
                          {inside}
                        </button>
                      ) : (
                        <div className={look}>{inside}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}

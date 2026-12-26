import type { Criterion, Mark } from './api';
import { Met } from './ReviewNote';
import { total } from './scoring';
import { texts } from './texts';

const t = texts.task;

/** Lo que se va a mirar, antes de entregar. */
export function CriteriaShown({ criteria }: { criteria: Criterion[] }) {
  return (
    <ul className="grid gap-3">
      {criteria.map((c, i) =>
        typeof c === 'string' ? (
          <li key={i}>{c}</li>
        ) : (
          <li key={i} className="grid gap-1.5">
            <span className="font-semibold">{c.name}</span>
            <Levels levels={c.levels} chosen={null} />
          </li>
        ),
      )}
    </ul>
  );
}

function Levels({ levels, chosen }: { levels: Mark['levels']; chosen: number | null }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {levels.map((level, i) => (
        <li
          key={i}
          aria-current={i === chosen ? true : undefined}
          className={`rounded-xl border-2 px-3 py-1.5 ${i === chosen ? 'border-brand bg-brand-tint font-semibold' : 'border-line'}`}
        >
          {level.label} <span className="text-muted">{t.points(Number(level.points))}</span>
          {i === chosen && <span className="sr-only"> ({t.yourLevel})</span>}
        </li>
      ))}
    </ul>
  );
}

/** Lo que marcó su docente, tal como estaba la rúbrica ese día. */
export function Marks({ marks }: { marks: Mark[] }) {
  const sum = total(marks);
  return (
    <div className="grid gap-3">
      <ul className="grid gap-3">
        {marks.map((m, i) =>
          m.levels.length === 0 ? (
            <Met key={i} text={m.name} met={m.met} />
          ) : (
            <li key={i} className="grid gap-1.5">
              <span className="font-semibold">{m.name}</span>
              <Levels levels={m.levels} chosen={m.chosen} />
            </li>
          ),
        )}
      </ul>
      {sum && <p className="text-muted">{t.sum(sum.points, sum.max)}</p>}
    </div>
  );
}

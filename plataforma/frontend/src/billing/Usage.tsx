import type { Used } from './api';
import { amount, texts as t } from './texts';

export const isNear = ({ used, limit }: { used: number; limit: number | null }) =>
  // Con lugar para uno solo, estar lleno es lo normal
  limit !== null && limit > 1 && used * 100 >= limit * 80;

/** Cuánto se usa de lo que trae el plan. Cerca del límite cambia de color y lo dice. */
export function Usage({ of, name }: { of: Pick<Used, 'key' | 'used' | 'limit'>; name?: string }) {
  const { key, used, limit } = of;
  const said =
    limit === null ? t.free(amount(key, used)) : t.of(amount(key, used), amount(key, limit));
  const near = isNear(of);
  return (
    <div className="grid content-start gap-1.5">
      <p className="flex flex-wrap justify-between gap-x-3">
        {name && <span className="font-semibold">{name}</span>}
        <span className="tabular-nums">{said}</span>
      </p>
      {limit !== null && (
        <span aria-hidden="true" className="bg-line block h-2.5 overflow-hidden rounded-full">
          <span
            className={`block h-full ${near ? 'bg-warn' : 'bg-brand'}`}
            style={{
              width: `${String(limit === 0 ? (used > 0 ? 100 : 0) : Math.min(100, (100 * used) / limit))}%`,
            }}
          />
        </span>
      )}
      {near && (
        <span className="text-warn font-semibold">
          {key === 'STUDENTS' && used > (limit ?? 0)
            ? t.over
            : used >= (limit ?? 0)
              ? t.full
              : t.near}
        </span>
      )}
    </div>
  );
}

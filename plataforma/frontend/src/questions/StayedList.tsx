import { WithFormulas } from '../ui/RichText';
import type { Stayed } from './api';
import { texts } from './texts';

const t = texts.stayed;

/** Las que no se quitaron, con dónde se usan: así se sabe de dónde sacarlas. */
export function StayedList({ list, count }: { list: Stayed[]; count: number }) {
  if (list.length === 0) return null;
  return (
    <details open={list.length <= 10}>
      <summary className="min-h-11 cursor-pointer content-center font-semibold">
        {t.title(count)}
      </summary>
      <ul className="divide-line max-h-72 divide-y overflow-y-auto">
        {list.map((one, i) => (
          <li key={i} className="py-2 break-words">
            <WithFormulas text={one.stem} />
            <span className="text-muted block text-[0.9375rem]">{t.where(one.where)}</span>
          </li>
        ))}
      </ul>
      {count > list.length && <p className="text-muted">{t.more(count - list.length)}</p>}
    </details>
  );
}

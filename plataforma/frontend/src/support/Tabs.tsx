import { Button } from '../ui/Button';
import { texts } from './texts';

/** Qué parte de la lista se ve. */
export function Tabs<K extends string>({
  label,
  options,
  value,
  count,
  onChange,
}: {
  label: string;
  options: Record<K, string>;
  value: K;
  /** Cuántas hay en la primera. */
  count: number | undefined;
  onChange: (next: K) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {(Object.keys(options) as K[]).map((key, i) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className="border-line aria-pressed:bg-brand aria-pressed:text-on-brand aria-pressed:border-brand not-aria-pressed:hover:bg-soft rounded-button min-h-11 border-2 px-4 font-semibold"
        >
          {options[key]}
          {i === 0 && count !== undefined && count > 0 && ` (${String(count)})`}
        </button>
      ))}
    </div>
  );
}

export function Pager({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={texts.pages} className="flex flex-wrap items-center gap-3">
      <Button look="plain" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {texts.previous}
      </Button>
      <span>{texts.page(page, pages)}</span>
      <Button look="plain" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        {texts.next}
      </Button>
    </nav>
  );
}

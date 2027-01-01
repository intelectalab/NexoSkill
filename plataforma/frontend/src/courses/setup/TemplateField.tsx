import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

import { asApiError } from '../../http';
import { useSay } from '../../template';
import { Field } from '../../ui/Field';
import { type CourseSummary, courses } from '../api';
import { texts } from './texts';

const t = texts.start;
const SHOWN = 30;
const PAUSE = 250;

const nameOf = (c: CourseSummary) => [c.title, c.short_name].filter(Boolean).join(' · ');

/**
 * De qué curso se parte. Se escribe el nombre o el código y se elige; los cursos patrón van primero y después el resto,
 * cada uno con su categoría. La primera opción es no partir de ninguno.
 */
export function TemplateField({
  value,
  onPick,
}: {
  value: CourseSummary | null;
  onPick: (course: CourseSummary | null) => void;
}) {
  const say = useSay();
  const list = useId();
  /** Lo que se busca. Null: se muestra lo elegido. */
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const query = (text ?? '').trim();
  const [found, setFound] = useState<{ query: string; data: CourseSummary[]; total: number }>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        courses.cards(query, controller.signal, { limit: SHOWN, templatesFirst: true }).then(
          ({ data, total = data.length }) => {
            setFound({ query, data, total });
            setProblem(undefined);
          },
          (e: unknown) => {
            if (!controller.signal.aborted) setProblem(asApiError(e).message);
          },
        );
      },
      query === '' ? 0 : PAUSE,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const hits = found?.data ?? [];
  const options: (CourseSummary | null)[] = [...(query === '' ? [null] : []), ...hits];
  const chosen = Math.min(at, options.length - 1);
  const place = (i: number) => `${list}-${String(i)}`;
  const pick = (course: CourseSummary | null) => {
    onPick(course);
    setText(null);
    setOpen(false);
  };
  const show = () => {
    if (open) return;
    setOpen(true);
    setAt(0);
  };
  const go = (next: number) => {
    setAt(next);
    document.getElementById(place(next))?.scrollIntoView?.({ block: 'nearest' });
  };
  /** Encima de la primera plantilla y del primer curso que no lo es. */
  const heading = (i: number) => {
    const course = options[i];
    if (!course) return null;
    const before = options[i - 1];
    if (before && Boolean(before.is_template) === Boolean(course.is_template)) return null;
    return say(course.is_template ? t.templates : t.others);
  };
  return (
    <div className="grid content-start gap-2">
      <Field
        label={t.from}
        hint={say(t.fromHint)}
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={open && chosen >= 0 ? place(chosen) : undefined}
        autoComplete="off"
        maxLength={100}
        value={text ?? (value ? nameOf(value) : say(t.blank))}
        error={problem}
        end={
          <ChevronDown aria-hidden="true" className="text-muted pointer-events-none mr-3 size-5" />
        }
        onClick={(e) => {
          if (text === null) e.currentTarget.select();
          show();
        }}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setAt(0);
        }}
        onBlur={() => {
          setText(null);
          setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) return show();
            if (options.length > 0)
              go((chosen + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
          } else if (e.key === 'Enter' && open) {
            // Aquí Enter elige, y solo entre lo que responde a lo escrito: no envía el formulario
            e.preventDefault();
            const option = options[chosen];
            if (option !== undefined && (option === null || found?.query === query)) pick(option);
          } else if (e.key === 'Escape' && open) {
            e.preventDefault();
            e.stopPropagation();
            setText(null);
            setOpen(false);
          }
        }}
      />
      <ul
        id={list}
        role="listbox"
        aria-label={t.from}
        hidden={!open || options.length === 0}
        // Elegir no le quita el foco al campo
        onMouseDown={(e) => e.preventDefault()}
        className="border-line bg-surface max-h-80 overflow-y-auto rounded-xl border"
      >
        {options.map((c, i) => (
          <li key={c?.id ?? ''} role="presentation">
            {heading(i) && (
              <p className="text-muted px-4 pt-3 pb-1 text-[0.9375rem] font-semibold">
                {heading(i)}
              </p>
            )}
            <div
              id={place(i)}
              role="option"
              aria-selected={i === chosen}
              onClick={() => pick(c)}
              className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 py-1.5 leading-tight ${i === chosen ? 'bg-soft' : 'hover:bg-soft'}`}
            >
              <span className="min-w-0 flex-1 break-words">
                <span className="font-semibold">{c ? nameOf(c) : say(t.blank)}</span>
                {c?.category && ' '}
                {c?.category && <span className="text-muted">· {c.category}</span>}
              </span>
              {(c?.id ?? null) === (value?.id ?? null) && (
                <Check aria-hidden="true" className="size-5 shrink-0" />
              )}
            </div>
          </li>
        ))}
      </ul>
      <p role="status" className="text-muted empty:hidden">
        {open &&
          found?.query === query &&
          (hits.length === 0
            ? query !== '' && t.nothing
            : found.total > hits.length && say(t.some(hits.length, found.total)))}
      </p>
    </div>
  );
}

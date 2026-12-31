import { type ReactNode, useEffect, useId, useState } from 'react';

import { plainDay } from '../dates';
import { asApiError } from '../http';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { type CourseSummary, courses } from './api';
import { texts } from './texts';

const t = texts.finder;
/** Cuántos se muestran. Con más, se dice cuántos hay y se sigue escribiendo. */
const SHOWN = 30;

/** Lo que distingue a un curso de otro que se llama igual. */
const detailOf = (c: CourseSummary) =>
  [
    c.short_name,
    c.is_template && t.template,
    c.starts_on && t.starts(plainDay(c.starts_on)),
    c.archived && texts.list.archived,
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * Elegir un curso entre todos: se busca según se escribe, por su nombre o su nombre corto, en el servidor. Con las
 * flechas se recorre, con Enter se elige y con Escape se cierra la lista.
 */
export function CourseFinder({
  label,
  hint,
  value,
  onPick,
  except,
  open: starts = false,
  none = null,
}: {
  label: string;
  hint: string;
  value: CourseSummary | null;
  onPick: (course: CourseSummary | null) => void;
  /** El curso que ya se tiene abierto. */
  except?: string;
  /** Con la lista a la vista desde el principio: elegir es lo único que hay que hacer. */
  open?: boolean;
  /** Lo que se muestra si no hay ninguno. */
  none?: ReactNode;
}) {
  const say = useSay();
  const list = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(starts);
  const [at, setAt] = useState(-1);
  /** El foco sigue a quien elige o cambia; no se mueve solo al abrir la pantalla. */
  const [moved, setMoved] = useState(false);
  const [found, setFound] = useState<{ query: string; data: CourseSummary[]; total: number }>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        courses
          .cards(query, controller.signal, { limit: SHOWN, ...(except ? { except } : {}) })
          .then(
            ({ data, total = data.length }) => {
              setFound({ query, data, total });
              setError(null);
            },
            (e: unknown) => {
              if (!controller.signal.aborted) setError(asApiError(e).message);
            },
          );
      },
      query === '' ? 0 : 250,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, except]);

  const pick = (course: CourseSummary | null) => {
    setMoved(true);
    setQuery('');
    setAt(-1);
    setOpen(course === null || starts);
    onPick(course);
  };

  if (value)
    return (
      <div role="group" aria-label={label} className="grid gap-1">
        <p className="font-semibold">{label}</p>
        <div className="border-line flex flex-wrap items-center justify-between gap-2 rounded-xl border py-1 pr-1 pl-4">
          <span className="min-w-0 leading-tight">
            <span className="block font-semibold break-words">{value.title}</span>
            <span className="text-muted text-[0.9375rem] break-words">{detailOf(value)}</span>
          </span>
          <Button look="plain" autoFocus={moved} onClick={() => pick(null)}>
            {t.change}
          </Button>
        </div>
      </div>
    );
  if (found?.query === '' && found.total === 0 && query === '') return none;

  const hits = found?.data ?? [];
  const chosen = Math.min(at, hits.length - 1);
  const place = (i: number) => `${list}-${String(i)}`;
  const go = (next: number) => {
    setAt(next);
    document.getElementById(place(next))?.scrollIntoView?.({ block: 'nearest' });
  };
  return (
    <div className="grid gap-2">
      <Field
        label={label}
        hint={say(hint)}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-activedescendant={open && hits[chosen] ? place(chosen) : undefined}
        autoComplete="off"
        autoFocus={moved}
        maxLength={100}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(starts || e.target.value !== '');
          setAt(e.target.value === '' ? -1 : 0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) setOpen(true);
            if (hits.length > 0)
              go(
                e.key === 'ArrowDown'
                  ? (chosen + 1) % hits.length
                  : (Math.max(chosen, 0) - 1 + hits.length) % hits.length,
              );
          } else if (e.key === 'Enter') {
            // Aquí Enter elige: nunca envía el formulario. Y solo entre lo que responde a lo escrito
            e.preventDefault();
            const hit = open && found?.query === query ? hits[chosen] : undefined;
            if (hit) pick(hit);
          } else if (e.key === 'Escape' && open && !starts) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {error && <Notice>{error}</Notice>}
      <p role="status" className="text-muted">
        {found &&
          say(
            found.total === 0
              ? t.nothing
              : found.total > hits.length && open
                ? t.some(hits.length, found.total)
                : t.total(found.total, found.query !== ''),
          )}
      </p>
      <ul
        id={list}
        role="listbox"
        aria-label={label}
        hidden={!open || hits.length === 0}
        className="border-line divide-line max-h-64 divide-y overflow-y-auto rounded-xl border"
      >
        {hits.map((c, i) => (
          <li
            key={c.id}
            id={place(i)}
            role="option"
            aria-selected={i === chosen}
            onClick={() => pick(c)}
            className={`grid min-h-12 cursor-pointer content-center px-4 py-1.5 leading-tight ${i === chosen ? 'bg-soft' : 'hover:bg-soft'}`}
          >
            <span className="font-semibold break-words">{c.title}</span>
            {detailOf(c) && (
              <span className="text-muted text-[0.9375rem] break-words">{detailOf(c)}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

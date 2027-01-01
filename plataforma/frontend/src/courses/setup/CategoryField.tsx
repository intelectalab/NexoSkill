import { Check, ChevronDown, CircleSlash, Folder, Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { asApiError } from '../../http';
import { drawing } from '../../questions/board/catalog';
import { useSay } from '../../template';
import { Field } from '../../ui/Field';
import { plain } from '../../ui/FinderBox';
import { useLoad } from '../../ui/useLoad';
import { type Alike, AlikeCategory, alikeOf } from '../AlikeCategory';
import { categories, type Category } from '../api';
import { texts as common } from '../texts';
import { texts } from './texts';

const t = texts.basic;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Lo que se necesita de cada una. Sin poder leer la lista completa, solo se sabe su nombre. */
type Known = Pick<Category, 'name'> & Partial<Category>;

/**
 * La categoría del curso. Se busca escribiendo; con las flechas se recorre, con Enter se elige y con Escape se cierra.
 * Lo que no está se crea al final de la lista, y si se parece a una que ya existe, antes se pregunta.
 */
export function CategoryField({
  value,
  known,
  onChange,
  error,
}: {
  value: string;
  /** Los nombres que ya se conocen, mientras llega la lista completa. */
  known: string[] | null;
  onChange: (name: string) => void;
  error?: string | undefined;
}) {
  const say = useSay();
  const list = useId();
  const [loaded, , setLoaded] = useLoad(categories.list, 'categorias');
  const all: Known[] = loaded ?? (known ?? []).map((name) => ({ name }));
  const [open, setOpen] = useState(false);
  /** Lo que se está escribiendo. Null: se muestra la elegida. */
  const [text, setText] = useState<string | null>(null);
  /** Se pidió una nueva: lo escrito no se busca, se crea. */
  const [making, setMaking] = useState(false);
  const [at, setAt] = useState(0);
  const [alike, setAlike] = useState<Alike | null>(null);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** La que había antes de empezar a escribir. */
  const before = useRef(value);

  const typed = (text ?? '').trim();
  const first = (loaded ?? known)?.length === 0;
  const fresh = making || first;
  const matches = (words: string) =>
    words.trim() === '' ? all : all.filter((c) => plain(c.path ?? c.name).includes(plain(words)));
  const exact = (words: string) => all.find((c) => same(c.name, words));
  /** Lo escrito no es ninguna de la lista, ni el comienzo de alguna: es una nueva. */
  const isNew = (words: string) =>
    (loaded ?? known) !== null &&
    words.trim() !== '' &&
    !exact(words) &&
    (fresh || matches(words).length === 0);

  const tell = (name: string) => {
    if (name !== value) onChange(name);
  };
  const settle = (name: string) => {
    tell(name);
    setText(null);
    setOpen(false);
    setMaking(false);
    setAlike(null);
    setProblem(undefined);
  };
  const create = async (name: string, sure = false) => {
    setBusy(true);
    setAlike(null);
    setProblem(undefined);
    try {
      const made = await categories.save(null, { name, drawing: null, sure });
      setLoaded(made.data);
      settle(made.name ?? name);
    } catch (e) {
      const found = alikeOf(e, name);
      const { status, fields, message } = asApiError(e);
      setOpen(false);
      if (found) {
        setAlike(found);
        // Sin responder, al guardar se vuelve a preguntar: no se pierde en silencio
        tell(name);
      }
      // Quien solo crea cursos no administra la lista: la categoría se crea al guardar el curso
      else if (status === 403) settle(name);
      else setProblem(fields.name ?? message);
    }
    setBusy(false);
  };
  const startNew = () => {
    setMaking(true);
    setText('');
    setOpen(false);
  };

  const shown = fresh ? [] : matches(text ?? '');
  const options = [
    ...(typed === '' ? [{ key: '', name: t.noCategory, run: () => settle(''), of: null }] : []),
    ...shown.map((c) => ({ key: c.name, name: c.name, run: () => settle(c.name), of: c })),
    // Siempre al final: elegir una que ya existe es lo de todos los días
    ...(exact(typed)
      ? []
      : [
          {
            key: ' nueva',
            name: typed === '' ? t.newOption : t.create(typed),
            run: () => (typed === '' ? startNew() : void create(typed)),
            of: null,
          },
        ]),
  ];
  const chosen = Math.min(at, options.length - 1);
  const place = (i: number) => `${list}-${String(i)}`;
  const go = (next: number) => {
    setAt(next);
    document.getElementById(place(next))?.scrollIntoView?.({ block: 'nearest' });
  };
  const show = () => {
    if (open || fresh) return;
    setOpen(true);
    setAt(
      Math.max(
        0,
        options.findIndex((o) => o.key === value),
      ),
    );
  };
  const write = (next: string) => {
    if (text === null) before.current = value;
    setText(next);
    setAlike(null);
    setProblem(undefined);
    setOpen(!fresh);
    setAt(0);
    // Lo nuevo ya cuenta para el curso, aunque se guarde sin salir del campo; una búsqueda a medias, no
    tell(exact(next)?.name ?? (isNew(next) ? next.trim() : before.current));
  };
  const leave = () => {
    setOpen(false);
    // Con la pregunta a la vista, lo escrito espera la respuesta
    if (text === null || busy || alike) return;
    const match = exact(text);
    if (match) settle(match.name);
    else if (isNew(text)) void create(text.trim());
    else {
      setText(null);
      setMaking(false);
    }
  };
  const cancel = () => settle(before.current);

  const label = first ? t.categoryFirst : making ? t.newCategory : t.category;
  return (
    <div className="grid content-start gap-2">
      <Field
        label={label}
        role={fresh ? undefined : 'combobox'}
        {...(!fresh && {
          'aria-expanded': open,
          'aria-controls': list,
          'aria-autocomplete': 'list' as const,
          'aria-activedescendant': open && options[chosen] ? place(chosen) : undefined,
        })}
        autoComplete="off"
        maxLength={60}
        readOnly={busy}
        placeholder={fresh ? undefined : t.noCategory}
        value={text ?? (all.find((c) => c.name === value)?.path || value)}
        end={
          !fresh && (
            <ChevronDown
              aria-hidden="true"
              className="text-muted pointer-events-none mr-3 size-5"
            />
          )
        }
        onClick={(e) => {
          if (text === null) e.currentTarget.select();
          show();
        }}
        onChange={(e) => write(e.target.value)}
        onBlur={leave}
        onKeyDown={(e) => {
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !fresh) {
            e.preventDefault();
            if (!open) return show();
            go((chosen + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
          } else if (e.key === 'Enter' && (open || (fresh && isNew(text ?? '')))) {
            // Aquí Enter elige: no envía el formulario
            e.preventDefault();
            if (open) options[chosen]?.run();
            else void create(typed);
          } else if (e.key === 'Escape' && (open || making)) {
            e.preventDefault();
            e.stopPropagation();
            if (text === null) setOpen(false);
            else cancel();
          }
        }}
        error={problem ?? (alike ? undefined : error)}
        suffix={
          making && (
            <button
              type="button"
              // Antes de que el campo pierda el foco: volver a la lista no crea la que se dejó a medias
              onMouseDown={(e) => e.preventDefault()}
              onClick={cancel}
              className="text-brand-ink min-h-11 font-semibold"
            >
              {t.toList}
            </button>
          )
        }
      />
      <ul
        id={list}
        role="listbox"
        aria-label={t.category}
        hidden={!open}
        // Elegir no le quita el foco al campo
        onMouseDown={(e) => e.preventDefault()}
        className="border-line bg-surface max-h-72 overflow-y-auto rounded-xl border"
      >
        {options.map((o, i) => {
          const Icon = o.key === '' ? CircleSlash : o.of ? Folder : Plus;
          return (
            <li
              key={o.key}
              id={place(i)}
              role="option"
              aria-selected={i === chosen}
              onClick={o.run}
              className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 py-1.5 leading-tight ${o.of?.parent ? 'pl-10' : ''} ${o.key === ' nueva' ? 'border-line sticky bottom-0 border-t' : ''} ${i === chosen ? 'bg-soft' : 'bg-surface hover:bg-soft'}`}
            >
              {o.of?.drawing ? (
                <img src={drawing(o.of.drawing).url} alt="" className="size-8 shrink-0" />
              ) : (
                <Icon aria-hidden="true" className="text-muted mx-1 size-6 shrink-0" />
              )}
              <span className="min-w-0 flex-1 font-semibold break-words">{o.name}</span>
              {o.of?.courses !== undefined && (
                <span className="text-muted shrink-0 text-[0.9375rem]">
                  {say(common.categories.courses(o.of.courses))}
                </span>
              )}
              {o.key === value && <Check aria-hidden="true" className="size-5 shrink-0" />}
            </li>
          );
        })}
      </ul>
      {alike && (
        <AlikeCategory
          alike={alike}
          busy={busy}
          onUse={settle}
          onCreate={() => void create(alike.name, true)}
        />
      )}
    </div>
  );
}

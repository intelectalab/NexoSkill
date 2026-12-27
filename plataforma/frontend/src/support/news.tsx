import { Megaphone, X } from 'lucide-react';
import { useState } from 'react';

import { when } from '../dates';
import { request } from '../http';
import { useLoad } from '../ui/useLoad';

interface Item {
  id: string;
  title: string;
  body: string;
  at: string;
}
const KEY = 'novedad-vista';
const t = { title: 'Novedades', close: 'Entendido: ocultar esta novedad' };
const load = (signal: AbortSignal) =>
  request<{ data: Item[] }>('GET', '/news', { signal }).then(({ data }) => data);

/** La última novedad, hasta que se cierra. Si no carga, el inicio sigue igual. */
export function LatestNews() {
  const [list] = useLoad(load, 'news');
  const [seen, setSeen] = useState(() => localStorage.getItem(KEY));
  const last = list?.[0];
  if (!last || last.id === seen) return null;
  return (
    <aside
      aria-label={t.title}
      className="border-line bg-surface flex items-start gap-3 rounded-2xl border p-5"
    >
      <Megaphone aria-hidden="true" className="text-brand-ink mt-1 size-5 shrink-0" />
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="font-bold break-words">{last.title}</p>
        <p className="max-w-[75ch] break-words whitespace-pre-line">{last.body}</p>
      </div>
      <button
        type="button"
        aria-label={t.close}
        className="hover:bg-soft -mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-xl"
        onClick={() => {
          localStorage.setItem(KEY, last.id);
          setSeen(last.id);
        }}
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </aside>
  );
}

/** Todas las de estos meses, en la Ayuda. */
export function NewsList() {
  const [list] = useLoad(load, 'news');
  if (!list?.length) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <ul className="divide-line border-line divide-y border-y">
        {list.map((n) => (
          <li key={n.id} className="grid gap-1 px-2 py-4">
            <h3 className="text-lg font-bold break-words">{n.title}</h3>
            <p className="text-muted">{when(n.at)}</p>
            <p className="max-w-[65ch] break-words whitespace-pre-line">{n.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

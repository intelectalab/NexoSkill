import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { type FreeImage, images } from './images';
import { Credit } from './Picture';
import { texts } from './texts';

const t = texts.images.free;

/** Busca imágenes que se pueden usar sin pedir permiso. Quién las hizo y su licencia los pone el sistema. */
export function FreeBank({
  picked,
  onPick,
}: {
  picked: FreeImage | null;
  onPick: (image: FreeImage) => void;
}) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{
    q: string;
    list: FreeImage[];
    page: number;
    more: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Solo busca cuando lo pide: el banco limita cuántas veces se le pregunta
  const search = (words: string, page: number) => {
    if (busy || words.trim().length < 2) return;
    setBusy(true);
    setProblem(null);
    images
      .free(words.trim(), page)
      .then(
        ({ data, meta }) =>
          setFound((before) => {
            const old = page === 1 ? [] : (before?.list ?? []);
            const known = new Set(old.map((x) => x.key));
            return {
              q: words,
              list: [...old, ...data.filter((x) => !known.has(x.key))],
              page,
              more: meta.more,
            };
          }),
        (e: unknown) => {
          const error = asApiError(e);
          setProblem(error.fields.q ?? error.message);
        },
      )
      .finally(() => setBusy(false));
  };

  return (
    <div className="grid gap-4">
      <p className="text-muted">{t.detail}</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field
          label={t.search}
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            search(q, 1);
          }}
        />
        <Button look="plain" disabled={busy || q.trim().length < 2} onClick={() => search(q, 1)}>
          {t.go}
        </Button>
      </div>
      <p className="text-muted -mt-2">{t.hint}</p>
      {problem && <Notice>{problem}</Notice>}
      {busy && <p role="status">{t.searching}</p>}
      {found !== null && !busy && found.list.length === 0 && <Empty>{t.none}</Empty>}
      {found !== null && found.list.length > 0 && (
        <>
          <ul className="grid max-h-96 grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3">
            {found.list.map((image) => (
              <li key={image.key} className="grid content-start gap-1">
                <button
                  type="button"
                  aria-label={t.pick(image.title)}
                  aria-pressed={picked?.key === image.key}
                  onClick={() => onPick(image)}
                  className="border-line hover:border-brand-ink aria-pressed:border-brand-ink bg-soft h-28 overflow-hidden rounded-xl border-4"
                >
                  <img src={image.url} alt="" loading="lazy" className="size-full object-contain" />
                </button>
                <span className="line-clamp-2 leading-snug break-words">{image.title}</span>
                <Credit image={{ ...image, id: image.key }} />
              </li>
            ))}
          </ul>
          {found.more && (
            <Button
              look="plain"
              className="justify-self-start"
              disabled={busy}
              onClick={() => search(found.q, found.page + 1)}
            >
              {t.more}
            </Button>
          )}
        </>
      )}
      <p className="text-muted text-[0.9375rem]">{t.check}</p>
    </div>
  );
}

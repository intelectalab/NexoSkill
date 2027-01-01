import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { asApiError } from '../http';
import { useGuest } from '../teachers/guest';
import { texts as teacherTexts } from '../teachers/texts';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type CommentsState, read, send } from './api';
import { By, PlainText, Quiet } from './common';
import { texts } from './texts';
import { Cut } from '../ui/Cut';

const t = texts.comments;

/** Bajo un elemento del curso o bajo una publicación del muro. `path` es su dirección. */
export function Comments({ path, onCount }: { path: string; onCount?: (total: number) => void }) {
  const [shown, error, setShown] = useLoad((signal) => read<CommentsState>(path, signal), path);
  const guest = useGuest();
  // La misma en cada reintento: si la red falla, no se publica dos veces
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const put = (next: CommentsState) => {
    setShown(next);
    onCount?.(next.total ?? next.comments.length);
  };
  const form = useSubmit(async () => {
    put(await send<CommentsState>('POST', path, { key, body }));
    setBody('');
    setKey(crypto.randomUUID());
  });
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  return (
    <div className="grid gap-3">
      {problem && <Notice>{problem}</Notice>}
      {shown.comments.length === 0 && <Empty>{t.empty}</Empty>}
      <Cut shown={shown.comments.length} total={shown.total} last />
      <ul className="divide-line divide-y empty:hidden">
        {shown.comments.map((c) => (
          <li key={c.id} className="grid gap-1 py-3">
            <By author={c.author} at={c.at} />
            <PlainText text={c.body} />
            {c.can_delete && (
              <Quiet
                className="-ml-3 justify-self-start"
                aria-label={t.delete(c.author?.me ? texts.you : (c.author?.name ?? texts.someone))}
                onClick={() => {
                  setProblem(null);
                  send<CommentsState>('DELETE', `${path}/${c.id}`).then(put, (e: unknown) =>
                    setProblem(asApiError(e).message),
                  );
                }}
              >
                {texts.delete}
              </Quiet>
            )}
          </li>
        ))}
      </ul>
      {shown.open && !guest ? (
        <form className="grid gap-3" noValidate onSubmit={form.onSubmit}>
          {form.message && <Notice>{form.message}</Notice>}
          <TextArea
            label={t.label}
            rows={2}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            error={form.fields.body}
          />
          <Button type="submit" className="justify-self-start" disabled={form.busy}>
            {t.send}
          </Button>
        </form>
      ) : (
        <p className="text-muted">{guest ? teacherTexts.guestNote : t.closed}</p>
      )}
    </div>
  );
}

/** Al pie de un elemento, con su título. */
export const ItemComments = ({ path }: { path: string }) => (
  <section aria-label={t.title} className="border-line grid gap-3 border-t pt-5">
    <h2 className="text-xl font-bold">{t.title}</h2>
    <Comments path={path} />
  </section>
);

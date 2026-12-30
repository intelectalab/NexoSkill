import { Cancel } from '../ui/Cancel';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { when } from '../dates';
import { card, Tag } from '../participation/common';
import { useOpening } from '../router';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type NewsItem, offersApi } from './offersApi';
import { offersTexts } from './offersTexts';

const t = offersTexts.news;

/** Lo nuevo de la plataforma, contado al personal de las instituciones. */
export function News() {
  const [list, error, setList] = useLoad(offersApi.news, 'news');
  const [editing, setEditing] = useState<NewsItem | 'new' | null>(null);
  const [removing, setRemoving] = useState<NewsItem | null>(null);
  useOpening(true, () => setEditing('new'));
  const add = <Button onClick={() => setEditing('new')}>{t.add}</Button>;
  return (
    <main className="page-frame grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[70ch]">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.about}</PageNote>
        </div>
        {add}
      </header>
      <Loaded value={list} error={error}>
        {(items) =>
          items.length === 0 ? (
            <Empty action={add}>{t.empty}</Empty>
          ) : (
            <ul className="grid gap-4">
              {items.map((n) => (
                <li key={n.id} className={card}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="grid min-w-0 flex-1 basis-56 gap-1">
                      <h2 className="text-xl font-bold break-words">{n.title}</h2>
                      <p className="text-muted">{when(n.at)}</p>
                      <p className="max-w-[70ch] break-words whitespace-pre-line">{n.body}</p>
                    </div>
                    {!n.visible && <Tag warn>{t.hidden}</Tag>}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      look="plain"
                      aria-label={`${t.edit}: ${n.title}`}
                      onClick={() => setEditing(n)}
                    >
                      {t.edit}
                    </Button>
                    <Button
                      look="plain"
                      aria-label={`${t.remove}: ${n.title}`}
                      onClick={() => setRemoving(n)}
                    >
                      {t.remove}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && (
        <NewsForm
          item={editing === 'new' ? null : editing}
          onSaved={(next) => {
            setList(next);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeAsk(removing.title)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => setList(await offersApi.removeNews(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </main>
  );
}

function NewsForm({
  item,
  onSaved,
  onClose,
}: {
  item: NewsItem | null;
  onSaved: (next: NewsItem[]) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [body, setBody] = useState(item?.body ?? '');
  const [visible, setVisible] = useState(item?.visible ?? true);
  const form = useSubmit(async () =>
    onSaved(await offersApi.saveNews(item?.id ?? null, { title, body, visible })),
  );
  return (
    <Dialog title={item ? t.editTitle : t.add} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.heading}
          maxLength={90}
          value={title}
          error={form.fields.title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <TextArea
          label={t.body}
          rows={5}
          maxLength={600}
          value={body}
          error={form.fields.body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Check checked={visible} onChange={(e) => setVisible(e.target.checked)}>
          {t.visible}
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import type { Role } from '../institution/api';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { api, type HelpArticle } from './api';
import { texts } from './texts';

const t = texts.help;
const ROLES = Object.keys(t.roles) as Role[];
const blank: HelpArticle = {
  id: '',
  title: '',
  body: '',
  position: 10,
  is_published: true,
  roles: ['STUDENT'],
};

/** Las preguntas de «Ayuda» que ven las instituciones: se escriben aquí, sin programar. */
export function HelpArticles() {
  const [data, error, set] = useLoad(api.help, 'help');
  const [who, setWho] = useState<Role | ''>('');
  const [open, setOpen] = useState<HelpArticle | null>(null);
  const add = (
    <Button onClick={() => setOpen({ ...blank, roles: [who || 'STUDENT'] })}>{t.add}</Button>
  );
  return (
    <main className="page-frame grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid max-w-[60ch] gap-1">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.about}</PageNote>
        </div>
        {add}
      </header>
      <div className="max-w-xs">
        <Select
          label={t.who}
          value={who}
          onChange={(e) => setWho(e.target.value as Role | '')}
          options={{ '': t.all, ...t.roles }}
        />
      </div>
      <Loaded value={data} error={error}>
        {(all) => {
          const list = all.filter((a) => who === '' || a.roles.includes(who));
          return list.length === 0 ? (
            <Empty action={add}>{t.none}</Empty>
          ) : (
            <ul className="sheet divide-line divide-y">
              {list.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(a)}
                    className="hover:bg-soft grid w-full gap-1 px-2 py-3.5 text-left"
                  >
                    <strong className="text-lg break-words">{a.title}</strong>
                    <span className="text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                      {ROLES.filter((r) => a.roles.includes(r))
                        .map((r) => t.roles[r])
                        .join(', ')}
                      {!a.is_published && <Tag warn>{t.draft}</Tag>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          );
        }}
      </Loaded>
      {open && (
        <ArticleForm
          article={open}
          onSaved={(next) => {
            set(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </main>
  );
}

function ArticleForm({
  article,
  onSaved,
  onClose,
}: {
  article: HelpArticle;
  onSaved: (next: HelpArticle[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(article);
  const [removing, setRemoving] = useState(false);
  const form = useSubmit(async () => onSaved(await api.saveHelp(draft)));
  const set = (changes: Partial<HelpArticle>) => setDraft((now) => ({ ...now, ...changes }));
  if (removing)
    return (
      <Confirm
        title={t.removeAsk}
        detail={t.removeAbout}
        action={t.remove}
        onConfirm={async () => onSaved(await api.removeHelp(article.id))}
        onClose={() => setRemoving(false)}
      />
    );
  return (
    <Dialog title={article.id ? t.edit(article.title) : t.add} onClose={onClose} size="wide">
      <form onSubmit={form.onSubmit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5">
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.question}
          maxLength={160}
          value={draft.title}
          error={form.fields.title}
          onChange={(e) => set({ title: e.target.value })}
        />
        <TextArea
          label={t.answer}
          maxLength={4000}
          rows={6}
          value={draft.body}
          error={form.fields.body}
          onChange={(e) => set({ body: e.target.value })}
        />
        <fieldset className="grid gap-1">
          <legend className="font-semibold">{t.who}</legend>
          {ROLES.map((r) => (
            <Check
              key={r}
              checked={draft.roles.includes(r)}
              onChange={(e) =>
                set({
                  roles: e.target.checked
                    ? [...draft.roles, r]
                    : draft.roles.filter((other) => other !== r),
                })
              }
            >
              {t.roles[r]}
            </Check>
          ))}
          {form.fields.roles && (
            <p role="alert" className="text-bad font-semibold">
              {form.fields.roles}
            </p>
          )}
        </fieldset>
        <Field
          label={t.order}
          hint={t.orderHint}
          type="number"
          min={0}
          max={999}
          value={draft.position}
          error={form.fields.position}
          onChange={(e) => set({ position: Number(e.target.value) })}
        />
        <Check
          checked={draft.is_published}
          onChange={(e) => set({ is_published: e.target.checked })}
        >
          {t.published}
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
          {article.id && (
            <Button look="plain" onClick={() => setRemoving(true)}>
              {t.remove}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

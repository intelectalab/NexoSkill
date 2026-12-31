import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Cancel } from '../../ui/Cancel';
import { Check } from '../../ui/Check';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { IconButton } from '../../ui/IconButton';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { TextArea } from '../../ui/TextArea';
import { useSubmit } from '../../ui/useSubmit';
import { api, type OwnField, type OwnFieldsPage } from '../api';
import { texts } from '../texts';

const t = texts.ownFields;
type Row = Omit<OwnField, 'id' | 'choices' | 'links'> & {
  id?: string;
  key: string;
  choices: string;
  /** Las categorías de cada opción que alguien ya tocó. Las demás van con la que se llame igual. */
  links: Record<string, string[]>;
};
type Category = NonNullable<OwnFieldsPage['categories']>[number];

const rowOf = (f: OwnField): Row => ({
  ...f,
  key: f.id,
  choices: f.choices.join('\n'),
  links: f.recommends
    ? Object.fromEntries(
        f.choices.map((c) => [
          c,
          (f.links ?? []).filter((l) => l.choice === c).map((l) => l.category),
        ]),
      )
    : {},
});
const linked = (row: Row, choice: string, categories: Category[]) =>
  row.links[choice] ??
  categories.filter((c) => c.name.toLowerCase() === choice.toLowerCase()).map((c) => c.id);

let made = 0;
const blank = (): Row => ({
  key: `nuevo-${String(++made)}`,
  name: '',
  kind: 'TEXT',
  choices: '',
  required: false,
  seen: false,
  links: {},
});

/** Qué se le pide a cada persona o interesado, además de lo de siempre. */
export function OwnFieldsDialog({
  about,
  page,
  onSaved,
  onClose,
}: {
  about: 'people' | 'leads';
  page: OwnFieldsPage;
  onSaved: (page: OwnFieldsPage) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(page.data.length > 0 ? page.data.map(rowOf) : [blank()]);
  const categories = page.categories ?? [];
  const [birth, setBirth] = useState(page.asks_birth_date);
  const form = useSubmit(async () => {
    if (about === 'people' && birth !== page.asks_birth_date) await api.askBirthDate(birth);
    onSaved(
      await api.saveOwnFields(
        about,
        rows
          .filter((r) => r.name.trim() !== '')
          .map((r) => {
            const choices = r.kind === 'CHOICE' ? lines(r.choices) : [];
            const recommends = r.kind === 'CHOICE' && r.recommends === true;
            return {
              ...(r.id ? { id: r.id } : {}),
              name: r.name,
              kind: r.kind,
              required: r.required,
              seen: r.seen,
              choices,
              recommends,
              links: recommends
                ? choices.flatMap((choice) =>
                    linked(r, choice, categories).map((category) => ({ choice, category })),
                  )
                : [],
            };
          }),
      ),
    );
  });
  const set = (key: string, change: Partial<Row>) =>
    setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const move = (i: number, by: number) => {
    const next = [...rows];
    next.splice(i + by, 0, ...next.splice(i, 1));
    setRows(next);
  };
  const gone = page.data.some((f) => !rows.some((r) => r.id === f.id));
  return (
    <Dialog title={t.title[about]} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p className="text-muted">{t.detail[about]}</p>
        {(form.message ?? Object.values(form.fields)[0]) && (
          <Notice>{form.message ?? Object.values(form.fields)[0]}</Notice>
        )}
        <ul className="grid gap-3">
          {rows.map((r, i) => (
            <li key={r.key} className="border-line grid gap-3 rounded-xl border p-3">
              <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto]">
                <Field
                  label={t.name}
                  value={r.name}
                  maxLength={60}
                  placeholder={t.example[about]}
                  onChange={(e) => set(r.key, { name: e.target.value })}
                />
                <Select
                  label={t.kind}
                  options={t.kinds}
                  value={r.kind}
                  onChange={(e) => set(r.key, { kind: e.target.value as Row['kind'] })}
                />
                <span className="flex">
                  <IconButton
                    icon={ArrowUp}
                    label={t.up(r.name)}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  />
                  <IconButton
                    icon={ArrowDown}
                    label={t.down(r.name)}
                    disabled={i === rows.length - 1}
                    onClick={() => move(i, 1)}
                  />
                  <IconButton
                    icon={Trash2}
                    label={t.remove(r.name)}
                    onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
                  />
                </span>
              </div>
              {r.kind === 'CHOICE' && (
                <TextArea
                  label={t.choices}
                  hint={t.choicesHint}
                  rows={3}
                  value={r.choices}
                  onChange={(e) => set(r.key, { choices: e.target.value })}
                />
              )}
              {r.kind === 'CHOICE' && (
                <Check
                  checked={r.recommends === true}
                  // Solo uno sirve para eso
                  onChange={(e) =>
                    setRows(rows.map((x) => ({ ...x, recommends: x === r && e.target.checked })))
                  }
                >
                  {t.recommends[about]}
                </Check>
              )}
              {r.kind === 'CHOICE' && r.recommends && (
                <Links
                  row={r}
                  categories={categories}
                  onChange={(links) => set(r.key, { links })}
                />
              )}
              <div className="flex flex-wrap gap-x-6">
                <Check
                  checked={r.required}
                  onChange={(e) => set(r.key, { required: e.target.checked })}
                >
                  {t.required}
                </Check>
                {about === 'people' && (
                  <Check checked={r.seen} onChange={(e) => set(r.key, { seen: e.target.checked })}>
                    {t.seen}
                  </Check>
                )}
              </div>
            </li>
          ))}
        </ul>
        {about === 'leads' && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted">{t.usual}</span>
            {t.usuals
              .filter((name) => !rows.some((r) => r.name === name))
              .map((name) => (
                <Button
                  key={name}
                  look="plain"
                  onClick={() =>
                    setRows([...rows.filter((r) => r.name !== ''), { ...blank(), name }])
                  }
                >
                  {name}
                </Button>
              ))}
          </div>
        )}
        <Button
          look="plain"
          className="justify-self-start"
          disabled={rows.length >= 20}
          onClick={() => setRows([...rows, blank()])}
        >
          <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.add}
        </Button>
        {about === 'people' && (
          <div className="border-line grid gap-1 border-t pt-4">
            <Check checked={birth} onChange={(e) => setBirth(e.target.checked)}>
              {t.birth}
            </Check>
            <p className="text-muted">{t.birthDetail}</p>
          </div>
        )}
        {gone && <p className="text-warn font-semibold">{t.gone}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

/** Quien elige «Ciencias» ve los cursos de estas categorías. */
function Links({
  row,
  categories,
  onChange,
}: {
  row: Row;
  categories: Category[];
  onChange: (links: Row['links']) => void;
}) {
  if (categories.length === 0) return <p className="text-muted">{t.noCategories}</p>;
  return (
    <fieldset className="bg-soft grid gap-1 rounded-xl px-4 py-2">
      <legend className="sr-only">{t.links}</legend>
      <p aria-hidden="true" className="pt-1 font-semibold">
        {t.links}
      </p>
      {lines(row.choices).map((choice) => {
        const mine = linked(row, choice, categories);
        const names = categories.filter((c) => mine.includes(c.id)).map((c) => c.name);
        return (
          <details key={choice}>
            <summary className="min-h-11 cursor-pointer content-center break-words">
              {t.linkOf(choice, names.join(', ') || t.noLink)}
            </summary>
            <div className="flex flex-wrap gap-x-6 pb-2">
              {categories.map((c) => (
                <Check
                  key={c.id}
                  checked={mine.includes(c.id)}
                  onChange={(e) =>
                    onChange({
                      ...row.links,
                      [choice]: e.target.checked
                        ? [...mine, c.id]
                        : mine.filter((id) => id !== c.id),
                    })
                  }
                >
                  {c.name}
                </Check>
              ))}
            </div>
          </details>
        );
      })}
    </fieldset>
  );
}

const lines = (text: string) => [
  ...new Set(
    text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  ),
];

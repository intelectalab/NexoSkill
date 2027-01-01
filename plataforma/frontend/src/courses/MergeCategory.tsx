import { useState } from 'react';

import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Category, categories } from './api';
import { texts } from './texts';

const t = texts.categories;

/** «Exxcel» pasa a ser parte de «Excel». Antes de hacerlo dice, con números, qué se mueve. */
export function MergeCategory({
  category,
  all,
  why = false,
  onDone,
  onClose,
}: {
  category: Category;
  all: Category[];
  /** Se quiso eliminar, y no está vacía. */
  why?: boolean;
  onDone: (list: Category[]) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [to, setTo] = useState('');
  const [uses, error] = useLoad((signal) => categories.uses(category.id, signal), category.id);
  const inside = all.filter((c) => c.parent === category.id);
  // La que tiene otras dentro solo cabe en una principal
  const options = all.filter(
    (c) => c.id !== category.id && (inside.length === 0 || c.parent == null),
  );
  const into = options.find((c) => c.id === to);
  // Los que llegan entran en lo que la otra ya vende
  const [theirs, unread] = useLoad(
    (signal) => (to ? categories.uses(to, signal) : Promise.resolve(null)),
    to,
  );
  const sells = t.uses({ plans: theirs?.plans ?? 0, bundles: theirs?.bundles ?? 0 });
  const form = useSubmit(async () => onDone(await categories.merge(category.id, to)));
  const what = t.uses(uses ?? {});
  const sold = (uses?.plans ?? 0) + (uses?.bundles ?? 0) > 0;
  const problem = form.message ?? error ?? unread;
  return (
    <Dialog title={t.mergeTitle(category.name)} wide onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        {why && <p>{say(t.mergeFirst(category.name, category.courses, inside.length))}</p>}
        <Select
          label={t.mergeInto}
          options={{
            '': t.mergePick,
            ...Object.fromEntries(
              options.map((c) => [c.id, `${c.path ?? c.name} · ${say(t.courses(c.courses))}`]),
            ),
          }}
          value={to}
          onChange={(e) => setTo(e.target.value)}
          error={form.fields.into}
        />
        {into && uses && theirs && (
          <div className="bg-soft grid gap-2 rounded-xl p-4" role="status">
            <p>{say(t.willMove(category.courses, into.name, into.courses + category.courses))}</p>
            {category.courses > 0 && sells && <p>{say(t.willEnter(into.name, sells))}</p>}
            {inside.length > 0 && <p>{t.willNest(inside.length, into.name)}</p>}
            {what && <p>{say(t.willCarry(what, into.name))}</p>}
            {sold && <p>{say(t.willSell(into.name))}</p>}
            <p>{t.keeps}</p>
            <p className="font-semibold">{t.forever(category.name)}</p>
          </div>
        )}
        {problem && <Notice>{problem}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy || !into || !uses || !theirs}>
            {t.mergeAction}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

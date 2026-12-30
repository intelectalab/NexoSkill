import { useState } from 'react';

import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Bank, type Filter, questions, type SeveralDone, type Stayed } from './api';
import { categoryOptions } from './categories';
import { texts } from './texts';

const t = texts.several;
type What = 'move' | 'level' | 'remove';

/** Lo que se hace con las elegidas o con todas las del filtro. */
export function Several({
  bank,
  filter,
  ids,
  count,
  drafts,
  onDone,
}: {
  bank: Bank;
  filter: Filter;
  /** Null: todas las que cumplen el filtro. */
  ids: string[] | null;
  count: number;
  /** Cuántas de ellas esperan publicarse. */
  drafts: number;
  onDone: (said: string, stayed: Stayed[], kept: number) => void;
}) {
  const [asking, setAsking] = useState<What | null>(null);
  const [to, setTo] = useState('');
  const said = (done: SeveralDone) =>
    [
      t.done(done.done),
      done.in_use > 0 && t.inUse(done.in_use),
      done.not_mine > 0 && t.notMine(done.not_mine),
    ]
      .filter(Boolean)
      .join(' ');
  const tell = (done: SeveralDone) => onDone(said(done), done.stayed ?? [], done.in_use);
  const publish = useSubmit(async () =>
    tell(await questions.several(bank.id, 'publish', { ids, filter })),
  );
  const form = useSubmit(async () => {
    if (asking === null) return;
    const more = asking === 'move' ? { topic_id: to } : asking === 'level' ? { to_level: to } : {};
    tell(await questions.several(bank.id, asking, { ids, filter, ...more }));
    setAsking(null);
  });
  const ask = (what: What) => {
    setTo('');
    form.clear();
    setAsking(what);
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <p className="font-semibold">{t.chosen(count)}</p>
        {drafts > 0 && (
          <Button className="min-h-11 px-4" onClick={publish.run} disabled={publish.busy}>
            {t.publish(drafts)}
          </Button>
        )}
        {(['move', 'level', 'remove'] as const).map((what) => (
          <Button key={what} look="plain" className="min-h-11 px-4" onClick={() => ask(what)}>
            {t[what]}
          </Button>
        ))}
      </div>
      {publish.message && <Notice>{publish.message}</Notice>}
      {asking && (
        <Dialog title={t.title[asking](count)} onClose={() => setAsking(null)}>
          <div className="grid gap-5">
            {asking === 'remove' && <p>{t.removeDetail}</p>}
            {asking === 'level' && <p className="text-muted">{t.levelDetail}</p>}
            {asking !== 'remove' && (
              <Select
                label={asking === 'move' ? texts.bank.topic : texts.editor.level}
                options={
                  asking === 'move'
                    ? { '': texts.editor.chooseTopic, ...categoryOptions(bank.topics) }
                    : { '': texts.editor.noLevel, ...texts.levels }
                }
                value={to}
                onChange={(e) => setTo(e.target.value)}
                error={form.fields.topic_id ?? form.fields.to_level}
              />
            )}
            {form.message && <Notice>{form.message}</Notice>}
            <div className="flex flex-wrap gap-3">
              <Button onClick={form.run} disabled={form.busy || (asking === 'move' && to === '')}>
                {t.go[asking]}
              </Button>
              <Cancel onClose={() => setAsking(null)}>{texts.cancel}</Cancel>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

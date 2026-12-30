import { useState } from 'react';

import { Button } from '../ui/Button';
import { download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Exported, type Filter, questions } from './api';
import { kinds } from './kinds';
import { texts } from './texts';

const t = texts.export;

/** Llevarse las preguntas a otra plataforma: las que se están viendo, con lo que no cupo dicho por tipo. */
export function Export({
  bank,
  filter,
  count,
  onClose,
}: {
  bank: string;
  filter: Filter;
  count: number;
  onClose: () => void;
}) {
  const [format, setFormat] = useState<'xml' | 'aiken'>('xml');
  const [done, setDone] = useState<Exported | null>(null);
  const form = useSubmit(async () => {
    const file = await questions.export(bank, format, filter);
    if (file.count > 0)
      download(file.name, file.text, format === 'xml' ? 'text/xml' : 'text/plain');
    setDone(file);
  });
  const left = Object.entries(done?.left_out ?? {});
  return (
    <Dialog title={t.title} onClose={onClose}>
      <div className="grid gap-5">
        <p>{t.what(count)}</p>
        <Select
          label={t.format}
          options={t.formats}
          value={format}
          onChange={(e) => {
            setFormat(e.target.value as typeof format);
            setDone(null);
          }}
        />
        <div role="status" className="grid gap-2 empty:hidden">
          {done && (
            <p className="text-ok font-semibold">{texts.import.guide.exported(done.count)}</p>
          )}
          {left.length > 0 && (
            <p className="text-warn">
              {texts.import.guide.leftOut(
                left.map(([k, n]) => `${kinds[k]?.name ?? k} (${String(n)})`).join(', '),
              )}
            </p>
          )}
        </div>
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button onClick={form.run} disabled={form.busy}>
            {t.go}
          </Button>
          <Button look="plain" onClick={onClose}>
            {t.close}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

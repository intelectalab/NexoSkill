import { Empty } from '../ui/Empty';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { plainDay } from '../dates';
import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import type { DeskApi, DeskSetup, Holiday } from './api';
import { peruHolidays } from './peruHolidays';
import { texts } from './texts';

const t = texts.desk.holidays;

/** Los días en que no se atiende. Cada cambio se guarda al hacerlo. */
export function Holidays({
  api,
  list,
  onChange,
}: {
  api: DeskApi;
  list: Holiday[];
  onChange: (next: DeskSetup) => void;
}) {
  const [draft, setDraft] = useState<Holiday>({ day: '', name: '' });
  const [year] = useState(() => new Date().getFullYear());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (days: Holiday[]) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.saveHolidays(days));
      setDraft({ day: '', name: '' });
    } catch (e) {
      setError(asApiError(e).message);
    }
    setBusy(false);
  };
  const taken = list.some((h) => h.day === draft.day);
  return (
    <div className="grid gap-5">
      <p className="text-muted">{t.about}</p>
      {error && <Notice>{error}</Notice>}
      <div className="flex flex-wrap gap-3">
        {[year, year + 1]
          .map((y) => ({
            y,
            missing: peruHolidays(y).filter((h) => list.every((l) => l.day !== h.day)),
          }))
          .filter(({ missing }) => missing.length > 0)
          .map(({ y, missing }) => (
            <Button
              key={y}
              look="plain"
              disabled={busy}
              onClick={() => void save([...list, ...missing])}
            >
              {t.peru(y)}
            </Button>
          ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field
          label={t.day}
          type="date"
          min={`${String(year)}-01-01`}
          value={draft.day}
          error={taken ? t.repeated : undefined}
          onChange={(e) => setDraft({ ...draft, day: e.target.value })}
        />
        <Field
          label={t.name}
          maxLength={80}
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
        <Button
          disabled={busy || taken || draft.day === '' || draft.name.trim() === ''}
          onClick={() => void save([...list, draft])}
        >
          {t.add}
        </Button>
      </div>
      {list.length === 0 ? (
        <Empty>{t.none}</Empty>
      ) : (
        <ul className="sheet divide-line max-w-2xl divide-y">
          {list.map((h) => (
            <li key={h.day} className="flex items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1 break-words">
                <strong>{plainDay(h.day)}</strong>
                <br />
                {h.name}
              </span>
              <button
                type="button"
                aria-label={t.remove(h.name)}
                disabled={busy}
                onClick={() => void save(list.filter((l) => l.day !== h.day))}
                className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
              >
                <Trash2 aria-hidden="true" className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

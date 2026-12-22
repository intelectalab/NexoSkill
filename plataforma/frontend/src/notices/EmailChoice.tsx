import { useState } from 'react';

import { asApiError } from '../http';
import { Check } from '../ui/Check';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { notices, type Preferences } from './api';
import { texts } from './texts';

const t = texts.email;

/** Se guarda al marcar. */
export function EmailChoice() {
  const [value, , setValue] = useLoad((signal) => notices.preferences(signal), 'mine');
  const [error, setError] = useState<string | null>(null);
  if (value === null) return null;
  const save = (next: Preferences) => {
    setValue(next);
    setError(null);
    notices.prefer(next).catch((e: unknown) => {
      setValue(value);
      setError(asApiError(e).message);
    });
  };
  return (
    <fieldset className="grid gap-1">
      <legend className="mb-2 font-semibold">{t.title}</legend>
      <Check checked={value.email} onChange={(e) => save({ ...value, email: e.target.checked })}>
        {t.on}
      </Check>
      {value.email && (
        <Check checked={value.quiet} onChange={(e) => save({ ...value, quiet: e.target.checked })}>
          {t.quiet}
        </Check>
      )}
      {error && <Notice>{error}</Notice>}
    </fieldset>
  );
}

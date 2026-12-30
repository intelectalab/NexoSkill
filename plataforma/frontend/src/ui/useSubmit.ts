import { type FormEvent, useContext, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { SavingContext } from './leave';

/** Envío de un formulario: evita el doble envío y guarda el error para mostrarlo. */
export function useSubmit(send: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const saving = useContext(SavingContext);

  const run = async (form?: Element) => {
    const saved = form && saving?.(form);
    setBusy(true);
    setError(null);
    try {
      await send();
      saved?.();
    } catch (e) {
      setError(asApiError(e));
    }
    setBusy(false);
  };

  return {
    busy,
    fields: error?.fields ?? {},
    code: error?.code ?? null,
    /** Lo que no corresponde a ningún campo. */
    message: error && Object.keys(error.fields).length === 0 ? error.message : null,
    clear: () => setError(null),
    run: () => void run(),
    onSubmit: (event: FormEvent) => {
      event.preventDefault();
      if (!busy) void run(event.currentTarget);
    },
  };
}

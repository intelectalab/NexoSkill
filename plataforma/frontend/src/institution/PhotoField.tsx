import { useState } from 'react';

import { asApiError, request } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { texts } from './texts';

const t = texts.entrance;

/** Una foto de la institución. Se guarda en el momento. */
export function PhotoField({
  photo,
  path,
  label,
  hint,
  alt,
  onSaved,
}: {
  photo: string | null;
  path: string;
  label: string;
  hint: string;
  alt: string;
  onSaved: (photo: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (file: File | null) => {
    setBusy(true);
    setError(null);
    try {
      if (file) {
        const body = new FormData();
        body.set('photo', file);
        onSaved((await request<{ data: { photo: string } }>('POST', path, { body })).data.photo);
      } else {
        await request('DELETE', path);
        onSaved(null);
      }
    } catch (e) {
      const failure = asApiError(e);
      setError(failure.fields.photo ?? failure.message);
    }
    setBusy(false);
  };

  return (
    <div className="grid gap-3">
      {photo && <img src={photo} alt={alt} className="h-32 w-48 rounded-xl object-cover" />}
      <Field
        label={label}
        hint={`${hint} ${t.rights}`}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          e.target.value = '';
          if (file) void send(file);
        }}
        error={error ?? undefined}
        className="py-2.5"
      />
      {photo && (
        <Button
          look="plain"
          disabled={busy}
          className="justify-self-start"
          onClick={() => void send(null)}
        >
          {t.removePhoto}
        </Button>
      )}
    </div>
  );
}

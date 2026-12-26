import { useContext, useState } from 'react';

import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { fileUrl, TextFiles } from '../ui/text/place';
import { TextToolsContext } from '../ui/text/upload';
import { texts } from './texts';

const t = texts.fields;

/** Una imagen de la página. Se sube al elegirla; se ve afuera recién al publicar. */
export function ImageField({
  label,
  hint = t.imageHint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const tools = useContext(TextToolsContext);
  const base = useContext(TextFiles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const send = async (file: File) => {
    setBusy(true);
    setError(undefined);
    try {
      onChange((await tools.upload(file, 'image')).id);
    } catch (e) {
      const failure = asApiError(e);
      setError(failure.fields.file ?? failure.message);
    }
    setBusy(false);
  };
  return (
    <div className="grid gap-2">
      {value && (
        <img
          src={fileUrl(base, value)}
          alt={t.imageAlt}
          className="max-h-40 w-full rounded-xl object-cover"
        />
      )}
      <Field
        label={label}
        hint={hint}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="py-2.5"
        disabled={busy}
        error={error}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void send(file);
        }}
      />
      {value && (
        <Button look="plain" className="justify-self-start" onClick={() => onChange(null)}>
          {t.removeImage}
        </Button>
      )}
    </div>
  );
}

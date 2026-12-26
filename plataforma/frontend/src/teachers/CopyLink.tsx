import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { texts as t } from './texts';

/** Un enlace que alguien va a repartir: se lee entero y se copia con un botón. */
export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid min-w-0 gap-3 sm:flex sm:items-end">
      <div className="min-w-0 flex-1">
        <Field label={t.link} value={url} readOnly onFocus={(e) => e.target.select()} />
      </div>
      <Button
        className="inline-flex items-center justify-center gap-2 justify-self-start"
        onClick={() =>
          void navigator.clipboard.writeText(url).then(
            () => setCopied(true),
            () => undefined,
          )
        }
      >
        {copied ? (
          <Check aria-hidden="true" className="size-5" />
        ) : (
          <Copy aria-hidden="true" className="size-5" />
        )}
        <span aria-live="polite">{copied ? t.copied : t.copy}</span>
      </Button>
    </div>
  );
}

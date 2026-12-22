import { useState } from 'react';

import { asApiError, request } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { texts } from './texts';

const t = texts.appearance;

/** Sube o quita el logo. Se guarda en el momento. */
export function LogoField({
  logo,
  onLogo,
}: {
  logo: string | null;
  onLogo: (logo: string | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (file: File | null) => {
    setError(null);
    setBusy(true);
    try {
      let next: string | null = null;
      if (file) {
        const body = new FormData();
        body.set('logo', file);
        next = (await request<{ data: { logo: string } }>('POST', '/institution/logo', { body }))
          .data.logo;
      } else {
        await request('DELETE', '/institution/logo');
      }
      onLogo(next);
    } catch (e) {
      const failure = asApiError(e);
      setError(failure.fields.logo ?? failure.message);
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-6">
      {logo ? (
        <img
          src={logo}
          alt={t.logoAlt}
          className="border-line max-h-24 max-w-48 rounded-xl border bg-white object-contain p-2"
        />
      ) : (
        <p className="text-muted">{t.noLogo}</p>
      )}
      <div className="grid gap-2">
        <Field
          label={t.logoFile}
          hint={t.logoHint}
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
        {logo && (
          <Button
            look="plain"
            disabled={busy}
            className="justify-self-start"
            onClick={() => void send(null)}
          >
            {t.removeLogo}
          </Button>
        )}
      </div>
    </div>
  );
}

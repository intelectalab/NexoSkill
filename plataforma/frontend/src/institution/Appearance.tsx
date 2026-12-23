import { useState } from 'react';

import { request } from '../http';
import { hrefOf, navigate } from '../router';
import { useLogoColors } from '../theme/fromLogo';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { EntranceForm } from './EntranceForm';
import { LogoField } from './LogoField';
import { ColorPicker, LevelPicker, StylePicker } from './pickers';
import { SitePreview } from './SitePreview';
import { texts as templateTexts } from './templateTexts';
import { texts } from './texts';

const t = texts.appearance;

export function Appearance({
  institution,
  onSaved,
}: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  const [look, setLook] = useState({
    brand_color: institution.brand_color,
    level: institution.level,
    style: institution.style ?? 'COVER',
  });
  const [saved, setSaved] = useState(false);
  const fromLogo = useLogoColors(institution.logo ?? null);
  const form = useSubmit(async () => {
    const { data } = await request<{ data: Pick<Institution, 'template'> }>(
      'PUT',
      '/institution/appearance',
      { body: look },
    );
    onSaved({ ...look, ...(data.template && { template: data.template }) });
    setSaved(true);
  });
  const set = (changes: Partial<typeof look>) => {
    setLook((current) => ({ ...current, ...changes }));
    setSaved(false);
  };

  return (
    <section className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <a
          href={hrefOf('/crear-sitio')}
          onClick={(e) => {
            e.preventDefault();
            navigate('/crear-sitio');
          }}
          className="flex min-h-11 items-center underline"
        >
          {t.wizard}
        </a>
      </div>
      <p className="text-muted text-lg">{t.detail}</p>
      <section className="border-line grid gap-4 border-b pb-6">
        <h2 className="text-2xl font-bold">{t.logo}</h2>
        <LogoField logo={institution.logo ?? null} onLogo={(logo) => onSaved({ logo })} />
      </section>
      <form onSubmit={form.onSubmit} className="grid gap-8" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <LevelPicker value={look.level} onChange={(level) => set({ level })} />
        {look.level !== institution.level && (
          <p role="status" className="text-warn font-semibold">
            {templateTexts.typeChanged}
          </p>
        )}
        <ColorPicker
          value={look.brand_color}
          onChange={(brand_color) => set({ brand_color })}
          fromLogo={fromLogo}
          error={form.fields.brand_color}
        />
        <StylePicker
          value={look.style}
          onChange={(style) => set({ style })}
          color={look.brand_color}
          level={look.level}
          name={institution.name}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {(['light', 'dark'] as const).map((scheme) => (
            <figure key={scheme} className="grid gap-2" style={{ colorScheme: scheme }}>
              <figcaption className="font-semibold">{t.schemes[scheme]}</figcaption>
              <SitePreview
                name={institution.name}
                logo={institution.logo ?? null}
                color={look.brand_color}
                level={look.level}
                style={look.style}
              />
            </figure>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Button
            type="submit"
            disabled={
              form.busy ||
              (look.brand_color === institution.brand_color &&
                look.level === institution.level &&
                look.style === (institution.style ?? 'COVER'))
            }
          >
            {t.save}
          </Button>
          <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
            {saved && t.saved}
          </p>
        </div>
      </form>
      <EntranceForm institution={institution} onSaved={onSaved} />
    </section>
  );
}

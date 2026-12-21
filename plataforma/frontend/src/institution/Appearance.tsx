import { Info } from 'lucide-react';
import { useState } from 'react';

import { request } from '../http';
import { brandColors, wasAdjusted } from '../theme/brand';
import { palette } from '../theme/palette';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { texts } from './texts';

const t = texts.appearance;
/** Todos se leen bien tal cual: elegir uno nunca muestra el aviso de ajuste. */
export const SUGGESTED = ['#b0124a', '#0e747e', '#15497a', '#2f6b2f', '#7a3fd4', '#b23c0a'];

/** Cómo se verá, en cada tema, con los colores ya ajustados. Aquí los valores vienen del cálculo, no de las variables. */
function Preview({ color, scheme }: { color: string; scheme: 'light' | 'dark' }) {
  const brand = brandColors(color)[scheme];
  const p = palette[scheme];
  return (
    <figure
      className="grid gap-3 rounded-2xl border p-4"
      style={{ background: p.page, color: p.ink, borderColor: p.line, colorScheme: scheme }}
    >
      <figcaption className="font-semibold">{t.schemes[scheme]}</figcaption>
      <div className="grid gap-3 rounded-xl p-4" style={{ background: p.surface }}>
        <span className="font-bold underline" style={{ color: brand.text }}>
          {t.sampleLink}
        </span>
        <span
          className="justify-self-start rounded-full px-5 py-2.5 font-semibold"
          style={{ background: brand.fill, color: brand.onFill }}
        >
          {t.sampleButton}
        </span>
      </div>
    </figure>
  );
}

export function Appearance({
  institution,
  onSaved,
}: {
  institution: Institution;
  onSaved: (color: string) => void;
}) {
  const [color, setColor] = useState(institution.brand_color);
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    await request('PUT', '/institution/appearance', { body: { brand_color: color } });
    onSaved(color);
    setSaved(true);
  });
  const pick = (next: string) => {
    setColor(next.toLowerCase());
    setSaved(false);
  };

  return (
    <section className="grid gap-6">
      <h1 className="text-4xl font-bold">{t.title}</h1>
      <p className="text-muted text-lg">{t.detail}</p>
      <form onSubmit={form.onSubmit} className="grid gap-6" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap items-end gap-6">
          <Field
            label={t.color}
            type="color"
            value={color}
            onChange={(e) => pick(e.target.value)}
            error={form.fields.brand_color}
            className="w-24 px-1!"
          />
          <fieldset>
            <legend className="mb-1 font-semibold">{t.suggested}</legend>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => pick(value)}
                  aria-label={`${t.use} ${value}`}
                  aria-pressed={color === value}
                  className="border-line size-12 rounded-full border-4 aria-pressed:border-current"
                  style={{ background: value }}
                />
              ))}
            </div>
          </fieldset>
        </div>
        {wasAdjusted(color) && (
          <p className="bg-warn-soft text-warn flex gap-3 rounded-xl p-4 font-semibold">
            <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            {t.adjusted}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Preview color={color} scheme="light" />
          <Preview color={color} scheme="dark" />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={form.busy || color === institution.brand_color}>
            {t.save}
          </Button>
          <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
            {saved && t.saved}
          </p>
        </div>
      </form>
    </section>
  );
}

import { Info } from 'lucide-react';
import { useState } from 'react';

import { asApiError, request } from '../http';
import { brandColors, wasAdjusted } from '../theme/brand';
import { levelNames } from '../theme/levelNames';
import { type Level, palette } from '../theme/palette';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { EntranceForm } from './EntranceForm';
import { texts } from './texts';

const t = texts.appearance;
/** Todos se leen bien tal cual: elegir uno nunca muestra el aviso de ajuste. */
export const SUGGESTED = ['#b0124a', '#0e747e', '#15497a', '#2f6b2f', '#7a3fd4', '#b23c0a'];

export type Look = Pick<Institution, 'brand_color' | 'level'>;

/** Tres muestras con su propio aspecto: se elige viéndolo, no por el nombre. */
export function LevelPicker({
  value,
  onChange,
}: {
  value: Level;
  onChange: (next: Level) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="font-semibold">{t.level}</legend>
      <p className="text-muted">{t.levelHint}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {(Object.keys(levelNames) as Level[]).map((level) => (
          <label
            key={level}
            data-level={level}
            className="border-line bg-page has-checked:border-brand-ink grid cursor-pointer content-start gap-3 rounded-2xl border-2 p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
          >
            <span className="flex items-center gap-2 text-xl font-bold">
              <input
                type="radio"
                name="level"
                value={level}
                checked={value === level}
                onChange={() => onChange(level)}
                className="accent-brand size-5 shrink-0"
              />
              {levelNames[level]}
            </span>
            <span className="text-muted">{t.levels[level]}</span>
            <span
              aria-hidden="true"
              className="bg-brand text-on-brand rounded-button justify-self-start px-4 py-2 font-semibold"
            >
              {t.sampleButton}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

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
  onLogo,
}: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
  onLogo: (logo: string | null) => void;
}) {
  const [color, setColor] = useState(institution.brand_color);
  const [level, setLevel] = useState(institution.level);
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    await request('PUT', '/institution/appearance', { body: { brand_color: color, level } });
    onSaved({ brand_color: color, level });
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
      <Logo institution={institution} onLogo={onLogo} />
      <form onSubmit={form.onSubmit} className="grid gap-6" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <LevelPicker
          value={level}
          onChange={(next) => {
            setLevel(next);
            setSaved(false);
          }}
        />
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
          <Button
            type="submit"
            disabled={
              form.busy || (color === institution.brand_color && level === institution.level)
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

function Logo({
  institution,
  onLogo,
}: {
  institution: Institution;
  onLogo: (logo: string | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (file: File | null) => {
    setError(null);
    setBusy(true);
    try {
      let logo: string | null = null;
      if (file) {
        const body = new FormData();
        body.set('logo', file);
        logo = (await request<{ data: { logo: string } }>('POST', '/institution/logo', { body }))
          .data.logo;
      } else {
        await request('DELETE', '/institution/logo');
      }
      onLogo(logo);
    } catch (e) {
      const failure = asApiError(e);
      setError(failure.fields.logo ?? failure.message);
    }
    setBusy(false);
  };

  return (
    <section className="border-line grid gap-4 border-b pb-6">
      <h2 className="text-2xl font-bold">{t.logo}</h2>
      <div className="flex flex-wrap items-center gap-6">
        {institution.logo ? (
          <img
            src={institution.logo}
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
          {institution.logo && (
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
    </section>
  );
}

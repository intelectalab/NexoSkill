import { Info } from 'lucide-react';

import { wasAdjusted } from '../theme/brand';
import { levelNames } from '../theme/levelNames';
import type { Level, SiteStyle } from '../theme/palette';
import { Field } from '../ui/Field';
import { SitePreview } from './SitePreview';
import { texts } from './texts';

const t = texts.appearance;
/** Todos se leen bien tal cual: elegir uno nunca muestra el aviso de ajuste. */
export const SUGGESTED = ['#b0124a', '#0e747e', '#15497a', '#2f6b2f', '#7a3fd4', '#b23c0a'];

const CHOICE =
  'border-line has-checked:border-brand-ink grid cursor-pointer content-start gap-3 rounded-2xl border-2 p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2';

/** Para quién es. Cada muestra con su propio aspecto: se elige viéndolo, no por el nombre. */
export function LevelPicker({
  value,
  onChange,
  bare = false,
}: {
  value: Level;
  onChange: (next: Level) => void;
  /** Cuando la página ya dice qué se elige. */
  bare?: boolean;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className={bare ? 'sr-only' : 'font-semibold'}>{t.level}</legend>
      {!bare && <p className="text-muted">{t.levelHint}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(levelNames) as Level[]).map((level) => (
          <label key={level} data-level={level} className={`${CHOICE} bg-page`}>
            <span className="font-display flex items-center gap-2 text-xl font-bold">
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
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function StylePicker({
  value,
  onChange,
  color,
  level,
  name,
  bare = false,
}: {
  value: SiteStyle;
  onChange: (next: SiteStyle) => void;
  color: string;
  level: Level;
  name: string;
  bare?: boolean;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className={bare ? 'sr-only' : 'mb-2 font-semibold'}>{t.style}</legend>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(t.styles) as SiteStyle[]).map((style) => (
          <label key={style} className={`${CHOICE} bg-surface`}>
            <span className="flex items-center gap-2 text-lg font-bold">
              <input
                type="radio"
                name="style"
                value={style}
                checked={value === style}
                onChange={() => onChange(style)}
                className="accent-brand size-5 shrink-0"
              />
              {t.styles[style][0]}
            </span>
            <SitePreview name={name} color={color} level={level} style={style} />
            <span className="text-muted">{t.styles[style][1]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Swatches({
  legend,
  colors,
  value,
  onChange,
}: {
  legend: string;
  colors: string[];
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {colors.map((color) => (
          <button
            key={color}
            type="button"
            onClick={() => onChange(color)}
            aria-label={`${t.use} ${color}`}
            aria-pressed={value === color}
            className="border-line size-12 rounded-full border-4 aria-pressed:border-current"
            style={{ background: color }}
          />
        ))}
      </div>
    </fieldset>
  );
}

export function ColorPicker({
  value,
  onChange,
  fromLogo,
  error,
}: {
  value: string;
  onChange: (next: string) => void;
  /** Los que se tomaron del logo. */
  fromLogo: string[];
  error?: string | undefined;
}) {
  const pick = (next: string) => onChange(next.toLowerCase());
  return (
    <div className="grid gap-6">
      {fromLogo.length > 0 && (
        <Swatches legend={t.fromLogo} colors={fromLogo} value={value} onChange={pick} />
      )}
      <div className="flex flex-wrap items-end gap-6">
        <Field
          label={t.color}
          type="color"
          value={value}
          onChange={(e) => pick(e.target.value)}
          error={error}
          className="w-24 px-1!"
        />
        <Swatches legend={t.suggested} colors={SUGGESTED} value={value} onChange={pick} />
      </div>
      {wasAdjusted(value) && (
        <p className="bg-warn-soft text-warn flex gap-3 rounded-xl p-4 font-semibold">
          <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          {t.adjusted}
        </p>
      )}
    </div>
  );
}

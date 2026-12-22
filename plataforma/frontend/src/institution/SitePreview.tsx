import type { CSSProperties } from 'react';

import { brandVariables } from '../theme/brand';
import type { Level, SiteStyle } from '../theme/palette';
import { texts } from './texts';

const t = texts.sitePreview;

/** El sitio en pequeño, con lo que se va eligiendo. Solo se mira. */
export function SitePreview({
  name,
  logo = null,
  color,
  level,
  style,
  large = false,
}: {
  name: string;
  logo?: string | null;
  color: string;
  level: Level;
  style: SiteStyle;
  large?: boolean;
}) {
  const cover = style === 'COVER';
  return (
    <div
      aria-hidden="true"
      data-level={level}
      data-style={style}
      style={
        {
          ...brandVariables(color, style),
          fontSize: large ? '0.8rem' : '0.625rem',
        } as CSSProperties
      }
      className={`bg-page text-ink border-line grid overflow-hidden rounded-xl border text-left leading-snug font-normal ${large ? 'min-h-80 grid-cols-[2fr_5fr]' : 'min-h-40 grid-cols-[2fr_4fr]'}`}
    >
      <div
        className={`bg-side text-side-ink grid content-start gap-[0.7em] py-[1em] pl-[1em] ${cover ? 'shadow-[inset_0.4em_0_rgb(0_0_0/0.2)]' : ''} ${style === 'CLEAN' ? 'border-line border-r' : ''}`}
      >
        <span
          className={`mr-[0.8em] grid gap-[0.4em] ${cover ? 'bg-label text-label-ink border-label-ink rounded-sm border p-[0.5em]' : ''}`}
        >
          {logo && (
            <img
              src={logo}
              alt=""
              className="bg-label max-h-[3em] max-w-full justify-self-start rounded-sm object-contain"
            />
          )}
          <span className="font-display line-clamp-2 font-bold break-words">{name}</span>
        </span>
        <span className="grid gap-[0.2em]">
          {t.menu.map((item, i) => (
            <span
              key={item}
              className={`truncate px-[0.7em] py-[0.4em] ${
                i === 0
                  ? `bg-side-active text-side-active-ink font-semibold ${cover ? 'rounded-l-md' : 'mr-[0.6em] rounded-md'}`
                  : 'text-side-muted'
              }`}
            >
              {/* En pequeño no entran las palabras */}
              {large ? (
                item
              ) : (
                <span
                  className="my-[0.45em] block h-[0.5em] rounded-full bg-current opacity-70"
                  style={{ width: `${String(90 - i * 15)}%` }}
                />
              )}
            </span>
          ))}
        </span>
      </div>
      <div className="grid content-start gap-[0.9em] p-[1.2em]">
        <span className="font-display text-[1.7em] leading-none font-bold">{t.hello}</span>
        <span className="bg-surface border-line grid gap-[0.6em] rounded-lg border p-[0.9em]">
          <span className="font-semibold">{t.course}</span>
          <span className="bg-soft block h-[0.5em] overflow-hidden rounded-full">
            <span className="bg-brand block h-full w-3/5" />
          </span>
          <span className="bg-brand text-on-brand rounded-button justify-self-start px-[1em] py-[0.4em] font-semibold">
            {t.button}
          </span>
        </span>
        {large && (
          <span className="bg-surface border-line grid gap-[0.5em] rounded-lg border p-[0.9em]">
            <span className="font-semibold">{t.second}</span>
            <span className="text-muted">{t.detail}</span>
          </span>
        )}
      </div>
    </div>
  );
}

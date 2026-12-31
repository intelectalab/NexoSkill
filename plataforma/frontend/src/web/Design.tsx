import { Bookmark, Copy, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { NEUTRAL } from '../theme/palette';
import type { Section } from './api';
import { LOOKS, nameOf } from './sections';
import { texts } from './texts';

const t = texts.design;

type Box = [x: number, y: number, w: number, h: number, look?: 'dark' | 'round'];
const lines = (x: number, y: number, w: number, n = 3): Box[] =>
  Array.from({ length: n }, (_, i): Box => [x, y + i * 5, i === n - 1 ? w * 0.6 : w, 2]);
/** Cada forma, en un dibujo de 60 × 36. */
const SHAPES: Record<string, Box[]> = {
  PHOTO: [[0, 0, 60, 36, 'dark'], ...lines(6, 12, 26)],
  SIDE: [...lines(4, 11, 22), [32, 5, 24, 26, 'dark']],
  CENTER: [
    [14, 9, 32, 4, 'dark'],
    [18, 16, 24, 2],
    [24, 23, 12, 5, 'dark'],
  ],
  SLIDES: [
    [0, 0, 60, 30, 'dark'],
    [24, 32, 3, 3, 'round'],
    [29, 32, 3, 3, 'round'],
    [34, 32, 3, 3, 'round'],
  ],
  GRID: [
    [3, 5, 16, 26, 'dark'],
    [22, 5, 16, 26, 'dark'],
    [41, 5, 16, 26, 'dark'],
  ],
  STRIP: [
    [3, 5, 22, 26, 'dark'],
    [28, 5, 22, 26, 'dark'],
    [53, 5, 7, 26, 'dark'],
  ],
  LIST: [
    [3, 4, 54, 7, 'dark'],
    [3, 14, 54, 7, 'dark'],
    [3, 24, 54, 7, 'dark'],
  ],
  TEXT: lines(4, 8, 50, 5),
  CARDS: [
    [3, 4, 26, 13, 'dark'],
    [32, 4, 26, 13, 'dark'],
    [3, 20, 26, 13, 'dark'],
    [32, 20, 26, 13, 'dark'],
  ],
  CHECKS: [
    [4, 6, 4, 4, 'dark'],
    [11, 7, 42, 2],
    [4, 16, 4, 4, 'dark'],
    [11, 17, 38, 2],
    [4, 26, 4, 4, 'dark'],
    [11, 27, 42, 2],
  ],
  ROW: [
    [4, 11, 10, 14, 'dark'],
    [17, 11, 10, 14, 'dark'],
    [33, 11, 10, 14, 'dark'],
    [46, 11, 10, 14, 'dark'],
  ],
  ROUND: [
    [5, 6, 13, 13, 'round'],
    [24, 6, 13, 13, 'round'],
    [43, 6, 13, 13, 'round'],
    [5, 24, 13, 2],
    [24, 24, 13, 2],
    [43, 24, 13, 2],
  ],
  QUOTE: [
    [6, 8, 48, 4, 'dark'],
    [6, 15, 40, 4, 'dark'],
    [6, 26, 16, 2],
  ],
  FOLD: [
    [4, 7, 52, 1],
    [4, 11, 30, 2],
    [4, 17, 52, 1],
    [4, 21, 26, 2],
    [4, 27, 52, 1],
  ],
  OPEN: [
    ...lines(4, 6, 23, 2),
    ...lines(33, 6, 23, 2),
    ...lines(4, 21, 23, 2),
    ...lines(33, 21, 23, 2),
  ],
  MOSAIC: [
    [3, 4, 35, 28, 'dark'],
    [41, 4, 16, 13, 'dark'],
    [41, 19, 16, 13, 'dark'],
  ],
  RIGHT: [...lines(4, 11, 22), [32, 6, 24, 24, 'dark']],
  LEFT: [[4, 6, 24, 24, 'dark'], ...lines(33, 11, 22)],
  TOP: [[4, 3, 52, 16, 'dark'], ...lines(4, 23, 50, 2)],
  LINES: [
    [6, 10, 12, 7, 'dark'],
    [22, 6, 1, 24],
    [26, 10, 12, 7, 'dark'],
    [42, 6, 1, 24],
    [46, 10, 11, 7, 'dark'],
  ],
  LINE: [
    [8, 3, 2, 30, 'dark'],
    [6, 6, 6, 6, 'round'],
    [17, 8, 34, 2],
    [6, 21, 6, 6, 'round'],
    [17, 23, 28, 2],
  ],
  WIDE: [[3, 4, 54, 28, 'dark']],
  PLAIN: [
    [4, 5, 40, 5],
    [4, 13, 40, 5],
    [4, 24, 16, 6, 'dark'],
  ],
  BOX: [
    [8, 2, 44, 32],
    [13, 7, 34, 4, 'dark'],
    [13, 14, 34, 4, 'dark'],
    [13, 24, 14, 5, 'dark'],
  ],
};

const Drawing = ({ look }: { look: string }) => (
  <svg viewBox="0 0 60 36" aria-hidden="true" className="text-brand-ink w-full">
    {(SHAPES[look] ?? []).map(([x, y, width, height, kind], i) => (
      <rect
        key={i}
        {...{ x, y, width, height }}
        rx={kind === 'round' ? width / 2 : 1}
        className={kind === undefined ? 'fill-line' : 'fill-current opacity-50'}
      />
    ))}
  </svg>
);

const swatch = {
  AUTO: 'bg-linear-to-br from-surface from-50% to-line to-50%',
  PLAIN: 'bg-surface',
  SOFT: 'bg-soft',
  TINT: 'bg-brand-tint',
  BRAND: 'bg-brand',
  ACCENT: 'bg-accent',
  DARK: 'bg-frame',
};

/** Aparte de los que vienen de la marca: es el único que no cambia con ella. */
function OwnColor({
  section: { tone, color },
  onChange,
}: {
  section: Section;
  onChange: (change: Partial<Section>) => void;
}) {
  const on = tone === 'OWN';
  return (
    <label className="border-line hover:bg-soft mt-1 flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-t pt-2 text-[0.9375rem]">
      <input
        type="color"
        value={color ?? NEUTRAL}
        // Volver al que ya se había elegido no pide escogerlo otra vez
        onClick={() => color && !on && onChange({ tone: 'OWN' })}
        onChange={(e) => onChange({ tone: 'OWN', color: e.target.value })}
        className={`size-10 shrink-0 cursor-pointer rounded-full ${on ? 'outline-brand-ink outline-3 outline-offset-2' : ''}`}
      />
      <span className="grid leading-tight">
        <span className={on ? 'font-semibold' : ''}>
          {t.tones.OWN}
          {on && <span className="sr-only"> ({t.chosen})</span>}
        </span>
        <span className="text-muted text-sm">{t.ownHint}</span>
      </span>
    </label>
  );
}

/** Todo lo del diseño de una sección en un solo lugar, y la página cambia al tocarlo. */
export function Design({
  section,
  onChange,
  onCopy,
  onKeep,
  onClose,
}: {
  section: Section;
  onChange: (change: Partial<Section>) => void;
  /** Null: de esta va una sola. */
  onCopy: (() => void) | null;
  onKeep: () => void;
  onClose: () => void;
}) {
  const group = (name: string, inside: ReactNode) => (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 font-semibold">{name}</legend>
      {inside}
    </fieldset>
  );
  const pill = <K extends 'size' | 'align'>(field: K, names: Record<Section[K], string>) => (
    <div className="border-line flex overflow-hidden rounded-xl border">
      {(Object.entries(names) as [Section[K], string][]).map(([value, name]) => (
        <button
          key={value}
          type="button"
          aria-pressed={section[field] === value}
          onClick={() => onChange({ [field]: value })}
          className="aria-pressed:bg-side aria-pressed:text-side-ink not-aria-pressed:hover:bg-soft min-h-11 flex-1 px-2"
        >
          {name}
        </button>
      ))}
    </div>
  );
  return (
    <div
      role="group"
      aria-label={t.of(nameOf(section))}
      className="border-line bg-surface text-ink absolute top-16 right-2 z-30 grid max-h-[70dvh] w-80 max-w-[calc(100%-1rem)] content-start gap-4 overflow-y-auto rounded-2xl border p-4 text-left font-sans text-base shadow-xl"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{t.open}</h3>
        <button
          type="button"
          aria-label={t.close}
          onClick={onClose}
          className="hover:bg-soft grid size-10 place-items-center rounded-full"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {group(
        t.look,
        <div className="grid grid-cols-2 gap-2">
          {LOOKS[section.kind].map((look) => (
            <button
              key={look}
              type="button"
              aria-pressed={section.look === look}
              onClick={() => onChange({ look })}
              className="border-line hover:bg-soft aria-pressed:border-brand-ink aria-pressed:bg-soft grid gap-1.5 rounded-xl border-2 p-2 text-[0.9375rem] leading-tight"
            >
              <Drawing look={look} />
              {t.looks[look]}
            </button>
          ))}
        </div>,
      )}
      {section.kind !== 'HERO' &&
        group(
          t.tone,
          <>
            <div className="grid grid-cols-3 gap-x-1 gap-y-2">
              {(Object.keys(swatch) as (keyof typeof swatch)[]).map((tone) => (
                <button
                  key={tone}
                  type="button"
                  aria-pressed={section.tone === tone}
                  onClick={() => onChange({ tone })}
                  className="group/tone hover:bg-soft grid content-start justify-items-center gap-1 rounded-lg py-1.5 text-sm leading-tight aria-pressed:font-semibold"
                >
                  <span
                    aria-hidden="true"
                    className={`border-line group-aria-pressed/tone:outline-brand-ink size-10 rounded-full border-2 group-aria-pressed/tone:outline-3 group-aria-pressed/tone:outline-offset-2 ${swatch[tone]}`}
                  />
                  {t.tones[tone]}
                </button>
              ))}
            </div>
            <OwnColor section={section} onChange={onChange} />
          </>,
        )}
      {group(t.size, pill('size', t.sizes))}
      {/* La portada «Centrada» ya lo está */}
      {section.look !== 'CENTER' && group(t.align, pill('align', t.aligns))}
      <div className="border-line grid justify-items-start gap-1 border-t pt-3">
        {onCopy && (
          <button
            type="button"
            onClick={onCopy}
            className="text-brand-ink flex min-h-11 items-center gap-2 font-semibold"
          >
            <Copy aria-hidden="true" className="size-5" /> {t.copy}
          </button>
        )}
        <button
          type="button"
          onClick={onKeep}
          className="text-brand-ink flex min-h-11 items-center gap-2 text-left font-semibold"
        >
          <Bookmark aria-hidden="true" className="size-5 shrink-0" /> {t.keep}
        </button>
      </div>
    </div>
  );
}

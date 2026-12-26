import { Check as CheckIcon } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { request } from '../http';
import { adjustments, formalSide, frameOf } from '../theme/brand';
import { useLogoColors } from '../theme/fromLogo';
import {
  AREAS,
  CORNERS,
  drawnAs,
  editionOf,
  EDITIONS,
  type Font,
  FONTS,
  loadFont,
  type Look,
  PLAIN_LOOK,
  usual,
} from '../theme/look';
import type { SiteStyle } from '../theme/palette';
import { readStyles } from '../theme/readStyles';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { LogoField } from './LogoField';
import { texts as t } from './lookTexts';
import { SitePreview, type Viewer } from './SitePreview';
import { texts } from './texts';

const box = 'border-box-line bg-box grid content-start gap-4 rounded-2xl border p-5';
const VIEWERS: Viewer[] = ['student', 'teacher'];

interface Draft {
  brand_color: string;
  style: SiteStyle;
  look: Look;
}

/** Sin marca propia en su plan solo cambia el logo. */
export function Appearance(props: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  if (props.institution.own_brand !== false) return <Brand {...props} />;
  return (
    <section className="grid max-w-3xl gap-6">
      <h1 className="text-4xl font-bold">{t.title}</h1>
      <p className="text-lg">{t.locked}</p>
      <div className={box}>
        <LogoField
          logo={props.institution.logo ?? null}
          onLogo={(logo) => props.onSaved({ logo })}
        />
      </div>
      <p className="flex flex-wrap gap-x-6">
        <Link to="/plantilla" className="text-brand-ink flex min-h-11 items-center font-semibold">
          {t.toEntrance}
        </Link>
        <Link to="/institucion" className="text-brand-ink flex min-h-11 items-center font-semibold">
          {t.toDetails}
        </Link>
      </p>
    </section>
  );
}

/** La marca de la institución: se prueba a la derecha y recién se aplica al guardar. */
function Brand({
  institution,
  onSaved,
}: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  const { level } = institution;
  const now: Draft = {
    brand_color: institution.brand_color,
    style: institution.style ?? 'COVER',
    look: institution.look ?? PLAIN_LOOK,
  };
  const [draft, setDraft] = useState(now);
  const [viewer, setViewer] = useState<Viewer>('student');
  const [said, setSaid] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const fromLogo = useLogoColors(institution.logo ?? null);
  const { brand_color, style, look } = draft;
  const changed = JSON.stringify(draft) !== JSON.stringify(now);

  useEffect(() => loadFont(look.font), [look.font]);

  const form = useSubmit(async () => {
    const { data } = await request<{ data: Partial<Institution> }>(
      'PUT',
      '/institution/appearance',
      { body: draft },
    );
    onSaved({ ...draft, ...data });
    setSaid(t.saved);
  });
  const set = (changes: Partial<Draft>, message: string | null = null) => {
    setDraft((current) => ({ ...current, ...changes }));
    setSaid(message);
  };
  const setLook = (changes: Partial<Look>) => set({ look: { ...look, ...changes } });

  const drawn = drawnAs(level, look);
  // Con qué se ve ahora lo que todavía no eligió
  const frame = look.frame ?? (style === 'FORMAL' ? formalSide(brand_color) : frameOf(brand_color));
  const accent = look.accent ?? usual[drawn].accent;
  const moved = adjustments(brand_color, look);

  const paste = () => {
    const found = readStyles(pasted);
    const what = [
      found.color && t.parts.colors,
      found.font && t.parts.font(found.font),
      found.corners && t.parts.corners,
    ].filter((part): part is string => Boolean(part));
    if (what.length === 0) return setSaid(t.nothing);
    set(
      {
        brand_color: found.color ?? brand_color,
        look: {
          ...look,
          // Con un color nuevo, los otros dos no pueden quedarse con los de antes
          ...(found.color && { frame: found.frame ?? null, accent: found.accent ?? null }),
          ...(found.font && { font: found.font }),
          ...(found.corners && { corners: found.corners }),
        },
      },
      t.applied(what),
    );
  };

  return (
    <form
      onSubmit={form.onSubmit}
      noValidate
      className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]"
    >
      <header className="grid gap-1 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-4xl font-bold">{t.title}</h1>
          <Link to="/crear-sitio" className="text-brand-ink font-semibold">
            {texts.appearance.wizard}
          </Link>
        </div>
        <p className="text-muted max-w-prose text-lg">{t.detail}</p>
      </header>

      <div className="grid gap-6">
        <section className={box}>
          <h2 className="text-2xl font-bold">{t.bring}</h2>
          <TextArea
            label={t.paste}
            rows={3}
            maxLength={200000}
            spellCheck={false}
            placeholder={t.pasteExample}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
          />
          <Button
            look="plain"
            className="justify-self-start"
            disabled={pasted.trim() === ''}
            onClick={paste}
          >
            {t.apply}
          </Button>
          <LogoField logo={institution.logo ?? null} onLogo={(logo) => onSaved({ logo })} />
          {fromLogo.length > 0 && (
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() =>
                set(
                  {
                    brand_color: fromLogo[0] ?? brand_color,
                    look: { ...look, frame: null, accent: fromLogo[1] ?? null },
                  },
                  t.applied([t.parts.colors]),
                )
              }
            >
              {t.fromLogo}
            </Button>
          )}
        </section>

        <section className="grid gap-5">
          <h2 className="text-2xl font-bold">{t.byHand}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Color
              names={t.color}
              value={brand_color}
              onChange={(value) => set({ brand_color: value })}
              error={form.fields.brand_color}
            />
            <Color
              names={t.frame}
              value={frame}
              onChange={(value) => setLook({ frame: value })}
              error={form.fields['look.frame']}
            />
            <Color
              names={t.accent}
              value={accent}
              onChange={(value) => setLook({ accent: value })}
              error={form.fields['look.accent']}
            />
          </div>

          {level === 'KINDER' ? (
            <p className="text-muted">{t.children}</p>
          ) : (
            <Choices
              legend={t.edition}
              name="edition"
              options={EDITIONS.map((one) => [one, ...t.editions[one]])}
              value={look.edition ?? editionOf(level)}
              // Cada aspecto trae su letra y sus bordes
              onChange={(one) =>
                setLook({
                  edition: one === editionOf(level) ? null : one,
                  font: null,
                  corners: null,
                })
              }
            />
          )}
          <Choices
            legend={t.menu}
            name="style"
            options={(Object.keys(texts.appearance.styles) as SiteStyle[]).map((one) => [
              one,
              ...texts.appearance.styles[one],
            ])}
            value={style}
            onChange={(one) => set({ style: one })}
          />
          <Select
            label={t.font}
            options={Object.fromEntries(FONTS.map((font) => [font, font]))}
            value={look.font ?? usual[drawn].font}
            onChange={(e) => setLook({ font: e.target.value as Font })}
          />
          {level !== 'KINDER' && (
            <Choices
              legend={t.areas}
              name="areas"
              options={AREAS.map((one) => [one, ...t.areaNames[one]])}
              value={look.areas ?? 'VARIED'}
              onChange={(areas) => setLook({ areas })}
            />
          )}
          <Choices
            legend={t.corners}
            name="corners"
            inline
            options={CORNERS.map((one) => [one, t.cornerNames[one]])}
            value={look.corners ?? usual[drawn].corners}
            onChange={(corners) => setLook({ corners })}
          />
        </section>
      </div>

      <section className="grid gap-4 lg:sticky lg:top-20">
        <h2 className="text-2xl font-bold">{t.preview}</h2>
        <div className="flex flex-wrap gap-2">
          {VIEWERS.map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={viewer === one}
              onClick={() => setViewer(one)}
              className="border-line aria-pressed:bg-brand aria-pressed:text-on-brand aria-pressed:border-brand rounded-button min-h-11 border px-4 font-semibold"
            >
              {t.viewers[one]}
            </button>
          ))}
        </div>
        {(['light', 'dark'] as const).map((scheme) => (
          <figure key={scheme} className="grid gap-1.5">
            <div style={{ colorScheme: scheme }}>
              <SitePreview
                large
                viewer={viewer}
                name={institution.name}
                logo={institution.logo ?? null}
                color={brand_color}
                // El personal de un jardín trabaja con el aspecto escolar
                level={level === 'KINDER' ? 'SCHOOL' : level}
                style={style}
                look={look}
              />
            </div>
            <figcaption className="text-muted">{t.schemes[scheme]}</figcaption>
          </figure>
        ))}
        {moved.length === 0 ? (
          <p className="flex gap-2">
            <CheckIcon aria-hidden="true" className="text-ok mt-0.5 size-5 shrink-0" />
            {t.readable}
          </p>
        ) : (
          <div className="grid gap-2">
            <h3 className="font-bold">{t.adjusted(moved.length)}</h3>
            <ul className="grid gap-2">
              {moved.map(({ part, from, to }) => (
                <li key={part} className="flex items-start gap-2">
                  <Dot color={from} />
                  <Dot color={to} />
                  <span>
                    <b>{t[part][0]}.</b> {t.why[part]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <div className="border-line bg-page sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t py-4 lg:col-span-2">
        {form.message && <Notice>{form.message}</Notice>}
        <Button type="submit" disabled={form.busy || !changed}>
          {t.save}
        </Button>
        <Button
          look="plain"
          onClick={() =>
            set(
              {
                brand_color: usual[level].color,
                style: 'COVER',
                look: { ...PLAIN_LOOK, frame: usual[level].frame },
              },
              t.initialDone,
            )
          }
        >
          {t.initial}
        </Button>
        <p role="status" className={said === t.saved ? 'text-ok font-semibold' : 'text-muted'}>
          {said ?? (changed ? t.pending : '')}
        </p>
      </div>
    </form>
  );
}

const Dot = ({ color }: { color: string }) => (
  <span
    aria-hidden="true"
    className="border-line mt-0.5 size-5 shrink-0 rounded-full border"
    style={{ background: color }}
  />
);

/** Un color, para elegirlo o para escribir su código. */
function Color({
  names: [name = '', detail],
  value,
  onChange,
  error,
}: {
  names: string[];
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}) {
  const id = useId();
  /** Lo que se está escribiendo, mientras no sea un código completo. */
  const [typed, setTyped] = useState<string | null>(null);
  const wrong = typed !== null && typed.length >= 7;
  return (
    <div className="grid content-start gap-1">
      <label htmlFor={id} className="font-semibold">
        {name}
      </label>
      <span className="flex gap-2">
        <input
          id={id}
          type="color"
          value={value}
          onChange={(e) => {
            setTyped(null);
            onChange(e.target.value.toLowerCase());
          }}
          className="border-muted bg-surface h-12 w-14 shrink-0 rounded-xl border p-1"
        />
        <input
          aria-label={t.code(name)}
          aria-invalid={wrong || undefined}
          value={typed ?? value}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            const next = `#${e.target.value.replace(/[^0-9a-f]/gi, '').toLowerCase()}`;
            const whole = /^#[0-9a-f]{6}$/.test(next);
            setTyped(whole ? null : next);
            if (whole) onChange(next);
          }}
          onBlur={() => setTyped(null)}
          className="border-muted bg-surface min-h-12 w-full min-w-0 rounded-xl border px-3"
        />
      </span>
      <span className="text-muted text-[15px]">{detail}</span>
      {(error ?? (wrong && t.badCode)) && (
        <p className="text-bad font-semibold">{error ?? t.badCode}</p>
      )}
    </div>
  );
}

function Choices<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  inline = false,
}: {
  legend: string;
  name: string;
  options: (readonly [T, string, string?])[];
  value: T;
  onChange: (value: T) => void;
  inline?: boolean;
}): ReactNode {
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold">{legend}</legend>
      <div className={inline ? 'flex flex-wrap gap-2' : 'grid gap-2'}>
        {options.map(([option, title, detail]) => (
          <label
            key={option}
            className="border-line bg-surface has-checked:border-brand-ink flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="accent-brand size-5 shrink-0"
            />
            <span>
              <b>{title}</b>
              {detail && <span className="text-muted"> {detail}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

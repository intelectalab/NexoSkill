import { Check as CheckIcon, ChevronDown } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import {
  adjustments,
  barOf,
  brandColors,
  formalSide,
  frameOf,
  lookVariables,
  marksOf,
  tints,
} from '../theme/brand';
import {
  AREAS,
  BOXES,
  CORNERS,
  type Corners,
  DOOR_LOGOS,
  DOORS,
  drawnAs,
  type Edition,
  editionOf,
  EDITIONS,
  type Font,
  FONTS,
  like,
  loadFont,
  type Look,
  OWN_COLORS,
  type OwnColor,
  PLAIN_LOOK,
  shapeOf,
  SIZES,
  SPACES,
  usual,
} from '../theme/look';
import type { Level, SiteStyle } from '../theme/palette';
import { type FullStyle, presets } from '../theme/presets';
import { readStyles } from '../theme/readStyles';
import { Button } from '../ui/Button';
import { HistoryButtons, useHistory } from '../ui/live/History';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import { ColorField } from './ColorField';
import { texts as t } from './lookTexts';
import { type Part as Touched, PARTS, SitePreview, type Viewer } from './SitePreview';
import { texts } from './texts';

const VIEWERS: Viewer[] = ['student', 'teacher', 'entrance'];

/** Lo que las demás partes de la pantalla pueden poner en el borrador. */
export type Put = (next: Partial<FullStyle>, message?: string | null) => void;

/** El estilo entero de una institución: se prueba a la derecha y recién se aplica al guardar. */
export function StyleEditor({
  name,
  logo,
  level,
  classic = false,
  now,
  header,
  ready,
  bring,
  beside,
  onSave,
}: {
  name: string;
  logo: string | null;
  level: Level;
  /** De antes: con la letra y los bordes con que venía su tipo. */
  classic?: boolean | undefined;
  /** El que tiene guardado. */
  now: FullStyle;
  header: ReactNode;
  /** Más estilos para partir, además de los que vienen listos. */
  ready?: (draft: FullStyle, put: Put) => ReactNode;
  /** De dónde más traer colores. */
  bring?: (draft: FullStyle, put: Put) => ReactNode;
  /** Lo que se decide junto al aspecto. */
  beside?: ReactNode;
  onSave: (draft: FullStyle) => Promise<void>;
}) {
  const [draft, setDraft] = useState(now);
  const [viewer, setViewer] = useState<Viewer>('student');
  const [said, setSaid] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [part, setPart] = useState<Touched | null>(null);
  const panel = useRef<HTMLElement>(null);
  // En un celular, sus opciones quedan debajo de la muestra
  useEffect(() => {
    if (part !== null) panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [part]);
  const { brand_color, style, look } = draft;
  const changed = JSON.stringify(draft) !== JSON.stringify(now);

  useEffect(() => {
    loadFont(look.font);
    loadFont(look.titles ?? null);
  }, [look.font, look.titles]);

  const form = useSubmit(async () => {
    await onSave(draft);
    setSaid(t.saved);
  });
  const history = useHistory(draft, (next) => {
    setDraft(next);
    setSaid(null);
  });
  const set: Put = (changes, message = null) => {
    // Un color se arrastra: sus cambios seguidos se deshacen juntos
    history.mark(message ?? Object.keys({ ...changes, ...changes.look }).join());
    setDraft((current) => ({ ...current, ...changes }));
    setSaid(message);
  };
  const setLook = (changes: Partial<Look>) => set({ look: { ...look, ...changes } });

  const drawn = drawnAs(level, look);
  // Con qué se ve ahora lo que todavía no eligió
  const frame = look.frame ?? (style === 'FORMAL' ? formalSide(brand_color) : frameOf(brand_color));
  const accent = look.accent ?? usual[drawn].accent;
  const corners = look.corners ?? shapeOf(drawn, classic).corners;
  const auto = tints(brand_color, look.frame, look).light;
  const shown: Record<OwnColor, string> = {
    page: look.page ?? auto.page,
    box: look.box ?? auto.surface,
    ink: look.ink ?? auto.ink,
    line: look.line ?? auto.line,
    bar: look.bar ?? auto.surface,
  };
  const moved = adjustments(brand_color, look);
  const fonts = Object.fromEntries(FONTS.map((font) => [font, font]));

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

  const automatic = (name: string | undefined, reset: () => void) => (
    <button
      type="button"
      onClick={reset}
      className="text-brand-ink min-h-11 justify-self-start font-semibold"
    >
      {t.automatic}
      <span className="sr-only">: {name}</span>
    </button>
  );
  /** Cada cosa que se cambia, una sola vez: sale en su parte y también en la lista completa. */
  const control = {
    brand: () => (
      <ColorField
        names={t.color}
        value={brand_color}
        onChange={(value) => set({ brand_color: value })}
        error={form.fields.brand_color}
      />
    ),
    frame: () => (
      <ColorField
        names={t.frame}
        value={frame}
        onChange={(value) => setLook({ frame: value })}
        error={form.fields['look.frame']}
      />
    ),
    accent: () => (
      <ColorField
        names={t.accent}
        value={accent}
        onChange={(value) => setLook({ accent: value })}
        error={form.fields['look.accent']}
      />
    ),
    own: (one: OwnColor) => (
      <div className="grid content-start gap-1">
        <ColorField
          names={t[one]}
          value={shown[one]}
          onChange={(value) => setLook({ [one]: value })}
          error={form.fields[`look.${one}`]}
        />
        {look[one] && automatic(t[one][0], () => setLook({ [one]: null }))}
      </div>
    ),
    titles: () => (
      <Select
        label={t.titles}
        options={{ '': t.sameFont, ...fonts }}
        value={look.titles ?? ''}
        onChange={(e) => setLook({ titles: (e.target.value || null) as Font | null })}
      />
    ),
    font: () => (
      <Select
        label={t.font}
        options={fonts}
        value={look.font ?? shapeOf(drawn, classic).font}
        onChange={(e) => setLook({ font: e.target.value as Font })}
      />
    ),
    size: (at: string) => (
      <Choices
        legend={t.size}
        name={`${at}-size`}
        inline
        options={SIZES.map((one) => [one, t.sizes[one]])}
        value={look.size ?? 'NORMAL'}
        onChange={(size) => setLook({ size: size === 'NORMAL' ? null : size })}
      />
    ),
    menu: (at: string) => (
      <Choices
        legend={t.menu}
        name={`${at}-style`}
        options={(Object.keys(texts.appearance.styles) as SiteStyle[]).map((one) => [
          one,
          ...texts.appearance.styles[one],
        ])}
        value={style}
        onChange={(one) => set({ style: one })}
      />
    ),
    boxes: (at: string) => (
      <Choices
        legend={t.boxes}
        name={`${at}-boxes`}
        inline
        options={BOXES.map((one) => [one, t.boxNames[one]])}
        value={look.boxes ?? 'LINE'}
        onChange={(boxes) => setLook({ boxes: boxes === 'LINE' ? null : boxes })}
      />
    ),
    corners: (at: string) => (
      <Choices
        legend={t.corners}
        name={`${at}-corners`}
        inline
        options={CORNERS.map((one) => [one, t.cornerNames[one]])}
        value={corners}
        onChange={(next) => setLook({ corners: next })}
      />
    ),
    buttons: () => (
      <Select
        label={t.buttons}
        options={{ '': t.sameCorners, ...t.cornerNames }}
        value={look.buttons ?? ''}
        onChange={(e) => setLook({ buttons: (e.target.value || null) as Corners | null })}
      />
    ),
    space: (at: string) => (
      <Choices
        legend={t.space}
        name={`${at}-space`}
        inline
        options={SPACES.map((one) => [one, t.spaces[one]])}
        value={look.space ?? 'NORMAL'}
        onChange={(space) => setLook({ space: space === 'NORMAL' ? null : space })}
      />
    ),
    areas: (at: string) =>
      level !== 'KINDER' && (
        <Choices
          legend={t.areas}
          name={`${at}-areas`}
          options={AREAS.map((one) => [one, ...t.areaNames[one]])}
          value={look.areas ?? 'VARIED'}
          onChange={(areas) => setLook({ areas })}
        />
      ),
    door: (at: string) => (
      <Choices
        legend={t.door}
        name={`${at}-door`}
        inline
        options={DOORS.map((one) => [one, t.doors[one]])}
        value={look.door ?? 'LEFT'}
        onChange={(door) => {
          setLook({ door: door === 'LEFT' ? null : door });
          setViewer('entrance');
        }}
      />
    ),
    doorColor: () => (
      <div className="grid max-w-60 content-start gap-1">
        <ColorField
          names={t.door_color}
          value={look.door_color ?? look.frame ?? brandColors(brand_color).side}
          onChange={(value) => {
            setLook({ door_color: value });
            setViewer('entrance');
          }}
          error={form.fields['look.door_color']}
        />
        {look.door_color && automatic(t.door_color[0], () => setLook({ door_color: null }))}
      </div>
    ),
    doorLogo: (at: string) => (
      <Choices
        legend={t.doorLogo}
        name={`${at}-door_logo`}
        inline
        options={DOOR_LOGOS.map((one) => [one, t.doorLogos[one]])}
        value={look.door_logo ?? 'NORMAL'}
        onChange={(size) => {
          setLook({ door_logo: size === 'NORMAL' ? null : size });
          setViewer('entrance');
        }}
      />
    ),
  };
  /** Lo que se ofrece al tocar cada parte de la muestra. */
  const panels: Record<Touched, () => ReactNode> = {
    frame: () => (
      <>
        {control.frame()}
        {control.menu('one')}
      </>
    ),
    bar: () => control.own('bar'),
    page: () => (
      <>
        {control.own('page')}
        {control.space('one')}
      </>
    ),
    box: () => (
      <>
        <div className="grid gap-4 sm:grid-cols-2">
          {control.own('box')}
          {control.own('line')}
        </div>
        {control.boxes('one')}
        {control.corners('one')}
      </>
    ),
    brand: () => (
      <>
        {control.brand()}
        {control.buttons()}
      </>
    ),
    accent: () => control.accent(),
    titles: () => (
      <>
        {control.titles()}
        {control.own('ink')}
      </>
    ),
    ink: () => (
      <>
        {control.own('ink')}
        {control.font()}
        {control.size('one')}
      </>
    ),
    door: () => (
      <>
        {control.door('one')}
        {control.doorColor()}
        {control.doorLogo('one')}
      </>
    ),
  };
  const touch = (next: Touched | null) => {
    setPart(next);
    if (next === 'door') setViewer('entrance');
    else if (next !== null && !['brand', 'box'].includes(next) && viewer === 'entrance')
      setViewer('student');
  };

  return (
    <form
      onSubmit={form.onSubmit}
      noValidate
      className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]"
    >
      <header className="grid gap-1 lg:col-span-2">{header}</header>

      <div className="order-2 grid min-w-0 gap-4">
        {part !== null && (
          <section
            ref={panel}
            aria-label={t.changing(t.partNames[part])}
            className="border-brand-ink bg-surface grid gap-4 rounded-2xl border-2 p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-bold">{t.partNames[part]}</h2>
              <Button look="plain" className="min-h-11 px-4" onClick={() => setPart(null)}>
                {t.partDone}
              </Button>
            </div>
            {panels[part]()}
          </section>
        )}
        <Part title={t.ready} open>
          <p className="text-muted">{t.readyDetail}</p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2.5">
            {Object.entries(presets).map(([title, preset]) => (
              <li key={title} className="grid">
                <StyleCard
                  title={title}
                  preset={preset}
                  onPick={() => set(preset, t.picked(title))}
                />
              </li>
            ))}
          </ul>
          {ready?.(draft, set)}
        </Part>

        <Part title={t.edition}>
          {level === 'KINDER' ? (
            <p className="text-muted">{t.children}</p>
          ) : (
            <EditionPicker
              own={editionOf(level)}
              value={look.edition ?? editionOf(level)}
              classic={classic}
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
          {beside}
        </Part>

        <Part title={t.bring}>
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
            reason={pasted.trim() === '' && t.needsPaste}
            needs={t.paste}
            onClick={paste}
          >
            {t.apply}
          </Button>
          {bring?.(draft, set)}
        </Part>

        <Part title={t.colors}>
          <div className="grid gap-4 sm:grid-cols-2">
            {control.brand()}
            {control.frame()}
            {control.accent()}
            {OWN_COLORS.map((one) => (
              <div key={one}>{control.own(one)}</div>
            ))}
          </div>
          <p className="text-muted">{t.night}</p>
        </Part>

        <Part title={t.letters}>
          <div className="grid gap-4 sm:grid-cols-2">
            {control.titles()}
            {control.font()}
          </div>
          {control.size('all')}
        </Part>

        <Part title={t.shape}>
          {control.menu('all')}
          {control.boxes('all')}
          {control.corners('all')}
          {control.buttons()}
          {control.space('all')}
          {control.areas('all')}
        </Part>

        <Part title={t.entrance} onOpen={() => setViewer('entrance')}>
          {control.door('all')}
          {control.doorColor()}
          {control.doorLogo('all')}
        </Part>
      </div>

      <section className="order-1 grid min-w-0 gap-4 lg:sticky lg:top-20">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-2xl font-bold">{t.preview}</h2>
            <p className="text-muted">{t.touch}</p>
          </div>
          <HistoryButtons undo={history.undo} redo={history.redo} />
        </div>
        <div role="group" aria-label={t.change} className="flex flex-wrap gap-2">
          {PARTS.map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={part === one}
              onClick={() => touch(part === one ? null : one)}
              className="border-line aria-pressed:border-brand-ink hover:bg-soft min-h-11 rounded-xl border-2 px-3 font-semibold"
            >
              {t.partNames[one]}
            </button>
          ))}
        </div>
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
            <div
              className="touch"
              style={{ colorScheme: scheme }}
              // Con el teclado, lo mismo se elige en los botones de arriba
              onClick={(e) => {
                const found = (e.target as Element).closest('[data-part]');
                const one = PARTS.find((x) => x === found?.getAttribute('data-part'));
                if (one) touch(one);
              }}
            >
              <SitePreview
                large
                touch
                part={part}
                classic={classic}
                viewer={viewer}
                name={name}
                logo={logo}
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

      <div className="border-line bg-page sticky bottom-0 z-10 order-3 flex flex-wrap items-center gap-3 border-t py-4 lg:col-span-2">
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
          {said ?? (changed ? t.pending : t.unchanged)}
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

/** Para quién es cada aspecto, dibujado con su propia letra, su botón y su caja. */
function EditionPicker({
  own,
  value,
  classic,
  onChange,
}: {
  /** El que trae su tipo. */
  own: Edition;
  value: Edition;
  classic: boolean;
  onChange: (value: Edition) => void;
}) {
  return (
    <fieldset className="grid gap-3">
      <legend className="sr-only">{t.edition}</legend>
      <p className="text-muted">{t.editionHint}</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] gap-3">
        {EDITIONS.map((one) => (
          <label
            key={one}
            className="border-line bg-surface has-checked:border-brand-ink grid cursor-pointer content-start gap-2 rounded-2xl border-2 p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
          >
            <span className="flex items-start gap-3">
              <input
                type="radio"
                name="edition"
                value={one}
                checked={value === one}
                onChange={() => onChange(one)}
                className="accent-brand mt-0.5 size-5 shrink-0"
              />
              <span className="grid">
                <b>{t.editions[one][0]}</b>
                <span className="text-muted">{t.editions[one][1]}</span>
                {one === own && <span className="text-brand-ink font-semibold">{t.own}</span>}
              </span>
            </span>
            <span
              aria-hidden="true"
              data-level={like[one]}
              data-classic={classic ? '' : undefined}
              className="border-line bg-page mt-auto flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-base leading-tight"
            >
              <span className="font-display text-lg font-bold">{t.sampleText}</span>
              <span className="bg-brand text-on-brand rounded-button px-3 py-1.5 font-semibold">
                {t.sampleButton}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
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

/** Una parte de la pantalla, que se abre para verla. */
function Part({
  title,
  open = false,
  onOpen,
  children,
}: {
  title: string;
  open?: boolean;
  onOpen?: () => void;
  children: ReactNode;
}) {
  return (
    <details
      open={open}
      onToggle={(e) => {
        if (e.currentTarget.open) onOpen?.();
      }}
      className="border-line bg-surface group rounded-2xl border"
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 [&::-webkit-details-marker]:hidden">
        <h2 className="text-xl font-bold">{title}</h2>
        <ChevronDown
          aria-hidden="true"
          className="text-muted size-5 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="grid gap-5 px-5 pb-5">{children}</div>
    </details>
  );
}

/** Un estilo entero en pequeño: su menú, su fondo, una caja y un botón. */
export function StyleCard({
  title,
  preset: { brand_color, style, look },
  onPick,
}: {
  title: string;
  preset: FullStyle;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="border-line hover:border-brand-ink grid content-start gap-1.5 rounded-xl border p-1.5 text-left"
    >
      <span
        aria-hidden="true"
        {...marksOf(look)}
        style={lookVariables(brand_color, style, look)}
        className="bg-page grid h-[5rem] grid-cols-[1fr_3fr] overflow-hidden rounded-lg [color-scheme:light]"
      >
        <span className="bg-frame grid content-start p-1.5">
          <span className="bg-accent block h-1.5 rounded-full" />
        </span>
        <span className="grid content-start gap-1.5">
          <span
            className="border-line block h-3 border-b"
            style={{ background: look.bar ? barOf(look.bar).fill : 'var(--color-surface)' }}
          />
          <span className="border-line bg-surface mx-1.5 grid gap-1 rounded-2xl border p-1.5">
            <span className="font-display text-ink text-sm leading-none font-bold">Aa</span>
            <span className="bg-brand rounded-button block h-2.5 w-8" />
          </span>
        </span>
      </span>
      <span className="px-1 font-semibold break-words">{title}</span>
    </button>
  );
}

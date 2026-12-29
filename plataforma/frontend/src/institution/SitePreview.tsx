import type { CSSProperties, ReactNode } from 'react';

import { doorVariables, lookVariables, marksOf } from '../theme/brand';
import { drawnAs, type Look, PLAIN_LOOK, sizeOf } from '../theme/look';
import type { Level, SiteStyle } from '../theme/palette';
import { texts } from './texts';

const t = texts.sitePreview;
export type Viewer = 'student' | 'teacher' | 'entrance';
/** Lo que se puede tocar en la muestra para cambiarlo. */
export const PARTS = [
  'frame',
  'bar',
  'page',
  'box',
  'brand',
  'accent',
  'titles',
  'ink',
  'door',
] as const;
export type Part = (typeof PARTS)[number];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((word) => word.length > 2)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('') || name.charAt(0).toUpperCase();

/** El aula en pequeño, con lo que se va eligiendo. Solo se mira. */
export function SitePreview({
  name,
  logo = null,
  color,
  level,
  style,
  look = PLAIN_LOOK,
  classic = false,
  viewer = 'student',
  large = false,
  part = null,
  touch = false,
  menu,
  blocks,
}: {
  name: string;
  logo?: string | null;
  color: string;
  level: Level;
  style: SiteStyle;
  look?: Look | undefined;
  /** De antes: con la letra y los bordes con que venía su tipo. */
  classic?: boolean | undefined;
  viewer?: Viewer;
  large?: boolean;
  /** Para editarlo tocando: más grande, y cada parte dice cuál es. La elegida va marcada. */
  touch?: boolean;
  part?: Part | null;
  /** Las opciones de su menú, si no son las de ejemplo. */
  menu?: string[] | undefined;
  /** Las partes de su inicio, en orden. */
  blocks?: { key: string; title: string }[] | undefined;
}) {
  const entrance = viewer === 'entrance';
  return (
    <div
      aria-hidden="true"
      data-part={touch ? (entrance ? undefined : 'page') : undefined}
      data-chosen={touch ? (part ?? undefined) : undefined}
      data-level={drawnAs(level, look)}
      data-style={style}
      data-classic={classic ? '' : undefined}
      {...marksOf(look)}
      style={
        {
          ...lookVariables(color, style, look),
          ...(entrance && doorVariables(look)),
          fontSize: `calc(${touch ? 'clamp(0.7rem, 1.1vw, 1.05rem)' : large ? '0.8rem' : '0.625rem'} * ${String(parseFloat(sizeOf(look) || '100') / 100)})`,
        } as CSSProperties
      }
      className={`bg-page text-ink border-line grid overflow-hidden rounded-xl border text-left font-sans leading-snug font-normal ${entrance ? 'min-h-72' : large ? 'min-h-96 grid-cols-[2.6fr_5fr]' : 'min-h-40 grid-cols-[2fr_4fr]'}`}
    >
      {entrance ? (
        <Entrance name={name} logo={logo} look={look} />
      ) : (
        <>
          <div
            data-part="frame"
            className={`bg-frame text-frame-ink grid content-start gap-[0.8em] p-[0.7em] ${style === 'CLEAN' ? 'border-line border-r' : ''}`}
          >
            <span className="flex items-center gap-[0.5em]">
              {logo ? (
                <img
                  src={logo}
                  alt=""
                  className="bg-label size-[2em] shrink-0 rounded-[0.4em] object-contain"
                />
              ) : (
                <span className="bg-accent text-on-accent grid size-[2em] shrink-0 place-items-center rounded-[0.4em] text-[0.9em] font-bold">
                  {initials(name)}
                </span>
              )}
              <span className="line-clamp-2 min-w-0 leading-tight font-bold break-words">
                {name}
              </span>
            </span>
            <span className="grid gap-[0.2em]">
              {(menu ?? t.menus[viewer]).map((item, i) => (
                <span
                  key={item}
                  className={`truncate rounded-lg px-[0.7em] py-[0.4em] ${i === 0 ? 'nav-on font-semibold' : 'text-frame-muted'}`}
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
          <div className="grid content-start">
            {large && (
              <span
                data-part="bar"
                className="bar border-line bg-surface flex items-center justify-between gap-[0.6em] border-b px-[1.2em] py-[0.6em]"
              >
                <span className="text-muted truncate">{t.path[viewer]}</span>
                <span
                  data-part="accent"
                  className="bg-accent text-on-accent rounded-button px-[0.8em] py-[0.2em] font-semibold"
                >
                  {t.person[viewer]}
                </span>
              </span>
            )}
            <div className="grid content-start gap-[0.9em] p-[1.2em]">
              <span
                data-part="titles"
                className="font-display justify-self-start text-[1.7em] leading-none font-bold"
              >
                {t.hello[viewer]}
              </span>
              {blocks ? (
                blocks.map(({ key, title }) =>
                  key === 'next' ? (
                    <Student key={key} large={false} />
                  ) : (
                    <Box key={key} title={title}>
                      <span className="bg-line block h-[0.6em] w-4/5 rounded-full" />
                      <span className="bg-line block h-[0.6em] w-3/5 rounded-full" />
                    </Box>
                  ),
                )
              ) : viewer === 'student' ? (
                <Student large={large} />
              ) : (
                <Teacher large={large} />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const Box = ({ title, children }: { title: string; children: ReactNode }) => (
  <span
    data-part="box"
    className="bg-box border-box-line grid content-start gap-[0.6em] rounded-2xl border p-[0.9em]"
  >
    <b className="font-display">{title}</b>
    {children}
  </span>
);

const Course = ({ title, done }: { title: string; done: string }) => (
  <span className="grid gap-[0.3em]">
    <span className="flex justify-between gap-[0.5em]">
      <span data-part="ink" className="truncate">
        {title}
      </span>
      <span className="text-muted">{done}</span>
    </span>
    <span className="bg-line block h-[0.4em] overflow-hidden rounded-full">
      <span className="bg-brand block h-full" style={{ width: done }} />
    </span>
  </span>
);

/** El ingreso: su lado de color, donde lo haya puesto, y el formulario. */
function Entrance({ name, logo, look }: { name: string; logo: string | null; look: Look }) {
  const door = look.door ?? 'LEFT';
  const size = { SMALL: '2em', NORMAL: '3.2em', LARGE: '5.5em' }[look.door_logo ?? 'NORMAL'];
  const tag = (
    <span className="bg-label text-label-ink grid gap-[0.4em] justify-self-start rounded-sm px-[0.8em] py-[0.5em] font-bold">
      {logo && <img src={logo} alt="" className="object-contain" style={{ maxHeight: size }} />}
      <span className="break-words">{name}</span>
    </span>
  );
  const form = (
    <span data-part="box" className="bg-surface grid content-center gap-[0.7em] p-[1.4em]">
      <span className="font-display text-[1.4em] font-bold">{t.enter}</span>
      <span className="border-muted block h-[2.2em] rounded-xl border" />
      <span className="border-muted block h-[2.2em] rounded-xl border" />
      <span
        data-part="brand"
        className="bg-brand text-on-brand rounded-button py-[0.5em] text-center font-semibold"
      >
        {t.go}
      </span>
    </span>
  );
  if (door === 'NONE')
    return (
      <div
        data-part="door"
        className={`grid content-center justify-items-center gap-[1em] p-[1.4em] ${look.door_color ? 'bg-side' : 'bg-page'}`}
      >
        {tag}
        <span className="border-line grid w-3/4 overflow-hidden rounded-2xl border">{form}</span>
      </div>
    );
  return (
    <div
      className={`grid ${door === 'TOP' ? 'grid-rows-[2fr_3fr]' : door === 'RIGHT' ? 'grid-cols-[4fr_5fr]' : 'grid-cols-[5fr_4fr]'}`}
    >
      <span
        data-part="door"
        className={`bg-side text-side-ink grid content-between gap-[1em] p-[1.4em] ${look.door_color ? '' : 'clean:bg-brand-tint'} ${door === 'RIGHT' ? 'order-2' : ''}`}
      >
        {tag}
        <span className="font-display text-[1.7em] leading-tight font-bold">{t.waiting}</span>
      </span>
      {form}
    </div>
  );
}

const button =
  'bg-brand text-on-brand rounded-button justify-self-start px-[1em] py-[0.4em] font-semibold';

function Student({ large }: { large: boolean }) {
  return (
    <>
      <span data-part="frame" className="bg-hero text-hero-ink grid gap-[0.3em] rounded-xl p-[1em]">
        <span>{t.course}</span>
        <b className="text-[1.3em] leading-tight">{t.lesson}</b>
        <span
          data-part="accent"
          className="bg-accent text-on-accent rounded-button mt-[0.4em] justify-self-start px-[1em] py-[0.4em] font-bold"
        >
          {t.button}
        </span>
      </span>
      {large && (
        <Box title={t.courses}>
          <Course title={t.course} done="60%" />
          <Course title={t.second} done="35%" />
          <span data-part="brand" className={button}>
            {t.practice}
          </span>
        </Box>
      )}
    </>
  );
}

function Teacher({ large }: { large: boolean }) {
  return (
    <>
      <span className="border-line bg-line grid grid-cols-3 gap-px overflow-hidden rounded-xl border">
        {t.figures.map(([label, value]) => (
          <span key={label} className="bg-page grid px-[0.7em] py-[0.6em]">
            <span className="text-muted truncate">{label}</span>
            <b className="text-[1.5em] leading-tight">{value}</b>
          </span>
        ))}
      </span>
      {large && (
        <Box title={t.courses}>
          <Course title={t.course} done="60%" />
          <Course title={t.second} done="35%" />
          <span data-part="brand" className={button}>
            {t.grade}
          </span>
        </Box>
      )}
    </>
  );
}

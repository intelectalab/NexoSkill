import type { CSSProperties, ReactNode } from 'react';

import { lookVariables } from '../theme/brand';
import { drawnAs, type Look, PLAIN_LOOK } from '../theme/look';
import type { Level, SiteStyle } from '../theme/palette';
import { texts } from './texts';

const t = texts.sitePreview;
export type Viewer = 'student' | 'teacher';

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
  viewer = 'student',
  large = false,
  menu,
  blocks,
}: {
  name: string;
  logo?: string | null;
  color: string;
  level: Level;
  style: SiteStyle;
  look?: Look | undefined;
  viewer?: Viewer;
  large?: boolean;
  /** Las opciones de su menú, si no son las de ejemplo. */
  menu?: string[] | undefined;
  /** Las partes de su inicio, en orden. */
  blocks?: { key: string; title: string }[] | undefined;
}) {
  return (
    <div
      aria-hidden="true"
      data-level={drawnAs(level, look)}
      data-style={style}
      style={
        {
          ...lookVariables(color, style, look),
          fontSize: large ? '0.8rem' : '0.625rem',
        } as CSSProperties
      }
      className={`bg-page text-ink border-line grid overflow-hidden rounded-xl border text-left font-sans leading-snug font-normal ${large ? 'min-h-96 grid-cols-[2.6fr_5fr]' : 'min-h-40 grid-cols-[2fr_4fr]'}`}
    >
      <div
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
          <span className="line-clamp-2 min-w-0 leading-tight font-bold break-words">{name}</span>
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
      <div className="grid content-start gap-[0.9em] p-[1.2em]">
        <span className="text-[1.7em] leading-none font-bold">{t.hello[viewer]}</span>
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
  );
}

const Box = ({ title, children }: { title: string; children: ReactNode }) => (
  <span className="bg-box border-box-line grid content-start gap-[0.6em] rounded-xl border p-[0.9em]">
    <b>{title}</b>
    {children}
  </span>
);

const Course = ({ title, done }: { title: string; done: string }) => (
  <span className="grid gap-[0.3em]">
    <span className="flex justify-between gap-[0.5em]">
      <span className="truncate">{title}</span>
      <span className="text-muted">{done}</span>
    </span>
    <span className="bg-line block h-[0.4em] overflow-hidden rounded-full">
      <span className="bg-brand block h-full" style={{ width: done }} />
    </span>
  </span>
);

const button =
  'bg-brand text-on-brand rounded-button justify-self-start px-[1em] py-[0.4em] font-semibold';

function Student({ large }: { large: boolean }) {
  return (
    <>
      <span className="bg-hero text-hero-ink grid gap-[0.3em] rounded-xl p-[1em]">
        <span>{t.course}</span>
        <b className="text-[1.3em] leading-tight">{t.lesson}</b>
        <span className="bg-accent text-on-accent rounded-button mt-[0.4em] justify-self-start px-[1em] py-[0.4em] font-bold">
          {t.button}
        </span>
      </span>
      {large && (
        <Box title={t.courses}>
          <Course title={t.course} done="60%" />
          <Course title={t.second} done="35%" />
          <span className={button}>{t.practice}</span>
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
          <span className={button}>{t.grade}</span>
        </Box>
      )}
    </>
  );
}

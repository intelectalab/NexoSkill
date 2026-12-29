import type { CSSProperties } from 'react';

import { day } from '../dates';
import { adjust } from '../theme/contrast';
import { palette } from '../theme/palette';
import type { Scene } from '../questions/board/draft';
import { Fields, Look, placed, Stage } from '../questions/board/Stage';
import { valuesOf } from './layout';
import { texts } from './texts';

const t = texts.page;

export interface PaperText {
  /** Null: se dio antes de que hubiera plantillas. */
  heading: string | null;
  body: string | null;
  color: string | null;
  institution: string;
  student: string;
  title: string;
  grade: string | null;
  hours: number | null;
  issued_at: string;
  expires_at: string | null;
  signer: { name: string; role: string | null } | null;
  code: string;
  /** Null en una muestra. */
  qr: string | null;
  void?: boolean;
  layout?: Scene | null;
}

/**
 * El certificado: siempre en colores claros, porque es un papel. Las letras crecen con el ancho de la hoja y, en un
 * teléfono, dejan de achicarse y la hoja se alarga.
 */
export function Paper({
  paper: c,
  logo,
  sample = false,
}: {
  paper: PaperText;
  logo: string | null;
  /** Dentro de una pantalla que ya tiene su título. */
  sample?: boolean;
}) {
  if (c.layout) return <Free paper={c} scene={c.layout} logo={logo} sample={sample} />;
  const color = c.color ?? 'var(--color-brand)';
  const style = {
    '--paper-color': color,
    // El color que eligieron, un poco más oscuro si en la hoja no se leería
    '--paper-strong':
      c.color === null
        ? 'var(--color-brand-ink)'
        : adjust(c.color, [palette.paper.background], 4.5, '#000000'),
  } as CSSProperties;
  const Student = sample ? 'p' : 'h1';
  return (
    <div className="@container">
      <article
        style={style}
        className="certificate bg-paper text-paper-ink relative grid min-h-[70.6cqw] content-center justify-items-center gap-[1.6cqw] overflow-hidden rounded-sm border-[3px] border-(--paper-color) px-[7cqw] py-[5cqw] text-center font-serif scheme-light"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-1 border border-(--paper-color)"
        />
        <span
          aria-hidden="true"
          className="absolute top-0 left-0 size-[18cqw] bg-(--paper-color) [clip-path:polygon(0_0,100%_0,0_100%)]"
        />
        <span
          aria-hidden="true"
          className="absolute right-0 bottom-0 size-[9cqw] bg-(--paper-color) opacity-35 [clip-path:polygon(100%_0,100%_100%,0_100%)]"
        />
        {c.void && (
          <p
            aria-hidden="true"
            className="text-bad pointer-events-none absolute inset-0 grid -rotate-12 place-items-center font-sans text-[15cqw] font-bold tracking-widest opacity-20 select-none"
          >
            {t.void}
          </p>
        )}
        {logo && (
          <img src={logo} alt="" className="max-h-[9cqw] min-h-8 max-w-[30cqw] object-contain" />
        )}
        <p className="text-[max(1.625rem,5.6cqw)] leading-tight break-words">
          {c.heading ?? t.title}
        </p>
        <p className="text-paper-soft text-[max(0.9375rem,2.1cqw)] leading-snug break-words">
          {t.grants(c.institution)}
        </p>
        <div className="grid w-full max-w-[60cqw] min-w-0 gap-[1cqw] border-paper-soft/40 border-b pb-[1cqw] text-(--paper-strong)">
          <Student className="font-serif text-[max(1.5rem,4.8cqw)] leading-tight font-normal break-words italic">
            {c.student}
          </Student>
        </div>
        <p className="text-paper-soft text-[max(0.9375rem,2.1cqw)] leading-snug break-words">
          {c.body ?? t.finished}
        </p>
        <p className="text-[max(1.25rem,3.3cqw)] leading-tight font-bold break-words">{c.title}</p>
        <p className="text-paper-soft text-[max(0.9375rem,1.9cqw)] leading-snug">
          {[
            c.hours !== null && t.hours(c.hours),
            day(c.issued_at),
            c.grade !== null && t.grade(c.grade),
          ]
            .filter(Boolean)
            .join(' · ')}
          {c.expires_at && <span className="block">{t.until(c.expires_at)}</span>}
        </p>
        <footer className="mt-[1.5cqw] flex w-full flex-wrap items-end justify-center gap-x-[3cqw] gap-y-5 @md:grid @md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <span className="hidden @md:block" />
          {c.signer ? (
            <div className="min-w-[28cqw] border-t border-current pt-1 text-[max(0.9375rem,1.9cqw)] leading-snug break-words">
              <p>{c.signer.name}</p>
              {c.signer.role && <p className="text-paper-soft">{c.signer.role}</p>}
            </div>
          ) : (
            <span />
          )}
          <div className="relative grid justify-items-center gap-1 justify-self-end text-[max(0.8125rem,1.4cqw)]">
            {c.qr ? (
              <img src={c.qr} alt={t.qr} className="size-[max(5rem,11cqw)]" />
            ) : (
              <span className="grid size-[max(4rem,10cqw)] place-items-center border-2 border-current">
                QR
              </span>
            )}
            <p className="whitespace-nowrap tabular-nums">
              <span className="sr-only">{t.code} </span>
              {c.code}
            </p>
          </div>
        </footer>
      </article>
    </div>
  );
}

/** La hoja que armó la institución. En un teléfono no se achica hasta no leerse: se desliza de lado. */
function Free({
  paper: c,
  scene,
  logo,
  sample,
}: {
  paper: PaperText;
  scene: Scene;
  logo: string | null;
  sample: boolean;
}) {
  return (
    <div className={sample ? '' : 'overflow-x-auto print:overflow-visible'}>
      <article
        className={`certificate-free relative ${sample ? '' : 'min-w-[42rem] print:min-w-0'}`}
      >
        {!sample && <h1 className="sr-only">{c.student}</h1>}
        <Fields value={valuesOf(c, logo)}>
          <Stage paper background={scene.background} image={scene.image} things={scene.elements}>
            {scene.elements.map((e, i) => (
              <div key={i} style={placed(e)} className="pointer-events-none absolute">
                <Look thing={e} />
              </div>
            ))}
            {c.void && (
              <p
                aria-hidden="true"
                className="text-bad pointer-events-none absolute inset-0 grid -rotate-12 place-items-center font-sans text-[15cqw] font-bold tracking-widest opacity-20 select-none"
              >
                {t.void}
              </p>
            )}
          </Stage>
        </Fields>
      </article>
    </div>
  );
}

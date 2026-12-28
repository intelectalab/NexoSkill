import { ArrowRight, Check } from 'lucide-react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';

import { currentPath, hrefOf, navigate } from '../router';
import type { Box, Landing } from './api';
import large from './images/profesionales-1200.webp';
import small from './images/profesionales-480.webp';
import middle from './images/profesionales-800.webp';
import { texts } from './texts';

/** El ancho de todo el sitio. */
export const WIDE = 'mx-auto w-full max-w-[73.75rem] px-[max(1.125rem,4cqw)]';

const looks = {
  main: 'bg-site-amber text-site-deep hover:brightness-105',
  brand: 'bg-brand text-on-brand hover:brightness-110',
  /** Sobre el ciruela. */
  line: 'border border-white/45 text-white hover:bg-white/10',
};

/** Un enlace del sitio. */
export function Go({
  to,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  return (
    <a
      href={hrefOf(to)}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        onClick?.(event);
        if (to === currentPath()) window.scrollTo(0, 0);
        else navigate(to);
      }}
      {...props}
    />
  );
}

export function GoButton({
  look = 'main',
  className = '',
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; look?: keyof typeof looks }) {
  return (
    <Go
      className={`rounded-button inline-flex min-h-12 items-center justify-center px-5.5 py-2.5 font-semibold no-underline ${looks[look]} ${className}`}
      {...props}
    />
  );
}

/** «Ver todos», con su flecha. */
export function More({
  children,
  className = 'text-brand-ink',
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  return (
    <Go
      className={`group inline-flex min-h-11 items-center gap-2 font-semibold no-underline ${className}`}
      {...props}
    >
      {children}
      <ArrowRight
        aria-hidden="true"
        className="size-4 shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
      />
    </Go>
  );
}

export function Label({
  children,
  className = 'text-brand-ink',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <p className={`mb-2.5 text-sm font-semibold ${className}`}>{children}</p>;
}

export const H2 = 'text-[clamp(1.8rem,3.5cqw,2.75rem)] leading-[1.1] font-bold tracking-[-0.035em]';

export function Ticks({
  list,
  mark = 'text-brand',
  className = 'gap-2.5',
}: {
  list: string[];
  mark?: string;
  className?: string;
}) {
  return (
    <ul className={`grid ${className}`}>
      {list.map((item) => (
        <li key={item} className="flex gap-2.5 leading-snug">
          <Check
            aria-hidden="true"
            strokeWidth={2.5}
            className={`mt-0.5 size-4.5 shrink-0 ${mark}`}
          />
          <span className="min-w-0 break-words">{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** La marca de NexoSkill. */
export function Logo({ className = 'text-2xl' }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 font-bold tracking-[-0.03em] ${className}`}>
      <svg viewBox="0 0 30 28" aria-hidden="true" className="h-[1.17em] w-[1.25em] shrink-0">
        <path d="M0 0H7V28H0z" className="fill-site-amber" />
        <path d="M7 0L23 17.6V28L7 10.4z" className="fill-site-coral" />
        <path d="M23 0H30V28H23z" className="fill-site-mint" />
      </svg>
      {texts.brand}
    </span>
  );
}

/** Con qué imagen se entregó cada caja. Sin inicial, se dibuja el panel de muestra. */
const initial: Partial<Record<Box, true>> = { company: true, center: true, about: true };
export const hasPhoto = (landing: Landing, box: Box) =>
  landing.images[box] !== undefined || initial[box] === true;

/** La foto de una caja: la que puso el equipo o la inicial. */
export function Photo({
  landing,
  box,
  className = '',
}: {
  landing: Landing;
  box: Box;
  className?: string;
}) {
  const own = landing.images[box];
  if (own) {
    const photo = (
      <img
        src={own.url}
        alt={own.alt}
        loading="lazy"
        style={{ objectPosition: `${String(own.x)}% ${String(own.y)}%` }}
        className={`object-cover ${className}`}
      />
    );
    // Esos permisos piden decir de quién es
    if (own.license !== 'CCBY' && own.license !== 'CCBYSA') return photo;
    return (
      <figure className="grid gap-1.5">
        {photo}
        <figcaption className="text-muted text-sm">
          <a href={own.source_url} target="_blank" rel="noreferrer" className="underline">
            {texts.photoBy(own.author)}
          </a>
          , {own.license === 'CCBY' ? 'CC BY' : 'CC BY-SA'}
        </figcaption>
      </figure>
    );
  }
  return (
    <img
      src={middle}
      srcSet={`${small} 480w, ${middle} 800w, ${large} 1200w`}
      sizes="(max-width: 820px) 92vw, 560px"
      width={1200}
      height={800}
      alt={texts.solutions.photo}
      loading="lazy"
      className={`object-cover ${className}`}
    />
  );
}

import { type ReactNode, useContext, useState } from 'react';

import { ChildContext } from '../theme/child';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { type Image, lookOf } from './images';
import { texts } from './texts';

const t = texts.images;

/** A quién se debe la imagen, con enlace a la fuente si es una página. */
export function Credit({ image, plain = false }: { image: Image; plain?: boolean }) {
  // Un niño no sale de su pantalla
  const noLink = useContext(ChildContext) || plain;
  if (!image.author || !image.license) return null;
  const { license, source = '', license_url: terms = '' } = image;
  return (
    <span className="text-muted text-[15px] break-words">
      {terms !== '' && !noLink ? (
        <>
          {t.credit(image.author, '')}
          {' · '}
          <a href={terms} target="_blank" rel="noopener noreferrer" className="underline">
            {t.licenses[license]}
          </a>
        </>
      ) : (
        t.credit(image.author, t.licenses[license])
      )}
      {license !== 'OWN' && source !== '' && (
        <>
          {' · '}
          {!source.startsWith('https://') ? (
            source
          ) : noLink ? (
            new URL(source).hostname
          ) : (
            <a href={source} target="_blank" rel="noopener noreferrer" className="underline">
              {t.source}
            </a>
          )}
        </>
      )}
    </span>
  );
}

/** Una imagen con su descripción y su autor. Guarda su sitio antes de cargar, y encima se puede dibujar. */
export function Picture({
  image,
  credit = true,
  tall = '65dvh',
  children,
}: {
  image: Image;
  credit?: boolean;
  /** Lo más alta que puede ser. */
  tall?: string;
  children?: ReactNode;
}) {
  const { url, alt } = lookOf(image);
  const [failed, setFailed] = useState<string | null>(null);
  const broken = url === null || failed === url;
  return (
    <figure className="grid gap-1">
      <div
        className="bg-soft relative w-full overflow-hidden rounded-xl"
        // Entera a la vista, también una vertical en una pantalla baja
        style={{ aspectRatio: image.ratio, maxWidth: `calc(${tall} * ${String(image.ratio)})` }}
      >
        {broken ? (
          <p className="grid size-full place-items-center p-4 text-center">
            {alt && `${alt}. `}
            {t.broken}
          </p>
        ) : (
          <img
            src={url}
            alt={alt}
            draggable={false}
            onError={() => setFailed(url)}
            className="size-full object-cover select-none"
          />
        )}
        {children}
      </div>
      {credit && (
        <figcaption className="empty:hidden">
          <Credit image={image} />
        </figcaption>
      )}
    </figure>
  );
}

/** La figura de una pregunta: cabe junto a sus opciones y, al tocarla, se amplía. */
export function Figure({ image }: { image: Image }) {
  const child = useContext(ChildContext);
  const [open, setOpen] = useState(false);
  const { url, alt } = lookOf(image);
  if (child || url === null) return <Picture image={image} />;
  return (
    <div className="text-base font-normal">
      <Picture image={image} tall="min(65dvh, 22rem)">
        <button
          type="button"
          aria-label={t.enlarge(alt)}
          onClick={() => setOpen(true)}
          className="focus-visible:outline-brand-ink absolute inset-0 cursor-zoom-in rounded-xl focus-visible:outline-3 focus-visible:-outline-offset-3"
        />
      </Picture>
      {open && (
        <Dialog title={t.figure} size="full" onClose={() => setOpen(false)}>
          <div className="grid gap-5">
            <Picture image={image} />
            <Button look="plain" className="justify-self-start" onClick={() => setOpen(false)}>
              {texts.close}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** La primera figura de una pregunta, en una lista. Su texto ya está al lado. */
export const Thumb = ({ url }: { url: string }) => (
  <img
    src={url}
    alt=""
    loading="lazy"
    className="border-line bg-soft size-12 shrink-0 rounded-lg border object-cover"
  />
);

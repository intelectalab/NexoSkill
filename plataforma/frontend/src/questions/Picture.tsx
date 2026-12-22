import { type ReactNode, useContext, useState } from 'react';

import { ChildContext } from '../theme/child';
import { type Image, lookOf } from './images';
import { texts } from './texts';

const t = texts.images;

/** A quién se debe la imagen, con enlace a la fuente si es una página. */
export function Credit({ image, plain = false }: { image: Image; plain?: boolean }) {
  // Un niño no sale de su pantalla
  const noLink = useContext(ChildContext) || plain;
  if (!image.author || !image.license) return null;
  const { license, source = '' } = image;
  return (
    <span className="text-muted text-[15px] break-words">
      {t.credit(image.author, t.licenses[license])}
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
  children,
}: {
  image: Image;
  credit?: boolean;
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
        style={{ aspectRatio: image.ratio, maxWidth: `calc(65dvh * ${String(image.ratio)})` }}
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

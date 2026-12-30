import { ExternalLink } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import type { LinkShow } from './api';
import { texts } from './texts';

const t = texts.learn;

/** Un enlace, como lo decidió el docente. Si el sitio no se deja mostrar aquí, siempre queda cómo abrirlo aparte. */
export function LinkOpener({
  url,
  title,
  show,
  refused,
}: {
  url: string;
  title: string;
  show: LinkShow;
  /** El sitio prohíbe que se le muestre dentro de otra página. */
  refused: boolean;
}) {
  const [open, setOpen] = useState(false);
  const inside = (show === 'PAGE' || show === 'WINDOW') && !refused && url.startsWith('https://');
  const apart = (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brand-ink inline-flex min-h-11 items-center gap-2 font-semibold"
    >
      {t.notSeen} <ExternalLink aria-hidden="true" className="size-5" />
    </a>
  );
  const frame = (tall: string) => (
    <iframe
      src={url}
      title={title}
      // Sin permiso para llevarse esta página a otra dirección
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
      allow="fullscreen"
      referrerPolicy="no-referrer"
      className={`border-line bg-soft w-full rounded-xl border ${tall}`}
    />
  );
  if (inside && show === 'PAGE')
    return (
      <div className="grid w-full justify-items-start gap-1">
        {frame('h-[70dvh]')}
        {apart}
      </div>
    );
  if (inside)
    return (
      <>
        <Button onClick={() => setOpen(true)}>{t.openWindow}</Button>
        {open && (
          <Dialog title={title} size="wide" onClose={() => setOpen(false)}>
            <div className="grid justify-items-start gap-1">
              {frame('h-[70dvh]')}
              {apart}
            </div>
          </Dialog>
        )}
      </>
    );
  const here = show === 'SAME';
  return (
    <>
      <a
        href={url}
        {...(!here && { target: '_blank' })}
        rel="noopener noreferrer"
        className="bg-brand text-on-brand flex min-h-12 items-center gap-2 rounded-full px-6 font-semibold no-underline"
      >
        {here ? t.openHere : t.openLink} <ExternalLink aria-hidden="true" className="size-5" />
      </a>
      <p className="text-muted text-[0.9375rem]">{here ? t.linkHere : t.linkNote}</p>
    </>
  );
}

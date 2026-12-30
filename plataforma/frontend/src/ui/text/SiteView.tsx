import { ExternalLink } from 'lucide-react';
import { useContext } from 'react';

import { ChildContext } from '../../theme/child';
import { readSite, siteNames, SitesContext } from './sites';
import { texts } from './texts';

const t = texts.sites;

/** Algo de otro sitio dentro del texto. Uno que no está permitido nunca se abre aquí: queda su enlace. */
export function SiteView({ url }: { url: string }) {
  const allowed = useContext(SitesContext);
  const child = useContext(ChildContext);
  const found = readSite(url);
  const shown = found !== null && allowed.includes(found.site);
  const name = found ? siteNames[found.site] : null;
  return (
    <figure className="grid gap-1">
      {shown && (
        <iframe
          src={found.url}
          title={t.from(siteNames[found.site])}
          loading="lazy"
          // Sin permiso para llevarse esta página a otra dirección
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
          allow="fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          className="border-line bg-soft aspect-video min-h-80 w-full rounded-xl border"
        />
      )}
      {!child && /^https:\/\//.test(url) && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="text-brand-ink inline-flex min-h-11 items-center gap-2 justify-self-start font-semibold"
        >
          {shown ? t.notSeen : name ? t.openIn(name) : t.open}
          <ExternalLink aria-hidden="true" className="size-5" />
        </a>
      )}
    </figure>
  );
}

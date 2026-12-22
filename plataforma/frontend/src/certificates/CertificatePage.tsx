import { ArrowLeft, BadgeCheck, CircleX, Clock, Printer } from 'lucide-react';
import { useEffect } from 'react';

import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import { certificates, type PublicCertificate } from './api';
import { texts } from './texts';

const t = texts.page;

const verdicts = {
  VALID: { icon: BadgeCheck, look: 'bg-ok-soft text-ok' },
  EXPIRED: { icon: Clock, look: 'bg-warn-soft text-warn' },
  REVOKED: { icon: CircleX, look: 'bg-bad-soft text-bad' },
};

export const codeIn = (path: string) =>
  /^\/certificado\/([a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4})\/?$/i.exec(path)?.[1]?.toUpperCase() ??
  null;

/** La abre cualquiera con el código o el QR, sin cuenta. Es también el papel que se imprime. */
export function CertificatePage({
  code,
  logo,
  signedIn,
}: {
  code: string;
  logo: string | null;
  signedIn: boolean;
}) {
  const [found, error] = useLoad((signal) => certificates.verify(code, signal), code);

  useEffect(() => {
    // Tiene el nombre de una persona: que un buscador no la liste
    const meta = Object.assign(document.createElement('meta'), {
      name: 'robots',
      content: 'noindex',
    });
    document.head.append(meta);
    return () => meta.remove();
  }, []);

  if (error !== null)
    return (
      <Card title={t.missing}>
        <p className="text-muted text-lg">{t.missingDetail}</p>
        <Link to="/" className="text-brand-ink font-semibold">
          {t.back}
        </Link>
      </Card>
    );
  if (found === null)
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <p role="status">{t.checking}</p>
      </main>
    );

  const { icon: Icon, look } = verdicts[found.state];
  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl content-start gap-6 p-4 sm:p-8 print:block print:max-w-none print:p-0">
      <div className="grid gap-4 print:hidden">
        {signedIn && (
          <Link
            to="/certificados"
            className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
          >
            <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
          </Link>
        )}
        <p
          role="status"
          className={`flex items-center gap-3 rounded-2xl px-5 py-4 text-lg font-semibold ${look}`}
        >
          <Icon aria-hidden="true" className="size-7 shrink-0" />
          {found.state === 'VALID'
            ? t.valid
            : found.state === 'EXPIRED'
              ? t.expired(found.expires_at ?? '')
              : t.revoked(found.revoked_at ?? '')}
        </p>
      </div>
      <Paper certificate={found} logo={logo} />
      <div className="flex flex-wrap items-center gap-4 print:hidden">
        <Button onClick={() => window.print()}>
          <Printer aria-hidden="true" className="-ml-1 inline size-5" /> {t.print}
        </Button>
        <p className="text-muted basis-60 grow">{t.printHint}</p>
      </div>
    </main>
  );
}

/** Siempre en colores claros: es un papel. */
function Paper({ certificate: c, logo }: { certificate: PublicCertificate; logo: string | null }) {
  return (
    <article className="certificate border-brand bg-surface text-ink scheme-light relative grid gap-8 overflow-hidden rounded-2xl border-2 p-6 sm:p-12">
      {c.state === 'REVOKED' && (
        <p
          aria-hidden="true"
          className="text-bad pointer-events-none absolute inset-0 grid -rotate-12 place-items-center text-[clamp(3.5rem,14vw,9rem)] font-bold tracking-widest opacity-20 select-none"
        >
          {t.void}
        </p>
      )}
      <header className="flex flex-wrap items-center gap-4">
        {logo && <img src={logo} alt="" className="max-h-20 max-w-44 object-contain" />}
        <p className="min-w-0 flex-1 text-xl font-bold break-words">{c.institution}</p>
      </header>
      <div className="grid gap-3">
        <p className="text-muted text-lg">{t.gives}</p>
        <h1 className="text-brand-ink text-4xl leading-tight font-bold break-words sm:text-6xl">
          {c.student}
        </h1>
        <p className="text-muted text-lg">{t.finished}</p>
        <p className="text-2xl leading-tight font-bold break-words sm:text-4xl">{c.title}</p>
        <p className="flex flex-wrap gap-x-6 text-lg">
          {c.grade !== null && <span>{t.grade(c.grade)}</span>}
          {c.hours !== null && <span>{t.hours(c.hours)}</span>}
        </p>
      </div>
      <footer className="flex flex-wrap items-end justify-between gap-6">
        <div className="grid gap-4">
          {c.signer && (
            <div className="border-ink min-w-52 border-t pt-2">
              <p className="font-bold">{c.signer.name}</p>
              {c.signer.role && <p className="text-muted">{c.signer.role}</p>}
            </div>
          )}
          <p>
            {t.on(c.issued_at)}
            {c.expires_at && <span className="text-muted block">{t.until(c.expires_at)}</span>}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-[15px]">
            <p className="text-muted">{t.check}</p>
            <p className="text-lg font-bold tabular-nums">
              <span className="sr-only">{t.code} </span>
              {c.code}
            </p>
          </div>
          <img src={c.qr} alt={t.qr} className="size-28 shrink-0" />
        </div>
      </footer>
    </article>
  );
}

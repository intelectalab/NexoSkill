import { ArrowLeft, BadgeCheck, CircleX, Clock, Printer } from 'lucide-react';
import { useEffect } from 'react';

import { day } from '../dates';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import { certificates } from './api';
import { Paper } from './Paper';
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
          {texts.verdict(found)}
        </p>
        {/* Lo que confirma quien escanea el QR, aunque el diseño de la hoja no lo diga */}
        <div className="border-line bg-surface flex flex-wrap items-center gap-5 rounded-2xl border p-5">
          {logo && <img src={logo} alt="" className="max-h-16 max-w-40 object-contain" />}
          <dl className="grid min-w-0 flex-1 basis-60 gap-x-6 gap-y-3 sm:grid-cols-2">
            {[
              [t.person, found.student],
              [t.course, found.title],
              [t.date, day(found.issued_at)],
              [t.institution, found.institution],
            ].map(([name, value]) => (
              <div key={name} className="min-w-0">
                <dt className="text-muted text-[0.9375rem]">{name}</dt>
                <dd className="font-semibold break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <Paper paper={{ ...found, void: found.state === 'REVOKED' }} logo={logo} />
      <div className="flex flex-wrap items-center gap-4 print:hidden">
        <Button onClick={() => window.print()}>
          <Printer aria-hidden="true" className="-ml-1 inline size-5" /> {t.print}
        </Button>
        <p className="text-muted basis-60 grow">{t.printHint}</p>
      </div>
    </main>
  );
}

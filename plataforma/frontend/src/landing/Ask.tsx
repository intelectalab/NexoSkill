import type { Origin } from '../leads/api';
import { pages, opens } from './pages';
import { pageTexts } from './pageTexts';
import { Label, More, WIDE } from './parts';
import type { PageProps } from './ProductPages';
import { SiteForm } from './SiteForm';
import { texts } from './texts';

export const CARD = 'border-line bg-surface rounded-2xl border p-5 @[560px]:p-7';
export const TITLE =
  'text-[clamp(2rem,4cqw,3.125rem)] leading-[1.08] font-bold tracking-[-0.035em] text-balance';

/** Pedir una demostración, una prueba de 30 días o una cuenta de docente para probar. */
export function Ask({
  landing,
  title,
  description,
  origin,
}: PageProps & { origin: Exclude<Origin, 'CONTACT'> }) {
  const { label, steps } = pageTexts.ask[origin];
  const email = landing.contact_email;
  return (
    <section className="bg-site-mist pt-17.5 pb-22">
      <div className={`${WIDE} grid gap-x-15 gap-y-10 @[820px]:grid-cols-2`}>
        <div className="grid content-start gap-4">
          <Label>{label}</Label>
          <h1 className={TITLE}>{title}</h1>
          <p className="text-muted max-w-[60ch]">{description}</p>
          <ol className="text-muted grid list-decimal gap-2 pl-5.5">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {origin !== 'TRIAL' && opens(landing, 'trial') && (
            <More to={pages.trial} className="text-brand-ink justify-self-start">
              {texts.nav.trial}
            </More>
          )}
          {email && (
            <p className="text-muted">
              {texts.ask.contact}{' '}
              <a
                href={`mailto:${email}`}
                className="text-brand-ink font-semibold break-all underline"
              >
                {email}
              </a>
            </p>
          )}
        </div>
        <div className={CARD}>
          <SiteForm landing={landing} origin={origin} />
        </div>
      </div>
    </section>
  );
}

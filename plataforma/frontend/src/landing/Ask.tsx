import { askNexoSkill } from '../leads/api';
import { AskForm } from '../leads/AskForm';
import { texts as leads } from '../leads/texts';
import type { Landing } from './api';
import { Label, WIDE } from './parts';
import { texts } from './texts';

const t = texts.ask;

/** Pedir una demostración. Llega a Interesados, en la administración. */
export function Ask({ landing }: { landing: Landing }) {
  const email = landing.contact_email;
  return (
    <section className="bg-site-mist pt-17.5 pb-22">
      <div className={`${WIDE} grid gap-x-15 gap-y-10 @[820px]:grid-cols-2`}>
        <div className="grid content-start gap-4">
          <Label>{t.label}</Label>
          <h1 className="text-[clamp(2rem,4cqw,3.125rem)] leading-[1.08] font-bold tracking-[-0.035em] text-balance">
            {t.title}
          </h1>
          <p className="text-muted max-w-[60ch]">{t.text}</p>
          <ol className="text-muted grid list-decimal gap-2 pl-5.5">
            {t.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {email && (
            <p className="text-muted">
              {t.contact}{' '}
              <a
                href={`mailto:${email}`}
                className="text-brand-ink font-semibold break-all underline"
              >
                {email}
              </a>
            </p>
          )}
        </div>
        <div className="border-line bg-surface rounded-2xl border p-5 @[560px]:p-7">
          <AskForm
            labels={{ interest: leads.words.platform.interest, size: leads.words.platform.size }}
            send={askNexoSkill}
          />
        </div>
      </div>
    </section>
  );
}

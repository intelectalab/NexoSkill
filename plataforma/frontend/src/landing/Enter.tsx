import { Finder } from './Finder';
import { opens, pages } from './pages';
import { GoButton, Label, More, WIDE } from './parts';
import type { PageProps } from './ProductPages';
import { texts } from './texts';

const t = texts.enter;

/** Cada persona entra por la dirección de su institución: aquí la encuentra si la olvidó. */
export function Enter({ landing, title }: PageProps) {
  return (
    <section className={`${WIDE} grid gap-x-15 gap-y-10 pt-17.5 pb-22 @[820px]:grid-cols-2`}>
      <div className="grid content-start gap-4">
        <Label>{t.label}</Label>
        <h1 className="text-[clamp(2rem,4cqw,3.125rem)] leading-[1.08] font-bold tracking-[-0.035em] text-balance">
          {title}
        </h1>
        <p className="text-muted max-w-[60ch]">{t.text}</p>
        <More to={pages.recover} className="text-brand-ink justify-self-start">
          {t.forgot}
        </More>
        {opens(landing, 'demo') && (
          <div className="border-line mt-6 grid justify-items-start gap-3 border-t pt-6">
            <h2 className="text-[1.3rem] font-bold tracking-[-0.02em]">{t.notYet}</h2>
            <p className="text-muted">{t.notYetText}</p>
            <GoButton to={pages.demo} look="brand">
              {texts.demo}
            </GoButton>
          </div>
        )}
      </div>
      <div className="border-line rounded-2xl border p-5 @[560px]:p-7">
        <Finder doors={landing.institutions} />
      </div>
    </section>
  );
}

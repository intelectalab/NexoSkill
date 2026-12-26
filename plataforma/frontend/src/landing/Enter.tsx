import type { Landing } from './api';
import { Finder } from './Finder';
import { opens, pages } from './pages';
import { GoButton, Label, WIDE } from './parts';
import { texts } from './texts';

const t = texts.enter;

/** Cada persona entra por la dirección de su institución: aquí la encuentra si la olvidó. */
export function Enter({ landing }: { landing: Landing }) {
  return (
    <section className={`${WIDE} grid gap-x-15 gap-y-10 pt-17.5 pb-22 @[820px]:grid-cols-2`}>
      <div className="grid content-start gap-4">
        <Label>{t.label}</Label>
        <h1 className="text-[clamp(2rem,4cqw,3.125rem)] leading-[1.08] font-bold tracking-[-0.035em] text-balance">
          {t.title}
        </h1>
        <p className="text-muted max-w-[60ch]">{t.text}</p>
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

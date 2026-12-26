import { useEffect, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { soles } from '../leads/look';
import { landingUrl } from '../place';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import { presentation, type Seen } from './api';
import { SummaryView } from './SummaryView';
import { texts } from './texts';

const t = texts.page;

/** La página que un docente le envía a su institución. La abre quien tiene el enlace, sin cuenta. */
export function PresentationPage({ link }: { link: string }) {
  const [page, setPage] = useState<Seen | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => {
    let current = true;
    presentation.look(link).then(
      (next) => current && setPage(next),
      (e: unknown) => current && setError(asApiError(e)),
    );
    return () => {
      current = false;
    };
  }, [link]);
  if (page === null)
    return (
      <Card title={error ? t.closed : texts.entry.opening}>
        {error && (
          <>
            <Notice>{error.message}</Notice>
            <a href={landingUrl()} className="flex min-h-11 items-center underline">
              {t.home}
            </a>
          </>
        )}
      </Card>
    );
  return (
    <main className="min-h-dvh pb-16">
      <header className="bg-hero text-hero-ink">
        <div className="mx-auto grid max-w-4xl gap-3 px-4 py-10 sm:py-14">
          <p className="break-words">{t.for(page.institution)}</p>
          <h1 className="text-3xl leading-tight font-bold text-balance break-words sm:text-5xl">
            {t.title(page.teacher)}
          </h1>
          <p className="text-lg break-words">{t.course(page.course, page.activities)}</p>
        </div>
      </header>
      <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-12 px-4 pt-10">
        {page.message && (
          <blockquote className="border-brand border-l-4 pl-5 text-lg break-words whitespace-pre-line">
            {page.message}
          </blockquote>
        )}
        <SummaryView of={page} />
        {page.plans.length > 0 && (
          <section className="grid gap-4">
            <h2 className="text-2xl font-bold">{t.plans}</h2>
            <ul className="divide-line border-line divide-y border-y">
              {page.plans.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3"
                >
                  <strong className="text-lg">{p.name}</strong>
                  <span className="tabular-nums">
                    {t.month(soles(String(p.price_month)))}
                    {p.price_year !== null && ` ${t.year(soles(String(p.price_year)))}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Answer link={link} asked={page.asked} />
      </div>
    </main>
  );
}

function Answer({ link, asked }: { link: string; asked: boolean }) {
  const [draft, setDraft] = useState({
    wants: 'DEMO' as 'DEMO' | 'TRIAL',
    name: '',
    email: '',
    phone: '',
    message: '',
    consent: false,
  });
  const [sent, setSent] = useState(false);
  const set = (changes: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...changes }));
  const form = useSubmit(async () => {
    await presentation.answer({ link, ...draft });
    setSent(true);
  });
  if (sent)
    return (
      <div role="status" className="bg-ok-soft grid gap-1 rounded-2xl p-6">
        <p className="text-xl font-bold">{t.thanks}</p>
        <p>{t.thanksText}</p>
      </div>
    );
  return (
    <section className="border-line bg-surface grid gap-5 rounded-2xl border p-5 sm:p-8">
      <header>
        <h2 className="text-2xl font-bold">{t.ask}</h2>
        <p>{asked ? t.asked : t.askAbout}</p>
      </header>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        {form.message && <Notice>{form.message}</Notice>}
        <div role="radiogroup" aria-label={t.ask} className="flex flex-wrap gap-2.5">
          {(['DEMO', 'TRIAL'] as const).map((key) => (
            <label
              key={key}
              className={`rounded-button flex min-h-12 cursor-pointer items-center gap-2.5 border-2 px-5 font-semibold ${draft.wants === key ? 'border-brand bg-brand-tint' : 'border-line'}`}
            >
              <input
                type="radio"
                name="wants"
                checked={draft.wants === key}
                onChange={() => set({ wants: key })}
                className="accent-brand size-5"
              />
              {t.wants[key]}
            </label>
          ))}
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field
            label={t.name}
            autoComplete="name"
            maxLength={120}
            value={draft.name}
            error={form.fields.name}
            onChange={(e) => set({ name: e.target.value })}
          />
          <Field
            label={t.email}
            type="email"
            autoComplete="email"
            maxLength={254}
            value={draft.email}
            error={form.fields.email}
            onChange={(e) => set({ email: e.target.value })}
          />
          <Field
            label={t.phone}
            type="tel"
            autoComplete="tel"
            maxLength={20}
            value={draft.phone}
            error={form.fields.phone}
            onChange={(e) => set({ phone: e.target.value })}
          />
        </div>
        <TextArea
          label={t.message}
          rows={3}
          maxLength={800}
          value={draft.message}
          error={form.fields.message}
          onChange={(e) => set({ message: e.target.value })}
        />
        <Check
          checked={draft.consent}
          error={form.fields.consent}
          onChange={(e) => set({ consent: e.target.checked })}
        >
          {t.consent}
        </Check>
        <Button type="submit" disabled={form.busy} className="justify-self-start">
          {t.send}
        </Button>
      </form>
    </section>
  );
}

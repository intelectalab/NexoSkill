import { useState } from 'react';

import { asApiError } from '../http';
import type { Feature, Landing, LandingContent } from '../landing/api';
import { LandingView } from '../landing/LandingView';
import { landingUrl } from '../place';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { api } from './api';
import { texts } from './texts';

const t = texts.landing;
const MAX_FEATURES = 6;

export function LandingEditor({ onLeave }: { onLeave: () => void }) {
  const [landing, error, setLanding] = useLoad(api.landing, '');
  return (
    <main className="mx-auto grid max-w-7xl gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{t.title}</h1>
          <p className="text-muted">{t.detail}</p>
        </div>
        <a
          href={landingUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center underline"
        >
          {t.open}
        </a>
      </div>
      <Loaded value={landing} error={error}>
        {(value) => <Form landing={value} onSaved={setLanding} onLeave={onLeave} />}
      </Loaded>
    </main>
  );
}

const contentOf = (landing: Landing): LandingContent => ({
  title: landing.title,
  subtitle: landing.subtitle,
  notice: landing.notice,
  features_title: landing.features_title,
  features: landing.features,
  contact_email: landing.contact_email,
  contact_phone: landing.contact_phone,
  plans: landing.plans,
  questions: landing.questions,
  quotes: landing.quotes,
  form: landing.form,
});

function Form({
  landing,
  onSaved,
  onLeave,
}: {
  landing: Landing;
  onSaved: (landing: Landing) => void;
  onLeave: () => void;
}) {
  const [draft, setDraft] = useState(() => contentOf(landing));
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    try {
      const next = await api.saveLanding(draft);
      setDraft(contentOf(next));
      onSaved(next);
      setSaved(true);
    } catch (e) {
      if (asApiError(e).status === 401) onLeave();
      throw e;
    }
  });
  const set = (changes: Partial<LandingContent>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setSaved(false);
  };
  const setFeature = (index: number, changes: Partial<Feature>) =>
    set({ features: draft.features.map((f, i) => (i === index ? { ...f, ...changes } : f)) });

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="grid gap-8">
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          <Field
            label={t.heading}
            value={draft.title}
            maxLength={90}
            onChange={(e) => set({ title: e.target.value })}
            error={form.fields.title}
          />
          <TextArea
            label={t.subtitle}
            value={draft.subtitle ?? ''}
            maxLength={300}
            rows={3}
            onChange={(e) => set({ subtitle: e.target.value })}
            error={form.fields.subtitle}
          />
          <Field
            label={t.notice}
            hint={t.noticeHint}
            value={draft.notice ?? ''}
            maxLength={200}
            onChange={(e) => set({ notice: e.target.value })}
            error={form.fields.notice}
          />

          <fieldset className="border-line grid gap-5 border-t pt-5">
            <legend className="sr-only">{t.features}</legend>
            <Field
              label={t.featuresTitle}
              value={draft.features_title ?? ''}
              maxLength={90}
              onChange={(e) => set({ features_title: e.target.value })}
              error={form.fields.features_title}
            />
            {draft.features.map((feature, i) => (
              <div key={i} className="border-line grid gap-3 rounded-2xl border p-4">
                <Field
                  label={t.featureTitle(i + 1)}
                  value={feature.title}
                  maxLength={60}
                  onChange={(e) => setFeature(i, { title: e.target.value })}
                  error={form.fields[`features.${String(i)}.title`]}
                />
                <TextArea
                  label={t.featureText(i + 1)}
                  value={feature.text ?? ''}
                  maxLength={240}
                  rows={2}
                  onChange={(e) => setFeature(i, { text: e.target.value })}
                  error={form.fields[`features.${String(i)}.text`]}
                />
                <Button
                  look="plain"
                  className="justify-self-start"
                  aria-label={t.removeFeature(i + 1)}
                  onClick={() => set({ features: draft.features.filter((_, j) => j !== i) })}
                >
                  {t.remove}
                </Button>
              </div>
            ))}
            {draft.features.length < MAX_FEATURES && (
              <Button
                look="plain"
                className="justify-self-start"
                onClick={() => set({ features: [...draft.features, { title: '', text: '' }] })}
              >
                {t.addFeature}
              </Button>
            )}
          </fieldset>

          <fieldset className="border-line grid gap-5 border-t pt-5">
            <legend className="sr-only">{t.contact}</legend>
            <Field
              label={t.email}
              type="email"
              value={draft.contact_email ?? ''}
              onChange={(e) => set({ contact_email: e.target.value })}
              error={form.fields.contact_email}
            />
            <Field
              label={t.phone}
              type="tel"
              value={draft.contact_phone ?? ''}
              onChange={(e) => set({ contact_phone: e.target.value })}
              error={form.fields.contact_phone}
            />
            <Check checked={draft.form} onChange={(e) => set({ form: e.target.checked })}>
              {t.form}
            </Check>
          </fieldset>

          <Rows
            words={t.plans}
            list={draft.plans}
            max={4}
            name="plans"
            errors={form.fields}
            blank={{ title: '', price: '', text: '' }}
            onChange={(plans) => set({ plans })}
          />
          <Rows
            words={t.questions}
            list={draft.questions}
            max={12}
            name="questions"
            errors={form.fields}
            blank={{ title: '', text: '' }}
            onChange={(questions) => set({ questions })}
          />
          <Rows
            words={t.quotes}
            list={draft.quotes}
            max={6}
            name="quotes"
            errors={form.fields}
            blank={{ title: '', text: '' }}
            onChange={(quotes) => set({ quotes })}
          />

          {form.message && <Notice>{form.message}</Notice>}
          {Object.keys(form.fields).length > 0 && <Notice>{t.review}</Notice>}
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" disabled={form.busy}>
              {t.save}
            </Button>
            <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
              {saved && t.saved}
            </p>
          </div>
        </form>
        <ImageForm image={landing.image} onSaved={onSaved} />
        <p className="text-muted border-line border-t pt-5">{t.institutions}</p>
      </div>

      <figure className="grid gap-2 lg:sticky lg:top-4">
        <figcaption className="font-semibold">{t.preview}</figcaption>
        {/* Solo se mira: sus enlaces no llevan a ninguna parte */}
        <div
          inert
          className="border-line max-h-[80dvh] overflow-y-auto rounded-2xl border-2"
          data-testid="preview"
        >
          <LandingView landing={{ ...landing, ...draft }} />
        </div>
      </figure>
    </div>
  );
}

/** Una lista de la portada: planes, preguntas u opiniones. */
function Rows<T extends Feature & { price?: string }>({
  words,
  list,
  max,
  name,
  errors,
  blank,
  onChange,
}: {
  words: { title: string; hint: string; one: string; name: string; text: string; add: string };
  list: T[];
  max: number;
  name: 'plans' | 'questions' | 'quotes';
  errors: Record<string, string>;
  blank: T;
  onChange: (next: T[]) => void;
}) {
  const put = (index: number, changes: Partial<T>) =>
    onChange(list.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  const label = (what: string, i: number) => `${words.one} ${String(i + 1)}: ${what}`;
  const error = (i: number, field: string) => errors[`${name}.${String(i)}.${field}`];
  return (
    <fieldset className="border-line grid gap-4 border-t pt-5">
      <legend className="sr-only">{words.title}</legend>
      <div>
        <h2 className="text-xl font-bold">{words.title}</h2>
        <p className="text-muted">{words.hint}</p>
      </div>
      {list.map((row, i) => (
        <div key={i} className="border-line grid gap-3 rounded-2xl border p-4">
          <Field
            label={label(words.name, i)}
            value={row.title}
            maxLength={160}
            error={error(i, 'title')}
            onChange={(e) => put(i, { title: e.target.value } as Partial<T>)}
          />
          {row.price !== undefined && (
            <Field
              label={label(t.planPrice, i)}
              hint={t.planPriceHint}
              value={row.price}
              maxLength={60}
              error={error(i, 'price')}
              onChange={(e) => put(i, { price: e.target.value } as Partial<T>)}
            />
          )}
          <TextArea
            label={label(words.text, i)}
            value={row.text ?? ''}
            maxLength={name === 'questions' ? 800 : 400}
            rows={3}
            error={error(i, 'text')}
            onChange={(e) => put(i, { text: e.target.value } as Partial<T>)}
          />
          <Button
            look="plain"
            className="justify-self-start"
            aria-label={`${t.remove}: ${words.one} ${String(i + 1)}`}
            onClick={() => onChange(list.filter((_, j) => j !== i))}
          >
            {t.remove}
          </Button>
        </div>
      ))}
      {list.length < max && (
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() => onChange([...list, blank])}
        >
          {words.add}
        </Button>
      )}
    </fieldset>
  );
}

function ImageForm({
  image,
  onSaved,
}: {
  image: string | null;
  onSaved: (landing: Landing) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (file: File | null) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await (file ? api.saveLandingImage(file) : api.removeLandingImage()));
    } catch (e) {
      const failure = asApiError(e);
      setError(failure.fields.image ?? failure.message);
    }
    setBusy(false);
  };
  return (
    <section className="border-line grid gap-3 border-t pt-5">
      <Field
        label={t.image}
        hint={t.imageHint}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          e.target.value = '';
          if (file) void send(file);
        }}
        error={error ?? undefined}
        className="py-2.5"
      />
      {image !== null && (
        <Button
          look="plain"
          disabled={busy}
          className="justify-self-start"
          onClick={() => void send(null)}
        >
          {t.removeImage}
        </Button>
      )}
    </section>
  );
}

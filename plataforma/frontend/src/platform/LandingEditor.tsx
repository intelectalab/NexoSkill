import { useState } from 'react';

import { asApiError } from '../http';
import {
  type Box,
  type Entry,
  type Landing,
  type LandingContent,
  type License,
  SHARED_PAGES,
  type SharedPage,
  type SiteImage,
  withPlans,
} from '../landing/api';
import { Frame } from '../landing/Frame';
import { LandingView } from '../landing/LandingView';
import { hasPhoto, Photo } from '../landing/parts';
import { landingUrl } from '../place';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { api } from './api';
import { plansTexts } from './plansTexts';
import { texts } from './texts';

const t = texts.landing;
const keys = <K extends string>(record: Record<K, unknown>) => Object.keys(record) as K[];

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
  first_button: landing.first_button,
  second_button: landing.second_button,
  notice: landing.notice,
  video_url: landing.video_url,
  contact_email: landing.contact_email,
  contact_phone: landing.contact_phone,
  whatsapp: landing.whatsapp,
  // Los que se guardaron antes no tenían precio por año
  plans: landing.plans.map((plan) => ({
    ...plan,
    yearly: plan.yearly ?? '',
    featured: plan.featured,
  })),
  questions: landing.questions,
  plan_questions: landing.plan_questions,
  quotes: landing.quotes,
  terms: landing.terms,
  privacy: landing.privacy,
  form: landing.form,
  hidden: landing.hidden,
  ready: landing.ready,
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
  /** Agrega o quita de una lista. */
  const flip = <T,>(list: T[], one: T, on: boolean) =>
    on ? [...list, one] : list.filter((other) => other !== one);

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

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={t.firstButton}
              hint={t.firstButtonHint}
              value={draft.first_button}
              maxLength={30}
              onChange={(e) => set({ first_button: e.target.value })}
              error={form.fields.first_button}
            />
            <Field
              label={t.secondButton}
              hint={t.secondButtonHint}
              value={draft.second_button}
              maxLength={30}
              onChange={(e) => set({ second_button: e.target.value })}
              error={form.fields.second_button}
            />
          </div>
          <Field
            label={t.video}
            hint={t.videoHint}
            type="url"
            value={draft.video_url ?? ''}
            maxLength={300}
            onChange={(e) => set({ video_url: e.target.value })}
            error={form.fields.video_url}
          />

          <fieldset className="border-line grid gap-1 border-t pt-5">
            <legend className="sr-only">{t.sections.title}</legend>
            <h2 className="mb-2 text-xl font-bold">{t.sections.title}</h2>
            {keys(t.sections.list).map((section) => (
              <Check
                key={section}
                checked={!draft.hidden.includes(section)}
                onChange={(e) => set({ hidden: flip(draft.hidden, section, !e.target.checked) })}
              >
                {t.sections.list[section]}
              </Check>
            ))}
          </fieldset>

          <fieldset className="border-line grid gap-1 border-t pt-5">
            <legend className="sr-only">{t.ready.title}</legend>
            <h2 className="text-xl font-bold">{t.ready.title}</h2>
            <p className="text-muted mb-2">{t.ready.hint}</p>
            {keys(t.ready.list).map((what) => (
              <Check
                key={what}
                checked={draft.ready.includes(what)}
                onChange={(e) => set({ ready: flip(draft.ready, what, e.target.checked) })}
              >
                {t.ready.list[what]}
              </Check>
            ))}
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
            <Field
              label={t.whatsapp}
              hint={t.whatsappHint}
              type="tel"
              value={draft.whatsapp ?? ''}
              onChange={(e) => set({ whatsapp: e.target.value })}
              error={form.fields.whatsapp}
            />
            <Check checked={draft.form} onChange={(e) => set({ form: e.target.checked })}>
              {t.form}
            </Check>
          </fieldset>

          <Rows
            words={
              landing.offered.length > 0 ? { ...t.plans, hint: plansTexts.plans.replaces } : t.plans
            }
            list={draft.plans}
            max={4}
            name="plans"
            errors={form.fields}
            blank={{ title: '', price: '', yearly: '', text: '', featured: false }}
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
            words={t.planQuestions}
            list={draft.plan_questions}
            max={12}
            name="plan_questions"
            errors={form.fields}
            blank={{ title: '', text: '' }}
            onChange={(plan_questions) => set({ plan_questions })}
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

          <fieldset className="border-line grid gap-5 border-t pt-5">
            <legend className="sr-only">{t.legal.title}</legend>
            <div>
              <h2 className="text-xl font-bold">{t.legal.title}</h2>
              <p className="text-muted">{t.legal.hint}</p>
            </div>
            {(['terms', 'privacy'] as const).map((what) => (
              <TextEditor
                size="full"
                key={what}
                label={t.legal[what]}
                value={draft[what] ?? ''}
                maxLength={30000}
                rows={8}
                onChange={(text) => set({ [what]: text })}
                error={form.fields[what]}
              />
            ))}
          </fieldset>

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
        <Images landing={landing} onSaved={onSaved} />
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
          <Frame landing={{ ...landing, ...draft }} preview>
            <LandingView landing={withPlans({ ...landing, ...draft })} />
          </Frame>
        </div>
      </figure>
    </div>
  );
}

/** Una lista de la portada: planes, preguntas u opiniones. */
function Rows<T extends Entry & { price?: string; yearly?: string | null; featured?: boolean }>({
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
  name: 'plans' | 'questions' | 'plan_questions' | 'quotes';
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
          {row.yearly !== undefined && (
            <Field
              label={label(t.planYearly, i)}
              hint={t.planYearlyHint}
              value={row.yearly ?? ''}
              maxLength={60}
              error={error(i, 'yearly')}
              onChange={(e) => put(i, { yearly: e.target.value } as Partial<T>)}
            />
          )}
          <TextArea
            label={label(words.text, i)}
            value={row.text ?? ''}
            maxLength={{ plans: 600, questions: 800, plan_questions: 800, quotes: 400 }[name]}
            rows={3}
            error={error(i, 'text')}
            onChange={(e) => put(i, { text: e.target.value } as Partial<T>)}
          />
          {row.featured !== undefined && (
            <Check
              checked={row.featured}
              onChange={(e) => put(i, { featured: e.target.checked } as Partial<T>)}
            >
              {t.planFeatured}
            </Check>
          )}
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

/** Cada imagen del sitio: se cambia, se encuadra, se describe o vuelve a la inicial. */
function Images({ landing, onSaved }: { landing: Landing; onSaved: (landing: Landing) => void }) {
  return (
    <section className="border-line grid gap-4 border-t pt-5">
      <div>
        <h2 className="text-xl font-bold">{t.images.title}</h2>
        <p className="text-muted">{t.images.hint}</p>
      </div>
      {keys(t.images.list).map((box) => (
        <ImageBox
          // Con otra foto, su descripción y su encuadre empiezan de nuevo
          key={`${box}${landing.images[box]?.url ?? ''}`}
          box={box}
          named={t.images.list[box]}
          landing={landing}
          onSaved={onSaved}
        />
      ))}
      <ByPage landing={landing} onSaved={onSaved} />
    </section>
  );
}

/** La imagen con la que se comparte cada página. Se elige la página para no mostrar doce cajas. */
function ByPage({ landing, onSaved }: { landing: Landing; onSaved: (landing: Landing) => void }) {
  const [page, setPage] = useState<SharedPage>('precios');
  const b = t.images.byPage;
  const box: Box = `share-${page}`;
  return (
    <section aria-labelledby="por-pagina" className="border-line grid gap-4 border-t pt-5">
      <div>
        <h3 id="por-pagina" className="text-lg font-bold">
          {b.title}
        </h3>
        <p className="text-muted">{b.about}</p>
      </div>
      <Select
        label={b.pick}
        value={page}
        onChange={(e) => setPage(e.target.value as SharedPage)}
        options={Object.fromEntries(
          SHARED_PAGES.map((p) => [
            p,
            landing.images[`share-${p}`] ? `${b.list[p]}, ${b.own}` : b.list[p],
          ]),
        )}
      />
      <ImageBox
        key={`${box}${landing.images[box]?.url ?? ''}`}
        box={box}
        named={[b.list[page], b.size]}
        landing={landing}
        onSaved={onSaved}
      />
    </section>
  );
}

function ImageBox({
  box,
  named: [name, size],
  landing,
  onSaved,
}: {
  box: Box;
  /** Cómo se llama y qué medida conviene. */
  named: [name: string, size: string];
  landing: Landing;
  onSaved: (landing: Landing) => void;
}) {
  const own = landing.images[box];
  const [draft, setDraft] = useState<SiteImage | undefined>(own);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<Landing>) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await work());
    } catch (e) {
      const failure = asApiError(e);
      setError(
        failure.fields.image ??
          failure.fields.alt ??
          failure.fields.author ??
          failure.fields.source_url ??
          failure.message,
      );
    }
    setBusy(false);
  };
  const shown = draft ? { ...landing, images: { ...landing.images, [box]: draft } } : landing;
  const changed =
    own &&
    draft &&
    (['alt', 'x', 'y', 'author', 'source_url', 'license'] as const).some(
      (key) => own[key] !== draft[key],
    );
  const shares = box === 'share' || box.startsWith('share-');
  return (
    <section aria-label={name} className="border-line grid gap-3 rounded-2xl border p-4">
      <div>
        <h3 className="font-bold">{name}</h3>
        <p className="text-muted">{t.images.size(size)}</p>
      </div>
      {(shares ? own : hasPhoto(landing, box)) ? (
        <Photo
          landing={shown}
          box={box}
          className={`w-full rounded-xl ${box === 'tour' ? 'aspect-2/1' : shares ? 'aspect-[1200/630]' : 'aspect-3/2'}`}
        />
      ) : (
        <p className="bg-soft rounded-xl p-4">
          {box === 'tour'
            ? t.images.drawn
            : box === 'share'
              ? t.images.shared
              : shares
                ? t.images.byPage.none
                : t.images.panel}
        </p>
      )}
      <Field
        label={`${name}: ${own ? t.images.change : t.images.choose}`}
        hint={t.images.file}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void run(() => api.saveLandingImage(box, file));
        }}
        error={error ?? undefined}
        className="py-2.5"
      />
      {draft && (
        <>
          <Field
            label={t.images.alt}
            hint={t.images.altHint}
            value={draft.alt}
            maxLength={200}
            onChange={(e) => setDraft({ ...draft, alt: e.target.value })}
          />
          <Select
            label={t.images.license}
            value={draft.license}
            onChange={(e) => setDraft({ ...draft, license: e.target.value as License | '' })}
            options={t.images.licenses}
          />
          {!['', 'OWN'].includes(draft.license) && (
            <>
              <Field
                label={t.images.author}
                hint={t.images.authorHint}
                value={draft.author}
                maxLength={120}
                onChange={(e) => setDraft({ ...draft, author: e.target.value })}
              />
              <Field
                label={t.images.source}
                type="url"
                value={draft.source_url}
                maxLength={300}
                onChange={(e) => setDraft({ ...draft, source_url: e.target.value })}
              />
            </>
          )}
          {(['x', 'y'] as const).map((side) => (
            <label key={side} className="grid gap-1">
              <span className="font-semibold">{t.images[side]}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={draft[side]}
                onChange={(e) => setDraft({ ...draft, [side]: Number(e.target.value) })}
                className="accent-brand h-11 w-full"
              />
            </label>
          ))}
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={busy || !changed}
              onClick={() => void run(() => api.describeLandingImage(box, draft))}
            >
              {t.images.save}
            </Button>
            <Button
              look="plain"
              disabled={busy}
              onClick={() => void run(() => api.resetLandingImage(box))}
            >
              {t.images.reset}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

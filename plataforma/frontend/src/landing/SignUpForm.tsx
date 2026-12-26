import { type ReactNode, useState } from 'react';

import { mainDomain } from '../place';
import { suggestSlug } from '../platform/slug';
import { hrefOf } from '../router';
import type { Level } from '../theme/palette';
import { levelNames } from '../theme/levelNames';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Landing, signup } from './api';
import { pages } from './pages';
import { pageTexts } from './pageTexts';

const t = pageTexts.join;
type Kind = 'TRIAL' | 'TEACHER';

/** Alguien puede abrir su cuenta sin esperar: el equipo lo encendió y ya hay términos y política que aceptar. */
export const signsUp = (landing: Landing, kind: Kind) =>
  landing.ready.includes(kind === 'TRIAL' ? 'trial' : 'teachers') &&
  Boolean(landing.terms) &&
  Boolean(landing.privacy);

function Doc({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      href={hrefOf(to)}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brand-ink underline"
    >
      {children}
    </a>
  );
}

/** Crear la cuenta de un docente o la prueba de una institución. Nada se crea hasta confirmar el correo. */
export function SignUpForm({ kind }: { kind: Kind }) {
  const teacher = kind === 'TEACHER';
  const [draft, setDraft] = useState({
    first_name: '',
    last_name: '',
    email: '',
    teaches: '',
    name: '',
    slug: '',
    level: '' as Level | '',
    accept: false,
  });
  /** Mientras no la escriba, la dirección sigue al nombre. */
  const [ownSlug, setOwnSlug] = useState(false);
  const [sent, setSent] = useState(false);
  const form = useSubmit(async () => {
    await signup.ask({ ...draft, kind: teacher ? 'TEACHER' : 'INSTITUTION' });
    setSent(true);
  });
  const set = (changes: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...changes }));
  const field = (name: 'first_name' | 'last_name' | 'email' | 'teaches') => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) => set({ [name]: e.target.value }),
  });
  if (sent)
    return (
      <div role="status" className="grid gap-2">
        <p className="text-xl font-bold">{t.sent}</p>
        <p className="break-words">{t.sentText(draft.email.trim())}</p>
      </div>
    );
  // A los más pequeños los registra su institución: entran con dibujos
  const levels = (Object.entries(levelNames) as [Level, string][]).filter(
    ([level]) => !teacher || level !== 'KINDER',
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
      {form.message && <Notice>{form.message}</Notice>}
      <div className="grid items-start gap-3.5 @[560px]:grid-cols-2">
        <Field label={t.first} autoComplete="given-name" maxLength={80} {...field('first_name')} />
        <Field label={t.last} autoComplete="family-name" maxLength={80} {...field('last_name')} />
      </div>
      <Field
        label={t.email}
        type="email"
        autoComplete="email"
        maxLength={254}
        {...field('email')}
      />
      {!teacher && (
        <>
          <Field
            label={t.name}
            autoComplete="organization"
            maxLength={150}
            value={draft.name}
            error={form.fields.name}
            onChange={(e) =>
              set({
                name: e.target.value,
                ...(ownSlug ? {} : { slug: suggestSlug(e.target.value) }),
              })
            }
          />
          <Field
            label={t.slug}
            hint={`${mainDomain()}/${draft.slug || '…'}`}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={63}
            value={draft.slug}
            error={form.fields.slug}
            onChange={(e) => {
              setOwnSlug(true);
              set({ slug: e.target.value.toLowerCase() });
            }}
          />
        </>
      )}
      <Select
        label={t.level[kind]}
        options={{ '': t.choose, ...Object.fromEntries(levels) }}
        value={draft.level}
        error={form.fields.level}
        onChange={(e) => set({ level: e.target.value as Level | '' })}
      />
      {teacher && (
        <Field label={t.teaches} hint={t.teachesHint} maxLength={120} {...field('teaches')} />
      )}
      <Check
        checked={draft.accept}
        error={form.fields.accept}
        onChange={(e) => set({ accept: e.target.checked })}
      >
        {t.accept} <Doc to={pages.terms}>{t.terms}</Doc> {t.and}{' '}
        <Doc to={pages.privacy}>{t.policy}</Doc>.
      </Check>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button type="submit" disabled={form.busy}>
          {t.send[kind]}
        </Button>
        <span className="text-muted">{t.free}</span>
      </div>
    </form>
  );
}

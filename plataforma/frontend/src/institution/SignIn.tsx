import { BookText, Building2, ShoppingBag, UserPlus, UserRound } from 'lucide-react';
import { useState } from 'react';

import { landingUrl } from '../place';
import { texts as sale, WEB_PATH } from '../sales/texts';
import { BOOK_PATH, texts as support } from '../support/texts';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { PasswordField } from '../ui/PasswordField';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution, type Me, type NeedsCode, type Welcome } from './api';
import { texts } from './texts';
import { welcomeFor } from './welcome';

export function SignIn({
  institution,
  onEnter,
  onChoose,
  onForgot,
  onSignUp,
  problem = null,
}: {
  institution: Institution;
  onEnter: (me: Me | NeedsCode) => void;
  onChoose: (welcome: Welcome) => void;
  onForgot: () => void;
  onSignUp: () => void;
  /** Por qué no se pudo entrar con Google. */
  problem?: string | null;
}) {
  const t = texts.signIn;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const form = useSubmit(async () => {
    const result = await api.signIn(identifier, password);
    if ('choose_password' in result) onChoose(result);
    else onEnter(result);
  });

  const google = useSubmit(async () => location.assign(await api.google()));

  return (
    <Card owner={institution} welcome={welcomeFor(institution)} title={t.title}>
      <p className="text-muted -mt-3 text-lg">{t.detail}</p>
      {(form.message ?? google.message ?? problem) && (
        <Notice>{form.message ?? google.message ?? problem}</Notice>
      )}
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <Field
          label={t.identifier}
          icon={UserRound}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          error={form.fields.identifier}
          autoFocus
        />
        <div className="grid">
          <PasswordField
            label={t.password}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={form.fields.password}
          />
          <button
            type="button"
            onClick={onForgot}
            className="text-brand-ink min-h-11 justify-self-end font-semibold underline"
          >
            {t.forgot}
          </button>
        </div>
        <Button type="submit" disabled={form.busy} className="min-h-14 text-lg">
          {t.submit}
        </Button>
      </form>
      {institution.google && (
        <Button
          look="plain"
          onClick={google.run}
          disabled={google.busy}
          className="flex min-h-14 items-center justify-center gap-3"
        >
          <GoogleMark /> {t.google}
        </Button>
      )}
      <div className="border-line mt-2 grid gap-1 border-t pt-5">
        <p className="text-muted">{institution.signup ? t.newHere : t.noAccount}</p>
        {institution.signup && (
          <button
            type="button"
            onClick={onSignUp}
            className="flex min-h-11 items-center gap-2 justify-self-start font-semibold underline"
          >
            <UserPlus aria-hidden="true" className="size-5 shrink-0" />
            {t.create}
          </button>
        )}
        {institution.web && (
          <Link
            to={WEB_PATH}
            className="flex min-h-11 items-center gap-2 justify-self-start font-semibold underline"
          >
            <ShoppingBag aria-hidden="true" className="size-5 shrink-0" />
            {sale.web.link}
          </Link>
        )}
        <a
          href={landingUrl()}
          className="flex min-h-11 items-center gap-2 justify-self-start font-semibold underline"
        >
          <Building2 aria-hidden="true" className="size-5 shrink-0" />
          {t.other}
        </a>
        <Link
          to={BOOK_PATH}
          className="flex min-h-11 items-center gap-2 justify-self-start font-semibold underline"
        >
          <BookText aria-hidden="true" className="size-5 shrink-0" />
          {support.book.title}
        </Link>
      </div>
    </Card>
  );
}

/** Su letra, con los colores que pide Google para este botón. */
const GoogleMark = () => (
  <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5 shrink-0">
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
  </svg>
);

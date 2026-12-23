import { BookText, Building2, ShoppingBag, UserRound } from 'lucide-react';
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
}: {
  institution: Institution;
  onEnter: (me: Me | NeedsCode) => void;
  onChoose: (welcome: Welcome) => void;
  onForgot: () => void;
}) {
  const t = texts.signIn;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const form = useSubmit(async () => {
    const result = await api.signIn(identifier, password);
    if ('choose_password' in result) onChoose(result);
    else onEnter(result);
  });

  return (
    <Card owner={institution} welcome={welcomeFor(institution)} title={t.title}>
      <p className="text-muted -mt-3 text-lg">{t.detail}</p>
      {form.message && <Notice>{form.message}</Notice>}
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
      <div className="border-line mt-2 grid gap-1 border-t pt-5">
        <p className="text-muted">{t.noAccount}</p>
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

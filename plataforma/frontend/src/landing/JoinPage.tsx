import { useEffect, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { mainDomain } from '../place';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { PasswordField } from '../ui/PasswordField';
import { useSubmit } from '../ui/useSubmit';
import { type PendingAccount, signup } from './api';
import { CARD, TITLE } from './Ask';
import { pages } from './pages';
import { pageTexts } from './pageTexts';
import { GoButton, WIDE } from './parts';

const t = pageTexts.join;

/** El enlace del correo: al elegir la contraseña se crea el aula y se entra a ella. */
export function JoinPage() {
  const [link] = useState(() => location.hash.slice(1));
  const [account, setAccount] = useState<PendingAccount | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => {
    if (link === '') return;
    let current = true;
    signup.check(link).then(
      (next) => current && setAccount(next),
      (e: unknown) => current && setError(asApiError(e)),
    );
    return () => {
      current = false;
    };
  }, [link]);
  const problem = link === '' ? t.noLink : error?.message;
  return (
    <section className="bg-site-mist pt-17.5 pb-22">
      <div className={`${WIDE} grid`}>
        <div className="mx-auto grid w-full max-w-140 gap-6">
          <h1 className={TITLE}>
            {problem ? t.expired : account ? t.hello(account.first_name) : t.opening}
          </h1>
          {problem ? (
            <>
              <p className="text-lg">{problem}</p>
              <GoButton to={pages.signIn} look="brand">
                {t.signIn}
              </GoButton>
            </>
          ) : (
            account && <Choose link={link} account={account} />
          )}
        </div>
      </div>
    </section>
  );
}

function Choose({ link, account }: { link: string; account: PendingAccount }) {
  const [password, setPassword] = useState('');
  const [slug, setSlug] = useState(account.slug ?? '');
  /** Alguien tomó su dirección mientras confirmaba el correo. */
  const [taken, setTaken] = useState(false);
  const form = useSubmit(async () => {
    try {
      const { url } = await signup.confirm({ link, password, ...(taken ? { slug } : {}) });
      location.replace(url);
      // Sin volver a habilitar el botón mientras el navegador cambia de página
      await new Promise(() => undefined);
    } catch (e) {
      if (asApiError(e).fields.slug) setTaken(true);
      throw e;
    }
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className={`${CARD} grid gap-5`}>
      <p>{account.institution ? t.helloTrial(account.institution) : t.helloTeacher}</p>
      {form.message && <Notice>{form.message}</Notice>}
      {taken && (
        <Field
          label={t.slug}
          hint={`${mainDomain()}/${slug || '…'}`}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={63}
          value={slug}
          error={form.fields.slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
        />
      )}
      <PasswordField
        label={t.password}
        hint={t.passwordHint(account.min_password)}
        autoComplete="new-password"
        value={password}
        error={form.fields.password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Button type="submit" disabled={form.busy} className="justify-self-start">
        {form.busy ? t.opening : t.open}
      </Button>
    </form>
  );
}

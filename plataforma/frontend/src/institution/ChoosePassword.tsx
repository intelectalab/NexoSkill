import { useEffect, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution, type Me, type NeedsCode, type Welcome } from './api';
import { texts } from './texts';

const t = texts.choose;

function Form({
  institution,
  welcome,
  link,
  onEnter,
  onBack,
}: {
  institution: Institution;
  welcome: Welcome;
  link: string | null;
  onEnter: (me: Me | NeedsCode) => void;
  onBack: () => void;
}) {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const form = useSubmit(async () => onEnter(await api.choosePassword(password, link)));

  return (
    <Card
      color={institution.brand_color}
      eyebrow={institution.name}
      title={t.title(welcome.first_name)}
    >
      {form.message && (
        <>
          <Notice>{form.message}</Notice>
          <Button look="plain" onClick={onBack}>
            {texts.back}
          </Button>
        </>
      )}
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p>{t.detail}</p>
        <Field
          label={t.password}
          hint={t.hint(welcome.min_password)}
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={form.fields.password}
          autoFocus
        />
        <Check checked={visible} onChange={(e) => setVisible(e.target.checked)}>
          {t.show}
        </Check>
        <Button type="submit" disabled={form.busy}>
          {t.submit}
        </Button>
      </form>
    </Card>
  );
}

/** Llega desde un correo: primero se comprueba que el enlace todavía sirva. */
export function ChooseWithLink({
  institution,
  link,
  onEnter,
  onBack,
}: {
  institution: Institution;
  link: string;
  onEnter: (me: Me | NeedsCode) => void;
  onBack: () => void;
}) {
  const [welcome, setWelcome] = useState<Welcome | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    let current = true;
    api.checkLink(link).then(
      (value) => current && setWelcome(value),
      (e: unknown) => current && setError(asApiError(e)),
    );
    return () => {
      current = false;
    };
  }, [link]);

  if (welcome) return <Form {...{ institution, welcome, link, onEnter, onBack }} />;
  return (
    <Card
      color={institution.brand_color}
      eyebrow={institution.name}
      title={error === null ? texts.loading : error.status === 0 ? t.failed : t.expired}
    >
      {error && (
        <>
          <Notice>{error.message}</Notice>
          <Button look="plain" onClick={onBack}>
            {texts.back}
          </Button>
        </>
      )}
    </Card>
  );
}

export function ChooseWithKey(props: {
  institution: Institution;
  welcome: Welcome;
  onEnter: (me: Me | NeedsCode) => void;
  onBack: () => void;
}) {
  return <Form {...props} link={null} />;
}

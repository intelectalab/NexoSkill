import { useState } from 'react';

import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Notice } from '../ui/Notice';
import { type PhoneSetup, SecondStep } from '../ui/SecondStep';
import { secondStep } from '../ui/secondStepTexts';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution, type Me } from './api';
import { texts } from './texts';

const t = texts.phone;

/** Quien administra la institución entra con su contraseña y con el código de su teléfono. */
export function PhoneCode({
  institution,
  setup,
  onEnter,
  onBack,
}: {
  institution: Institution;
  setup: PhoneSetup | null;
  onEnter: (me: Me) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState('');
  const form = useSubmit(async () => {
    try {
      onEnter(await api.confirm(code));
    } catch (e) {
      setCode('');
      throw e;
    }
  });
  const expired = form.code === 'LOGIN_EXPIRED';

  return (
    <Card owner={institution} title={setup ? secondStep.setupTitle : secondStep.title}>
      {form.message && <Notice>{form.message}</Notice>}
      {!expired && (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          {setup && <p>{t.why}</p>}
          <SecondStep setup={setup} code={code} onChange={setCode} error={form.fields.code} />
          <Button
            type="submit"
            disabled={form.busy || code.length !== 6}
            reason={code.length !== 6 && 'Escribe los 6 números del código.'}
          >
            {secondStep.enter}
          </Button>
        </form>
      )}
      {!setup && !expired && <p className="text-muted">{t.lost}</p>}
      <Button look="plain" onClick={onBack}>
        {texts.back}
      </Button>
    </Card>
  );
}

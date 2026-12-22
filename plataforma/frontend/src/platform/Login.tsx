import { Mail } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { PasswordField } from '../ui/PasswordField';
import { type PhoneSetup, SecondStep } from '../ui/SecondStep';
import { secondStep } from '../ui/secondStepTexts';
import { type Admin, api } from './api';
import { texts } from './texts';

const t = texts.login;

export function Login({ onEnter }: { onEnter: (admin: Admin) => void }) {
  const [step, setStep] = useState<'password' | 'code'>('password');
  const [setup, setSetup] = useState<PhoneSetup | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const startOver = () => {
    setStep('password');
    setSetup(null);
    setPassword('');
    setCode('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (step === 'code') {
        onEnter(await api.confirm(code));
        return;
      }
      setSetup(await api.login(email, password));
      setStep('code');
      setPassword('');
    } catch (e) {
      const failure = asApiError(e);
      setError(failure);
      setCode('');
      if (failure.code === 'LOGIN_EXPIRED') startOver();
    }
    setBusy(false);
  };

  const title = step === 'password' ? t.title : setup ? secondStep.setupTitle : secondStep.title;

  return (
    <Card owner={{ name: texts.brand }} title={title}>
      {step === 'password' && <p className="text-muted -mt-3 text-lg">{t.detail}</p>}
      {error && Object.keys(error.fields).length === 0 && <Notice>{error.message}</Notice>}
      <form onSubmit={(event) => void submit(event)} className="grid gap-5" noValidate>
        {step === 'password' ? (
          <>
            <Field
              label={t.email}
              icon={Mail}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={error?.fields.email}
              autoFocus
            />
            <PasswordField
              label={t.password}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={error?.fields.password}
            />
          </>
        ) : (
          <SecondStep setup={setup} code={code} onChange={setCode} error={error?.fields.code} />
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            disabled={busy || (step === 'code' && code.length !== 6)}
            className={step === 'password' ? 'min-h-14 w-full text-lg' : ''}
          >
            {step === 'password' ? t.submit : secondStep.enter}
          </Button>
          {step === 'code' && (
            <Button
              look="plain"
              onClick={() => {
                setError(null);
                startOver();
              }}
            >
              {t.back}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

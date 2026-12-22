import { type FormEvent, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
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
    <main className="mx-auto grid max-w-md gap-6 px-4 py-10">
      <header className="grid gap-2">
        <p className="text-brand-ink text-lg font-bold">{texts.brand}</p>
        <h1 className="text-3xl font-bold">{title}</h1>
      </header>
      {error && Object.keys(error.fields).length === 0 && <Notice>{error.message}</Notice>}
      <form onSubmit={(event) => void submit(event)} className="grid gap-5" noValidate>
        {step === 'password' ? (
          <>
            <Field
              label={t.email}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={error?.fields.email}
              autoFocus
            />
            <Field
              label={t.password}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={error?.fields.password}
            />
          </>
        ) : (
          <SecondStep setup={setup} code={code} onChange={setCode} error={error?.fields.code} />
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy || (step === 'code' && code.length !== 6)}>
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
    </main>
  );
}

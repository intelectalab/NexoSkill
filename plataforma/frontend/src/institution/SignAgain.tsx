import { useContext, useState } from 'react';

import { ApiError, asApiError } from '../http';
import { hrefOf } from '../router';
import { TemplateContext } from '../template';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { PasswordField } from '../ui/PasswordField';
import { type PhoneSetup, SecondStep } from '../ui/SecondStep';
import { saveTexts } from '../ui/saveTexts';
import { useSubmit } from '../ui/useSubmit';
import { api, type Me } from './api';

const t = saveTexts.sign;

/** La sesión venció al guardar: se ingresa aquí mismo, sin salir de la pantalla ni perder lo escrito. */
export function SignAgain({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { me } = useContext(TemplateContext);
  const [identifier, setIdentifier] = useState(me?.email ?? '');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<{ setup: PhoneSetup | null } | null>(null);
  const [code, setCode] = useState('');

  const entered = async (next: Me) => {
    // Lo escrito es de otra persona: no se guarda a nombre de quien ingresó
    if (me && next.id !== me.id) {
      await api.signOut().catch(() => undefined);
      setStep(null);
      setPassword('');
      throw new ApiError(0, 'ANOTHER', t.another);
    }
    // Quien tiene dos roles entra con el primero: sigue con el que estaba usando
    if (me && next.role !== me.role) await api.turn(me.role);
    onDone();
  };
  const form = useSubmit(async () => {
    if (step)
      return entered(
        await api.confirm(code).catch((e: unknown) => {
          // Pasó mucho tiempo con el código: se vuelve a la contraseña
          if (asApiError(e).code === 'LOGIN_EXPIRED') setStep(null);
          throw e;
        }),
      );
    const next = await api.signIn(identifier, password);
    if ('choose_password' in next) throw new ApiError(0, 'CHOOSE', t.choose);
    if ('second_step' in next) {
      setStep({ setup: next.setup });
      return;
    }
    await entered(next);
  });
  const elsewhere = useSubmit(async () => {
    const next = await api.me();
    if (next === null) throw new ApiError(0, 'NOT_YET', t.notYet);
    // Aquí no se cierra la sesión: es de otra pestaña
    if (me && next.id !== me.id) throw new ApiError(0, 'ANOTHER', t.another);
    await entered(next);
  });
  const problem = form.message ?? elsewhere.message;
  return (
    <Dialog title={t.title} onClose={onClose} autosaved>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p>{t.detail}</p>
        {problem && <Notice>{problem}</Notice>}
        {step ? (
          <SecondStep setup={step.setup} code={code} error={form.fields.code} onChange={setCode} />
        ) : (
          <>
            {me?.email ? (
              <p>
                {t.as} <strong className="break-all">{me.email}</strong>
              </p>
            ) : (
              <Field
                label={t.who}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                error={form.fields.identifier}
              />
            )}
            <PasswordField
              label={t.password}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={form.fields.password ?? (me?.email ? form.fields.identifier : undefined)}
            />
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.submit}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
        {!step && (
          <div className="border-line grid gap-3 border-t pt-4">
            <p className="text-muted">{t.other}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <a
                href={hrefOf('/')}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-ink flex min-h-11 items-center font-semibold underline"
              >
                {t.tab}
              </a>
              <Button look="plain" disabled={elsewhere.busy} onClick={elsewhere.run}>
                {t.ready}
              </Button>
            </div>
          </div>
        )}
      </form>
    </Dialog>
  );
}

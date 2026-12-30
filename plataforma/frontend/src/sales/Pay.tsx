import { type ReactNode, useEffect, useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { ApiError, asApiError } from '../http';
import { card } from '../participation/common';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { money, type PayForm, type PayResult, type PaySource, sales, shop } from './api';
import { challenge, device, openForm, type Token } from './checkout';
import { texts } from './texts';

const t = texts.pay;

/** Un enlace que carga la página entera: al salir de aquí, el programa de Culqi deja de estar. */
export function Out({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      href={hrefOf(to)}
      className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
    >
      {children}
    </a>
  );
}

/** Pagar una orden con tarjeta o Yape. */
export function Pay({ id }: { id: string }) {
  const say = useSay();
  // Cuántas cuotas seguidas se pagan de una vez
  const parts = Number(new URLSearchParams(location.search).get('cuotas')) || 1;
  const [returned, setReturned] = useState(cameBack);
  if (returned)
    return (
      <section className="grid max-w-2xl gap-6">
        <PageTitle>{t.title}</PageTitle>
        <Back
          ask={() => shop.back(id)}
          leave={() => shop.leave(id, parts)}
          onFree={() => setReturned(false)}
        >
          <h2 className="text-2xl font-bold">{t.paid}</h2>
          <p className="text-lg">{t.paidDetail}</p>
          <Out to="/cursos">{say(t.enterMany)}</Out>
        </Back>
        <Out to="/catalogo/compras">{t.purchases}</Out>
      </section>
    );
  return <PayHere id={id} parts={parts} />;
}

/** Volvió de la página de Mercado Pago. */
export const cameBack = () => new URLSearchParams(location.search).has('volver');

/** Cómo quedó el pago al volver. Si no llegó a pagar, sigue en el mismo cobro. */
export function Back({
  ask,
  leave,
  onFree,
  children,
}: {
  ask: () => Promise<PayResult>;
  leave: () => Promise<string>;
  /** No se cobró nada: puede empezar otra vez. */
  onFree: () => void;
  children: ReactNode;
}) {
  const [tries, setTries] = useState(0);
  const [result, error] = useLoad(ask, String(tries));
  const again = useSubmit(async () => location.assign(await leave()));
  if (result?.status === 'PAID')
    return (
      <div role="status" className={card}>
        {children}
      </div>
    );
  if (result === null) return error ? <Notice>{error}</Notice> : <p role="status">{t.checking}</p>;
  const free = result.status === 'FAILED';
  return (
    <div className={card}>
      <h2 className="text-2xl font-bold">{free ? t.failed : t.awayUnknown}</h2>
      {!free && <p>{t.awayUnknownDetail}</p>}
      {result.message && <Notice>{result.message}</Notice>}
      {(again.message ?? again.fields.order) && (
        <Notice>{again.message ?? again.fields.order}</Notice>
      )}
      <div className="flex flex-wrap gap-3">
        <Button disabled={again.busy} onClick={free ? onFree : again.run}>
          {t.again}
        </Button>
        {!free && (
          <Button look="plain" onClick={() => setTries((n) => n + 1)}>
            {t.recheck}
          </Button>
        )}
      </div>
    </div>
  );
}

function PayHere({ id, parts }: { id: string; parts: number }) {
  const say = useSay();
  const [form, error] = useLoad((signal) => shop.payForm(id, parts, signal), id);
  return (
    <section className="grid max-w-2xl gap-6">
      <PageTitle>{t.title}</PageTitle>
      <Loaded value={form} error={error}>
        {(form) => (
          <Checkout
            form={form}
            send={(source) => shop.pay(id, source, parts)}
            leave={() => shop.leave(id, parts)}
            paid={
              <>
                <h2 className="text-2xl font-bold">{t.paid}</h2>
                <p className="text-lg">{form.plan ? t.planPaid : t.paidDetail}</p>
                <Out
                  to={
                    form.plan
                      ? '/catalogo/compras'
                      : form.course_id
                        ? `/cursos/${form.course_id}`
                        : '/cursos'
                  }
                >
                  {say(form.plan ? t.seePlan : form.course_id ? t.enter : t.enterMany)}
                </Out>
              </>
            }
            unknown={
              <>
                <h2 className="text-2xl font-bold">{t.unknown}</h2>
                <p className="text-lg">{t.unknownDetail}</p>
              </>
            }
          >
            <h2 className="text-xl font-bold break-words">{form.title}</h2>
            <p className="text-muted">{texts.number(form.number)}</p>
          </Checkout>
        )}
      </Loaded>
      <Out to="/catalogo/compras">{t.purchases}</Out>
    </section>
  );
}

/** La institución comprueba que conectó bien su cuenta, con llaves de prueba. */
export function TestPay() {
  const say = useSay();
  const [loaded, error] = useLoad(sales.online, 'online');
  const account = loaded?.data;
  return (
    <section className="grid max-w-2xl gap-6">
      <PageTitle>{t.testTitle}</PageTitle>
      <Loaded value={loaded} error={error}>
        {() =>
          account && !account.live ? (
            <Checkout
              form={{
                public_key: account.public_key,
                cents: 300,
                total: '3.00',
                title: t.testTitle,
                email: '',
                first_name: '',
                last_name: '',
              }}
              send={sales.testPay}
              paid={
                <>
                  <h2 className="text-2xl font-bold">{t.testPaid}</h2>
                  <p className="text-lg">{say(t.testNext)}</p>
                </>
              }
              unknown={<Notice>{t.testUnknown}</Notice>}
            >
              <p>{t.testAbout}</p>
            </Checkout>
          ) : (
            <p className="text-lg">{account ? say(texts.online.liveNow) : texts.online.where}</p>
          )
        }
      </Loaded>
      <Out to="/ventas/precios">{t.prices}</Out>
    </section>
  );
}

type Step = 'ready' | 'opening' | 'charging' | 'asking' | 'paid' | 'unknown';

/** El monto, el botón y lo que pasó. Sirve para una orden, un mes o una prueba. */
export function Checkout({
  form,
  send,
  leave,
  paid,
  unknown,
  children,
}: {
  form: Omit<PayForm, 'number' | 'course_id' | 'plan'>;
  send: (source: PaySource) => Promise<PayResult>;
  /** A dónde ir, si se paga en la página de Mercado Pago. */
  leave?: () => Promise<string>;
  paid: ReactNode;
  unknown: ReactNode;
  children: ReactNode;
}) {
  const [step, setStep] = useState<Step>('ready');
  const [problem, setProblem] = useState<string | null>(null);
  const working = step === 'charging' || step === 'asking';

  // Cerrar la pestaña a mitad del pago deja la duda de si se cobró
  useEffect(() => {
    if (!working) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [working]);

  const stop = (message: string) => {
    setProblem(message);
    setStep('ready');
  };
  const charge = async (token: Token) => {
    setProblem(null);
    setStep('charging');
    try {
      const source = { ...token, device: await device(form.public_key) };
      let result = await send(source);
      if (result.status === 'CHALLENGE') {
        setStep('asking');
        const answer = await challenge(form, token);
        if (!answer) return stop(t.notYou);
        setStep('charging');
        result = await send({ ...source, challenge: answer });
      }
      if (result.status === 'PAID') setStep('paid');
      else if (result.status === 'UNKNOWN') setStep('unknown');
      // Que lo pida otra vez después de comprobarlo es que el banco no lo aceptó
      else stop(result.message ?? t.failed);
    } catch (e) {
      // Un aviso del servidor es claro; si la que se cortó fue la conexión, puede haberse cobrado
      if (e instanceof ApiError && e.status >= 400 && e.status < 500)
        stop(Object.values(e.fields)[0] ?? e.message);
      else setStep('unknown');
    }
  };
  const away = form.away === true && leave !== undefined;
  const start = async () => {
    setProblem(null);
    setStep('opening');
    if (away) {
      try {
        location.assign(await leave());
      } catch (e) {
        const { fields, message } = asApiError(e);
        stop(Object.values(fields)[0] ?? message);
      }
      return;
    }
    try {
      await openForm(form, {
        token: (token) => void charge(token),
        error: (message) => stop(message ?? t.failed),
      });
      setStep('ready');
    } catch {
      stop(t.noForm);
    }
  };

  if (step === 'paid' || step === 'unknown')
    return (
      <div role="status" className={card}>
        {step === 'paid' ? paid : unknown}
      </div>
    );
  return (
    <div className={card}>
      {children}
      <p className="text-3xl font-bold">{money(form.total)}</p>
      {problem && <Notice>{problem}</Notice>}
      <p role="status" className={step === 'ready' ? 'sr-only' : 'font-semibold'}>
        {step === 'opening' && (away ? t.leaving : t.loading)}
        {step === 'charging' && t.charging}
        {step === 'asking' && t.asking}
      </p>
      <Button
        className="justify-self-start"
        disabled={step !== 'ready'}
        onClick={() => void start()}
      >
        {away ? t.away(money(form.total)) : t.pay(money(form.total))}
      </Button>
      <p className="text-muted">{away ? t.awayAbout : t.secure}</p>
    </div>
  );
}

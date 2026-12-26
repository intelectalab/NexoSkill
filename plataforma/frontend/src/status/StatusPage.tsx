import { useEffect, useState } from 'react';

import { fetchStatus, type Status } from './api';
import { texts } from './texts';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; status: Status };

/** Cuando no hay sitio que la rodee: una dirección que no es nuestra o un servidor que no responde. */
export function StatusPage() {
  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-4 py-10">
      <header className="grid gap-2">
        <p className="text-brand-ink text-lg font-bold">NexoSkill</p>
        <h1 className="text-3xl font-bold text-balance">{texts.title}</h1>
      </header>
      <Services />
    </main>
  );
}

export function Services() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchStatus(controller.signal).then(
      (status) => setState({ kind: 'ready', status }),
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const retry = () => {
    setState({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  const summary =
    state.kind === 'loading'
      ? texts.loading
      : state.kind === 'error'
        ? texts.noServer
        : state.status.ok
          ? texts.allOk
          : texts.someDown;

  return (
    <div className="grid gap-6">
      <p role="status" className="text-muted text-lg">
        {summary}
      </p>

      {state.kind === 'ready' && (
        <ul className="divide-line border-line divide-y border-y">
          {state.status.services.map((service) => {
            const [name, detail] = texts.services[service.code] ?? [service.code, ''];
            return (
              <li
                key={service.code}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 py-4"
              >
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold">{name}</h2>
                  <p className="text-muted">{detail}</p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 font-semibold ${
                    service.ok ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad'
                  }`}
                >
                  <span aria-hidden="true">{service.ok ? '✓' : '✕'}</span>{' '}
                  {service.ok ? texts.ok : texts.down}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        onClick={retry}
        disabled={state.kind === 'loading'}
        className="bg-brand rounded-button min-h-12 justify-self-start px-6 font-semibold text-white hover:brightness-110 disabled:opacity-50"
      >
        {texts.retry}
      </button>
    </div>
  );
}

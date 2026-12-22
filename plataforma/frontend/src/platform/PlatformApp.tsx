import { useCallback, useEffect, useState } from 'react';

import { usePath } from '../router';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { type Admin, api } from './api';
import { Header } from './Header';
import { Institutions } from './Institutions';
import { LandingEditor } from './LandingEditor';
import { Login } from './Login';
import { texts } from './texts';

type State = { kind: 'loading' | 'error' | 'out' } | { kind: 'in'; admin: Admin };

export function PlatformApp() {
  const path = usePath();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const leave = useCallback(() => setState({ kind: 'out' }), []);

  useEffect(() => {
    let current = true;
    const update = (next: State) => {
      if (current) setState(next);
    };
    api.session().then(
      (admin) => update(admin ? { kind: 'in', admin } : { kind: 'out' }),
      () => update({ kind: 'error' }),
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  if (state.kind === 'in')
    return (
      <>
        <Header admin={state.admin} onLeave={leave} />
        {path === '/portada' ? <LandingEditor onLeave={leave} /> : <Institutions onLeave={leave} />}
      </>
    );
  if (state.kind === 'out') return <Login onEnter={(admin) => setState({ kind: 'in', admin })} />;

  return (
    <main className="mx-auto grid max-w-md justify-items-start gap-4 px-4 py-10">
      {state.kind === 'loading' ? (
        <p role="status">{texts.loading}</p>
      ) : (
        <>
          <Notice>{texts.noServer}</Notice>
          <Button
            onClick={() => {
              setState({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            {texts.retry}
          </Button>
        </>
      )}
    </main>
  );
}

import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

import { CertificatePage, codeIn } from '../certificates/CertificatePage';
import { asApiError } from '../http';
import { usePath } from '../router';
import { applyBrand } from '../theme/brand';
import { applyLevel } from '../theme/level';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import type { PhoneSetup } from '../ui/SecondStep';
import { api, type Institution, type Me, type NeedsCode, type Welcome } from './api';
import { ChooseWithKey, ChooseWithLink } from './ChoosePassword';
import { Forgot } from './Forgot';
import { Home } from './Home';
import { PhoneCode } from './PhoneCode';
import { SignIn } from './SignIn';
import { texts } from './texts';

type State =
  | { kind: 'loading' | 'missing' | 'suspended' | 'error' }
  | { kind: 'ready'; institution: Institution };

type View =
  | { kind: 'sign-in' | 'forgot' }
  | { kind: 'link'; link: string }
  | { kind: 'key'; welcome: Welcome }
  | { kind: 'code'; setup: PhoneSetup | null }
  | { kind: 'home'; me: Me };

const problems: Record<string, State> = {
  INSTITUTION_NOT_FOUND: { kind: 'missing' },
  INSTITUTION_SUSPENDED: { kind: 'suspended' },
};

/** Los correos apuntan a /activar#… y /restablecer#… */
function linkFromAddress(): string | null {
  const isAccess = location.pathname === '/activar' || location.pathname === '/restablecer';
  return isAccess && location.hash.length > 1 ? location.hash.slice(1) : null;
}

export function InstitutionPage() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [view, setView] = useState<View>({ kind: 'sign-in' });
  const [attempt, setAttempt] = useState(0);
  const code = codeIn(usePath());

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      const link = linkFromAddress();
      const [institution, me] = await Promise.all([
        api.institution(controller.signal),
        link === null ? api.me() : null,
      ]);
      if (controller.signal.aborted) return;
      document.title = institution.name;
      applyBrand(institution.brand_color);
      if (link !== null) setView({ kind: 'link', link });
      else if (me) setView({ kind: 'home', me });
      setState({ kind: 'ready', institution });
    };
    load().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setState(problems[asApiError(error).code ?? ''] ?? { kind: 'error' });
    });
    return () => controller.abort();
  }, [attempt]);

  const level = state.kind === 'ready' ? state.institution.level : null;
  const staff = view.kind === 'home' && view.me.role !== 'STUDENT';
  useLayoutEffect(() => {
    if (level !== null) applyLevel(level, staff);
  }, [level, staff]);

  // El enlace ya se usó o no sirve: que no quede en la dirección ni en el historial.
  const go = useCallback((next: View) => {
    if (location.pathname === '/activar' || location.pathname === '/restablecer')
      history.replaceState(null, '', '/');
    setView(next);
  }, []);
  const toSignIn = useCallback(() => go({ kind: 'sign-in' }), [go]);

  if (state.kind === 'loading') {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <p role="status">{texts.loading}</p>
      </main>
    );
  }

  if (state.kind !== 'ready') {
    const [title = '', detail] = texts.states[state.kind];
    return (
      <Card title={title}>
        <p className="text-muted text-lg">{detail}</p>
        {state.kind === 'error' && (
          <Button
            onClick={() => {
              setState({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            {texts.retry}
          </Button>
        )}
      </Card>
    );
  }

  const { institution } = state;
  const enter = (next: Me | NeedsCode) =>
    go('second_step' in next ? { kind: 'code', setup: next.setup } : { kind: 'home', me: next });

  // La abre cualquiera, con cuenta o sin ella
  if (code !== null)
    return (
      <CertificatePage
        key={code}
        code={code}
        logo={institution.logo}
        signedIn={view.kind === 'home' && view.me.role === 'STUDENT'}
      />
    );

  switch (view.kind) {
    case 'home':
      return (
        <Home
          institution={institution}
          me={view.me}
          onLeave={toSignIn}
          onLogo={(logo) => setState({ kind: 'ready', institution: { ...institution, logo } })}
          onLook={(look) => {
            applyBrand(look.brand_color);
            setState({ kind: 'ready', institution: { ...institution, ...look } });
          }}
        />
      );
    case 'link':
      return (
        <ChooseWithLink
          institution={institution}
          link={view.link}
          onEnter={enter}
          onBack={toSignIn}
        />
      );
    case 'key':
      return (
        <ChooseWithKey
          institution={institution}
          welcome={view.welcome}
          onEnter={enter}
          onBack={toSignIn}
        />
      );
    case 'code':
      return (
        <PhoneCode institution={institution} setup={view.setup} onEnter={enter} onBack={toSignIn} />
      );
    case 'forgot':
      return <Forgot institution={institution} onBack={toSignIn} />;
    case 'sign-in':
      return (
        <SignIn
          institution={institution}
          onEnter={enter}
          onChoose={(welcome) => go({ kind: 'key', welcome })}
          onForgot={() => go({ kind: 'forgot' })}
        />
      );
  }
}

import { useCallback, useEffect, useState } from 'react';

import { platformLeads } from '../leads/api';
import { Leads } from '../leads/Leads';
import { texts as leads } from '../leads/texts';
import { landingUrl } from '../place';
import { usePath } from '../router';
import { platformBook, platformDesk } from '../support/api';
import { Complaints } from '../support/Complaints';
import { Desk } from '../support/Desk';
import { BOOK_PATH, texts as support } from '../support/texts';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { TextFiles } from '../ui/text/place';
import { platformTools, TextToolsContext } from '../ui/text/upload';
import { type Admin, api } from './api';
import { Header } from './Header';
import { Institutions } from './Institutions';
import { LandingEditor } from './LandingEditor';
import { Login } from './Login';
import { Posts } from './Posts';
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

  const page = () => {
    if (path === '/portada') return <LandingEditor onLeave={leave} />;
    if (path === '/blog') return <Posts />;
    if (path === '/prospectos')
      return (
        <main className="mx-auto grid max-w-4xl gap-6 px-4 py-8">
          <h1 className="text-3xl font-bold">{leads.title}</h1>
          <Leads api={platformLeads} whose="platform" />
        </main>
      );
    if (/^\/soporte(\/|$)/.test(path))
      return (
        <main className="mx-auto max-w-4xl px-4 py-8">
          <TextFiles value="/api/v1/platform/support/files/">
            <Desk
              api={platformDesk}
              about={support.desk.platform}
              ticketId={path.split('/')[2] || undefined}
            />
          </TextFiles>
        </main>
      );
    if (path === '/reclamaciones')
      return (
        <main className="mx-auto max-w-4xl px-4 py-8">
          <Complaints
            api={platformBook}
            about={support.complaints.platform}
            link={`${landingUrl()}${BOOK_PATH.slice(1)}`}
          />
        </main>
      );
    return <Institutions onLeave={leave} />;
  };

  if (state.kind === 'in')
    return (
      <>
        <Header admin={state.admin} onLeave={leave} />
        <TextToolsContext value={platformTools}>{page()}</TextToolsContext>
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

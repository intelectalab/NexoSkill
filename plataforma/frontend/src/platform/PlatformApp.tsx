import { useCallback, useEffect, useState } from 'react';

import { platformLeads } from '../leads/api';
import { Leads } from '../leads/Leads';
import { texts as leads } from '../leads/texts';
import { landingUrl } from '../place';
import { navigate, usePath } from '../router';
import { platformBook, platformDesk } from '../support/api';
import { Complaints } from '../support/Complaints';
import { Desk } from '../support/Desk';
import { BOOK_PATH, texts as support } from '../support/texts';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { TextFiles } from '../ui/text/place';
import { platformTools, TextToolsContext } from '../ui/text/upload';
import { type Admin, api } from './api';
import { Activate } from './Activate';
import { ClientForm } from './ClientForm';
import { Clients } from './Clients';
import { Credits } from './Credits';
import { Header, pageAt, pagesOf } from './Header';
import { Institutions } from './Institutions';
import { LandingEditor } from './LandingEditor';
import { Login } from './Login';
import { Money } from './Money';
import { OneClient } from './OneClient';
import { Plans } from './Plans';
import { Posts } from './Posts';
import { TeacherAccounts } from './TeacherAccounts';
import { Team } from './Team';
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

  const admin = state.kind === 'in' ? state.admin : null;
  const allowed = admin ? pagesOf(admin).map(([to]) => to) : [];
  const first = allowed[0];
  const lost = first !== undefined && !allowed.includes(pageAt(path));
  // «/» son las instituciones: quien no las ve empieza en lo suyo
  useEffect(() => {
    if (lost) navigate(first, { replace: true });
  }, [lost, first]);

  const page = (me: Admin) => {
    if (first === undefined)
      return <p className="mx-auto max-w-4xl px-4 py-8 text-lg">{texts.nothing}</p>;
    if (lost) return null;
    if (path === '/equipo')
      return (
        <main className="mx-auto max-w-5xl px-4 py-8">
          <Team admin={me} />
        </main>
      );
    const wide = 'mx-auto max-w-7xl px-4 py-8';
    if (path === '/planes')
      return (
        <main className={wide}>
          <Plans edits={me.permissions.includes('plans')} />
        </main>
      );
    if (path === '/creditos-ia')
      return (
        <main className={wide}>
          <Credits
            sets={me.permissions.includes('plans')}
            charges={me.permissions.includes('billing')}
          />
        </main>
      );
    if (path === '/docentes')
      return (
        <main className={wide}>
          <TeacherAccounts />
        </main>
      );
    if (path === '/cobros')
      return (
        <main className={wide}>
          <Money />
        </main>
      );
    if (/^\/uso(\/|$)/.test(path)) {
      const id = path.split('/')[2];
      return (
        <main className={wide}>{id ? <OneClient key={id} id={id} admin={me} /> : <Clients />}</main>
      );
    }
    if (path === '/portada') return <LandingEditor onLeave={leave} />;
    if (path === '/blog') return <Posts />;
    if (/^\/prospectos(\/|$)/.test(path))
      return (
        <main className="mx-auto max-w-7xl px-4 py-8">
          <Leads
            api={platformLeads}
            whose="platform"
            title={leads.crm}
            makeClient={
              me.permissions.includes('institutions.edit')
                ? (lead, trial, onDone, onClose) => (
                    <ClientForm lead={lead} trial={trial} onDone={onDone} onClose={onClose} />
                  )
                : null
            }
          />
        </main>
      );
    if (/^\/soporte(\/|$)/.test(path))
      return (
        <main className="mx-auto max-w-7xl px-4 py-8">
          <TextFiles value="/api/v1/platform/support/files/">
            <Desk
              api={platformDesk}
              about={support.desk.platform}
              ticketId={path.split('/')[2] || undefined}
              setsUp={me.permissions.includes('support.setup')}
              reports={me.permissions.includes('support.all')}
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
    return (
      <Institutions
        edits={me.permissions.includes('institutions.edit')}
        sells={me.permissions.includes('leads')}
        onLeave={leave}
      />
    );
  };

  if (path === '/activar') return <Activate />;
  if (state.kind === 'in')
    return (
      <>
        <Header admin={state.admin} onLeave={leave} />
        <TextToolsContext value={platformTools}>{page(state.admin)}</TextToolsContext>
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

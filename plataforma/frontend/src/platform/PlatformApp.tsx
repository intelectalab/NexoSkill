import { useCallback, useEffect, useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { platformLeads } from '../leads/api';
import { Leads } from '../leads/Leads';
import { texts as leads } from '../leads/texts';
import { landingUrl } from '../place';
import { navigate, usePath } from '../router';
import { Services } from '../status/StatusPage';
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
import { ClientList } from './ClientList';
import { ClientPage } from './ClientPage';
import { Dashboard } from './Dashboard';
import { clientsTexts } from './clientsTexts';
import { Institutions } from './Institutions';
import { LandingEditor } from './LandingEditor';
import { Login } from './Login';
import { pageAt, pagesOf } from './menu';
import { Money } from './Money';
import { OneClient } from './OneClient';
import { Plans } from './Plans';
import { StylePage } from './StylePage';
import { News } from './News';
import { PlanCoupons } from './PlanCoupons';
import { HelpArticles } from './HelpArticles';
import { Posts } from './Posts';
import { Renewals } from './Renewals';
import { Shell } from './Shell';
import { TeacherAccounts } from './TeacherAccounts';
import { Team } from './Team';
import { TeamAudit } from './TeamAudit';
import { TeamTasks } from './TeamTasks';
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
  const current = pageAt(path);
  const lost = admin !== null && !pagesOf(admin).some((page) => page.path === current);
  // El panel lo ve todo el equipo: ahí vuelve quien abre algo que su rol no deja ver
  useEffect(() => {
    if (lost) navigate('/', { replace: true });
  }, [lost]);

  const page = (me: Admin) => {
    if (lost) return null;
    if (path === '/equipo')
      return (
        <main className="mx-auto max-w-5xl px-4 py-8">
          <Team admin={me} />
        </main>
      );
    const wide = 'mx-auto max-w-7xl px-4 py-8';
    if (path === '/clientes')
      return (
        <main className={wide}>
          <ClientList creates={me.permissions.includes('institutions.edit')} />
        </main>
      );
    if (path.startsWith('/clientes/')) {
      const id = path.split('/')[2] ?? '';
      return (
        <main className={wide}>
          <ClientPage key={id} id={id} admin={me} />
        </main>
      );
    }
    if (path === '/tareas')
      return (
        <main className={wide}>
          <TeamTasks />
        </main>
      );
    if (path === '/renovaciones')
      return (
        <main className={wide}>
          <Renewals />
        </main>
      );
    if (path === '/auditoria')
      return (
        <main className={wide}>
          <TeamAudit />
        </main>
      );
    if (path === '/estado')
      return (
        <main className="mx-auto grid max-w-4xl gap-6 px-4 py-8">
          <PageTitle>{clientsTexts.status}</PageTitle>
          <Services />
        </main>
      );
    if (/^\/instituciones\/[^/]+$/.test(path) && me.permissions.includes('institutions.edit'))
      return <StylePage key={path} id={path.split('/')[2] ?? ''} />;
    if (path === '/instituciones')
      return (
        <Institutions
          edits={me.permissions.includes('institutions.edit')}
          sells={me.permissions.includes('leads')}
          onLeave={leave}
        />
      );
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
    if (path === '/ayuda') return <HelpArticles />;
    if (path === '/novedades') return <News />;
    if (path === '/cupones') return <PlanCoupons edits={me.permissions.includes('plans')} />;
    if (/^\/prospectos(\/|$)/.test(path))
      return (
        <main className="mx-auto max-w-7xl px-4 py-8">
          <Leads
            api={platformLeads}
            whose="platform"
            title={leads.crm}
            makeClient={
              me.permissions.includes('institutions.edit') || me.permissions.includes('trials')
                ? (lead, trial, onDone, onClose) => (
                    <ClientForm
                      lead={lead}
                      // Ventas solo da pruebas
                      trial={trial || !me.permissions.includes('institutions.edit')}
                      onDone={onDone}
                      onClose={onClose}
                    />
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
      <main className={wide}>
        <Dashboard admin={me} onLeave={leave} />
      </main>
    );
  };

  if (path === '/activar') return <Activate />;
  if (state.kind === 'in')
    return (
      <Shell admin={state.admin} current={current} onLeave={leave}>
        <TextToolsContext value={platformTools}>{page(state.admin)}</TextToolsContext>
      </Shell>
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

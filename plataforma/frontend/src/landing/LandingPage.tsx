import { lazy, Suspense, useEffect, useState } from 'react';

import { usePath } from '../router';
import { StatusPage } from '../status/StatusPage';
import { rememberUtm } from '../utm';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { dataInPage, fetchLanding, type Landing, withPlans } from './api';
import { Ask } from './Ask';
import { Article, PostList } from './BlogPage';
import { AboutPage, BrandPage, ContactPage, HelpPage, RecoverPage } from './CompanyPages';
import { Enter } from './Enter';
import { Frame } from './Frame';
import { useHead } from './head';
import { LandingView } from './LandingView';
import { headOf, opens, pageAt, pages, solutionAt } from './pages';
import { GoButton, WIDE } from './parts';
import { JoinPage } from './JoinPage';
import { HowPage, PlansPage, PlatformPage, VideosPage } from './ProductPages';
import { SolutionList, SolutionPage } from './SolutionPages';
import { texts } from './texts';

// Traen piezas grandes que el resto del sitio no usa
const ActivitiesPage = lazy(() =>
  import('./ActivitiesPage').then((m) => ({ default: m.ActivitiesPage })),
);
const services = () => import('./ServicePages');
const LegalPage = lazy(() => services().then((m) => ({ default: m.LegalPage })));
const SiteBook = lazy(() => services().then((m) => ({ default: m.SiteBook })));
const SiteStatus = lazy(() => services().then((m) => ({ default: m.SiteStatus })));
const CertificateFinder = lazy(() => services().then((m) => ({ default: m.CertificateFinder })));

/** El sitio de ventas de NexoSkill: la portada y sus páginas, con la misma cabecera y el mismo pie. */
export function LandingPage() {
  const [ready] = useState(dataInPage);
  // Quien llega de un anuncio puede escribir después de ver varias páginas
  useEffect(() => rememberUtm(), []);
  return ready ? <Site landing={withPlans(ready)} /> : <Load />;
}

function Load() {
  const [attempt, setAttempt] = useState(0);
  const [landing, error] = useLoad(fetchLanding, String(attempt));
  const path = usePath();
  if (landing) return <Site landing={withPlans(landing)} />;
  // Justo cuando algo falla es cuando más se consulta
  if (error !== null && path === pages.status) return <StatusPage />;
  return (
    <main className="site bg-surface text-ink grid min-h-dvh place-content-center gap-4 p-6 font-sans">
      {error === null ? (
        <p role="status">{texts.loading}</p>
      ) : (
        <>
          <Notice>{error}</Notice>
          <Button onClick={() => setAttempt((n) => n + 1)}>{texts.retry}</Button>
        </>
      )}
    </main>
  );
}

function Site({ landing }: { landing: Landing }) {
  const path = usePath().replace(/(.)\/$/, '$1');
  return (
    <Frame landing={landing}>
      <Suspense
        fallback={
          <p role="status" className={`${WIDE} min-h-dvh py-24`}>
            {texts.loading}
          </p>
        }
      >
        {path.startsWith(`${pages.blog}/`) ? (
          <Article slug={path.slice(pages.blog.length + 1)} landing={landing} />
        ) : (
          <Page key={path} landing={landing} path={path} />
        )}
      </Suspense>
    </Frame>
  );
}

function Page({ landing, path }: { landing: Landing; path: string }) {
  const kind = solutionAt(path);
  const page = pageAt(path);
  const open = kind !== null || (page !== null && opens(landing, page));
  const head = open ? headOf(path, landing) : { title: texts.lost.title, description: '' };
  useHead(
    page === 'home' ? `${texts.brand}: ${landing.title}` : `${head.title} · ${texts.brand}`,
    head.description,
  );
  const props = { landing, ...head };
  if (kind) return <SolutionPage landing={landing} kind={kind} />;
  if (open)
    switch (page) {
      case 'home':
        return <LandingView landing={landing} />;
      case 'solutions':
        return <SolutionList {...props} />;
      case 'how':
        return <HowPage {...props} />;
      case 'platform':
        return <PlatformPage {...props} />;
      case 'videos':
        return <VideosPage {...props} />;
      case 'activities':
        return <ActivitiesPage {...props} />;
      case 'plans':
        return <PlansPage {...props} />;
      case 'blog':
        return <PostList {...props} />;
      case 'about':
        return <AboutPage {...props} />;
      case 'brand':
        return <BrandPage {...props} />;
      case 'contact':
        return <ContactPage {...props} />;
      case 'help':
        return <HelpPage {...props} />;
      case 'signIn':
        return <Enter {...props} />;
      case 'recover':
        return <RecoverPage {...props} />;
      case 'demo':
        return <Ask {...props} origin="DEMO" />;
      case 'trial':
        return <Ask {...props} origin="TRIAL" />;
      case 'teachers':
        return <Ask {...props} origin="TEACHER" />;
      case 'join':
        return <JoinPage />;
      case 'terms':
      case 'privacy':
        return <LegalPage title={head.title} text={landing[page] ?? ''} />;
      case 'book':
        return <SiteBook {...props} />;
      case 'certificate':
        return <CertificateFinder {...props} />;
      case 'status':
        return <SiteStatus {...props} />;
    }
  return (
    <section className={`${WIDE} grid justify-items-start gap-4 py-24`}>
      <h1 className="text-4xl font-bold tracking-[-0.035em]">{texts.lost.title}</h1>
      <p className="text-muted">{texts.lost.text}</p>
      <GoButton to={pages.home}>{texts.lost.back}</GoButton>
    </section>
  );
}

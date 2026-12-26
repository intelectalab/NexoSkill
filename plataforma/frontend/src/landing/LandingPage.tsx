import { useEffect, useState } from 'react';

import { usePath } from '../router';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { fetchLanding, type Landing } from './api';
import { Article, PostList } from './BlogPage';
import { Ask } from './Ask';
import { Enter } from './Enter';
import { Frame } from './Frame';
import { LandingView } from './LandingView';
import { opens, pages, sectionAt } from './pages';
import { GoButton, WIDE } from './parts';
import { texts } from './texts';

/** El sitio de ventas de NexoSkill: la portada y sus páginas, con la misma cabecera y el mismo pie. */
export function LandingPage() {
  const [attempt, setAttempt] = useState(0);
  const [landing, error] = useLoad(fetchLanding, String(attempt));
  const path = usePath().replace(/(.)\/$/, '$1');

  if (landing)
    return (
      <Frame landing={landing}>
        <Page landing={landing} path={path} />
      </Frame>
    );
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

function Page({ landing, path }: { landing: Landing; path: string }) {
  const post = path.startsWith(`${pages.blog}/`) ? path.slice(pages.blog.length + 1) : null;
  const other = post !== null || path === pages.blog;
  useEffect(() => {
    // El blog pone el suyo
    if (!other)
      document.title =
        path === pages.signIn
          ? `${texts.signIn} · ${texts.brand}`
          : path === pages.demo
            ? `${texts.demo} · ${texts.brand}`
            : `${texts.brand}: ${landing.title}`;
  }, [other, path, landing.title]);

  if (post !== null) return <Article slug={post} landing={landing} />;
  if (path === pages.blog) return <PostList />;
  if (path === pages.signIn) return <Enter landing={landing} />;
  if (path === pages.demo && opens(landing, 'demo')) return <Ask landing={landing} />;
  if (path === pages.home || sectionAt(path) !== null)
    return <LandingView landing={landing} path={path} />;
  return (
    <section className={`${WIDE} grid justify-items-start gap-4 py-24`}>
      <h1 className="text-4xl font-bold tracking-[-0.035em]">{texts.lost.title}</h1>
      <p className="text-muted">{texts.lost.text}</p>
      <GoButton to={pages.home}>{texts.lost.back}</GoButton>
    </section>
  );
}

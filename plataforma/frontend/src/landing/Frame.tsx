import '@fontsource-variable/inter';

import { ChevronDown, Menu, MessageCircle, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { currentPath } from '../router';
import type { Landing } from './api';
import { opens, type PageKey, pages, solutionPath, SOLUTIONS } from './pages';
import { Go, GoButton, Logo, WIDE } from './parts';
import { solutionFor } from './solutions';
import { texts } from './texts';

const ENTRY =
  'flex min-h-11 items-center rounded-md px-3 text-[0.97rem] font-medium whitespace-nowrap no-underline hover:bg-white/10';

/** La cabecera, el pie y el botón de WhatsApp: iguales en todas las páginas del sitio. */
export function Frame({
  landing,
  preview = false,
  children,
}: {
  landing: Landing;
  /** Dentro de la administración: sin lo que flota sobre la pantalla. */
  preview?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="site bg-surface text-ink @container min-h-dvh font-sans">
      {landing.notice && (
        <p className="bg-site-mint text-site-deep px-4 py-3 text-center font-semibold text-balance">
          {landing.notice}
        </p>
      )}
      <Top landing={landing} />
      <main>{children}</main>
      <Foot landing={landing} />
      {!preview && landing.whatsapp && (
        <a
          href={`https://wa.me/${whatsappNumber(landing.whatsapp)}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={texts.whatsapp}
          className="print:hidden bg-site-leaf fixed right-4.5 bottom-4.5 z-10 grid size-14 place-items-center rounded-full text-white shadow-lg hover:brightness-110"
        >
          <MessageCircle aria-hidden="true" className="size-7" />
        </a>
      )}
    </div>
  );
}

/** Un celular del Perú se escribe sin el código del país; WhatsApp lo necesita. */
export function whatsappNumber(typed: string): string {
  const digits = typed.replace(/\D/g, '');
  return /^9\d{8}$/.test(digits) ? `51${digits}` : digits;
}

function Top({ landing }: { landing: Landing }) {
  const [open, setOpen] = useState(false);
  const now = currentPath();
  const close = () => setOpen(false);
  return (
    <header className="print:hidden bg-site-plum sticky top-0 z-20 border-b border-white/10 text-white">
      <div className={`${WIDE} flex min-h-18.5 items-center gap-x-2 @[1080px]:gap-x-3.5`}>
        <Go to={pages.home} onClick={close} className="mr-auto no-underline @[1080px]:mr-0">
          <Logo className="text-xl @[560px]:text-2xl" />
        </Go>
        <nav
          aria-label={texts.menu}
          className={`bg-site-plum absolute inset-x-0 top-full max-h-[calc(100dvh-7.5rem)] overflow-y-auto px-4.5 pt-2.5 pb-5 shadow-xl @[1080px]:static @[1080px]:mx-auto @[1080px]:flex @[1080px]:max-h-none @[1080px]:gap-0.5 @[1080px]:overflow-visible @[1080px]:p-0 @[1080px]:shadow-none ${open ? '' : 'hidden'}`}
        >
          <Solutions landing={landing} here={now.startsWith(pages.solutions)} onGo={close} />
          {(['how', 'platform', 'activities', 'plans', 'blog'] as const)
            .filter((page) => opens(landing, page))
            .map((page) => (
              <Go
                key={page}
                to={pages[page]}
                onClick={close}
                aria-current={
                  now === pages[page] || (page === 'blog' && now.startsWith('/blog/'))
                    ? 'page'
                    : undefined
                }
                className={`${ENTRY} aria-[current]:text-site-amber`}
              >
                {texts.nav[page]}
              </Go>
            ))}
          {/* En un teléfono angosto no entra en la barra */}
          <Go to={pages.signIn} onClick={close} className={`${ENTRY} @[420px]:hidden`}>
            {texts.signIn}
          </Go>
        </nav>
        <Go
          to={pages.signIn}
          onClick={close}
          className="hidden min-h-11 items-center px-1.5 text-[0.94rem] font-semibold no-underline hover:underline @[420px]:flex @[560px]:text-base"
        >
          {texts.signIn}
        </Go>
        {opens(landing, 'demo') && (
          <GoButton
            to={pages.demo}
            onClick={close}
            className="min-h-10.5! px-3! py-1.5! text-sm whitespace-nowrap @[560px]:px-4! @[560px]:text-base"
          >
            {texts.demo}
          </GoButton>
        )}
        <button
          type="button"
          aria-label={texts.menuButton}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="grid size-11 place-items-center rounded-md hover:bg-white/10 @[1080px]:hidden"
        >
          {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}

function Solutions({ landing, here, onGo }: { landing: Landing; here: boolean; onGo: () => void }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const shut = (event: Event) => {
      const details = box.current;
      if (!details?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        details.querySelector('summary')?.focus();
      } else if (details.contains(event.target as Node)) return;
      details.open = false;
    };
    document.addEventListener('click', shut);
    document.addEventListener('keydown', shut);
    return () => {
      document.removeEventListener('click', shut);
      document.removeEventListener('keydown', shut);
    };
  }, []);
  return (
    <details ref={box} className="group relative">
      <summary
        className={`${ENTRY} cursor-pointer list-none gap-1.5 [&::-webkit-details-marker]:hidden ${here ? 'text-site-amber' : ''}`}
      >
        {texts.nav.solutions}
        <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
      </summary>
      <div className="bg-surface text-ink mt-1 mb-2 grid gap-1 rounded-xl p-3 @[1080px]:absolute @[1080px]:top-full @[1080px]:-left-3.5 @[1080px]:mt-2.5 @[1080px]:w-160 @[1080px]:grid-cols-2 @[1080px]:shadow-xl">
        {SOLUTIONS.map((kind) => {
          const { name, title } = solutionFor(kind, landing.ready);
          return (
            <Go
              key={kind}
              to={solutionPath(kind)}
              onClick={() => {
                if (box.current) box.current.open = false;
                onGo();
              }}
              className="hover:bg-site-mist grid content-start gap-0.5 rounded-md px-3.5 py-3 leading-snug no-underline"
            >
              <b className="font-semibold">{name}</b>
              <span className="text-site-faint text-sm">{title}</span>
            </Go>
          );
        })}
      </div>
    </details>
  );
}

function Foot({ landing }: { landing: Landing }) {
  const t = texts.columns;
  const entry = (page: Exclude<PageKey, 'join'>) => ({
    to: pages[page],
    name: texts.nav[page],
    page,
  });
  const columns = [
    {
      title: t.solutions,
      list: [
        ...(opens(landing, 'solutions')
          ? SOLUTIONS.map((kind) => ({
              to: solutionPath(kind),
              name: solutionFor(kind, landing.ready).name,
              page: 'solutions' as PageKey,
            }))
          : []),
        entry('plans'),
      ],
    },
    {
      title: t.platform,
      list: [
        entry('how'),
        { ...entry('platform'), name: texts.nav.functions },
        ...(['videos', 'activities', 'certificate', 'status'] as const).map(entry),
      ],
    },
    { title: t.company, list: (['about', 'blog', 'brand', 'contact', 'help'] as const).map(entry) },
    {
      title: t.account,
      list: (['signIn', 'demo', 'trial', 'teachers', 'recover'] as const).map(entry),
    },
    { title: t.legal, list: (['terms', 'privacy', 'book'] as const).map(entry) },
  ];
  const { contact_email: email, contact_phone: phone } = landing;
  const link =
    'flex min-h-8 items-center py-1 text-[0.97rem] leading-tight no-underline hover:text-white hover:underline';
  return (
    <footer className="print:hidden bg-site-night text-site-lilac">
      <div className={`${WIDE} pt-15 pb-21`}>
        <div className="grid gap-x-12 gap-y-10 @[1080px]:grid-cols-[1.1fr_3fr]">
          <div className="grid content-start gap-3">
            <Logo className="text-2xl text-white" />
            <p className="max-w-[42ch]">{texts.about}</p>
            {email && (
              <a href={`mailto:${email}`} className={`${link} break-all`}>
                {email}
              </a>
            )}
            {phone && (
              <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`} className={link}>
                {phone}
              </a>
            )}
          </div>
          <nav
            aria-label={texts.footer}
            className="grid grid-cols-2 gap-x-5 gap-y-8 @[820px]:grid-cols-5"
          >
            {columns.map(({ title, list }) => (
              <div key={title} className="grid content-start">
                <b className="mb-2 text-[0.94rem] font-semibold text-white">{title}</b>
                {list
                  .filter(({ page }) => opens(landing, page))
                  .map(({ to, name }) => (
                    <Go key={to} to={to} className={link}>
                      {name}
                    </Go>
                  ))}
              </div>
            ))}
          </nav>
        </div>
        {landing.posts.length > 0 && (
          <div className="mt-11 flex flex-wrap items-center gap-x-7 gap-y-1 border-t border-white/15 pt-6">
            <b className="text-[0.94rem] font-semibold text-white">{texts.latest}</b>
            {landing.posts.map((post) => (
              <Go key={post.id} to={`${pages.blog}/${post.slug}`} className={link}>
                {post.title}
              </Go>
            ))}
          </div>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[0.94rem]">
          <span>
            © {new Date().getFullYear()} {texts.brand}
          </span>
          <span className="flex flex-wrap gap-x-4.5">
            {(['terms', 'privacy', 'book'] as const)
              .filter((page) => opens(landing, page))
              .map((page) => (
                <Go key={page} to={pages[page]} className={link}>
                  {texts.short[page]}
                </Go>
              ))}
            <a href="/admin" className={link}>
              {texts.team}
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}

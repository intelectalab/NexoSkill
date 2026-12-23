import { DoorOpen, House, Lock as LockIcon, type LucideIcon } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { learn, type LearnCourse, type LearnItem, type Page } from '../courses/api';
import { icons } from '../courses/icons';
import { colorOf, drawingOf } from '../courses/world';
import { asApiError } from '../http';
import type { Me } from '../institution/api';
import { Activity } from '../questions/Activity';
import { SceneView, spoken } from '../questions/board/SceneView';
import { navigate, usePath } from '../router';
import { ChildContext } from '../theme/child';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { Picture, SayButton, Stars } from './parts';
import { say, useSay } from './say';
import { texts } from './texts';

/** Si la sesión se cerró, un niño no puede leer por qué: vuelve sola al ingreso. */
type Guard = <T>(work: Promise<T>) => Promise<T>;

/** Lo que ve un niño: mundos, juegos y nada más. Sin menús, notas, avisos ni foros. */
export function KidsHome({ me, onLeave }: { me: Me; onLeave: () => void }) {
  const path = usePath();
  const [leaving, setLeaving] = useState(false);
  const [, first, worldId, itemId] = path.split('/');
  const inWorld = first === 'cursos' && Boolean(worldId);
  useEffect(() => {
    if (!inWorld && path !== '/') navigate('/', { replace: true });
  }, [inWorld, path]);

  const guard: Guard = (work) =>
    work.catch((e: unknown) => {
      if (asApiError(e).status === 401) onLeave();
      throw e;
    });

  return (
    <ChildContext value={true}>
      <div className="mx-auto grid min-h-dvh w-full max-w-5xl grid-rows-[auto_1fr] gap-6 px-4 py-4 sm:px-8">
        <header className="flex items-center justify-between gap-3">
          {inWorld ? (
            <RoundButton icon={House} label={texts.home.back} onClick={() => navigate('/')} />
          ) : (
            <span className="flex min-w-0 items-center gap-3">
              {me.drawing && <Picture code={me.drawing} className="size-14" />}
              <span className="truncate text-xl font-bold">{me.first_name}</span>
            </span>
          )}
          <RoundButton
            icon={DoorOpen}
            label={texts.home.leave}
            onClick={() => {
              setLeaving(true);
              say(texts.home.leaveAsk);
            }}
          />
        </header>
        <main>
          {!inWorld ? (
            <Worlds name={me.first_name} guard={guard} />
          ) : itemId ? (
            <Item key={itemId} worldId={worldId ?? ''} itemId={itemId} guard={guard} />
          ) : (
            <World key={worldId} id={worldId ?? ''} guard={guard} />
          )}
        </main>
      </div>
      {leaving && (
        <Dialog title={texts.home.leaveAsk} onClose={() => setLeaving(false)}>
          <div className="flex flex-wrap gap-3">
            <Button className="min-h-16 text-xl" onClick={() => setLeaving(false)}>
              {texts.home.leaveNo}
            </Button>
            <Button look="plain" className="min-h-16 text-xl" onClick={onLeave}>
              {texts.home.leaveYes}
            </Button>
          </div>
        </Dialog>
      )}
    </ChildContext>
  );
}

function RoundButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="border-line bg-surface hover:border-brand-ink text-brand-ink grid size-16 shrink-0 place-items-center rounded-full border-4"
    >
      <Icon aria-hidden="true" className="size-8" />
    </button>
  );
}

/** El título de la pantalla, con su voz. */
function Heading({
  title,
  words,
  children,
}: {
  title: string;
  words: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4">
      <SayButton text={words} />
      <div className="grid flex-1 gap-1">
        <h1 className="text-3xl leading-tight font-bold break-words sm:text-4xl">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function Worlds({ name, guard }: { name: string; guard: Guard }) {
  const [worlds, error] = useLoad((signal) => guard(learn.list(signal)), 'worlds');
  const [news] = useLoad((signal) => guard(learn.spoken(signal)), 'news');
  const total = worlds?.reduce((sum, w) => sum + (w.stars?.got ?? 0), 0) ?? 0;
  const { hello, ask, empty, stars } = texts.home;
  const line = worlds?.length === 0 ? empty : ask;
  const words = `${hello(name)} ${line}`;
  useSay(worlds === null ? null : words);
  return (
    <Loaded value={worlds} error={error}>
      {(list) => (
        <div className="grid gap-6">
          <Heading title={hello(name)} words={`${words} ${stars(total)}.`}>
            <p className="text-xl">{line}</p>
          </Heading>
          {total > 0 && (
            <p className="bg-surface border-line flex items-center gap-2 justify-self-start rounded-full border-2 py-1 pr-5 pl-2 text-xl font-bold">
              <Stars got={1} of={1} className="size-9" />
              <span aria-hidden="true">{total}</span>
              <span className="sr-only">{stars(total)}</span>
            </p>
          )}
          {news && news.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{texts.home.news}</h2>
              <ul className="grid gap-3">
                {news.map((n) => (
                  <li
                    key={n.id}
                    className="bg-surface border-line flex items-center gap-4 rounded-2xl border-2 p-3 text-xl font-semibold"
                  >
                    <SayButton text={n.text} label={`${texts.listen}: ${n.text}`} />
                    <span className="min-w-0 break-words">{n.text}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((w) => (
              <li key={w.id}>
                <button
                  type="button"
                  onClick={() => navigate(`/cursos/${w.id}`)}
                  className={`${colorOf(w)} ${w.cover ? 'flex-col justify-center text-center' : 'text-left sm:flex-col sm:justify-center sm:text-center'} flex h-full min-h-32 w-full items-center gap-3 rounded-2xl p-3 text-white hover:brightness-110`}
                >
                  {w.cover ? (
                    <span
                      aria-hidden="true"
                      className="bg-surface text-ink block w-full rounded-2xl p-1"
                    >
                      <SceneView scene={w.cover} wide />
                    </span>
                  ) : (
                    <Picture code={drawingOf(w)} className="size-17 sm:size-32" />
                  )}
                  <span className="grid min-w-0 gap-1">
                    <span className="text-2xl leading-tight font-bold break-words">{w.title}</span>
                    {w.stars && w.stars.of > 0 && (
                      <span className="text-lg font-semibold">
                        <span aria-hidden="true">
                          ★ {w.stars.got} / {w.stars.of}
                        </span>
                        <span className="sr-only">{texts.starsOf(w.stars.got, w.stars.of)}</span>
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Loaded>
  );
}

/** Los juegos de un mundo, como un camino. El que sigue se ve más grande. */
function World({ id, guard }: { id: string; guard: Guard }) {
  const [world, error] = useLoad((signal) => guard(learn.course(id, signal)), id);
  const { ask, done, empty } = texts.world;
  const games = world?.sections.flatMap((s) => s.items).filter((i) => i.type !== 'LABEL') ?? [];
  const next = games.find((i) => !i.done && i.lock === null)?.id;
  const line = games.length === 0 ? empty : games.every((i) => i.done) ? done : next ? ask : '';
  useSay(world === null ? null : `${world.title}. ${line}`);
  return (
    <Loaded value={world} error={error}>
      {(shown) => (
        <div className="grid gap-6">
          <div className="flex flex-wrap items-center gap-4">
            <Picture code={drawingOf(shown)} className="border-line size-16 border-4 sm:size-24" />
            <SayButton text={`${shown.title}. ${line}`} />
            <div className="grid flex-1 basis-44 gap-1">
              <h1 className="text-3xl leading-tight font-bold break-words sm:text-4xl">
                {shown.title}
              </h1>
              <p className="text-xl">{line}</p>
            </div>
          </div>
          {shown.sections.map((section) => (
            <section key={section.id} className="grid gap-4">
              {shown.sections.length > 1 && <h2 className="text-2xl font-bold">{section.title}</h2>}
              <ol className="flex flex-wrap items-start justify-center gap-x-4 gap-y-6 sm:gap-x-8">
                {section.items.map((item) =>
                  item.type === 'LABEL' ? (
                    item.text && (
                      <li
                        key={item.id}
                        className="bg-surface border-line flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-xl"
                      >
                        <SayButton text={plain(item.text)} />
                        <RichText text={item.text} />
                      </li>
                    )
                  ) : (
                    <Stone key={item.id} world={shown} item={item} isNext={item.id === next} />
                  ),
                )}
              </ol>
            </section>
          ))}
        </div>
      )}
    </Loaded>
  );
}

function Stone({ world, item, isNext }: { world: LearnCourse; item: LearnItem; isNext: boolean }) {
  const why = item.lock ? texts.world.locked(item.lock) : null;
  const Icon = why ? LockIcon : icons[item.type];
  return (
    <li className="w-34 sm:w-40">
      <button
        type="button"
        onClick={() => {
          if (why) say(why);
          else navigate(`/cursos/${world.id}/${item.id}`);
        }}
        aria-disabled={why ? true : undefined}
        className="grid w-full justify-items-center gap-2 rounded-2xl p-1 text-center"
      >
        <span
          className={`relative grid place-items-center rounded-full ${
            why ? 'bg-soft text-lock size-24' : `${colorOf(world)} text-white`
          } ${isNext ? 'outline-brand-ink size-28 outline-6 outline-offset-4' : 'size-24'}`}
        >
          {isNext && (
            <span
              aria-hidden="true"
              className={`${colorOf(world)} absolute inset-4 rounded-full opacity-40 motion-safe:animate-ping motion-reduce:hidden`}
            />
          )}
          <Icon aria-hidden="true" className="relative size-12" />
        </span>
        <span className="mt-1 text-lg leading-tight font-bold break-words">{item.title}</span>
        {isNext && <span className="sr-only">{texts.world.next}</span>}
        {why ? (
          <span className="text-lock text-[15px]">{why}</span>
        ) : (
          item.stars && <Stars {...item.stars} />
        )}
      </button>
    </li>
  );
}

function Item({ worldId, itemId, guard }: { worldId: string; itemId: string; guard: Guard }) {
  const [item, error] = useLoad(
    (signal) => guard(learn.item(worldId, itemId, signal)),
    `${worldId}/${itemId}`,
  );
  const [page, setPage] = useState(0);
  const back = () => navigate(`/cursos/${worldId}`);
  const mark = useSubmit(async () => {
    await guard(learn.done(worldId, itemId));
    back();
  });

  const pages: Page[] = item?.content.pages ?? [];
  const slides = item?.content.slides ?? [];
  const total = Math.max(pages.length, slides.length);
  const current = pages[page];
  const slide = slides[page];
  const text = current?.body ?? item?.content.text ?? '';
  const title = item?.title ?? '';
  const words = slide
    ? `${page === 0 ? `${title}. ` : ''}${spoken(slide)}`
    : `${current?.title ?? title}. ${plain(text)}`;
  // La actividad lee cada pregunta por su cuenta
  useSay(item === null || item.content.activity ? null : words);

  return (
    <Loaded value={item} error={error}>
      {(shown) =>
        shown.content.activity ? (
          <div className="grid gap-4">
            <h1 className="text-2xl font-bold break-words">{shown.title}</h1>
            <Activity
              courseId={worldId}
              itemId={itemId}
              initial={shown.content.activity}
              onBack={back}
            />
          </div>
        ) : (
          <div className="grid gap-6">
            <Heading title={shown.title} words={words} />
            {slide && (
              <article
                key={page}
                className="bg-surface border-line grid gap-4 rounded-2xl border-2 p-3 text-xl sm:p-6"
              >
                <SceneView scene={slide} />
                {slide.text && <p className="whitespace-pre-wrap">{slide.text}</p>}
              </article>
            )}
            {(current !== undefined || text !== '') && (
              <article className="bg-surface border-line grid gap-4 rounded-2xl border-2 p-5 text-xl sm:p-8">
                {current && <h2 className="text-2xl font-bold">{current.title}</h2>}
                <RichText text={text} />
              </article>
            )}
            {shown.content.file?.url && (
              <audio controls preload="metadata" src={shown.content.file.url} className="w-full" />
            )}
            {mark.message && <Notice>{mark.message}</Notice>}
            <div className="flex flex-wrap gap-4">
              {page > 0 && (
                <Button look="plain" className="min-h-16 text-xl" onClick={() => setPage(page - 1)}>
                  {texts.item.previous}
                </Button>
              )}
              {page < total - 1 ? (
                <Button className="min-h-16 text-xl" onClick={() => setPage(page + 1)}>
                  {texts.item.next}
                </Button>
              ) : shown.completion === 'MANUAL' && !shown.done ? (
                <Button className="min-h-16 text-xl" onClick={mark.run} disabled={mark.busy}>
                  {texts.item.did}
                </Button>
              ) : (
                <Button className="min-h-16 text-xl" onClick={back}>
                  {texts.item.ready}
                </Button>
              )}
            </div>
          </div>
        )
      }
    </Loaded>
  );
}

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
import { games, type Progress } from './games/api';
import { GameScreen } from './games/GameScreen';
import { Album, NoticeList, Start, TopBar, Way, WorldList, WorldPath } from './games/Screens';
import { stopsOf, isWorld } from './games/worlds';
import { Picture, SayButton, Stars } from './parts';
import { say, useSay } from './say';
import { texts } from './texts';

/** Si la sesión se cerró, un niño no puede leer por qué: vuelve sola al ingreso. */
type Guard = <T>(work: Promise<T>) => Promise<T>;

/** Lo que ve un niño: sus clases, los juegos listos y lo que lleva ganado. Sin menús, notas ni foros. */
export function KidsHome({
  me,
  institution,
  onLeave,
}: {
  me: Me;
  institution: { name: string; logo: string | null };
  onLeave: () => void;
}) {
  const [, first, second, third] = usePath().split('/');
  const [leaving, setLeaving] = useState(false);
  const askToLeave = () => {
    setLeaving(true);
    say(texts.home.leaveAsk);
  };
  const guard: Guard = (work) =>
    work.catch((e: unknown) => {
      if (asApiError(e).status === 401) onLeave();
      throw e;
    });

  return (
    <ChildContext value={true}>
      {first === 'cursos' && second ? (
        <div className="mx-auto grid min-h-dvh w-full max-w-5xl grid-rows-[auto_1fr] gap-6 px-4 py-4 sm:px-8">
          <header className="flex items-center justify-between gap-3">
            <RoundButton icon={House} label={texts.home.back} onClick={() => navigate('/')} />
            <RoundButton icon={DoorOpen} label={texts.home.leave} onClick={askToLeave} />
          </header>
          <main>
            {third ? (
              <Item key={third} worldId={second} itemId={third} guard={guard} />
            ) : (
              <World key={second} id={second} guard={guard} />
            )}
          </main>
        </div>
      ) : (
        <Garden
          me={me}
          institution={institution}
          place={[first ?? '', second ?? '', third ?? '']}
          guard={guard}
          onLeave={askToLeave}
        />
      )}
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

/** El inicio y los juegos listos. El avance se trae una vez y lo renueva cada juego que termina. */
function Garden({
  me,
  institution,
  place: [first, worldId, stopId],
  guard,
  onLeave,
}: {
  me: Me;
  institution: { name: string; logo: string | null };
  place: [string, string, string];
  guard: Guard;
  onLeave: () => void;
}) {
  const [progress, error, setProgress] = useLoad(
    (signal) => guard(games.progress(signal)),
    'games',
  );
  const [classes] = useLoad((signal) => guard(learn.list(signal)), 'classes');
  const [notices] = useLoad((signal) => guard(learn.spoken(signal)), 'notices');
  const known = first === '' || ['jugar', 'avisos', 'camino', 'album'].includes(first);
  useEffect(() => {
    if (!known) navigate('/', { replace: true });
  }, [known]);

  const world = isWorld(worldId) ? worldId : null;
  const stops = progress && world ? stopsOf(progress.age_group, world) : [];
  const at = stops.findIndex((s) => String(s.stop) === stopId);
  const stop = stops[at];
  if (first === 'jugar' && progress && world && stop) {
    const next = stops[at + 1];
    return (
      <div className="kid">
        <GameScreen
          key={`${world}${String(stop.stop)}`}
          world={world}
          game={stop.game}
          ageGroup={progress.age_group}
          save={async (slips) => {
            const won = await guard(games.finish(world, stop.stop, slips));
            setProgress(won.progress);
            return won;
          }}
          onNext={next ? () => navigate(`/jugar/${world}/${String(next.stop)}`) : null}
          onLeave={() => navigate(`/jugar/${world}`)}
        />
      </div>
    );
  }

  const inClasses = classes?.reduce((sum, c) => sum + (c.stars?.got ?? 0), 0) ?? 0;
  const total = inClasses + (progress?.results.reduce((sum, r) => sum + r.stars, 0) ?? 0);
  const screen = (loaded: Progress) => {
    if (first === 'jugar')
      return world ? (
        <WorldPath key={world} world={world} progress={loaded} />
      ) : (
        <WorldList progress={loaded} />
      );
    if (first === 'avisos') return <NoticeList notices={notices ?? []} />;
    if (first === 'camino') return <Way me={me} progress={loaded} total={total} />;
    if (first === 'album') return <Album progress={loaded} />;
    return (
      <Start
        me={me}
        progress={loaded}
        classes={classes ?? []}
        notices={notices ?? []}
        total={total}
        onLeave={onLeave}
      />
    );
  };
  return (
    <div className="kid bg-kid-sky flex min-h-dvh flex-col">
      <TopBar {...institution} />
      {progress ? (
        screen(progress)
      ) : (
        <div className="p-5 text-[21px]">
          <Loaded value={progress} error={error}>
            {() => null}
          </Loaded>
        </div>
      )}
    </div>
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

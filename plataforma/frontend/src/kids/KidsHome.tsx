import { ArrowLeft, Check, Lock as LockIcon, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { learn, type LearnCourse, type LearnItem, type Page } from '../courses/api';
import { icons } from '../courses/icons';
import { drawingOf } from '../courses/world';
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
import { pressable, RoundButton, Speaker, StarTotal } from './games/parts';
import {
  Album,
  Asleep,
  kidColor,
  NoticeList,
  Start,
  TopBar,
  Way,
  WorldList,
  WorldPath,
} from './games/Screens';
import { stopsOf, isWorld } from './games/worlds';
import { KidWall } from './KidWall';
import { Picture, SayButton } from './parts';
import { say, useSay } from './say';
import { sounds } from '../ui/sound';
import { texts } from './texts';
import { useIdle, useKidTime } from './useKidTime';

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
  const rest = useKidTime();
  useIdle(me.entrance === 'DOOR', onLeave);
  const askToLeave = () => {
    setLeaving(true);
    say(texts.home.leaveAsk);
  };
  const guard: Guard = (work) =>
    work.catch((e: unknown) => {
      if (asApiError(e).status === 401) onLeave();
      throw e;
    });

  if (rest)
    return (
      <div className="kid bg-kid-sky flex min-h-dvh flex-col">
        <TopBar {...institution} />
        <Asleep minutes={rest.limit} onAdult={onLeave} />
      </div>
    );

  return (
    <ChildContext value={true}>
      {first === 'cursos' && second ? (
        <div className="kid bg-kid-sky flex min-h-dvh flex-col">
          <TopBar {...institution} />
          {third ? (
            <main className="mx-auto grid w-full max-w-5xl content-start gap-5 px-4 py-4 sm:px-8">
              <RoundButton label={texts.home.toClass} onClick={() => navigate(`/cursos/${second}`)}>
                <ArrowLeft aria-hidden="true" strokeWidth={3} className="size-8" />
              </RoundButton>
              <Item key={third} worldId={second} itemId={third} guard={guard} />
            </main>
          ) : (
            <World key={second} id={second} guard={guard} onLeave={askToLeave} />
          )}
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
  const [classes] = useLoad(
    (signal) => guard(learn.list(signal)).then((list) => list.filter((c) => c.mode !== 'MOCKS')),
    'classes',
  );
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

/** Lo que preparó su maestra: cada unidad es una repisa. El que sigue late. */
function World({ id, guard, onLeave }: { id: string; guard: Guard; onLeave: () => void }) {
  const [world, error] = useLoad((signal) => guard(learn.course(id, signal)), id);
  const { ask, done, empty } = texts.world;
  const items = world?.sections.flatMap((s) => s.items).filter((i) => i.type !== 'LABEL') ?? [];
  const next = items.find((i) => !i.done && i.lock === null)?.id;
  const line = items.length === 0 ? empty : items.every((i) => i.done) ? done : next ? ask : '';
  useSay(world === null ? null : `${world.title}. ${line}`);
  const color = world ? kidColor(world) : 'pen';
  const stars = items.reduce((sum, i) => sum + (i.stars?.got ?? 0), 0);
  return (
    <main
      className={`kid-${color} flex-1 bg-(--kid) px-[max(16px,4vw)] pt-[18px] pb-10 text-white`}
    >
      <Loaded value={world} error={error}>
        {(shown) => (
          <div className="grid gap-[18px]">
            <div className="flex flex-wrap items-center gap-x-[18px] gap-y-3">
              <RoundButton label={texts.home.back} onClick={() => navigate('/')}>
                <ArrowLeft aria-hidden="true" strokeWidth={3} className="size-8" />
              </RoundButton>
              <Picture code={drawingOf(shown)} className="size-[78px]" />
              <div className="min-w-0 flex-1 basis-40">
                <h1 className="text-[clamp(32px,5.5vw,54px)] leading-tight font-extrabold break-words">
                  {shown.title}
                </h1>
                <p className="text-[21px] font-semibold">{line}</p>
              </div>
              <StarTotal total={stars} />
              <RoundButton label={texts.home.leave} onClick={onLeave}>
                <X aria-hidden="true" strokeWidth={4} className="size-7" />
              </RoundButton>
            </div>
            {shown.sections.map((section) => (
              <section
                key={section.id}
                className="text-kid-ink grid gap-3 rounded-[34px] bg-white/90 px-[22px] py-[18px]"
              >
                <h2 className="text-[27px] leading-tight font-extrabold break-words">
                  {section.title}
                </h2>
                <ol className="flex flex-wrap gap-[14px]">
                  {section.items.map((item) =>
                    item.type === 'LABEL' ? (
                      item.text && (
                        <li
                          key={item.id}
                          className="border-kid-sand flex w-full items-center gap-4 rounded-[26px] border-4 bg-white p-4 text-[21px]"
                        >
                          <Speaker text={plain(item.text)} />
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
    </main>
  );
}

function Stone({ world, item, isNext }: { world: LearnCourse; item: LearnItem; isNext: boolean }) {
  const why = item.lock ? texts.world.locked(item.lock) : null;
  const Icon = why ? LockIcon : icons[item.type];
  return (
    <li className="flex flex-[1_1_130px] sm:flex-none">
      <button
        type="button"
        onClick={() => {
          if (why) say(why);
          else navigate(`/cursos/${world.id}/${item.id}`);
        }}
        aria-disabled={why ? true : undefined}
        className={`relative flex min-h-[94px] w-full flex-col items-center justify-center gap-2 rounded-[26px] px-3 py-3 text-center text-[20px] leading-[1.15] font-extrabold sm:w-auto sm:max-w-[340px] sm:flex-row sm:gap-3 sm:pr-[22px] sm:text-left sm:text-[23px] ${
          why ? 'bg-kid-off cursor-pointer' : `${pressable} [--drop:7px]`
        } ${isNext ? 'outline-kid-gold animate-kid-beat outline-6 outline-offset-3' : ''}`}
      >
        <Icon aria-hidden="true" className="size-12 shrink-0" />
        <span className="grid min-w-0 gap-1">
          <span className="break-words">{item.title}</span>
          {isNext && <span className="sr-only">{texts.world.next}</span>}
          {why ? (
            <span className="text-[16px] font-semibold">{why}</span>
          ) : (
            item.stars && <KidStars {...item.stars} />
          )}
        </span>
        {item.done && (
          <span className="text-kid-ani-deep absolute -top-2 -right-2 grid size-[38px] place-items-center rounded-full bg-white shadow-[0_3px_0_#0002] sm:static">
            <Check aria-hidden="true" strokeWidth={4} className="size-6" />
          </span>
        )}
      </button>
    </li>
  );
}

const KidStars = ({ got, of }: { got: number; of: number }) => (
  <span role="img" aria-label={texts.starsOf(got, of)} className="text-[24px] leading-none">
    {Array.from({ length: of }, (_, i) => (
      <i key={i} className={`not-italic ${i < got ? 'text-kid-gold' : 'text-white/40'}`}>
        ★
      </i>
    ))}
  </span>
);

function Item({ worldId, itemId, guard }: { worldId: string; itemId: string; guard: Guard }) {
  const [item, error] = useLoad(
    (signal) => guard(learn.item(worldId, itemId, signal)),
    `${worldId}/${itemId}`,
  );
  const [page, setPage] = useState(0);
  const back = () => navigate(`/cursos/${worldId}`);
  const mark = useSubmit(async () => {
    if (item?.type === 'TASK') {
      await guard(learn.doneAtHome(worldId, itemId));
      sounds.won();
      say(texts.task.sent);
    } else await guard(learn.done(worldId, itemId));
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
            {shown.type === 'WALL' && <KidWall courseId={worldId} itemId={itemId} />}
            {shown.type === 'TASK' && shown.done && (
              <p className="flex items-center gap-3 text-[24px] font-extrabold">
                <Check aria-hidden="true" strokeWidth={4} className="text-kid-ani-deep size-9" />
                {texts.task.done}
              </p>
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
              ) : (shown.completion === 'MANUAL' || shown.type === 'TASK') && !shown.done ? (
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

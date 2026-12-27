import { type ReactNode, useState } from 'react';

import { asApiError } from '../http';
import type { Me } from '../institution/api';
import { drawing } from '../questions/board/catalog';
import { type Faces, kids, type Remembered, type RoomWay, SECRETS } from './api';
import { CardReader } from './CardReader';
import { art } from './games/art';
import { BigButton, Hills, pressable, SpeakerMark } from './games/parts';
import { TopBar } from './games/Screens';
import { RoomCode } from './RoomCode';
import { say, useSay } from './say';
import { texts } from './texts';

const t = texts.faces;
interface Owner {
  name: string;
  logo: string | null;
}

const other =
  'border-kid-sand min-h-12 cursor-pointer rounded-full border-2 bg-white px-5 text-[19px] font-semibold';

/** El paisaje de la entrada, con las otras formas de entrar al pie. */
function Meadow({
  institution,
  words,
  title,
  ways = [],
  onWay,
  onHome,
  onAdult,
  children,
}: {
  institution: Owner;
  /** Lo que se escucha al llegar. */
  words: string;
  title: string;
  /** Las otras formas de entrar en este equipo. */
  ways?: RoomWay[];
  onWay?: (way: RoomWay) => void;
  /** Undefined: la institución no abre la entrada con la cuenta de la familia. */
  onHome: (() => void) | undefined;
  onAdult: () => void;
  children: ReactNode;
}) {
  useSay(words);
  return (
    <div className="kid bg-kid-sky flex min-h-dvh flex-col">
      <TopBar {...institution} />
      <main className="relative flex flex-1 flex-col items-center gap-6 overflow-hidden px-4 pt-6 pb-10 text-center">
        <Hills />
        <div className="kid-let relative flex items-center gap-4">
          <button
            type="button"
            aria-label={texts.listen}
            onClick={() => say(words)}
            className={`${pressable} grid size-[60px] shrink-0 place-items-center rounded-full [--drop:6px]`}
          >
            <SpeakerMark />
          </button>
          <h1 className="text-[clamp(32px,5.5vw,54px)] leading-tight font-extrabold">{title}</h1>
        </div>
        {children}
        <div className="relative mt-auto grid max-w-full justify-items-center gap-2 rounded-3xl bg-white/85 px-5 py-4">
          <p className="text-[17px]">{t.others}</p>
          <div className="flex flex-wrap justify-center gap-2 empty:hidden">
            {ways.map((way) => (
              <button key={way} type="button" onClick={() => onWay?.(way)} className={other}>
                {t.ways[way]}
              </button>
            ))}
            {onHome && (
              <button type="button" onClick={onHome} className={other}>
                {t.home}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onAdult}
            className="min-h-11 cursor-pointer px-3 text-[17px] underline underline-offset-3"
          >
            {t.adult}
          </button>
        </div>
      </main>
    </div>
  );
}

/** El equipo del aula: cada niño toca su dibujo, muestra su tarjeta o toca sus dibujos secretos. */
export function FacesPage({
  institution,
  faces,
  onEnter,
  onRoom,
  onHome,
  onAdult,
}: {
  institution: Owner;
  faces: Faces;
  onEnter: (me: Me) => void;
  onRoom: (faces: Faces) => void;
  onHome: (() => void) | undefined;
  onAdult: () => void;
}) {
  const ways = faces.ways ?? ['FACES'];
  const [chosen, setWay] = useState<RoomWay | null>(null);
  const way = chosen && ways.includes(chosen) ? chosen : (ways[0] ?? 'FACES');
  /** Con dibujos secretos: quién dice ser, y lo que va tocando. */
  const [who, setWho] = useState<Faces['children'][number] | null>(null);
  const [secret, setSecret] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const touch = async (child: Faces['children'][number], both?: string[]) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      onEnter(await kids.touch(child.drawing, both));
    } catch (e) {
      setProblem(asApiError(e).message);
      say(asApiError(e).message);
      setSecret([]);
      setBusy(false);
    }
  };
  const goTo = (next: RoomWay | null) => {
    if (next) setWay(next);
    setWho(null);
    setSecret([]);
    setProblem(null);
  };
  const pick = (code: string) => {
    if (!who || busy) return;
    const next = secret.includes(code) ? secret.filter((c) => c !== code) : [...secret, code];
    setSecret(next);
    setProblem(null);
    if (next.length === 2) void touch(who, next);
  };
  const [title, ask] =
    way === 'CARD'
      ? [t.card.title, t.card.ask]
      : who
        ? [texts.home.hello(who.name), t.secret.two]
        : [t.title, way === 'SECRET' ? t.secret.ask : t.ask];

  return (
    <Meadow
      institution={institution}
      words={`${title} ${ask}`}
      title={title}
      ways={ways.filter((w) => w !== way)}
      onWay={goTo}
      onHome={onHome}
      onAdult={onAdult}
    >
      {problem && (
        <p role="alert" className="relative rounded-3xl bg-white px-5 py-3 text-[21px] font-bold">
          {problem}
        </p>
      )}
      {way === 'CARD' ? (
        <CardReader onEnter={onEnter} />
      ) : who ? (
        <div className="relative grid justify-items-center gap-4">
          <p className="text-[24px] font-extrabold">{t.secret.two}</p>
          <ul className="grid grid-cols-3 gap-3">
            {SECRETS.map((code) => (
              <li key={code}>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={drawing(code).name}
                  aria-pressed={secret.includes(code)}
                  onClick={() => pick(code)}
                  className={`grid size-[96px] cursor-pointer place-items-center rounded-[26px] border-6 bg-white shadow-[0_7px_0_#0002] active:translate-y-[5px] active:shadow-none sm:size-[124px] ${
                    secret.includes(code) ? 'border-kid-gold' : 'border-white'
                  }`}
                >
                  <img
                    src={drawing(code).url}
                    alt=""
                    draggable={false}
                    className="size-[64px] sm:size-[84px]"
                  />
                </button>
              </li>
            ))}
          </ul>
          <p role="status" className="rounded-full bg-white/85 px-4 py-1 text-[19px]">
            {t.secret.chosen(secret.length)}
          </p>
          <button type="button" onClick={() => goTo(null)} className={other}>
            {t.secret.back}
          </button>
        </div>
      ) : faces.children.length === 0 ? (
        <p className="relative text-[21px]">{t.empty}</p>
      ) : (
        <ul className="relative flex max-w-[980px] flex-wrap justify-center gap-[14px]">
          {faces.children.map((child) => (
            <li key={child.drawing}>
              <button
                type="button"
                disabled={busy}
                onClick={() => (way === 'SECRET' ? setWho(child) : void touch(child))}
                className="grid h-full w-[132px] cursor-pointer content-start justify-items-center gap-2 rounded-[30px] bg-white p-3 text-[22px] leading-tight font-extrabold shadow-[0_7px_0_#0002] active:translate-y-[5px] active:shadow-none disabled:opacity-60 sm:w-[158px] sm:p-5 sm:text-[25px]"
              >
                <img
                  src={drawing(child.drawing).url}
                  alt=""
                  draggable={false}
                  className="size-[88px] sm:size-[104px]"
                />
                <span className="max-w-full break-words">{child.name}</span>
                <span className="sr-only">{drawing(child.drawing).name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative grid justify-items-center gap-1 text-[17px]">
        <p className="break-words">{t.room(faces.name)}</p>
        {changing ? (
          <div className="rounded-3xl bg-white px-5 py-4">
            <RoomCode
              onRoom={(next) => {
                setChanging(false);
                onRoom(next);
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setChanging(true)}
            className="min-h-11 cursor-pointer px-3 underline underline-offset-3"
          >
            {t.code.change}
          </button>
        )}
      </div>
    </Meadow>
  );
}

/** La entrada del jardín en un equipo que nadie autorizó: no muestra ningún nombre ni dibujo de un niño. */
export function GardenDoor({
  institution,
  room,
  onRoom,
  onHome,
  onAdult,
}: {
  institution: Owner;
  /** Hay alguna forma de entrar en el aula. */
  room: boolean;
  onRoom: (faces: Faces) => void;
  onHome: (() => void) | undefined;
  onAdult: () => void;
}) {
  return (
    <Meadow
      institution={institution}
      words={room ? t.closed : t.hello}
      title={t.hello}
      onHome={onHome}
      onAdult={onAdult}
    >
      <img src={art('guide-happy')} alt="" className="relative w-[170px]" />
      {room && (
        <div className="relative grid max-w-[560px] gap-2 rounded-[30px] bg-white/90 px-6 py-5">
          <p className="text-[24px] leading-tight font-extrabold">{t.closed}</p>
          <p className="text-[17px]">{t.closedDetail}</p>
          <RoomCode onRoom={onRoom} />
        </div>
      )}
    </Meadow>
  );
}

/** Un equipo de la casa que ya conoce a su niño: lo saluda y entra con un toque. */
export function RememberedPage({
  institution,
  child,
  onEnter,
  onForget,
  onHome,
  onAdult,
}: {
  institution: Owner;
  child: Remembered;
  onEnter: (me: Me) => void;
  onForget: () => void;
  onHome: (() => void) | undefined;
  onAdult: () => void;
}) {
  const r = texts.remembered;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    action().catch((e: unknown) => {
      setProblem(asApiError(e).message);
      say(asApiError(e).message);
      setBusy(false);
    });
  };
  return (
    <Meadow
      institution={institution}
      words={r.ask(child.name)}
      title={texts.home.hello(child.name)}
      onHome={onHome}
      onAdult={onAdult}
    >
      <span className="relative grid size-[190px] place-items-center rounded-full bg-white">
        <img
          src={child.drawing ? drawing(child.drawing).url : art('guide-happy')}
          alt=""
          draggable={false}
          className="size-[130px]"
        />
      </span>
      {problem && (
        <p role="alert" className="relative rounded-3xl bg-white px-5 py-3 text-[21px] font-bold">
          {problem}
        </p>
      )}
      {asking ? (
        <div className="relative grid max-w-[480px] justify-items-center gap-3 rounded-[30px] bg-white px-6 py-5">
          <p className="text-[22px] font-extrabold">{r.title}</p>
          <p className="text-[17px]">{r.detail}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => kids.forgetHere().then(onForget))}
              className={other}
            >
              {r.yes}
            </button>
            <button type="button" onClick={() => setAsking(false)} className={other}>
              {t.secret.back}
            </button>
          </div>
        </div>
      ) : (
        <div className="relative grid justify-items-center gap-3">
          <BigButton yellow onClick={() => run(() => kids.enterHere().then(onEnter))}>
            {r.enter}
          </BigButton>
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="min-h-11 cursor-pointer px-3 text-[17px] underline underline-offset-3"
          >
            {r.not(child.name)}
          </button>
        </div>
      )}
    </Meadow>
  );
}

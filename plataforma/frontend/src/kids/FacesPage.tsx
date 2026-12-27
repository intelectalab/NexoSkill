import { type ReactNode, useState } from 'react';

import { asApiError } from '../http';
import type { Me } from '../institution/api';
import { drawing } from '../questions/board/catalog';
import type { Faces } from './api';
import { kids } from './api';
import { art } from './games/art';
import { Hills, pressable, SpeakerMark } from './games/parts';
import { TopBar } from './games/Screens';
import { RoomCode } from './RoomCode';
import { say, useSay } from './say';
import { texts } from './texts';

const t = texts.faces;
interface Owner {
  name: string;
  logo: string | null;
}

/** El paisaje de la entrada, con las otras formas de entrar al pie. */
function Meadow({
  institution,
  words,
  title,
  onHome,
  onAdult,
  children,
}: {
  institution: Owner;
  /** Lo que se escucha al llegar. */
  words: string;
  title: string;
  onHome: () => void;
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
          <button
            type="button"
            onClick={onHome}
            className="border-kid-sand min-h-12 cursor-pointer rounded-full border-2 bg-white px-5 text-[19px] font-semibold"
          >
            {t.home}
          </button>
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

/** El equipo del aula: cada niño toca su dibujo. */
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
  onHome: () => void;
  onAdult: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const touch = async (child: Faces['children'][number]) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      onEnter(await kids.touch(child.drawing));
    } catch (e) {
      setProblem(asApiError(e).message);
      say(asApiError(e).message);
      setBusy(false);
    }
  };

  return (
    <Meadow
      institution={institution}
      words={`${t.title} ${t.ask}`}
      title={t.title}
      onHome={onHome}
      onAdult={onAdult}
    >
      {problem && (
        <p role="alert" className="relative rounded-3xl bg-white px-5 py-3 text-[21px] font-bold">
          {problem}
        </p>
      )}
      {faces.children.length === 0 ? (
        <p className="relative text-[21px]">{t.empty}</p>
      ) : (
        <ul className="relative flex max-w-[980px] flex-wrap justify-center gap-[14px]">
          {faces.children.map((child) => (
            <li key={child.drawing}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void touch(child)}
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
  onRoom,
  onHome,
  onAdult,
}: {
  institution: Owner;
  onRoom: (faces: Faces) => void;
  onHome: () => void;
  onAdult: () => void;
}) {
  return (
    <Meadow
      institution={institution}
      words={t.closed}
      title={t.hello}
      onHome={onHome}
      onAdult={onAdult}
    >
      <img src={art('guide-happy')} alt="" className="relative w-[170px]" />
      <div className="relative grid max-w-[560px] gap-2 rounded-[30px] bg-white/90 px-6 py-5">
        <p className="text-[24px] leading-tight font-extrabold">{t.closed}</p>
        <p className="text-[17px]">{t.closedDetail}</p>
        <RoomCode onRoom={onRoom} />
      </div>
    </Meadow>
  );
}

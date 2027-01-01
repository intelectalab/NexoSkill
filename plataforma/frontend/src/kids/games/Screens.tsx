import { ArrowLeft, Check, Lock, X } from 'lucide-react';
import type { ReactNode } from 'react';

import type { WorldLook } from '../../courses/api';
import { drawingOf, worldOf } from '../../courses/world';
import type { Me } from '../../institution/api';
import { drawing } from '../../questions/board/catalog';
import { navigate } from '../../router';
import { say, useSay } from '../say';
import { sounds } from '../../ui/sound';
import { texts as kids } from '../texts';
import { type Progress, starsAt } from './api';
import { art, isSticker, stickers } from './art';
import {
  BigButton,
  Hills,
  pressable,
  RoundButton,
  SpeakerMark,
  StarTotal,
  WorldMark,
} from './parts';
import { texts } from './texts';
import { stopsOf, type WorldId, worldIds, worlds } from './worlds';

export interface ClassRoom extends WorldLook {
  id: string;
  title: string;
}
export interface Spoken {
  id: string;
  text: string;
}

/** La barra de arriba: dónde está, con el nombre y el logo de su jardín. */
export function TopBar({ name, logo }: { name: string; logo: string | null }) {
  return (
    <p className="bg-kid-bar flex min-h-[58px] items-center gap-3 px-[max(16px,4vw)] py-2 text-[21px] font-extrabold text-white">
      {logo ? (
        <img src={logo} alt="" className="h-10 max-w-28 rounded-lg bg-white object-contain p-1" />
      ) : (
        <span
          aria-hidden="true"
          className="bg-kid-gold text-kid-ink grid size-10 place-items-center rounded-xl text-[17px]"
        >
          {name
            .split(/\s+/)
            .filter((word) => /^\p{Lu}/u.test(word))
            .slice(-2)
            .map((word) => word[0])
            .join('')}
        </span>
      )}
      <span className="min-w-0 truncate">{name}</span>
    </p>
  );
}

/** Una pantalla de un solo color, con su botón de volver. */
function Room({
  color,
  title,
  back = '/',
  aside,
  children,
}: {
  color: string;
  title: string;
  back?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main
      className={`${color} relative grid flex-1 content-start gap-[22px] overflow-hidden px-[max(16px,4vw)] pt-[18px] pb-10`}
    >
      <div className="flex flex-wrap items-center gap-x-[18px] gap-y-3">
        <RoundButton label={texts.back} onClick={() => navigate(back)}>
          <ArrowLeft aria-hidden="true" strokeWidth={3} className="size-8" />
        </RoundButton>
        <h1 className="text-[clamp(32px,5.5vw,54px)] leading-tight font-extrabold">{title}</h1>
        {aside}
      </div>
      {children}
    </main>
  );
}
/** El color de cada curso, con los de los mundos. */
const kidColors: WorldId[] = ['let', 'pen', 'num', 'ani', 'for'];
export const kidColor = (look: WorldLook & { id: string }) => kidColors[worldOf(look) - 1] ?? 'num';

/** Ya jugó lo de hoy. */
export function Asleep({ minutes, onAdult }: { minutes: number; onAdult: () => void }) {
  const t = kids.asleep;
  useSay(`${t.title}. ${t.detail(minutes)}`);
  return (
    <main className="bg-kid-night grid flex-1 place-content-center justify-items-center gap-5 p-6 text-center text-white">
      <img src={art('guide-sad')} alt="" className="w-[190px]" />
      <h1 className="text-[clamp(32px,5.5vw,54px)] leading-tight font-extrabold">{t.title}</h1>
      <p className="text-[23px]">{t.detail(minutes)}</p>
      <BigButton onClick={onAdult}>{t.adult}</BigButton>
    </main>
  );
}

/** El inicio: sus clases, los juegos de hoy y cuatro puertas grandes. */
export function Start({
  me,
  progress,
  classes,
  notices,
  total,
  onLeave,
}: {
  me: Me;
  progress: Progress;
  classes: ClassRoom[];
  notices: Spoken[];
  total: number;
  onLeave: () => void;
}) {
  const hello = kids.home.hello(me.first_name);
  useSay(`${hello} ${texts.ask}`);
  const last = progress.stickers.filter(isSticker).at(-1);
  return (
    <main className="bg-kid-sky relative grid flex-1 content-start gap-[18px] overflow-hidden px-[max(16px,4vw)] pt-[18px] pb-10">
      <Hills />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-[84px] shrink-0 place-items-center rounded-full bg-white sm:size-[118px]">
            <img
              src={me.drawing ? drawing(me.drawing).url : art('guide-happy')}
              alt=""
              className="w-[70%]"
            />
          </span>
          <div className="min-w-0">
            <h1 className="text-[clamp(32px,5.5vw,54px)] leading-[1.05] font-extrabold break-words">
              {hello}
            </h1>
            {progress.room && <p className="text-[24px] font-semibold">{progress.room}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <StarTotal total={total} />
          <RoundButton label={kids.home.leave} onClick={onLeave}>
            <X aria-hidden="true" strokeWidth={4} className="size-7" />
          </RoundButton>
        </div>
      </div>
      {classes.length > 0 && (
        <Shelf title={texts.classes}>
          {classes.map((c) => (
            <Tile
              key={c.id}
              world={kidColor(c)}
              label={c.title}
              done={c.stars !== undefined && c.stars.of > 0 && c.stars.got >= c.stars.of}
              onClick={() => navigate(`/cursos/${c.id}`)}
              mark={<img src={drawing(drawingOf(c)).url} alt="" className="w-[70px]" />}
            />
          ))}
        </Shelf>
      )}
      <Shelf title={texts.today}>
        {progress.today.map((t) => (
          <Tile
            key={`${t.world}${String(t.stop)}`}
            world={t.world}
            label={worlds[t.world]}
            done={t.done}
            faded
            onClick={() => navigate(`/jugar/${t.world}/${String(t.stop)}`)}
            mark={<WorldMark world={t.world} className="w-[70px]" />}
          />
        ))}
        {progress.today.length === 0 && <p className="text-[21px]">{texts.free}</p>}
      </Shelf>
      <nav className="relative grid grid-cols-2 gap-[14px] sm:grid-cols-4 sm:gap-5">
        <Door world="for" to="/jugar" label={texts.play} image={art('world-shapes')} />
        <Door
          world="pen"
          to="/avisos"
          label={texts.notices}
          image={art('notices')}
          count={notices.length}
        />
        <Door world="ani" to="/camino" label={texts.way} image={art('path')} />
        <Door
          world="let"
          to="/album"
          label={texts.album}
          image={art(last ?? 'star')}
          count={progress.stickers.length}
        />
      </nav>
    </main>
  );
}

function Shelf({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="relative grid gap-3 rounded-[34px] bg-white/85 px-[22px] py-[18px]">
      <h2 className="text-[27px] leading-tight font-extrabold">{title}</h2>
      <div className="flex flex-wrap gap-[14px]">{children}</div>
    </section>
  );
}

function Tile({
  world,
  label,
  done,
  faded = false,
  mark,
  onClick,
}: {
  world: WorldId;
  label: string;
  done: boolean;
  faded?: boolean;
  mark: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`kid-${world} ${pressable} relative flex min-h-[94px] flex-[1_1_130px] flex-col items-center justify-center gap-2 rounded-[26px] px-2 py-3 text-center text-[20px] leading-[1.15] font-extrabold [--drop:7px] sm:flex-none sm:flex-row sm:gap-3 sm:pr-[22px] sm:pl-[14px] sm:text-[23px] ${
        done && faded ? 'opacity-75' : ''
      }`}
    >
      {mark}
      <span className="min-w-0 break-words">{label}</span>
      {done && (
        <span className="text-kid-ani-deep absolute -top-2 -right-2 grid size-[38px] place-items-center rounded-full bg-white sm:static">
          <Check aria-hidden="true" strokeWidth={4} className="size-6" />
          <span className="sr-only">, {texts.finished}</span>
        </span>
      )}
    </button>
  );
}

function Door({
  world,
  to,
  label,
  image,
  count = 0,
}: {
  world: WorldId;
  to: string;
  label: string;
  image: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        sounds.pop();
        navigate(to);
      }}
      className={`kid-${world} ${pressable} relative grid min-h-[165px] content-evenly justify-items-center rounded-[38px] px-3 py-[18px] text-[22px] font-extrabold [--drop:11px] sm:min-h-[200px] sm:text-[27px]`}
    >
      <img src={image} alt="" className="w-24" />
      <span>{label}</span>
      {count > 0 && (
        <span className="text-kid-ink absolute top-3 right-[14px] min-w-[38px] rounded-full bg-white px-2 py-[3px] text-center text-[20px]">
          {count}
        </span>
      )}
    </button>
  );
}

/** Los mundos, con lo que ya jugó en cada uno. */
export function WorldList({ progress }: { progress: Progress }) {
  useSay(texts.ask);
  const open = worldIds.filter((w) => stopsOf(progress.age_group, w).length > 0);
  return (
    <main className="bg-kid-sky relative grid flex-1 content-start gap-[22px] overflow-hidden px-[max(16px,4vw)] pt-[18px] pb-10">
      <Hills />
      <div className="relative flex flex-wrap items-center gap-x-[18px] gap-y-3">
        <RoundButton label={texts.back} onClick={() => navigate('/')}>
          <ArrowLeft aria-hidden="true" strokeWidth={3} className="size-8" />
        </RoundButton>
        <img src={art('guide-happy')} alt="" className="w-[104px] sm:w-[150px]" />
        <h1 className="flex-1 basis-40 text-[clamp(28px,5vw,48px)] leading-[1.05] font-extrabold">
          {texts.ask}
        </h1>
      </div>
      <ul className="relative grid grid-cols-2 gap-[14px] sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))] sm:gap-5">
        {open.map((world) => {
          const stops = stopsOf(progress.age_group, world);
          const done = stops.filter((s) => starsAt(progress, world, s.stop) > 0).length;
          return (
            <li key={world} className="grid">
              <button
                type="button"
                onClick={() => navigate(`/jugar/${world}`)}
                className={`kid-${world} ${pressable} grid min-h-[186px] content-between justify-items-center gap-2 rounded-[38px] px-3 py-[18px] text-[21px] leading-[1.05] font-extrabold [--drop:11px] sm:min-h-[232px] sm:text-[25px]`}
              >
                <WorldMark world={world} className="w-[84px] sm:w-28" />
                <span>{worlds[world]}</span>
                <span
                  role="img"
                  aria-label={texts.won(done, stops.length)}
                  className="flex gap-[6px]"
                >
                  {stops.map((s, i) => (
                    <i
                      key={s.stop}
                      className={`size-[17px] rounded-full ${i < done ? 'bg-kid-gold' : 'bg-white/33'}`}
                    />
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

/** Las paradas de un mundo. Cada una se abre al terminar la anterior. */
export function WorldPath({ world, progress }: { world: WorldId; progress: Progress }) {
  useSay(worlds[world]);
  const stops = stopsOf(progress.age_group, world);
  return (
    <Room color={`kid-${world} bg-(--kid) text-white`} title={worlds[world]} back="/jugar">
      {stops.length === 0 && <p className="text-[27px] font-bold">{texts.soon}</p>}
      <ol className="flex flex-wrap justify-center gap-x-[34px] gap-y-[26px] py-5">
        {stops.map(({ stop }, i) => {
          const stars = starsAt(progress, world, stop);
          const before = stops[i - 1];
          const open = stars > 0 || !before || starsAt(progress, world, before.stop) > 0;
          return (
            <li key={stop} className="even:translate-y-11">
              <button
                type="button"
                aria-disabled={!open}
                aria-label={texts.stop(i + 1, stars, open)}
                onClick={() =>
                  open ? navigate(`/jugar/${world}/${String(stop)}`) : say(texts.locked)
                }
                className="grid cursor-pointer justify-items-center gap-2"
              >
                <span
                  className={`grid size-24 place-items-center rounded-full text-[44px] font-extrabold shadow-[0_9px_0_var(--kid-deep)] sm:size-32 sm:text-[58px] ${
                    stars > 0
                      ? 'bg-kid-gold text-kid-ink'
                      : open
                        ? 'animate-kid-beat bg-white text-(--kid)'
                        : 'bg-white/25'
                  }`}
                >
                  {open ? i + 1 : <Lock aria-hidden="true" className="size-10" />}
                </span>
                <span aria-hidden="true" className="text-[30px] leading-none">
                  {[1, 2, 3].map((n) => (
                    <i
                      key={n}
                      className={`not-italic ${n <= stars ? 'text-kid-gold' : 'text-white/33'}`}
                    >
                      ★
                    </i>
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <img src={art('guide-happy')} alt="" className="mt-11 w-[150px] justify-self-center" />
    </Room>
  );
}

/** Los avisos cortos de su maestra: se tocan y se escuchan. */
export function NoticeList({ notices }: { notices: Spoken[] }) {
  useSay(notices.length === 0 ? texts.noNotices : texts.notices);
  return (
    <Room color="kid-pen bg-(--kid) text-white" title={texts.notices}>
      {notices.length === 0 ? (
        <p className="text-center text-[27px] font-bold">{texts.noNotices}</p>
      ) : (
        <ul className="mx-auto grid w-full max-w-[760px] gap-[18px]">
          {notices.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => say(n.text)}
                className="text-kid-ink grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-[14px] rounded-[34px] bg-white px-4 py-[14px] text-left text-[21px] leading-[1.2] font-bold shadow-[0_9px_0_#0002] sm:gap-5 sm:px-6 sm:text-[27px]"
              >
                <span className="grid size-[60px] place-items-center rounded-full bg-(--kid) shadow-[0_6px_0_var(--kid-deep)] sm:size-[78px]">
                  <SpeakerMark />
                </span>
                <span className="break-words">{n.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <img src={art('guide-happy')} alt="" className="w-[140px] justify-self-center" />
    </Room>
  );
}

/** Todo lo que lleva andado, un mundo por fila. */
export function Way({ me, progress, total }: { me: Me; progress: Progress; total: number }) {
  useSay(`${texts.way}. ${texts.stars(total)}.`);
  return (
    <Room
      color="kid-ani bg-(--kid) text-white"
      title={texts.way}
      aside={<StarTotal total={total} />}
    >
      <ul className="grid gap-[14px]">
        {worldIds.map((world) => {
          const stops = stopsOf(progress.age_group, world);
          const stars = stops.map((s) => starsAt(progress, world, s.stop));
          const last = stars.findLastIndex((s) => s > 0);
          if (stops.length === 0) return null;
          return (
            <li
              key={world}
              className={`kid-${world} text-kid-ink grid grid-cols-[56px_minmax(0,1fr)] items-center gap-[10px] rounded-[30px] bg-white/90 px-3 py-[10px] sm:grid-cols-[72px_minmax(0,1fr)] sm:gap-4 sm:px-[18px] sm:py-3`}
            >
              <WorldMark
                world={world}
                className="w-full max-w-16 rounded-[20px] bg-(--kid) p-[6px]"
              />
              <div
                role="img"
                aria-label={`${worlds[world]}: ${texts.won(stars.filter((s) => s > 0).length, stops.length)}`}
                className="relative flex justify-between gap-1 before:absolute before:inset-x-5 before:top-1/2 before:border-t-7 before:border-dotted before:border-black/13"
              >
                {stars.map((won, i) => (
                  <span
                    key={i}
                    className={`relative grid size-[clamp(34px,10vw,66px)] place-items-center overflow-hidden rounded-full text-[13px] ${
                      won > 0 ? 'bg-kid-gold' : 'bg-kid-off'
                    }`}
                  >
                    {i === last ? (
                      <img
                        src={me.drawing ? drawing(me.drawing).url : art('star')}
                        alt=""
                        className="w-2/3"
                      />
                    ) : (
                      '★'.repeat(won)
                    )}
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </Room>
  );
}

/** Las figuritas: las ganadas dicen su nombre; las que faltan se ven en sombra. */
export function Album({ progress }: { progress: Progress }) {
  const all = Object.entries(stickers);
  useSay(texts.album);
  return (
    <Room
      color="bg-kid-album"
      title={texts.album}
      aside={
        <span className="ml-auto rounded-full bg-white px-5 py-1 text-[24px] font-extrabold">
          {texts.won(progress.stickers.length, all.length)}
        </span>
      }
    >
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-4">
        {all.map(([code, name]) => {
          const won = progress.stickers.includes(code);
          return (
            <li key={code}>
              <button
                type="button"
                disabled={!won}
                aria-label={won ? name : texts.toWin}
                onClick={() => {
                  sounds.pop();
                  say(name);
                }}
                className={`grid min-h-[158px] w-full place-items-center rounded-[28px] border-5 border-white p-2 text-[20px] font-bold ${
                  won ? 'cursor-pointer bg-white' : 'border-dashed bg-white/45'
                }`}
              >
                <img
                  src={isSticker(code) ? art(code) : ''}
                  alt=""
                  className={`w-[92px] ${won ? '' : 'opacity-25 brightness-0'}`}
                />
                {won && <span>{name}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </Room>
  );
}

import { art, type Sticker, stickers } from './art';
import type { Shown } from './generators';
import { colors, shapes } from './shapes';
import { texts } from './texts';

/** Un número, una letra o una sílaba, en grande. */
export function Big({ children }: { children: string }) {
  return (
    <span className="block text-[46px] leading-[1.1] font-extrabold sm:text-[62px]">
      {children}
    </span>
  );
}

/** Lo que se ve en una pregunta o en una respuesta. */
export function Drawn({ shown }: { shown: Shown }) {
  switch (shown.type) {
    case 'text':
      return <Big>{shown.value}</Big>;
    case 'picture':
      return (
        <img
          src={art(shown.drawing)}
          alt={stickers[shown.drawing]}
          draggable={false}
          style={shown.size ? { width: `min(${String(shown.size)}px, 32vw)` } : undefined}
          className={shown.size ? '' : 'w-[70px] sm:w-24'}
        />
      );
    case 'group':
      return (
        <Group
          {...shown}
          size={shown.small ? 'w-[34px] sm:w-11' : 'w-[54px] sm:w-[74px]'}
          room={shown.small ? 'max-w-[220px]' : 'max-w-[520px]'}
        />
      );
    case 'sum': {
      const size = { drawing: shown.drawing, size: 'w-[34px] sm:w-[46px]', room: 'max-w-[220px]' };
      return (
        <span className="flex items-center gap-3 sm:gap-[18px]">
          <Group count={shown.first} {...size} />
          <b className="text-[44px] leading-none font-extrabold sm:text-[58px]">+</b>
          <Group count={shown.second} {...size} />
        </span>
      );
    }
    case 'shape':
      return (
        <svg
          viewBox="0 0 100 100"
          role="img"
          aria-label={`${shapes[shown.shape].name} ${colors[shown.color].name}`}
          className={`w-[66px] sm:w-[86px] ${colors[shown.color].fill}`}
        >
          <path d={shapes[shown.shape].path} strokeLinejoin="round" />
        </svg>
      );
    case 'row':
      return (
        <span className="flex flex-wrap items-center justify-center gap-2">
          {shown.drawings.map((drawing, i) => (
            <img
              key={i}
              src={art(drawing)}
              alt={stickers[drawing]}
              draggable={false}
              className="w-[38px] sm:w-[66px]"
            />
          ))}
          <Gap className="size-[46px] sm:size-[74px]">?</Gap>
        </span>
      );
    case 'phrase':
      return (
        <span className="block max-w-[560px] px-1 text-[21px] leading-snug font-bold break-words sm:text-[25px]">
          {shown.value}
        </span>
      );
    case 'fraction':
      return (
        <svg
          viewBox={`0 0 ${String(shown.parts * 40)} 60`}
          role="img"
          aria-label={texts.strip}
          className="h-[70px] max-w-full sm:h-[90px]"
        >
          {Array.from({ length: shown.parts }, (_, i) => (
            <rect
              key={i}
              x={i * 40 + 2}
              y="2"
              width="36"
              height="56"
              rx="5"
              strokeWidth="3"
              className={`stroke-kid-ink ${i < shown.taken ? 'fill-(--kid)' : 'fill-white'}`}
            />
          ))}
        </svg>
      );
    case 'numbers':
      return (
        <span className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          {shown.values.map((n) => (
            <Big key={n}>{String(n)}</Big>
          ))}
          <Gap className="size-[56px] sm:size-[74px]">?</Gap>
        </span>
      );
    case 'clock':
      return <Clock hour={shown.hour} />;
    case 'word':
      return (
        <span className="grid justify-items-center gap-2">
          <img src={art(shown.drawing)} alt="" draggable={false} className="w-[120px]" />
          <span className="flex justify-center gap-[9px]">
            {[...shown.word].map((letter, i) =>
              i === shown.hidden ? (
                <Gap key={i} className="h-[58px] min-w-11 sm:h-[74px] sm:min-w-[60px]">
                  ?
                </Gap>
              ) : (
                <span
                  key={i}
                  className="border-kid-sand grid h-[58px] min-w-11 place-items-center rounded-2xl border-4 bg-white px-1 text-[32px] font-extrabold sm:h-[74px] sm:min-w-[60px] sm:text-[44px]"
                >
                  {letter.toUpperCase()}
                </span>
              ),
            )}
          </span>
        </span>
      );
  }
}

/** Lo que falta por poner. */
export function Gap({ className, children }: { className: string; children?: string }) {
  return (
    <span
      className={`grid place-items-center rounded-[20px] border-4 border-dashed border-(--kid) text-[32px] font-extrabold text-(--kid) sm:text-[40px] ${className}`}
    >
      {children}
    </span>
  );
}

/** No se dice cuántos hay: contarlos es el juego. */
function Group({
  drawing,
  count,
  gone = 0,
  size,
  room,
}: {
  drawing: Sticker;
  count: number;
  gone?: number;
  size: string;
  room: string;
}) {
  return (
    <span className={`flex flex-wrap justify-center gap-[9px] ${room}`}>
      {Array.from({ length: count }, (_, i) => (
        <img
          key={i}
          src={art(drawing)}
          alt=""
          draggable={false}
          className={`${size} ${i >= count - gone ? 'opacity-20' : ''}`}
        />
      ))}
    </span>
  );
}

function Clock({ hour }: { hour: number }) {
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={texts.hour} className="w-[210px]">
      <circle cx="100" cy="100" r="92" strokeWidth="12" className="stroke-kid-pen fill-white" />
      <g className="fill-kid-ink" fontSize="22" fontWeight="700" textAnchor="middle">
        {Array.from({ length: 12 }, (_, i) => (
          <text
            key={i}
            x={100 + 70 * Math.sin(((i + 1) * Math.PI) / 6)}
            y={108 - 70 * Math.cos(((i + 1) * Math.PI) / 6)}
          >
            {i + 1}
          </text>
        ))}
      </g>
      <path d="M100 100V42" strokeWidth="8" strokeLinecap="round" className="stroke-kid-ink" />
      <path
        d="M100 100V62"
        strokeWidth="12"
        strokeLinecap="round"
        transform={`rotate(${String(hour * 30)} 100 100)`}
        className="stroke-kid-let"
      />
      <circle cx="100" cy="100" r="9" className="fill-kid-ink" />
    </svg>
  );
}

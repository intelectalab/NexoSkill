import type { ReactNode } from 'react';

import { drawing } from '../questions/board/catalog';
import type { Level } from '../theme/palette';

/** Las de las instituciones, una por tipo, y la del equipo de NexoSkill. */
export type SceneName = Level | 'TEAM';

const Picture = ({ name, x, y, size }: { name: string; x: number; y: number; size: number }) => (
  <image href={drawing(name).url} x={x} y={y} width={size} height={size} />
);

/** El suelo sigue de lado a lado, por ancho que sea el lugar. */
const Ground = ({ y = 316 }: { y?: number }) => (
  <rect x={-1500} y={y} width={3600} height={900} opacity={0.22} />
);

function Kinder() {
  return (
    <>
      <circle cx={470} cy={92} r={86} opacity={0.12} />
      <ellipse cx={90} cy={380} rx={420} ry={150} opacity={0.14} />
      <ellipse cx={560} cy={400} rx={460} ry={170} opacity={0.14} />
      <Ground y={326} />
      <Picture name="sun" x={410} y={32} size={120} />
      <Picture name="cloud" x={60} y={40} size={110} />
      <Picture name="cloud" x={300} y={8} size={76} />
      <Picture name="house" x={214} y={118} size={190} />
      <Picture name="tree" x={36} y={136} size={176} />
      <Picture name="balloon" x={400} y={112} size={104} />
      <Picture name="llama" x={448} y={196} size={148} />
      <Picture name="chick" x={176} y={262} size={74} />
      <Picture name="ball" x={376} y={274} size={62} />
      <Picture name="butterfly" x={196} y={74} size={58} />
    </>
  );
}

function Primary() {
  const stops: [number, number, boolean][] = [
    [96, 296, true],
    [236, 246, true],
    [196, 170, true],
    [336, 132, false],
  ];
  return (
    <>
      <path
        d="M-1500 330L-60 330L150 150L262 236L420 62L690 330L2100 330V900H-1500Z"
        opacity={0.14}
      />
      <path d="M420 62L470 113L436 128L412 108L384 124L374 113Z" opacity={0.5} />
      <Ground y={326} />
      <path
        d="M96 296C176 316 256 296 236 246S120 200 196 170S300 172 336 132S388 92 420 66"
        fill="none"
        className="stroke-label"
        strokeWidth={9}
        strokeLinecap="round"
        strokeDasharray="1 20"
      />
      {stops.map(([x, y, done]) => (
        <g key={x} transform={`translate(${String(x)} ${String(y)})`}>
          <circle r={21} className="fill-label" />
          {done ? (
            <path
              d="M-9 0L-3 7L10 -7"
              fill="none"
              className="stroke-world-4"
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <circle r={8} className="fill-spark" />
          )}
        </g>
      ))}
      <path d="M420 66V2" className="stroke-label" strokeWidth={6} strokeLinecap="round" />
      <path d="M423 4L476 20L423 38Z" className="fill-spark" />
      <Picture name="backpack" x={424} y={196} size={142} />
      <Picture name="book" x={330} y={256} size={84} />
      <Picture name="cloud" x={30} y={28} size={96} />
      <Picture name="bird" x={250} y={30} size={62} />
    </>
  );
}

function School() {
  const lines = [40, 80, 120, 160, 200];
  return (
    <>
      <circle cx={300} cy={190} r={176} opacity={0.1} />
      <Ground />
      {/* El cuaderno abierto, con la parábola a medio trazar */}
      <g transform="rotate(-5 300 200)">
        <rect
          x={86}
          y={62}
          width={428}
          height={246}
          rx={12}
          className="fill-label-ink"
          opacity={0.35}
        />
        <path d="M94 54H300V294H94Q86 294 86 286V62Q86 54 94 54Z" className="fill-label" />
        <path d="M300 54H506Q514 54 514 62V286Q514 294 506 294H300Z" className="fill-label" />
        <g className="stroke-world-2" strokeWidth={1.2} opacity={0.3}>
          {lines.map((y) => (
            <path key={y} d={`M86 ${String(54 + y)}H514`} />
          ))}
          {[...lines, 240, 280, 320, 360, 400].map((x) => (
            <path key={x} d={`M${String(90 + x)} 54V294`} />
          ))}
        </g>
        <path d="M300 54V294" className="stroke-label-ink" strokeWidth={3} opacity={0.35} />
        <g className="stroke-label-ink" strokeWidth={3.5} strokeLinecap="round" fill="none">
          <path d="M112 254H280M130 272V78M122 88L130 76L138 88M270 246L282 254L270 262" />
        </g>
        <path
          d="M142 104Q196 372 256 96"
          className="stroke-world-1"
          fill="none"
          strokeWidth={6}
          strokeLinecap="round"
        />
        <g className="stroke-label-ink" strokeWidth={7} strokeLinecap="round" opacity={0.75}>
          <path d="M328 94H448M328 134H482M328 174H466" />
        </g>
        <rect x={322} y={202} width={110} height={26} className="fill-spark" />
        <path d="M328 214H424" className="stroke-label-ink" strokeWidth={7} strokeLinecap="round" />
      </g>
      {/* Escuadra y lápiz */}
      <path
        d="M430 330L566 330L566 150Z M486 306L542 306L542 232Z"
        fillRule="evenodd"
        className="fill-spark"
        opacity={0.92}
      />
      <g transform="translate(247 100) rotate(38)">
        <rect x={-8} y={-116} width={16} height={92} className="fill-world-4" />
        <rect x={-8} y={-134} width={16} height={18} rx={4} className="fill-world-1" />
        <path d="M-8 -24H8L0 0Z" className="fill-label" />
        <path d="M-3 -9H3L0 0Z" className="fill-label-ink" />
      </g>
    </>
  );
}

function Higher() {
  const books: [number, number, number, string][] = [
    [52, 280, 190, 'fill-world-2'],
    [70, 244, 160, 'fill-world-1'],
    [46, 208, 176, 'fill-world-4'],
    [78, 172, 136, 'fill-world-5'],
  ];
  return (
    <>
      <path d="M166 74L20 316H340Z" className="fill-spark" opacity={0.16} />
      <Ground />
      {books.map(([x, y, width, color]) => (
        <g key={y}>
          <rect x={x} y={y} width={width} height={36} rx={5} className={color} />
          <rect x={x + width - 14} y={y + 5} width={14} height={26} className="fill-label" />
          <path
            d={`M${String(x + 18)} ${String(y + 18)}h${String(width * 0.42)}`}
            className="stroke-label"
            strokeWidth={5}
            strokeLinecap="round"
            opacity={0.85}
          />
        </g>
      ))}
      {/* La lámpara */}
      <g
        className="stroke-label"
        strokeWidth={8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d="M282 314V186L226 88" />
        <path d="M248 314H316" />
      </g>
      <path d="M130 92L206 48L240 100Z" className="fill-label" />
      <circle cx={168} cy={84} r={13} className="fill-spark" />
      {/* La clase abierta en la computadora */}
      <rect x={350} y={148} width={220} height={150} rx={10} className="fill-label-ink" />
      <rect x={360} y={158} width={200} height={128} rx={4} className="fill-label" />
      <path d="M326 298H594L580 316H340Z" className="fill-label" />
      <g className="stroke-label-ink" strokeWidth={6} strokeLinecap="round" opacity={0.75}>
        <path d="M378 180H468M378 200H440" />
      </g>
      <path
        d="M378 262L414 238L444 248L484 210L540 188"
        className="stroke-world-1"
        strokeWidth={6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx={540} cy={188} r={8} className="fill-world-1" />
    </>
  );
}

function Academy() {
  const marked = [1, 3, 0, 2, 1, 3];
  return (
    <>
      <circle cx={250} cy={180} r={178} opacity={0.1} />
      <Ground />
      {/* La hoja de respuestas de un simulacro */}
      <g transform="rotate(-4 220 190)">
        <rect
          x={92}
          y={40}
          width={250}
          height={286}
          rx={10}
          className="fill-label-ink"
          opacity={0.3}
        />
        <rect x={84} y={32} width={250} height={286} rx={10} className="fill-label" />
        <path d="M94 32H324Q334 32 334 42V76H84V42Q84 32 94 32Z" className="fill-world-2" />
        <path d="M106 55H214" className="stroke-label" strokeWidth={9} strokeLinecap="round" />
        {marked.map((answer, row) => (
          <g key={row}>
            <path
              d={`M106 ${String(104 + row * 36)}H128`}
              className="stroke-label-ink"
              strokeWidth={7}
              strokeLinecap="round"
              opacity={0.6}
            />
            {[0, 1, 2, 3].map((option) => (
              <circle
                key={option}
                cx={166 + option * 42}
                cy={104 + row * 36}
                r={12}
                className={
                  option === answer ? 'fill-label-ink stroke-label-ink' : 'stroke-label-ink'
                }
                fill="none"
                strokeWidth={3}
              />
            ))}
          </g>
        ))}
      </g>
      {/* El lápiz, en la última que marcó */}
      <g transform="translate(300 268) rotate(30)">
        <rect x={-10} y={-150} width={20} height={118} className="fill-spark" />
        <rect x={-10} y={-172} width={20} height={22} rx={5} className="fill-world-1" />
        <path d="M-10 -32H10L0 0Z" className="fill-label" />
        <path d="M-4 -12H4L0 0Z" className="fill-label-ink" />
      </g>
      {/* El tiempo que queda */}
      <g>
        <rect x={462} y={104} width={24} height={26} className="fill-label" />
        <rect x={450} y={92} width={48} height={16} rx={6} className="fill-label" />
        <circle cx={474} cy={220} r={96} className="fill-label" />
        <circle cx={474} cy={220} r={80} className="fill-label-ink" opacity={0.12} />
        <path d="M474 220V140A80 80 0 0 1 543 260Z" className="fill-world-4" />
        <path
          d="M474 220V156M474 220L516 244"
          className="stroke-label-ink"
          strokeWidth={8}
          strokeLinecap="round"
        />
        <circle cx={474} cy={220} r={9} className="fill-label-ink" />
      </g>
    </>
  );
}

function Center() {
  const people: [number, string][] = [
    [84, 'fill-world-1'],
    [214, 'fill-spark'],
    [344, 'fill-world-5'],
    [474, 'fill-world-4'],
  ];
  return (
    <>
      <circle cx={280} cy={150} r={172} opacity={0.1} />
      <Ground y={300} />
      {/* La clase, en la pantalla de la sala */}
      <rect x={96} y={16} width={368} height={14} rx={7} className="fill-label-ink" />
      <rect x={110} y={30} width={340} height={194} className="fill-label" />
      <circle cx={186} cy={112} r={44} className="fill-world-2" />
      <path d="M173 90L208 112L173 134Z" className="fill-label" />
      <g className="stroke-label-ink" strokeLinecap="round">
        <path d="M258 78H416" strokeWidth={10} />
        <path d="M258 110H396M258 136H410" strokeWidth={6} opacity={0.35} />
      </g>
      <rect
        x={134}
        y={186}
        width={292}
        height={12}
        rx={6}
        className="fill-label-ink"
        opacity={0.2}
      />
      <rect x={134} y={186} width={182} height={12} rx={6} className="fill-world-4" />
      {/* Quienes la llevan, de espaldas */}
      {people.map(([x, color]) => (
        <g key={x}>
          <path
            d={`M${String(x - 54)} 350V318Q${String(x - 54)} 276 ${String(x)} 276T${String(x + 54)} 318V350Z`}
            className={color}
          />
          <circle cx={x} cy={248} r={30} className="fill-label-ink" />
        </g>
      ))}
      {/* El sello del certificado */}
      <g>
        <path d="M514 128L498 200L528 184L558 200L542 128Z" className="fill-world-1" />
        <circle cx={528} cy={104} r={46} className="fill-spark" />
        <circle cx={528} cy={104} r={33} className="fill-label" />
        <path
          d="M512 104L524 117L546 92"
          className="stroke-label-ink"
          strokeWidth={8}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </g>
    </>
  );
}

function Company() {
  return (
    <>
      <circle cx={330} cy={180} r={170} opacity={0.1} />
      <Ground />
      {/* El curso, por secciones */}
      <rect x={44} y={70} width={310} height={222} rx={12} className="fill-label" />
      <path d="M56 70H342Q354 70 354 82V104H44V82Q44 70 56 70Z" className="fill-label-ink" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${String(i * 54)})`}>
          <circle cx={78} cy={142} r={15} className={i < 2 ? 'fill-world-4' : 'fill-spark'} />
          {i < 2 && (
            <path
              d="M71 142L76 148L86 136"
              className="stroke-label"
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          )}
          <path
            d={`M110 135H${String([266, 236, 286][i])}`}
            className="stroke-label-ink"
            strokeWidth={7}
            strokeLinecap="round"
            opacity={0.8}
          />
          <path
            d={`M110 152H${String([206, 316, 224][i])}`}
            className="stroke-label-ink"
            strokeWidth={5}
            strokeLinecap="round"
            opacity={0.3}
          />
        </g>
      ))}
      {/* El certificado */}
      <g transform="rotate(4 450 210)">
        <rect
          x={318}
          y={148}
          width={248}
          height={172}
          rx={6}
          className="fill-label-ink"
          opacity={0.3}
        />
        <rect x={312} y={140} width={248} height={172} rx={6} className="fill-label" />
        <rect
          x={323}
          y={151}
          width={226}
          height={150}
          rx={2}
          fill="none"
          className="stroke-spark"
          strokeWidth={4}
        />
        <g className="stroke-label-ink" strokeLinecap="round">
          <path d="M376 186H496" strokeWidth={9} />
          <path d="M352 214H520M372 234H500" strokeWidth={5} opacity={0.35} />
          <path d="M350 276Q366 254 376 272T400 266T426 270" strokeWidth={3.5} fill="none" />
        </g>
        <path d="M486 268L474 312L494 302L514 312L502 268Z" className="fill-world-1" />
        <circle cx={494} cy={264} r={23} className="fill-spark" />
        <circle cx={494} cy={264} r={13} className="fill-label" />
      </g>
    </>
  );
}

/** Un edificio de cada tipo: todas las instituciones, en una misma calle. */
function Team() {
  const windows = (x: number, y: number, columns: number, rows: number) =>
    Array.from({ length: columns * rows }, (_, i) => (
      <rect
        key={`${String(x)}-${String(i)}`}
        x={x + (i % columns) * 30}
        y={y + Math.floor(i / columns) * 36}
        width={16}
        height={20}
        className="fill-side"
        opacity={0.75}
      />
    ));
  return (
    <>
      <g opacity={0.12}>
        <rect x={-110} y={196} width={120} height={120} />
        <rect x={552} y={150} width={120} height={166} />
      </g>
      <Ground />
      <g opacity={0.85}>
        <path d="M20 316V226L94 170L168 226V316Z" />
        <path d="M196 316V176H372V316Z" opacity={0.75} />
        <path d="M188 176L284 112L380 176Z" />
        <rect x={408} y={60} width={136} height={256} opacity={0.85} />
      </g>
      <rect x={80} y={270} width={28} height={46} className="fill-side" />
      {windows(48, 230, 1, 1)}
      {windows(124, 230, 1, 1)}
      <circle cx={284} cy={152} r={13} className="fill-side" />
      {[214, 250, 286, 322].map((x) => (
        <rect
          key={x}
          x={x + 6}
          y={194}
          width={14}
          height={122}
          className="fill-side"
          opacity={0.75}
        />
      ))}
      {windows(425, 82, 4, 5)}
      <rect x={460} y={276} width={32} height={40} className="fill-side" />
    </>
  );
}

const scenes: Record<SceneName, () => ReactNode> = {
  KINDER: Kinder,
  PRIMARY: Primary,
  SCHOOL: School,
  HIGHER: Higher,
  ACADEMY: Academy,
  CENTER: Center,
  COMPANY: Company,
  TEAM: Team,
};

/**
 * El dibujo del ingreso. Lo que no es un objeto se pinta con el color del texto, casi transparente:
 * sobre el forro sale en tonos del color de la institución, sea cual sea. Solo adorna.
 */
export function Scene({ name, className = '' }: { name: SceneName; className?: string }) {
  const Drawn = scenes[name];
  return (
    <svg
      viewBox="0 0 600 350"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      className={`overflow-visible fill-current ${className}`}
    >
      <Drawn />
    </svg>
  );
}

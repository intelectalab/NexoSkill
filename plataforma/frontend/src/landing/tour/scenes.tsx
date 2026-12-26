import type { ReactNode } from 'react';

/** De 0 a 1 entre dos momentos, con arranque y llegada suaves. */
export const ease = (t: number, from: number, to: number) => {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
};

export const SECONDS = 50;
/** El momento que se ve antes de empezar. */
export const COVER = 12.8;

export interface TourOptions {
  /** La dirección de muestra: con dominio propio o no. */
  address: string;
  /** Los temas se pueden pagar por separado. */
  topics: boolean;
}

const CAPTIONS: [number, string][] = [
  [0, 'NexoSkill: el aula virtual de tu institución.'],
  [6, 'Recibes un aula propia, con tu dirección, tu logo y tus colores.'],
  [15, 'Creas cursos por temas. Cada uno se abre al terminar el anterior.'],
  [25, 'Tus alumnos no solo leen: miden, arman, deciden y calculan.'],
  [34, 'Ves quién avanza, quién necesita ayuda y qué nota lleva.'],
  [42, 'Al terminar, reciben un certificado que cualquiera puede comprobar.'],
  [46.5, 'Solicita una demo y mira tu aula funcionando.'],
];
export const captionsFor = (topics: boolean): [number, string][] =>
  CAPTIONS.map(([from, text]) =>
    topics && from === 15
      ? [from, 'Creas cursos por temas. Se abren al aprobar el anterior, o al pagar.']
      : [from, text],
  );

export function T({
  x,
  y,
  size = 22,
  tone = 'fill-white',
  anchor = 'middle',
  weight = 600,
  children,
}: {
  x: number;
  y: number;
  size?: number;
  tone?: string;
  anchor?: 'start' | 'middle';
  weight?: number;
  children: ReactNode;
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize={size} fontWeight={weight} className={tone}>
      {children}
    </text>
  );
}

const DEEP = 'fill-site-deep';

export function Hand({ x, y }: { x: number; y: number }) {
  return (
    <path
      d={`M${String(x)} ${String(y)}l0 26 6.5 -6 5 11 6 -3 -5 -10 9 -1z`}
      className="stroke-site-deep fill-white"
      strokeWidth="2.5"
      strokeLinejoin="round"
    />
  );
}

function Mark({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${String(x)} ${String(y)}) scale(${String(scale)})`}>
      <path d="M0 0H7V28H0z" className="fill-site-amber" />
      <path d="M7 0L23 17.6V28L7 10.4z" className="fill-site-coral" />
      <path d="M23 0H30V28H23z" className="fill-site-mint" />
    </g>
  );
}

const Sheet = () => <rect x="90" y="46" width="780" height="388" rx="12" className="fill-white" />;

function Opening({ u }: { u: number }) {
  const k = ease(u, 0.6, 1.6);
  return (
    <>
      <Mark x={420} y={130 - 20 * (1 - k)} scale={4 * Math.max(0.01, k)} />
      <g opacity={ease(u, 1.8, 2.6)}>
        <T x={480} y={310} size={54} weight={700}>
          NexoSkill
        </T>
        <T x={480} y={352} size={24} tone="fill-site-lilac" weight={400}>
          El aula virtual de tu institución
        </T>
      </g>
    </>
  );
}

function Classroom({ u, address }: { u: number; address: string }) {
  const letters = Math.floor(ease(u, 0.5, 3) * address.length);
  const color = u > 5.6 ? 'fill-site-sea' : u > 4.4 ? 'fill-site-leaf' : 'fill-site-carmine';
  return (
    <>
      <rect x="90" y="50" width="780" height="390" rx="12" className="fill-white" />
      <path d="M90 62a12 12 0 0 1 12-12h756a12 12 0 0 1 12 12v38H90z" className="fill-site-veil" />
      <rect x="180" y="62" width="520" height="27" rx="6" className="fill-white" />
      <T x={196} y={82} size={17} tone={DEEP} anchor="start">
        {address.slice(0, letters)}
        {u < 3.2 && Math.floor(u * 2.5) % 2 === 1 && '|'}
      </T>
      <g opacity={ease(u, 3, 3.8)}>
        <rect x="90" y="100" width="170" height="340" className="fill-site-night" />
        <rect x="110" y="122" width="34" height="34" rx="7" className={color} />
        <T x={156} y={145} size={18} anchor="start" weight={700}>
          Tu logo
        </T>
        {['Inicio', 'Mis cursos', 'Simulacros', 'Mis notas', 'Certificados'].map((name, i) => (
          <g key={name}>
            {i === 1 && (
              <rect
                x="100"
                y="202"
                width="150"
                height="35"
                rx="6"
                opacity=".14"
                className="fill-white"
              />
            )}
            <T x={116} y={184 + i * 42} size={16} anchor="start" weight={i === 1 ? 700 : 400}>
              {name}
            </T>
          </g>
        ))}
        <T x={290} y={146} size={27} tone={DEEP} anchor="start" weight={700}>
          Mis cursos
        </T>
        {['Seguridad', 'Atención', 'Finanzas'].map((name, i) => {
          const a = ease(u, 3.6 + i * 0.3, 4.3 + i * 0.3);
          return (
            <g
              key={name}
              opacity={a}
              transform={`translate(${String(290 + i * 190)} ${String(176 + (1 - a) * 18)})`}
            >
              <rect
                width="174"
                height="214"
                rx="9"
                className="stroke-site-hair fill-white"
                strokeWidth="1.5"
              />
              <path
                d="M0 9a9 9 0 0 1 9-9h156a9 9 0 0 1 9 9v77H0z"
                className={i === 0 ? color : 'fill-site-plum'}
              />
              <T x={14} y={116} size={18} tone={DEEP} anchor="start" weight={700}>
                {name}
              </T>
              <rect x="14" y="136" width="146" height="7" rx="3.5" className="fill-site-hair" />
              <rect
                x="14"
                y="136"
                width={146 * ([0.8, 0.45, 0.15][i] ?? 0) * a}
                height="7"
                rx="3.5"
                className={color}
              />
              <rect x="14" y="164" width="84" height="32" rx="6" className={color} />
              <T x={56} y={186} size={15} weight={700}>
                Seguir
              </T>
            </g>
          );
        })}
      </g>
    </>
  );
}

const TOPICS = [
  ['Escuchar', 'al cliente'],
  ['Casos difíciles', ''],
  ['Precios y', 'descuentos'],
  ['Tu plan', 'de atención'],
] as const;
const TOPIC_TONES = ['fill-site-amber', 'fill-site-mint', 'fill-site-coral', 'fill-site-violet'];

/** Los temas se abren uno tras otro. El tercero se paga aparte solo si esa función ya se anuncia. */
export function Topics({
  u,
  topics,
  title = 'Cursos por temas',
}: {
  u: number;
  topics: boolean;
  title?: string;
}) {
  const first = ease(u, 1, 3.4);
  const second = ease(u, 5.2, 6.8);
  const opened = [1, ease(u, 4.2, 5), ease(u, 8, 8.8), 0];
  const paid = topics && u > 7;
  return (
    <>
      <T x={40} y={78} size={30} anchor="start" weight={700}>
        {title}
      </T>
      {TOPICS.map((lines, i) => {
        const a = ease(u, i * 0.15, 0.6 + i * 0.15);
        const open = i === 0 || (opened[i] ?? 0) > 0.5;
        const progress = [first, second, 0, 0][i] ?? 0;
        const pays = topics && i === 2;
        return (
          <g
            key={i}
            opacity={a}
            transform={`translate(${String(40 + i * 222)} ${String(130 + (1 - a) * 24)})`}
          >
            <rect width="206" height="236" rx="12" className="fill-white" />
            <path
              d="M0 12a12 12 0 0 1 12-12h182a12 12 0 0 1 12 12v62H0z"
              className={open ? TOPIC_TONES[i] : 'fill-site-bone'}
            />
            <T x={16} y={46} size={19} tone={DEEP} anchor="start" weight={700}>
              Tema {i + 1}
            </T>
            {lines.map((line, j) => (
              <T key={j} x={16} y={112 + j * 25} size={20} tone={DEEP} anchor="start" weight={700}>
                {line}
              </T>
            ))}
            <rect x="16" y="160" width="174" height="9" rx="4.5" className="fill-site-hair" />
            <rect
              x="16"
              y="160"
              width={174 * progress}
              height="9"
              rx="4.5"
              className="fill-site-carmine"
            />
            {open ? (
              <T
                x={16}
                y={206}
                size={18}
                tone={progress >= 1 ? 'fill-site-leaf-ink' : 'fill-site-text'}
                anchor="start"
              >
                {progress >= 1
                  ? topics
                    ? '✓ Aprobado'
                    : '✓ Terminado'
                  : progress > 0
                    ? `${String(Math.round(progress * 100))} %`
                    : 'Abierto'}
              </T>
            ) : pays ? (
              <>
                <rect
                  x="16"
                  y="184"
                  width={paid ? 110 : 92}
                  height="34"
                  rx="7"
                  className={paid ? 'fill-site-leaf' : 'fill-site-plum'}
                />
                <T x={paid ? 71 : 62} y={207} size={17} weight={700}>
                  {paid ? '✓ Pagado' : 'S/ 20'}
                </T>
              </>
            ) : (
              <T x={16} y={206} size={16} tone="fill-site-faint" anchor="start">
                {topics ? 'Aprueba el anterior' : 'Termina el anterior'}
              </T>
            )}
          </g>
        );
      })}
      {topics && u > 6 && u < 7.6 && (
        <Hand x={640 - 60 * ease(u, 6, 7)} y={430 - 90 * ease(u, 6, 7)} />
      )}
    </>
  );
}

function Circuit({ u }: { u: number }) {
  const volts = 6 + 6 * ease(u, 1.4, 3);
  const amps = volts / 4;
  const right = u > 5.2;
  const knob = 560 + (220 * (volts - 4)) / 10;
  return (
    <>
      <Sheet />
      <T x={126} y={100} size={26} tone={DEEP} anchor="start" weight={700}>
        Ajusta la pila para que circulen 3 A
      </T>
      <path d="M170 170H470V340H170Z" className="stroke-site-deep fill-none" strokeWidth="5" />
      {Array.from({ length: 13 }, (_, i) => {
        const d = (i * 72 + u * amps * 46) % 940;
        const [x, y] =
          d < 300
            ? [170 + d, 170]
            : d < 470
              ? [470, d - 130]
              : d < 770
                ? [940 - d, 340]
                : [170, 1110 - d];
        return <circle key={i} cx={x} cy={y} r="6.5" className="fill-site-mint" />;
      })}
      <rect x="138" y="226" width="64" height="58" rx="8" className="fill-site-amber" />
      <T x={170} y={262} size={20} tone={DEEP} weight={800}>
        {Math.round(volts)} V
      </T>
      <rect x="270" y="320" width="100" height="40" rx="8" className="fill-site-coral" />
      <T x={320} y={347} size={20} tone={DEEP} weight={800}>
        4 Ω
      </T>
      <T x={670} y={190} size={20} tone="fill-site-faint">
        Corriente
      </T>
      <T x={670} y={256} size={60} tone={right ? 'fill-site-leaf' : DEEP} weight={800}>
        {amps.toFixed(1).replace('.0', '')} A
      </T>
      <rect x="560" y="290" width="220" height="10" rx="5" className="fill-site-hair" />
      <rect x="560" y="290" width={knob - 560} height="10" rx="5" className="fill-site-carmine" />
      <circle cx={knob} cy="295" r="15" className="fill-site-carmine" />
      {u > 1 && u < 3.4 && <Hand x={knob - 4} y={300} />}
      {right && (
        <g opacity={ease(u, 5.2, 5.8)}>
          <rect x="570" y="346" width="200" height="48" rx="8" className="fill-site-leaf-soft" />
          <T x={670} y={378} tone="fill-site-leaf-ink" weight={700}>
            ✓ Correcto
          </T>
        </g>
      )}
    </>
  );
}

const GROUP = [
  { name: 'Ana Torres', progress: 0.92, mark: '18' },
  { name: 'Luis Vera', progress: 0.78, mark: '16' },
  { name: 'Rosa Díaz', progress: 0.61, mark: '14' },
  { name: 'Iván Paz', progress: 0.24, mark: '09' },
];

function Group({ u }: { u: number }) {
  return (
    <>
      <Sheet />
      <T x={126} y={98} size={26} tone={DEEP} anchor="start" weight={700}>
        Avance del grupo
      </T>
      {GROUP.map(({ name, progress, mark }, i) => {
        const done = progress * ease(u, 0.5 + i * 0.35, 1.9 + i * 0.35);
        const y = 150 + i * 70;
        const low = Number(mark) < 11;
        return (
          <g key={name}>
            <T x={126} y={y} size={19} tone={DEEP} anchor="start">
              {name}
            </T>
            <rect x="290" y={y - 14} width="330" height="14" rx="7" className="fill-site-veil" />
            <rect
              x="290"
              y={y - 14}
              width={330 * done}
              height="14"
              rx="7"
              className={low ? 'fill-site-clay' : 'fill-site-carmine'}
            />
            <T x={650} y={y} size={19} tone="fill-site-text" anchor="start">
              {Math.round(done * 100)} %
            </T>
            <g opacity={ease(u, 2.4 + i * 0.2, 3 + i * 0.2)}>
              <rect
                x="752"
                y={y - 27}
                width="62"
                height="38"
                rx="7"
                className={low ? 'fill-site-rust-soft' : 'fill-site-leaf-soft'}
              />
              <T
                x={783}
                y={y}
                size={20}
                tone={low ? 'fill-site-rust' : 'fill-site-leaf-ink'}
                weight={800}
              >
                {mark}
              </T>
            </g>
          </g>
        );
      })}
      <g opacity={ease(u, 4, 4.8)}>
        <T x={126} y={414} size={19} tone="fill-site-rust" anchor="start" weight={700}>
          Iván necesita ayuda: escríbele hoy
        </T>
      </g>
    </>
  );
}

function Certificate({ u }: { u: number }) {
  const z = ease(u, 0.2, 1.2);
  return (
    <g
      transform={`translate(${String(480 - 260 * z)} ${String(240 - 160 * z)}) scale(${String(Math.max(0.01, z))})`}
    >
      <rect width="520" height="320" rx="10" className="fill-paper" />
      <rect
        x="14"
        y="14"
        width="492"
        height="292"
        rx="6"
        className="stroke-site-carmine fill-none"
        strokeWidth="3"
      />
      <T x={260} y={84} size={36} tone={DEEP} weight={700}>
        Certificado
      </T>
      <T x={260} y={122} size={17} tone="fill-site-faint" weight={400}>
        otorgado a
      </T>
      <T x={260} y={166} size={32} tone="fill-site-carmine" weight={700}>
        Ana Torres
      </T>
      <T x={260} y={206} size={18} tone={DEEP} weight={500}>
        Atención al cliente, 8 horas
      </T>
      <rect x="408" y="222" width="66" height="66" rx="5" className="fill-site-mist" />
      <T x={441} y={262} size={20} tone={DEEP}>
        QR
      </T>
      <T x={46} y={276} size={16} tone="fill-site-faint" anchor="start" weight={500}>
        Código NX-7K2P
      </T>
    </g>
  );
}

function Closing({ u }: { u: number }) {
  return (
    <>
      <Mark x={420} y={96} scale={4} />
      <T x={480} y={282} size={44} weight={700}>
        Tu aula, con tu nombre
      </T>
      <g opacity={ease(u, 0.8, 1.4)}>
        <rect x="360" y="318" width="240" height="58" rx="8" className="fill-site-amber" />
        <T x={480} y={355} tone={DEEP} weight={700}>
          Solicitar demo
        </T>
      </g>
    </>
  );
}

/** El cuadro del recorrido en ese segundo. */
export function TourFrame({ t, address, topics }: TourOptions & { t: number }) {
  const scenes: [number, number, (u: number) => ReactNode][] = [
    [-0.6, 6, (u) => <Opening u={u} />],
    [6, 15, (u) => <Classroom u={u} address={address} />],
    [15, 25, (u) => <Topics u={u} topics={topics} />],
    [25, 34, (u) => <Circuit u={u} />],
    [34, 42, (u) => <Group u={u} />],
    [42, 46.6, (u) => <Certificate u={u} />],
    [46.6, 51, (u) => <Closing u={u} />],
  ];
  return (
    <svg viewBox="0 0 960 480" aria-hidden="true" className="block w-full font-sans">
      <rect width="960" height="480" className="fill-site-deep" />
      {scenes.map(([from, to, draw]) => {
        const opacity = Math.min(ease(t, from, from + 0.5), 1 - ease(t, to - 0.4, to));
        return (
          opacity > 0 && (
            <g key={from} opacity={opacity}>
              {draw(t - from)}
            </g>
          )
        );
      })}
    </svg>
  );
}

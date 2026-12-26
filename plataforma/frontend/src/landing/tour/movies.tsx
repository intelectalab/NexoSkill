import type { ReactNode } from 'react';

import type { Landing } from '../api';
import { sampleAddress } from '../blocks';
import { captionsFor, COVER, ease, Hand, SECONDS, T, Topics, TourFrame } from './scenes';

export type MovieName = 'tour' | 'topics' | 'course' | 'exam' | 'badge' | 'water';
export interface MovieData {
  title: string;
  seconds: number;
  /** El momento que se ve antes de empezar. */
  still: number;
  captions: [number, string][];
  draw: (t: number) => ReactNode;
}

const DEEP = 'fill-site-deep';

function Screen({ tone = DEEP, children }: { tone?: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 720 360" aria-hidden="true" className="block w-full font-sans">
      <rect width="720" height="360" className={tone} />
      {children}
    </svg>
  );
}

const SECTION_TONES = ['fill-site-coral', 'fill-site-amber', 'fill-site-mint'];

/** Los archivos vuelan a su sección y el curso se publica. */
function CourseFrame({ t, scorm }: { t: number; scorm: boolean }) {
  const parts = [
    ['Video', 'Guía PDF', 'Foro'],
    ['Circuito', 'Tarea', scorm ? 'SCORM' : 'Clase en vivo'],
    ['Cuestionario', 'Encuesta', 'Certificado'],
  ];
  const published = ease(t, 17.6, 18.6);
  let hand: [number, number] = [600, 330];
  const cards = parts.flatMap((names, i) =>
    names.map((name, j) => {
      const from = 5.2 + (i * 3 + j) * 1.35;
      const at = ease(t, from, from + 0.9);
      const x = 560 + (58 + i * 216 - 560) * at;
      const y = 330 + (120 + j * 62 - 330) * at;
      if (at > 0 && at < 1) hand = [x + 90, y + 26];
      return { name, i, x, y, on: at > 0 };
    }),
  );
  return (
    <Screen>
      {parts.map((_, i) => {
        const a = ease(t, 0.6 + i * 1.1, 1.7 + i * 1.1);
        const x = 44 + i * 216;
        const y = 54 + (1 - a) * 30;
        return (
          <g key={i} opacity={a}>
            <rect x={x} y={y} width="200" height="262" rx="16" className="fill-white" />
            <rect x={x} y={y} width="200" height="12" rx="6" className={SECTION_TONES[i]} />
            <T x={x + 18} y={y + 46} size={20} tone={DEEP} anchor="start" weight={800}>
              Sección {i + 1}
            </T>
          </g>
        );
      })}
      {cards.map(
        ({ name, i, x, y, on }) =>
          on && (
            <g key={name}>
              <rect x={x} y={y} width="172" height="48" rx="10" className={SECTION_TONES[i]} />
              <T x={x + 16} y={y + 31} size={18} tone={DEEP} anchor="start" weight={700}>
                {name}
              </T>
            </g>
          ),
      )}
      {t > 5 && t < 17.5 && <Hand x={hand[0]} y={hand[1]} />}
      {published > 0 && (
        <g opacity={published}>
          <rect
            x="255"
            y={140 + (1 - published) * 20}
            width="230"
            height="72"
            rx="36"
            className="fill-site-leaf"
          />
          <T x={370} y={186} size={27}>
            ✓ Publicado
          </T>
        </g>
      )}
    </Screen>
  );
}

const CASES = [
  [12, 4],
  [20, 5],
  [30, 6],
] as const;

/** El mismo circuito, con otros valores para cada alumno. */
function ExamFrame({ t }: { t: number }) {
  const apart = ease(t, 4.5, 6.5);
  return (
    <Screen tone="fill-site-pine">
      {CASES.map(([volts, ohms], i) => {
        const right = ease(t, 11.5 + i * 1.2, 12.2 + i * 1.2);
        const x = 360 + (i - 1) * 215 * apart - 88;
        return (
          <g key={volts} transform={`translate(${String(x)} 52)`} opacity={i === 1 ? 1 : apart}>
            <rect width="176" height="262" rx="20" className="fill-white" />
            <g className="stroke-site-deep fill-white" strokeWidth="4">
              <path d="M28 60H148V130H28Z" className="fill-none" />
              <circle cx="28" cy="95" r="17" />
              <path d="M68 60l5-8 9 16 9-16 9 16 6-8" />
            </g>
            <T x={60} y={118} size={19} tone="fill-site-carmine" anchor="start" weight={700}>
              {t < 5 ? 'V' : `${String(volts)} V`}
            </T>
            <T x={88} y={42} size={19} tone="fill-site-carmine" weight={700}>
              {t < 5 ? 'R' : `${String(ohms)} Ω`}
            </T>
            <rect
              x="18"
              y="158"
              width="140"
              height="42"
              rx="10"
              className={right > 0 ? 'fill-site-leaf-soft' : 'fill-site-mist'}
            />
            <T x={88} y={186} size={20} tone={DEEP}>
              {t > 8.5 ? `I = ${String(volts / ohms)} A` : 'I = ?'}
            </T>
            {right > 0 && (
              <>
                <circle cx="88" cy="228" r={19 * right} className="fill-site-leaf" />
                <path
                  d="M79 228l7 7 12-13"
                  strokeWidth="5"
                  opacity={right}
                  className="fill-none stroke-white"
                />
              </>
            )}
          </g>
        );
      })}
    </Screen>
  );
}

/** El avance se llena, gana una insignia y recibe su certificado. */
function BadgeFrame({ t }: { t: number }) {
  const done = ease(t, 0.5, 6.5);
  const badge = ease(t, 7, 8.5);
  const paper = ease(t, 13, 15);
  const around = 2 * Math.PI * 62;
  const x = 360 - 150 * badge;
  return (
    <Screen tone="fill-site-umber">
      <g opacity={1 - paper}>
        <g className="fill-none" strokeWidth="18">
          <circle cx={x} cy="180" r="62" className="stroke-site-bronze" />
          <circle
            cx={x}
            cy="180"
            r="62"
            strokeLinecap="round"
            strokeDasharray={around}
            strokeDashoffset={around * (1 - done)}
            transform={`rotate(-90 ${String(x)} 180)`}
            className="stroke-site-amber"
          />
        </g>
        <T x={x} y={192} size={34} weight={800}>
          {Math.round(done * 100)}%
        </T>
        {badge > 0 && (
          <g
            transform={`translate(520 180) scale(${String(badge)}) rotate(${String((1 - badge) * 90)})`}
          >
            <circle r="60" className="fill-site-leaf" />
            <circle r="54" className="fill-site-mint" />
            <circle r="43" className="fill-site-deep" />
            <path
              d="M-21 2L-7 17 22 -15"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="fill-none stroke-white"
            />
          </g>
        )}
      </g>
      {paper > 0 && (
        <g
          transform={`translate(${String(360 - 200 * paper)} ${String(180 - 128 * paper)}) scale(${String(paper)})`}
        >
          <rect width="400" height="256" rx="10" className="fill-paper" />
          <rect
            x="12"
            y="12"
            width="376"
            height="232"
            rx="6"
            strokeWidth="4"
            className="stroke-site-carmine fill-none"
          />
          <T x={200} y={70} size={30} tone={DEEP} weight={800}>
            Certificado
          </T>
          <T x={200} y={106} size={16} tone="fill-site-faint">
            otorgado a
          </T>
          <path d="M90 146H310" strokeWidth="3" className="stroke-site-deep" />
          <T x={200} y={138} size={24} tone="fill-site-carmine">
            Camila Ortiz
          </T>
          <rect x="306" y="176" width="56" height="50" rx="5" className="fill-site-mist" />
          <T x={334} y={207} size={18} tone={DEEP}>
            QR
          </T>
          <T x={40} y={212} size={15} tone="fill-site-faint" anchor="start">
            Código verificable
          </T>
        </g>
      )}
    </Screen>
  );
}

/** De 0 a 1 entre dos momentos, a paso constante. */
const between = (t: number, from: number, to: number) =>
  Math.max(0, Math.min(1, (t - from) / (to - from)));
const at = (n: number) => n.toFixed(1);

/** El agua se evapora, se junta en una nube y vuelve como lluvia. */
function WaterFrame({ t }: { t: number }) {
  const cloud = between(t, 9, 15);
  const rain = between(t, 16, 18);
  const x = 480 - between(t, 14, 17) * 270;
  const puffs = (tone: string, opacity = 1) => (
    <g className={tone} opacity={opacity}>
      <circle cx="-52" cy="6" r="32" />
      <circle cx="0" cy="-12" r="44" />
      <circle cx="52" cy="6" r="34" />
      <rect x="-74" y="4" width="152" height="36" rx="18" />
    </g>
  );
  return (
    <Screen tone="fill-site-sky">
      <circle cx="640" cy="62" r={36 + Math.sin(t * 2) * 2} className="fill-site-amber" />
      {Array.from({ length: 10 }, (_, i) => (
        <path
          key={i}
          d="M640 8v-9"
          strokeWidth="6"
          transform={`rotate(${at(i * 36 + t * 8)} 640 62)`}
          className="stroke-site-amber"
        />
      ))}
      <path d="M0 360V210L90 120L150 190L210 140L330 290V360Z" className="fill-site-hill" />
      <path
        d="M90 120L116 151L96 146L74 152L62 148Z M210 140L232 170L212 164L190 158Z"
        className="fill-white"
      />
      <path d="M250 360V286H720V360Z" className="fill-site-lake" />
      <path
        d={`M250 ${at(290 + Math.sin(t * 2) * 3)}Q310 280 370 290T490 290T610 290T720 288`}
        strokeWidth="5"
        className="stroke-site-foam fill-none"
      />
      <path
        d="M150 190Q190 240 230 262T300 300"
        strokeWidth={6 + between(t, 18, 21) * 9}
        strokeLinecap="round"
        className="stroke-site-lake fill-none"
      />
      {t > 19 &&
        [0, 1, 2].map((i) => {
          const p = (t * 0.35 + i / 3) % 1;
          return (
            <circle
              key={i}
              cx={150 + 150 * p}
              cy={190 + 110 * Math.sqrt(p)}
              r="5"
              className="fill-white"
            />
          );
        })}
      {t > 3 &&
        Array.from({ length: 13 }, (_, i) => {
          const p = (t * 0.16 + i * 0.618) % 1;
          return (
            <path
              key={i}
              d={`M${at(300 + i * 28 + Math.sin(p * 9 + i) * 9)} ${at(276 - p * 170)}q8 -9 0 -18t0 -18`}
              strokeWidth="5"
              strokeLinecap="round"
              opacity={between(t, 3, 5) * (1 - between(t, 17, 20)) * (1 - p)}
              className="fill-none stroke-white"
            />
          );
        })}
      {rain > 0 &&
        Array.from({ length: 16 }, (_, i) => (
          <path
            key={i}
            d={`M${at(x - 80 + i * 11)} ${at(116 + ((t * 0.9 + i * 0.37) % 1) * 115)}l-4 14`}
            strokeWidth="4"
            strokeLinecap="round"
            opacity={rain * (1 - between(t, 22, 24))}
            className="stroke-site-lake"
          />
        ))}
      <g
        opacity={cloud}
        transform={`translate(${at(x)} 92) scale(${(0.5 + cloud * 0.5).toFixed(2)})`}
      >
        {puffs('fill-white')}
        {rain > 0 && puffs('fill-site-storm', rain)}
      </g>
    </Screen>
  );
}

/** Los videos del sitio. Lo que todavía no se anuncia tampoco sale en ellos. */
export function movieFor(name: MovieName, landing: Landing): MovieData {
  const topics = landing.ready.includes('topics');
  const scorm = landing.ready.includes('scorm');
  switch (name) {
    case 'tour':
      return {
        title: `NexoSkill en ${String(SECONDS)} segundos`,
        seconds: SECONDS,
        still: COVER,
        captions: captionsFor(topics),
        draw: (t) => <TourFrame t={t} topics={topics} address={sampleAddress(landing)} />,
      };
    case 'topics':
      return {
        title: topics
          ? 'Temas que se abren al aprobar o al pagar'
          : 'Temas que se abren uno tras otro',
        seconds: 13,
        still: 8.6,
        captions: topics
          ? [
              [0, 'Cada curso se divide en temas, como cursos dentro del curso.'],
              [3.6, 'Aprueba uno y se abre el siguiente.'],
              [6.4, 'Los temas de pago se compran por separado, o con el curso completo.'],
              [9.6, 'El alumno avanza a su ritmo.'],
            ]
          : [
              [0, 'Cada curso se divide en temas, como cursos dentro del curso.'],
              [3.6, 'Termina uno y se abre el siguiente.'],
              [9.6, 'El alumno avanza a su ritmo.'],
            ],
        draw: (t) => (
          <svg viewBox="0 0 960 480" aria-hidden="true" className="block w-full font-sans">
            <rect width="960" height="480" className={DEEP} />
            <Topics u={t} topics={topics} title="Atención al cliente, paso a paso" />
          </svg>
        ),
      };
    case 'course':
      return {
        title: 'Arma un curso en minutos',
        seconds: 22,
        still: 17.16,
        captions: [
          [0, 'Crea el curso y sus secciones.'],
          [5, 'Arrastra tus archivos: cada uno se vuelve un material.'],
          [
            11,
            scorm
              ? 'Agrega un cuestionario, una tarea o un paquete SCORM.'
              : 'Agrega un cuestionario, una tarea o una clase en vivo.',
          ],
          [17, 'Publica. Tus alumnos ya pueden entrar.'],
        ],
        draw: (t) => <CourseFrame t={t} scorm={scorm} />,
      };
    case 'exam':
      return {
        title: 'Un examen distinto para cada alumno',
        seconds: 22,
        still: 17.16,
        captions: [
          [0, 'El docente arma un solo problema.'],
          [5, 'Cada alumno recibe otros valores.'],
          [11, 'El sistema calcula y corrige cada versión.'],
          [17, 'Tú solo revisas lo que de verdad necesita tus ojos.'],
        ],
        draw: (t) => <ExamFrame t={t} />,
      };
    case 'badge':
      return {
        title: 'Del primer clic al certificado',
        seconds: 20,
        still: 15.6,
        captions: [
          [0, 'El alumno ve cuánto avanzó y qué le falta.'],
          [7, 'Gana insignias por lo que logra, no por entrar.'],
          [13, 'Al terminar, recibe un certificado que cualquiera puede comprobar.'],
        ],
        draw: (t) => <BadgeFrame t={t} />,
      };
    case 'water':
      return {
        title: 'El viaje del agua',
        seconds: 24,
        still: 18.72,
        captions: [
          [0, 'El sol calienta el agua y sube como vapor.'],
          [9, 'Arriba hace frío: el vapor se vuelve nube.'],
          [16, 'Las gotas crecen y cae la lluvia.'],
        ],
        draw: (t) => <WaterFrame t={t} />,
      };
  }
}

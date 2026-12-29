import { Activity, AudioLines, Heart, Ruler, Square } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { define, numberOrEmpty } from './define';
import { onDrag } from './drag';
import { Chosen, option, OptionsAnswer, OptionsForm, type Option } from './options';
import { Slide } from './Slide';

const t = texts.heart;
type Rhythm = keyof typeof t.rhythms;

const SECOND = 240;
const TALL = 230;
const s = (n: number) => String(Math.round(n * 100) / 100);
const heightOf = (value: number) => 150 - value * 105;

/** El trazo sobre su papel: cuadros chicos de 0.04 segundos y grandes de 0.2. */
function Paper({
  trace,
  seconds,
  children,
  ...props
}: {
  trace: number[];
  seconds: number;
  children?: ReactNode;
} & ReturnType<typeof onDrag>) {
  const wide = seconds * SECOND;
  const lines = (every: number) => {
    const across = Array.from({ length: Math.floor(wide / every) + 1 }, (_, i) => i * every);
    const down = Array.from({ length: Math.floor(TALL / every) + 1 }, (_, i) => i * every);
    return `${across.map((x) => `M${s(x)} 0V${s(TALL)}`).join('')}${down.map((y) => `M0 ${s(y)}H${s(wide)}`).join('')}`;
  };
  return (
    <svg
      viewBox={`0 0 ${s(wide)} ${s(TALL)}`}
      aria-hidden="true"
      className="border-line bg-surface block w-full rounded-xl border"
      {...props}
    >
      <path d={lines(9.6)} className="stroke-line" strokeWidth={0.5} opacity={0.7} />
      <path d={lines(48)} className="stroke-line" strokeWidth={1.8} />
      <path
        d={trace
          .map(
            (value, i) =>
              `${i === 0 ? 'M' : 'L'}${s((i / (trace.length - 1)) * wide)} ${s(heightOf(value))}`,
          )
          .join('')}
        fill="none"
        className="stroke-ink"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      {children}
    </svg>
  );
}

function RhythmFields({
  value,
  onChange,
  errors,
  from,
  to,
}: {
  value: { rhythm: Rhythm; rate: number | '' };
  onChange: (change: { rhythm?: Rhythm; rate?: number | '' }) => void;
  errors: Record<string, string>;
  from: number;
  to: number;
}) {
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <Select
        label={t.rhythm}
        options={t.rhythms}
        value={value.rhythm}
        onChange={(e) => onChange({ rhythm: e.target.value as Rhythm })}
        error={errors.rhythm}
      />
      <Field
        label={t.rate}
        hint={t.rateHint(from, to)}
        type="number"
        min={from}
        max={to}
        value={value.rate}
        onChange={(e) => onChange({ rate: numberOrEmpty(e.target.value) })}
        error={errors.rate}
      />
    </div>
  );
}

interface Traced {
  trace: number[];
  seconds: number;
}

/** Todo lo que se puede tocar. No dice qué es un latido: eso lo sabe el servidor. */
function Spots({
  prompt: { trace, seconds, spots },
  marks,
  onToggle,
}: {
  prompt: Traced & { spots: number[] };
  marks: number[];
  onToggle?: ((spot: number) => void) | undefined;
}) {
  const edge = (i: number) => {
    const [a, b] = [spots[i - 1], spots[i]];
    if (a === undefined) return Math.max(0, (b ?? 0) - 0.14);
    return b === undefined ? Math.min(seconds, a + 0.14) : (a + b) / 2;
  };
  return (
    // En un teléfono el trazo se desliza: los dedos necesitan sitio
    <div className="overflow-x-auto">
      <div className="relative" style={{ minWidth: `${String(seconds * 11)}rem` }}>
        <Paper trace={trace} seconds={seconds} />
        {spots.map((at, i) => {
          const [from, to] = [edge(i), edge(i + 1)];
          const order = marks.indexOf(i);
          const place = {
            left: `${s((from / seconds) * 100)}%`,
            width: `${s(((to - from) / seconds) * 100)}%`,
          };
          const badge = order >= 0 && (
            <span
              className="bg-brand text-on-brand absolute top-1 grid size-7 -translate-x-1/2 place-items-center rounded-full text-[0.9375rem] font-bold"
              style={{ left: `${s(((at - from) / (to - from)) * 100)}%` }}
            >
              {onToggle ? order + 1 : '✓'}
            </span>
          );
          return onToggle ? (
            <button
              key={at}
              type="button"
              aria-pressed={order >= 0}
              aria-label={t.spot(i + 1, at)}
              onClick={() => onToggle(i)}
              className={`focus-visible:outline-brand-ink absolute inset-y-0 rounded-lg focus-visible:outline-2 ${order >= 0 ? 'bg-brand/20' : 'hover:bg-brand/10'}`}
              style={place}
            >
              {badge}
            </button>
          ) : (
            <span key={at} className="absolute inset-y-0" style={place}>
              {badge}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export const traceMark = define<
  { rhythm: Rhythm; rate: number | ''; ask: keyof typeof t.asks },
  Traced & { ask: string; spots: number[] },
  { marks: number[] },
  { marks: number[] }
>({
  name: 'Tocar los latidos',
  detail: 'Encontrar los latidos en un electrocardiograma',
  icon: Activity,
  empty: { rhythm: 'regular', rate: 75, ask: 'all' },
  sample: {
    stem: 'Toca todos los latidos que veas.',
    hint: 'Busca los picos altos y delgados.',
    explanation:
      'Cada pico alto es un latido. La onda baja que viene después es parte del mismo latido: el corazón se prepara para el siguiente.',
    content: { rhythm: 'regular', rate: 75, ask: 'all' },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <RhythmFields
        value={value}
        onChange={(change) => onChange({ ...value, ...change })}
        errors={errors}
        from={40}
        to={150}
      />
      <Select
        label={t.ask}
        options={t.asks}
        value={value.ask}
        onChange={(e) => onChange({ ...value, ask: e.target.value as 'all' })}
        error={errors.ask}
      />
    </div>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const marks = value?.marks ?? [];
    return (
      <div className="grid gap-3">
        {!disabled && <p className="text-muted">{t.markHelp}</p>}
        <Spots
          prompt={prompt}
          marks={marks}
          onToggle={
            disabled
              ? undefined
              : (i) =>
                  onChange({
                    marks: marks.includes(i) ? marks.filter((m) => m !== i) : [...marks, i],
                  })
          }
        />
        <p aria-live="polite" className="font-semibold">
          {t.marked(marks.length)}
        </p>
      </div>
    );
  },
  ready: (_, value) => value.marks.length > 0,
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <Spots prompt={prompt} marks={solution.marks} />
      <p>{t.beatsAt(solution.marks.map((i) => (prompt.spots[i] ?? 0).toFixed(2)).join(', '))}</p>
    </div>
  ),
});

interface Gap {
  from: number;
  to: number;
}
const START: Gap = { from: 1.2, to: 1.6 };

/** El compás: dos puntas que se mueven por el trazo. */
function Compass({ from, to, tone }: Gap & { tone: string }) {
  const [a, b] = [from * SECOND, to * SECOND];
  return (
    <g className={tone} strokeWidth={4} strokeLinejoin="round">
      <rect x={a} y={26} width={b - a} height={TALL - 26} stroke="none" opacity={0.15} />
      <path d={`M${s(a)} ${s(TALL)}V26L${s((a + b) / 2)} 8L${s(b)} 26V${s(TALL)}`} fill="none" />
      {[a, b].map((x, i) => (
        <circle key={i} cx={x} cy={TALL - 18} r={13} />
      ))}
    </g>
  );
}

export const traceMeasure = define<
  { ask: keyof typeof t.measures; rate: number | ''; pr: number | ''; margin: number | '' },
  Traced,
  Gap,
  Gap
>({
  name: 'Medir en el trazo',
  detail: 'Medir un intervalo con el compás',
  icon: Ruler,
  empty: { ask: 'rr', rate: 60, pr: 0.16, margin: 1 },
  sample: {
    stem: 'Mide cuánto tarda este corazón entre un latido y el siguiente.',
    hint: 'Pon una punta en un pico alto y la otra en el pico que sigue.',
    explanation:
      'De pico a pico hay 25 cuadros chicos: 25 × 0.04 = 1 segundo. Este corazón late 60 veces por minuto.',
    content: { ask: 'rr', rate: 60, pr: 0.16, margin: 1 },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <Select
        label={t.measure}
        options={t.measures}
        value={value.ask}
        onChange={(e) => onChange({ ...value, ask: e.target.value as 'rr' })}
        error={errors.ask}
      />
      {(
        [
          ['rate', t.rate, t.rateHint(45, 120), 1],
          ['pr', t.pr, t.prHint, 0.01],
          ['margin', t.margin, t.marginHint, 1],
        ] as const
      ).map(([key, label, hint, step]) => (
        <Field
          key={key}
          label={label}
          hint={hint}
          type="number"
          step={step}
          value={value[key]}
          onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
          error={errors[key]}
        />
      ))}
    </div>
  ),
  start: () => START,
  Answer: function Measure({ prompt, value, onChange, disabled }) {
    const now = value ?? START;
    const held = useRef<keyof Gap>('from');
    const put = (key: keyof Gap, at: number) => {
      const x = Math.round(at * 100) / 100;
      onChange(
        key === 'from'
          ? { ...now, from: Math.max(0, Math.min(x, now.to - 0.04)) }
          : { ...now, to: Math.min(prompt.seconds, Math.max(x, now.from + 0.04)) },
      );
    };
    return (
      <div className="grid gap-3">
        {!disabled && <p className="text-muted">{t.measureHelp}</p>}
        <Paper
          {...prompt}
          {...onDrag(
            disabled
              ? undefined
              : (x, _, first) => {
                  const at = x * prompt.seconds;
                  if (first)
                    held.current = Math.abs(at - now.from) < Math.abs(at - now.to) ? 'from' : 'to';
                  put(held.current, at);
                },
          )}
        >
          <Compass {...now} tone="fill-brand stroke-brand" />
        </Paper>
        <p aria-live="polite" className="text-lg font-semibold tabular-nums">
          {t.squares(now.to - now.from)}
        </p>
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {(['from', 'to'] as const).map((key) => (
            <Slide
              key={key}
              label={key === 'from' ? t.left : t.right}
              shown={t.seconds(now[key])}
              value={now[key]}
              min={0}
              max={prompt.seconds}
              step={0.01}
              disabled={disabled}
              onChange={(x) => put(key, x)}
            />
          ))}
        </div>
        <p className="text-muted">{t.paper}</p>
      </div>
    );
  },
  ready: (_, value) => value.from !== START.from || value.to !== START.to,
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <p className="font-semibold">{t.squares(solution.to - solution.from)}</p>
      <Paper {...prompt}>
        <Compass {...solution} tone="fill-ok stroke-ok" />
      </Paper>
    </div>
  ),
});

/** Los dos golpes de cada latido. Devuelve cómo apagarlo. */
function play(gaps: number[], onBeat: () => void, onEnd: () => void): () => void {
  const audio = new AudioContext();
  const hit = (pitch: number, at: number, loud: number) => {
    const [tone, gain] = [audio.createOscillator(), audio.createGain()];
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(pitch, at);
    tone.frequency.exponentialRampToValueAtTime(pitch * 0.6, at + 0.12);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(loud, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
    tone.connect(gain).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.17);
  };
  const timers: ReturnType<typeof setTimeout>[] = [];
  let at = 0.15;
  for (const gap of gaps) {
    hit(170, audio.currentTime + at, 0.9);
    hit(240, audio.currentTime + at + Math.min(0.3, gap * 0.38), 0.55);
    timers.push(setTimeout(onBeat, at * 1000));
    at += gap;
  }
  timers.push(setTimeout(onEnd, at * 1000));
  return () => {
    timers.forEach(clearTimeout);
    void audio.close();
  };
}

function Beating({ gaps }: { gaps: number[] }) {
  const [on, setOn] = useState(false);
  const icon = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!on) return;
    return play(
      gaps,
      () =>
        icon.current?.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], {
          duration: 220,
        }),
      () => setOn(false),
    );
  }, [on, gaps]);
  if (!('AudioContext' in window)) return <p className="text-muted">{t.noSound}</p>;
  return (
    <div className="bg-soft flex items-center gap-5 rounded-xl p-4">
      <Heart ref={icon} aria-hidden="true" className="text-brand-ink size-14 shrink-0" />
      <Button look="plain" onClick={() => setOn(!on)}>
        {on ? (
          <>
            <Square aria-hidden="true" className="-ml-1 inline size-5" /> {t.stop}
          </>
        ) : (
          t.listen
        )}
      </Button>
    </div>
  );
}

export const heartSound = define<
  { rhythm: Rhythm; rate: number | ''; options: Option[] },
  { gaps: number[]; options: { id: string; text: string }[] },
  { selected: string },
  { selected: string }
>({
  name: 'Escuchar el corazón',
  detail: 'Reconocer cómo late por su sonido',
  icon: AudioLines,
  empty: { rhythm: 'regular', rate: 70, options: [option('', true), option(''), option('')] },
  sample: {
    stem: 'Escucha este corazón. ¿Cómo late?',
    hint: 'Cuenta en voz baja y fíjate si el siguiente latido llega siempre a tiempo.',
    explanation:
      'Unos latidos llegan muy seguidos y otros se demoran, sin orden: el ritmo es irregular.',
    content: {
      rhythm: 'irregular',
      rate: 80,
      options: [
        option('Regular y normal', false, 'Escucha los silencios: no duran lo mismo.'),
        option('Irregular', true),
        option('Regular y muy lento', false, 'No es lento: son unos 80 latidos por minuto.'),
      ],
    },
  },
  Form: ({ value, onChange, errors }) => {
    const pace = 60 / (value.rate || 60);
    return (
      <div className="grid gap-4">
        <p className="text-muted">{t.soundNote}</p>
        <RhythmFields
          value={value}
          onChange={(change) => onChange({ ...value, ...change })}
          errors={errors}
          from={35}
          to={180}
        />
        <Beating
          key={`${value.rhythm}${String(value.rate)}`}
          gaps={(value.rhythm === 'regular'
            ? [1, 1, 1, 1, 1, 1]
            : [1, 0.72, 1.35, 0.85, 1.2, 0.65]
          ).map((part) => part * pace)}
        />
        <OptionsForm
          value={value}
          onChange={(next) => onChange({ ...value, ...next })}
          errors={errors}
          many={false}
          max={6}
        />
      </div>
    );
  },
  Answer: ({ prompt, value, onChange, ...props }) => (
    <div className="grid gap-5">
      <Beating gaps={prompt.gaps} />
      <OptionsAnswer
        {...props}
        prompt={prompt}
        many={false}
        chosen={value ? [value.selected] : []}
        onPick={(selected) => onChange({ selected })}
      />
    </div>
  ),
  ready: (_, value) => value.selected !== '',
  Solution: ({ prompt, solution }) => <Chosen options={prompt.options} id={solution.selected} />,
});

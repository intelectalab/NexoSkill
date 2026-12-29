import {
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  Copy,
  Hand,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';

import { Check as CheckBox } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { inks } from './catalog';
import { type Draft, newKey, type Piece, type Role, templates } from './draft';
import type { Template } from './lookOnly';
import { Look, nameOf, placed, Stage } from './Stage';
import { Tools } from './Tools';

const t = texts.board;

const MAX = 40;
/** Más chico no se acierta con el dedo en un teléfono. El servidor pide lo mismo. */
const smallest = ({ type, role }: Pick<Piece, 'type' | 'role'>) =>
  role === 'decor' ? 3 : type === 'text' ? 6 : 12;
const within = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(n * 10) / 10));
/** Cerca del centro, se acomoda solo. */
const snap = (n: number) => (Math.abs(n - 50) < 1.5 ? 50 : n);

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const spots = [50, 25, 75].flatMap((y) => [50, 25, 75].map((x) => [x, y] as const));

interface Step {
  draft: Draft;
  /** Varios cambios seguidos de lo mismo, como mover con las flechas, se deshacen juntos. */
  tag: string;
}

/** La lámina, como la arma el docente: a un lado lo que puede agregar, debajo lo que está eligiendo. */
export function Editor({
  value,
  onChange,
  errors,
  onStem,
  still,
}: {
  value: Draft;
  onChange: (next: Draft) => void;
  errors: Record<string, string>;
  onStem?: (stem: string) => void;
  /** Si solo se mira: nada se toca ni se arrastra, y trae sus propias plantillas. */
  still?: { templates: Template[]; wide?: boolean };
}) {
  const wide = still?.wide ?? false;
  const [past, setPast] = useState<Step[]>([]);
  const [future, setFuture] = useState<Draft[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  /** Mientras se arrastra: todavía no es un cambio. */
  const [moving, setMoving] = useState<Pick<Piece, 'key' | 'x' | 'y' | 'size'> | null>(null);
  const [said, setSaid] = useState('');
  const stage = useRef<HTMLDivElement>(null);

  const elements = value.elements;
  const targets = elements.filter((e) => e.role === 'target');
  const current = elements.find((e) => e.key === chosen) ?? null;

  const change = (next: Draft, tag = '') => {
    if (tag === '' || past.at(-1)?.tag !== tag)
      setPast([...past.slice(-49), { draft: value, tag }]);
    setFuture([]);
    onChange(next);
  };
  const setElements = (next: Piece[], tag = '') => change({ ...value, elements: next }, tag);
  const edit = (key: string, patch: Partial<Piece>, tag = '') =>
    setElements(
      elements.map((e) => (e.key === key ? { ...e, ...patch } : e)),
      tag && `${tag}:${key}`,
    );
  const undo = () => {
    const last = past.at(-1);
    if (!last) return;
    setPast(past.slice(0, -1));
    setFuture([value, ...future]);
    onChange(last.draft);
  };
  const redo = () => {
    const [next, ...rest] = future;
    if (!next) return;
    setPast([...past, { draft: value, tag: '' }]);
    setFuture(rest);
    onChange(next);
  };

  /** En un teléfono, lo que se agrega está debajo de la lámina: que se vea el cambio. */
  const look = () => stage.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  const add = (piece: Piece) => {
    if (elements.length >= MAX) {
      setSaid(t.full);
      return;
    }
    // Donde no tape a otra cosa
    const [x, y] =
      spots.find(([sx, sy]) => elements.every((e) => Math.hypot(e.x - sx, e.y - sy) > 14)) ??
      ([within(20 + ((elements.length * 13) % 60), 0, 100), 50] as const);
    setElements([...elements, { ...piece, x, y }]);
    setChosen(piece.key);
    setSaid(t.added(nameOf(piece)));
    look();
  };
  const remove = (piece: Piece) => {
    setElements(
      elements
        .filter((e) => e.key !== piece.key)
        .map((e) => (e.to === piece.key ? { ...e, to: null } : e)),
    );
    setChosen(null);
    setSaid(t.removed(nameOf(piece)));
    stage.current?.focus();
  };
  const copy = (piece: Piece) => {
    if (elements.length >= MAX) {
      setSaid(t.full);
      return;
    }
    const key = newKey();
    const [x, y] = [within(piece.x + 6, 0, 100), within(piece.y + 6, 0, 100)];
    setElements([...elements, { ...piece, key, x, y }]);
    setChosen(key);
  };
  const setRole = (piece: Piece, role: Role) =>
    setElements(
      elements.map((e) => {
        if (e.key === piece.key)
          return { ...e, role, to: null, size: Math.max(e.size, smallest({ ...e, role })) };
        // Si deja de ser un lugar, lo que iba ahí se queda sin destino
        return role !== 'target' && e.to === piece.key ? { ...e, to: null } : e;
      }),
    );

  const drag = (piece: Piece, resize: boolean) => (down: PointerEvent) => {
    if (down.button !== 0 || !stage.current) return;
    down.stopPropagation();
    setChosen(piece.key);
    const box = stage.current.getBoundingClientRect();
    const [cx, cy] = [
      box.left + (piece.x / 100) * box.width,
      box.top + (piece.y / 100) * box.height,
    ];
    const reach = Math.hypot(down.clientX - cx, down.clientY - cy);
    const start = { key: piece.key, x: piece.x, y: piece.y, size: piece.size };
    let now = start;
    const move = (e: globalThis.PointerEvent) => {
      const [dx, dy] = [e.clientX - down.clientX, e.clientY - down.clientY];
      if (now === start && Math.hypot(dx, dy) < 4) return;
      now = resize
        ? {
            ...start,
            size: within(
              (piece.size * Math.hypot(e.clientX - cx, e.clientY - cy)) / Math.max(1, reach),
              smallest(piece),
              piece.type === 'text' ? 30 : 100,
            ),
          }
        : {
            ...start,
            x: snap(within(piece.x + (dx / box.width) * 100, 0, 100)),
            y: snap(within(piece.y + (dy / box.height) * 100, 0, 100)),
          };
      setMoving(now);
    };
    const end = (e: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setMoving(null);
      if (now !== start && e.type !== 'pointercancel') edit(piece.key, now);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const onKeyDown = (piece: Piece) => (e: KeyboardEvent) => {
    const step = STEPS[e.key];
    if (step) {
      e.preventDefault();
      const size = e.shiftKey ? 5 : 1;
      edit(
        piece.key,
        {
          x: within(piece.x + step[0] * size, 0, 100),
          y: within(piece.y + step[1] * size, 0, 100),
        },
        'move',
      );
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(piece);
    }
  };

  // «elements.3.size» es un problema de la cuarta
  const problems = elements.flatMap((piece, i) => {
    const message = Object.entries(errors).find(([name]) =>
      name.startsWith(`elements.${String(i)}.`),
    )?.[1];
    return message ? [{ piece, message }] : [];
  });
  const general = errors.elements ?? errors.background ?? errors.image;
  const toolButton =
    'border-line hover:bg-soft grid size-11 place-items-center rounded-full border-2 disabled:opacity-40';

  return (
    <div role="group" aria-label={t.editor} className="@container">
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:items-start">
        <div className="grid gap-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-semibold">{t.editor}</p>
              <p className="text-muted text-[0.9375rem]">{t.editorHint}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                aria-label={t.undo}
                title={t.undo}
                disabled={past.length === 0}
                onClick={undo}
                className={toolButton}
              >
                <Undo2 aria-hidden="true" className="size-5" />
              </button>
              <button
                type="button"
                aria-label={t.redo}
                title={t.redo}
                disabled={future.length === 0}
                onClick={redo}
                className={toolButton}
              >
                <Redo2 aria-hidden="true" className="size-5" />
              </button>
            </div>
          </div>
          <Stage
            ref={stage}
            background={value.background}
            image={value.image}
            things={elements}
            label={t.stage}
            wide={wide}
            onPointerDown={(onEmpty) => {
              if (onEmpty) setChosen(null);
            }}
          >
            {elements.map((saved) => {
              const piece = moving?.key === saved.key ? { ...saved, ...moving } : saved;
              const on = chosen === piece.key;
              const bad = problems.some((p) => p.piece.key === piece.key);
              return (
                <button
                  key={piece.key}
                  type="button"
                  aria-pressed={on}
                  aria-label={nameOf(piece)}
                  onFocus={() => setChosen(piece.key)}
                  onClick={() => setChosen(piece.key)}
                  onPointerDown={drag(saved, false)}
                  onKeyDown={onKeyDown(saved)}
                  style={placed(piece)}
                  className={`absolute cursor-move touch-none rounded-lg ${on ? 'outline-brand-ink outline-3 outline-offset-2' : bad ? 'outline-bad outline-3 outline-offset-2 outline-dashed' : ''}`}
                >
                  <Look thing={piece} hidden />
                  <Badge piece={piece} place={targets.findIndex((x) => x.key === piece.key) + 1} />
                  {on && (
                    <span
                      aria-hidden="true"
                      onPointerDown={drag(saved, true)}
                      className="bg-surface border-brand-ink absolute -right-3 -bottom-3 size-6 cursor-nwse-resize touch-none rounded-full border-3"
                    />
                  )}
                </button>
              );
            })}
          </Stage>
          <p role="status" className={said === t.full ? 'font-semibold' : 'sr-only'}>
            {said}
          </p>
          {(general ?? problems.length > 0) && (
            <div className="text-bad grid gap-1 font-semibold" aria-invalid="true">
              {general && <p>{general}</p>}
              {problems.map(({ piece, message }) => (
                <button
                  key={piece.key}
                  type="button"
                  onClick={() => setChosen(piece.key)}
                  className="min-h-11 text-left underline"
                >
                  {t.problem(nameOf(piece), message)}
                </button>
              ))}
            </div>
          )}
          {current ? (
            <Properties
              piece={current}
              targets={targets}
              button={toolButton}
              edit={(patch, tag) => edit(current.key, patch, tag)}
              {...(!still && { onRole: (role: Role) => setRole(current, role) })}
              onCopy={() => copy(current)}
              onOrder={(front) => {
                const rest = elements.filter((e) => e.key !== current.key);
                setElements(front ? [...rest, current] : [current, ...rest]);
              }}
              onRemove={() => remove(current)}
            />
          ) : (
            elements.length > 0 && (
              <p className="bg-soft rounded-xl p-4">{still ? t.pickStill : t.pick}</p>
            )
          )}
        </div>
        <Tools
          draft={value}
          templates={still?.templates ?? templates}
          wide={wide}
          onAdd={add}
          onDraft={(next, stem) => {
            change(next);
            look();
            if (stem !== undefined) {
              setChosen(null);
              onStem?.(stem);
            }
          }}
        />
      </div>
    </div>
  );
}

/** Para que el docente vea de un vistazo qué hace cada cosa. El alumno no lo ve. */
function Badge({ piece, place }: { piece: Piece; place: number }) {
  if (piece.role === 'decor') return null;
  const look = {
    correct: 'bg-ok text-surface',
    wrong: 'bg-bad text-surface',
    move: 'bg-brand text-on-brand',
    target: 'bg-ink text-surface',
  }[piece.role];
  const Icon = { correct: Check, wrong: X, move: Hand }[piece.role as 'correct' | 'wrong' | 'move'];
  return (
    <span
      aria-hidden="true"
      className={`border-surface absolute -top-2 -left-2 grid size-6 place-items-center rounded-full border-2 text-[0.875rem] leading-none font-bold ${look}`}
    >
      {piece.role === 'target' ? place : <Icon className="size-3.5" strokeWidth={3.5} />}
    </span>
  );
}

function Properties({
  piece,
  targets,
  button,
  edit,
  onRole,
  onCopy,
  onOrder,
  onRemove,
}: {
  piece: Piece;
  targets: Piece[];
  button: string;
  edit: (patch: Partial<Piece>, tag?: string) => void;
  /** Sin él, solo adorna. */
  onRole?: (role: Role) => void;
  onCopy: () => void;
  onOrder: (front: boolean) => void;
  onRemove: () => void;
}) {
  const dragging = targets.some((x) => x.key !== piece.key);
  return (
    <div role="group" aria-label={nameOf(piece)} className="bg-soft grid gap-4 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-bold break-words">{nameOf(piece)}</p>
        <div className="flex gap-1">
          {(
            [
              [t.copy, Copy, onCopy],
              [t.front, ArrowUpToLine, () => onOrder(true)],
              [t.back, ArrowDownToLine, () => onOrder(false)],
              [t.remove, Trash2, onRemove],
            ] as const
          ).map(([label, Icon, act]) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              title={label}
              onClick={act}
              className={`${button} bg-surface`}
            >
              <Icon aria-hidden="true" className="size-5" />
            </button>
          ))}
        </div>
      </div>
      {onRole && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t.role}
            options={{ ...t.roles, ...(dragging && { wrong: t.spare }) }}
            value={piece.role}
            onChange={(e) => onRole(e.target.value as Role)}
          />
          {piece.role === 'move' &&
            (targets.length > 1 ? (
              <Select
                label={t.to}
                options={{
                  '': t.chooseTo,
                  ...Object.fromEntries(targets.map((x, i) => [x.key, t.place(i + 1, nameOf(x))])),
                }}
                value={piece.to ?? ''}
                onChange={(e) => edit({ to: e.target.value || null })}
              />
            ) : (
              targets.length === 0 && <p className="self-end pb-2">{t.noTarget}</p>
            ))}
        </div>
      )}
      {piece.type === 'text' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t.words}
            value={piece.text ?? ''}
            maxLength={60}
            onChange={(e) => edit({ text: e.target.value }, 'text')}
          />
          <div className="grid content-start gap-1">
            <p className="font-semibold">{t.color}</p>
            <div role="group" aria-label={t.color} className="flex flex-wrap gap-1">
              {Object.entries(inks).map(([code, ink]) => (
                <button
                  key={code}
                  type="button"
                  aria-label={ink.name}
                  title={ink.name}
                  aria-pressed={piece.color === code}
                  onClick={() => edit({ color: code })}
                  className="aria-pressed:border-brand-ink grid size-11 place-items-center rounded-full border-3 border-transparent"
                >
                  <span
                    className="border-muted size-8 rounded-full border"
                    style={{ background: ink.color }}
                  />
                </button>
              ))}
            </div>
          </div>
          <CheckBox
            checked={piece.plate ?? false}
            onChange={(e) => edit({ plate: e.target.checked })}
          >
            {t.plate}
          </CheckBox>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Range
          label={t.size}
          min={smallest(piece)}
          max={piece.type === 'text' ? 30 : 100}
          value={piece.size}
          onChange={(size) => edit({ size }, 'size')}
        />
        <Range
          label={t.turn}
          min={-180}
          max={180}
          step={5}
          value={piece.turn}
          onChange={(turn) => edit({ turn }, 'turn')}
        />
      </div>
    </div>
  );
}

const Range = ({
  label,
  onChange,
  ...props
}: {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (next: number) => void;
}) => (
  <label className="grid gap-1">
    <span className="font-semibold">{label}</span>
    <input
      type="range"
      className="accent-brand h-11 w-full"
      onChange={(e) => onChange(Number(e.target.value))}
      {...props}
    />
  </label>
);

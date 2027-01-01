import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  Copy,
  Hand,
  type LucideIcon,
  Maximize2,
  Redo2,
  RotateCw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { ColorField } from '../../institution/ColorField';
import type { Level } from '../../theme/palette';
import { Button } from '../../ui/Button';
import { Check as CheckBox } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { SoundCheck } from '../kinds/soundCheck';
import { SaidField } from '../media/SaidField';
import { texts } from '../texts';
import { type Align, aligned, type Extent, type Guide, snapped } from './arrange';
import { colorOf, inks } from './catalog';
import { type Draft, newKey, type Piece, type Role, templates } from './draft';
import type { Template } from './lookOnly';
import { Fields, type FontKind, isWritten, Look, nameOf, placed, Stage } from './Stage';
import { Layers } from './Layers';
import { Tools } from './Tools';

const t = texts.board;

const MAX = 40;
/** Desde cuántas conviene avisar que ya casi no caben. */
const NEAR = 32;

type Goal = keyof typeof t.goals;
/** Qué papeles tiene cada actividad. */
const ROLES: Record<Goal, Role[]> = {
  touch: ['correct', 'wrong', 'decor'],
  drag: ['move', 'target', 'wrong', 'decor'],
};
/** Más chico no se acierta con el dedo en un teléfono. El servidor pide lo mismo. */
const smallest = (piece: Pick<Piece, 'type' | 'role' | 'field'>) =>
  piece.role === 'decor' ? 1 : isWritten(piece) ? 6 : 12;
const largest = (piece: Piece) => (isWritten(piece) ? 30 : 100);
const within = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(n * 10) / 10));

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const spots = [50, 25, 75].flatMap((y) => [50, 25, 75].map((x) => [x, y] as const));
const ALIGNS = [
  ['left', AlignStartVertical],
  ['center', AlignCenterVertical],
  ['right', AlignEndVertical],
  ['top', AlignStartHorizontal],
  ['middle', AlignCenterHorizontal],
  ['bottom', AlignEndHorizontal],
  ['across', AlignHorizontalDistributeCenter],
  ['down', AlignVerticalDistributeCenter],
] as const satisfies readonly (readonly [Align, unknown])[];

interface Step {
  draft: Draft;
  /** Varios cambios seguidos de lo mismo, como mover con las flechas, se deshacen juntos. */
  tag: string;
}
type Moving = Record<string, Partial<Pick<Piece, 'x' | 'y' | 'size' | 'turn'>>>;
/** Lo copiado: sirve también para pegarlo en otra lámina. */
let clipboard: Piece[] = [];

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
  still?: { templates: Template[]; wide?: boolean; paper?: boolean; level?: Level };
}) {
  const wide = still?.wide ?? false;
  const paper = still?.paper ?? false;
  const fields = useContext(Fields);
  const [past, setPast] = useState<Step[]>([]);
  const [future, setFuture] = useState<Draft[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  /** Con el dedo no hay tecla para sumar otro. */
  const [several, setSeveral] = useState(false);
  /** Mientras se arrastra: todavía no es un cambio. */
  const [moving, setMoving] = useState<Moving>({});
  const [guides, setGuides] = useState<Guide[]>([]);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  /** El texto que se está escribiendo sobre la lámina. */
  const [writing, setWriting] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const goalName = useId();
  const [said, setSaid] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  /** El foco que da un clic no cambia lo elegido: eso ya lo hizo el clic. */
  const pressing = useRef(false);

  const elements = value.elements;
  // Qué actividad es lo dicen sus cosas; una que todavía no lo dice, lo que se eligió arriba
  const [picked, setPicked] = useState<Goal | null>(null);
  const drags = elements.some((e) => e.role === 'move' || e.role === 'target');
  const touches = elements.some((e) => e.role === 'correct');
  const mixed = drags && touches;
  const goal: Goal | null = drags
    ? touches
      ? null
      : 'drag'
    : touches
      ? 'touch'
      : (picked ?? (elements.some((e) => e.role === 'wrong') ? 'touch' : null));
  const targets = elements.filter((e) => e.role === 'target');
  const group = elements.filter((e) => chosen.includes(e.key));
  const current = group.length === 1 ? group[0] : undefined;

  /** Un texto propio, o un dato que se escribe: el título de un certificado. */
  const wordsOf = (piece: Piece): { text: string; write: (text: string) => void } | null => {
    if (piece.type === 'text')
      return {
        text: piece.text ?? '',
        write: (text) => patch({ [piece.key]: { text } }, 'text'),
      };
    const one = piece.type === 'field' ? fields[piece.field ?? ''] : undefined;
    return one?.onWrite ? { text: one.text ?? '', write: one.onWrite } : null;
  };

  const change = (next: Draft, tag = '') => {
    if (tag === '' || past.at(-1)?.tag !== tag)
      setPast([...past.slice(-49), { draft: value, tag }]);
    setFuture([]);
    onChange(next);
  };
  const setElements = (next: Piece[], tag = '') => change({ ...value, elements: next }, tag);
  const patch = (changes: Record<string, Partial<Piece>>, tag = '') =>
    setElements(
      elements.map((e) => (changes[e.key] ? { ...e, ...changes[e.key] } : e)),
      tag && `${tag}:${Object.keys(changes).join()}`,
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

  /** Lo que ocupa cada cosa, medido en la pantalla. */
  const extents = (): Extent[] => {
    const all = stage.current?.getBoundingClientRect();
    return elements.map((e) => {
      const it = stage.current?.querySelector(`[data-piece="${e.key}"]`)?.getBoundingClientRect();
      return {
        key: e.key,
        x: e.x,
        y: e.y,
        w: all?.width && it ? (it.width / all.width) * 50 : 0,
        h: all?.height && it ? (it.height / all.height) * 50 : 0,
      };
    });
  };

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
    setChosen([piece.key]);
    setSaid(t.added(nameOf(piece, fields)));
    look();
  };
  const remove = (pieces: Piece[]) => {
    const keys = pieces.map((p) => p.key);
    setElements(
      elements
        .filter((e) => !keys.includes(e.key))
        .map((e) => (e.to && keys.includes(e.to) ? { ...e, to: null } : e)),
    );
    setChosen([]);
    setSaid(t.removed(pieces.map((p) => nameOf(p, fields)).join(', ')));
    stage.current?.focus();
  };
  const paste = (pieces: Piece[]) => {
    // Un dato va una sola vez
    const fresh = pieces.filter((p) => p.type !== 'field');
    if (fresh.length === 0) return;
    if (elements.length + fresh.length > MAX) {
      setSaid(t.full);
      return;
    }
    const next = fresh.map((p) => ({
      ...p,
      key: newKey(),
      x: within(p.x + 6, 0, 100),
      y: within(p.y + 6, 0, 100),
      to: elements.some((e) => e.key === p.to) ? p.to : null,
      ...(still && { role: 'decor' as const }),
    }));
    setElements([...elements, ...next]);
    setChosen(next.map((p) => p.key));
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
  /** Cambiar de actividad acomoda los papeles: lo que se tocaba bien ahora se arrastra, y al revés. */
  const setGoal = (next: Goal) => {
    setPicked(next);
    if (next === 'drag' ? !touches : !drags) return;
    setElements(
      elements.map((e) =>
        next === 'drag'
          ? e.role === 'correct'
            ? { ...e, role: 'move', to: null }
            : e
          : e.role === 'move'
            ? { ...e, role: 'correct', to: null }
            : e.role === 'target'
              ? { ...e, role: 'decor' }
              : e,
      ),
    );
  };
  const order = (front: boolean) => {
    const rest = elements.filter((e) => !chosen.includes(e.key));
    setElements(front ? [...rest, ...group] : [...group, ...rest]);
  };

  /** Un lugar adelante o atrás, en la lista de lo que lleva. */
  const step = (piece: Piece, by: 1 | -1) => {
    const from = elements.findIndex((e) => e.key === piece.key);
    const next = elements.filter((e) => e.key !== piece.key);
    next.splice(from + by, 0, piece);
    setElements(next);
  };

  /** Sigue al dedo hasta que lo suelta. */
  const follow = (
    move: (e: globalThis.PointerEvent) => void,
    end: (cancelled: boolean) => void,
  ) => {
    const stop = (e: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      end(e.type === 'pointercancel');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  const drag = (piece: Piece, what: 'move' | 'size' | 'turn') => (down: PointerEvent) => {
    if (down.button !== 0 || !stage.current) return;
    down.stopPropagation();
    pressing.current = true;
    const adding = several || down.shiftKey || down.ctrlKey || down.metaKey;
    const already = chosen.includes(piece.key);
    const keys =
      what !== 'move' || !already
        ? adding
          ? [...new Set([...chosen, piece.key])]
          : [piece.key]
        : chosen;
    setChosen(keys);
    const rect = stage.current.getBoundingClientRect();
    const [cx, cy] = [
      rect.left + (piece.x / 100) * rect.width,
      rect.top + (piece.y / 100) * rect.height,
    ];
    const reach = Math.hypot(down.clientX - cx, down.clientY - cy);
    const moved = elements.filter((e) => keys.includes(e.key));
    const all = extents();
    const [mine, others] = [
      all.filter((e) => keys.includes(e.key)),
      all.filter((e) => !keys.includes(e.key)),
    ];
    let now: Moving | null = null;
    follow(
      (e) => {
        const [dx, dy] = [e.clientX - down.clientX, e.clientY - down.clientY];
        if (now === null && Math.hypot(dx, dy) < 4) return;
        if (what === 'size')
          now = {
            [piece.key]: {
              size: within(
                (piece.size * Math.hypot(e.clientX - cx, e.clientY - cy)) / Math.max(1, reach),
                smallest(piece),
                largest(piece),
              ),
            },
          };
        else if (what === 'turn') {
          const angle = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
          const turn = Math.round(angle > 180 ? angle - 360 : angle);
          // Cerca de derecho o de un cuarto de vuelta, se acomoda solo
          const quarter = Math.round(turn / 45) * 45;
          now = { [piece.key]: { turn: Math.abs(turn - quarter) < 4 ? quarter : turn } };
        } else {
          const [px, py] = [(dx / rect.width) * 100, (dy / rect.height) * 100];
          // Con Alt se mueve libre
          const to = e.altKey
            ? { dx: 0, dy: 0, guides: [] }
            : snapped(
                mine.map((m) => ({ ...m, x: m.x + px, y: m.y + py })),
                others,
              );
          setGuides(to.guides);
          now = Object.fromEntries(
            moved.map((m) => [
              m.key,
              { x: within(m.x + px + to.dx, 0, 100), y: within(m.y + py + to.dy, 0, 100) },
            ]),
          );
        }
        setMoving(now);
      },
      (cancelled) => {
        pressing.current = false;
        setMoving({});
        setGuides([]);
        if (now !== null && !cancelled) patch(now);
        // Tocar sin arrastrar algo ya elegido: con la tecla se suelta; sin ella, queda solo
        else if (now === null && what === 'move' && already)
          setChosen(adding ? chosen.filter((k) => k !== piece.key) : [piece.key]);
      },
    );
  };

  /** Arrastrar sobre lo vacío elige todo lo que toca. */
  const sweep = (down: PointerEvent) => {
    if (down.button !== 0 || !stage.current) return;
    setWriting(null);
    const adding = several || down.shiftKey;
    const kept = adding ? chosen : [];
    setChosen(kept);
    if (down.pointerType === 'touch') return;
    const rect = stage.current.getBoundingClientRect();
    const all = extents();
    const at = (e: { clientX: number; clientY: number }) =>
      [
        ((e.clientX - rect.left) / rect.width) * 100,
        ((e.clientY - rect.top) / rect.height) * 100,
      ] as const;
    const [sx, sy] = at(down);
    follow(
      (e) => {
        const [ex, ey] = at(e);
        const next = {
          x: Math.min(sx, ex),
          y: Math.min(sy, ey),
          w: Math.abs(ex - sx),
          h: Math.abs(ey - sy),
        };
        setBox(next);
        const hit = all.filter(
          (p) =>
            p.x + p.w > next.x &&
            p.x - p.w < next.x + next.w &&
            p.y + p.h > next.y &&
            p.y - p.h < next.y + next.h,
        );
        setChosen([...new Set([...kept, ...hit.map((p) => p.key)])]);
      },
      () => setBox(null),
    );
  };

  const onKeyDown = (piece: Piece) => (e: KeyboardEvent) => {
    const those = chosen.includes(piece.key) ? group : [piece];
    const step = STEPS[e.key];
    if (step) {
      e.preventDefault();
      const size = e.shiftKey ? 5 : 1;
      patch(
        Object.fromEntries(
          those.map((p) => [
            p.key,
            {
              x: within(p.x + step[0] * size, 0, 100),
              y: within(p.y + step[1] * size, 0, 100),
            },
          ]),
        ),
        'move',
      );
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(those);
    } else if (e.key === 'Enter' && wordsOf(piece)) {
      e.preventDefault();
      setWriting(piece.key);
    }
  };
  /** Los de siempre, con el foco en cualquier parte de la lámina. */
  const shortcuts = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
    if (e.key === 'Escape' && chosen.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      setChosen([]);
      return;
    }
    if (!e.ctrlKey && !e.metaKey) return;
    const acts: Record<string, () => void> = {
      z: e.shiftKey ? redo : undo,
      y: redo,
      a: () => setChosen(elements.map((p) => p.key)),
      c: () => (clipboard = group),
      v: () => paste(clipboard),
      d: () => paste(group),
    };
    const act = acts[e.key.toLowerCase()];
    if (!act) return;
    e.preventDefault();
    act();
  };

  // «elements.3.size» es un problema de la cuarta
  const problems = elements.flatMap((piece, i) => {
    const message = Object.entries(errors).find(([name]) =>
      name.startsWith(`elements.${String(i)}.`),
    )?.[1];
    return message ? [{ piece, message }] : [];
  });
  const general = errors.elements ?? errors.background ?? errors.image;

  const body = (
    <div role="group" aria-label={t.editor} className="@container min-w-0">
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:items-start">
        <div className="grid min-w-0 gap-3" onKeyDown={shortcuts}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-semibold">{paper ? t.sheet : t.editor}</p>
              <p className="text-muted text-[0.9375rem]">{t.editorHint}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Tool label={t.undo} icon={Undo2} onClick={undo} off={past.length === 0} />
              <Tool label={t.redo} icon={Redo2} onClick={redo} off={future.length === 0} />
              {full ? (
                <Button onClick={() => setFull(false)}>{t.done}</Button>
              ) : (
                <Button
                  look="plain"
                  className="inline-flex items-center gap-2 px-4"
                  onClick={() => setFull(true)}
                >
                  <Maximize2 aria-hidden="true" className="size-5" /> {t.full_screen}
                </Button>
              )}
            </div>
          </div>
          {!still && (
            <fieldset className="grid gap-2">
              <legend className="mb-2 font-semibold">{t.goal}</legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(t.goals) as Goal[]).map((one) => (
                  <label
                    key={one}
                    className="border-line has-checked:border-brand-ink has-checked:bg-soft has-focus-visible:outline-brand-ink flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
                  >
                    <input
                      type="radio"
                      name={goalName}
                      checked={goal === one}
                      onChange={() => setGoal(one)}
                      className="accent-brand size-5"
                    />
                    {t.goals[one]}
                  </label>
                ))}
              </div>
              {mixed && <p className="text-warn font-semibold">{t.goalMixed}</p>}
            </fieldset>
          )}
          <Stage
            ref={stage}
            background={value.background}
            image={value.image}
            things={elements}
            label={t.stage}
            wide={wide}
            paper={paper}
            onPointerDown={(onEmpty, e) => {
              if (onEmpty) sweep(e);
            }}
          >
            {elements.map((saved) => {
              const piece = { ...saved, ...moving[saved.key] };
              const on = chosen.includes(piece.key);
              const bad = problems.some((p) => p.piece.key === piece.key);
              const words = writing === piece.key ? wordsOf(piece) : null;
              if (words)
                return (
                  <div key={piece.key} style={placed(piece)} className="absolute">
                    <textarea
                      autoFocus
                      aria-label={t.words}
                      value={words.text}
                      maxLength={still ? 200 : 60}
                      rows={Math.max(1, words.text.split('\n').length)}
                      onChange={(e) => words.write(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      onBlur={() => setWriting(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          e.preventDefault();
                          setWriting(null);
                        }
                      }}
                      className="outline-brand-ink block resize-none rounded bg-white p-[0.1em] text-center leading-tight font-bold outline-2 select-text"
                      style={{
                        color: piece.color === 'white' ? inks.ink?.color : colorOf(piece.color),
                        width: `${String(Math.min(92, Math.max(24, piece.width ?? words.text.length * piece.size * 0.62)))}cqw`,
                      }}
                    />
                  </div>
                );
              return (
                <button
                  key={piece.key}
                  type="button"
                  data-piece={piece.key}
                  aria-pressed={on}
                  aria-label={nameOf(piece, fields)}
                  onFocus={() => {
                    if (!pressing.current && !on) setChosen([piece.key]);
                  }}
                  onClick={(e) => {
                    // Con un lector de pantalla no hay arrastre: el clic llega solo
                    if (e.detail === 0 && !on) setChosen([piece.key]);
                  }}
                  onDoubleClick={() => {
                    if (wordsOf(piece)) setWriting(piece.key);
                  }}
                  onPointerDown={drag(saved, 'move')}
                  onKeyDown={onKeyDown(saved)}
                  style={placed(piece)}
                  className={`absolute cursor-move touch-none rounded-lg ${on ? 'outline-brand-ink outline-3 outline-offset-2' : bad ? 'outline-bad outline-3 outline-offset-2 outline-dashed' : 'hover:outline-brand-ink/50 hover:outline-2'}`}
                >
                  <Look thing={piece} hidden />
                  <Badge piece={piece} place={targets.findIndex((x) => x.key === piece.key) + 1} />
                  {on && current && (
                    <>
                      <span
                        aria-hidden="true"
                        onPointerDown={drag(saved, 'size')}
                        className="bg-surface border-brand-ink absolute -right-3 -bottom-3 size-6 cursor-nwse-resize touch-none rounded-full border-3"
                      />
                      <span
                        aria-hidden="true"
                        title={t.rotate}
                        onPointerDown={drag(saved, 'turn')}
                        className={`bg-surface border-brand-ink text-brand-ink absolute left-1/2 grid size-7 -translate-x-1/2 cursor-grab touch-none place-items-center rounded-full border-2 ${piece.y < 20 ? '-bottom-9' : '-top-9'}`}
                      >
                        <RotateCw className="size-4" />
                      </span>
                    </>
                  )}
                </button>
              );
            })}
            {guides.map((g) => (
              <span
                key={`${g.axis}${String(g.at)}`}
                aria-hidden="true"
                className={`bg-bad pointer-events-none absolute ${g.axis === 'x' ? 'inset-y-0 w-px' : 'inset-x-0 h-px'}`}
                style={g.axis === 'x' ? { left: `${String(g.at)}%` } : { top: `${String(g.at)}%` }}
              />
            ))}
            {box && (
              <span
                aria-hidden="true"
                className="border-brand-ink bg-brand/10 pointer-events-none absolute border"
                style={{
                  left: `${String(box.x)}%`,
                  top: `${String(box.y)}%`,
                  width: `${String(box.w)}%`,
                  height: `${String(box.h)}%`,
                }}
              />
            )}
          </Stage>
          <p role="status" className={said === t.full ? 'font-semibold' : 'sr-only'}>
            {said}
          </p>
          {!still && elements.length > 0 && (
            <p className={elements.length >= NEAR ? 'text-warn font-semibold' : 'text-muted'}>
              {t.count(elements.length, MAX)}
              {elements.length >= NEAR && ` ${t.nearly(MAX - elements.length)}`}
            </p>
          )}
          {(general ?? problems.length > 0) && (
            <div className="text-bad grid gap-1 font-semibold" aria-invalid="true">
              {general && <p>{general}</p>}
              {problems.map(({ piece, message }) => (
                <button
                  key={piece.key}
                  type="button"
                  onClick={() => setChosen([piece.key])}
                  className="min-h-11 text-left underline"
                >
                  {t.problem(nameOf(piece, fields), message)}
                </button>
              ))}
            </div>
          )}
          {elements.length > 1 && (
            <div className="flex flex-wrap items-center gap-x-3">
              <button
                type="button"
                aria-pressed={several}
                onClick={() => setSeveral(!several)}
                className="border-line aria-pressed:bg-brand aria-pressed:text-on-brand rounded-button min-h-11 border-2 px-4 font-semibold"
              >
                {t.several}
              </button>
              <span className="text-muted text-[0.9375rem] max-sm:hidden">{t.severalHint}</span>
            </div>
          )}
          {current ? (
            <Properties
              key={current.key}
              piece={current}
              name={nameOf(current, fields)}
              targets={targets}
              letters={still ? 200 : 60}
              words={wordsOf(current)}
              edit={(next, tag) => patch({ [current.key]: next }, tag)}
              {...(!still && {
                onRole: (role: Role) => setRole(current, role),
                roles: mixed ? (Object.keys(t.roles) as Role[]) : goal === null ? [] : ROLES[goal],
                feedbackError: errors[`elements.${String(elements.indexOf(current))}.feedback`],
              })}
              onCopy={() => paste([current])}
              onOrder={order}
              onRemove={() => remove([current])}
            />
          ) : group.length > 1 ? (
            <div
              role="group"
              aria-label={t.chosen(group.length)}
              className="bg-soft grid gap-3 rounded-2xl p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-lg font-bold">{t.chosen(group.length)}</p>
                <div className="flex gap-1">
                  <Tool label={t.copy} icon={Copy} onClick={() => paste(group)} />
                  <Tool label={t.front} icon={ArrowUpToLine} onClick={() => order(true)} />
                  <Tool label={t.back} icon={ArrowDownToLine} onClick={() => order(false)} />
                  <Tool label={t.remove} icon={Trash2} onClick={() => remove(group)} />
                </div>
              </div>
              <div role="group" aria-label={t.arrange} className="flex flex-wrap gap-1">
                {ALIGNS.map(([how, Icon]) => (
                  <Tool
                    key={how}
                    label={t.aligns[how]}
                    icon={Icon}
                    off={(how === 'across' || how === 'down') && group.length < 3}
                    onClick={() =>
                      patch(
                        aligned(
                          how,
                          extents().filter((e) => chosen.includes(e.key)),
                        ),
                      )
                    }
                  />
                ))}
              </div>
            </div>
          ) : (
            elements.length > 0 && (
              <p className="bg-soft rounded-xl p-4">{still ? t.pickStill : t.pick}</p>
            )
          )}
          {!still && (
            <SoundCheck value={value.sound} onChange={(sound) => change({ ...value, sound })} />
          )}
        </div>
        <div className="grid min-w-0 gap-4">
          {still && (
            <Layers
              pieces={elements}
              chosen={chosen}
              nameOf={(piece) => nameOf(piece, fields)}
              open={paper}
              onChoose={(piece) => setChosen([piece.key])}
              onStep={step}
              onCopy={(piece) => paste([piece])}
              onRemove={(piece) => remove([piece])}
            />
          )}
          <Tools
            draft={value}
            templates={still?.templates ?? templates}
            wide={wide}
            paper={paper}
            {...(still?.level && { level: still.level })}
            onAdd={add}
            onDraft={(next, stem) => {
              change({ ...next, ...(value.sound === undefined ? {} : { sound: value.sound }) });
              look();
              if (stem !== undefined || next.elements !== elements) setChosen([]);
              if (stem !== undefined) onStem?.(stem);
            }}
          />
        </div>
      </div>
    </div>
  );
  return full ? <Whole onClose={() => setFull(false)}>{body}</Whole> : body;
}

const round =
  'border-line hover:bg-soft grid size-11 place-items-center rounded-full border-2 disabled:opacity-40';
const Tool = ({
  label,
  icon: Icon,
  onClick,
  off = false,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  off?: boolean;
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={off}
    onClick={onClick}
    className={round}
  >
    <Icon aria-hidden="true" className="size-5" />
  </button>
);

/** Toda la pantalla para la lámina. Lo que se cambia queda igual que afuera: aquí no se guarda nada. */
function Whole({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={t.editor}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      className="bg-page text-ink m-0 h-dvh max-h-none w-screen max-w-none overflow-auto p-4 sm:p-6"
    >
      {children}
    </dialog>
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
  name,
  targets,
  letters,
  words,
  edit,
  onRole,
  roles = [],
  feedbackError,
  onCopy,
  onOrder,
  onRemove,
}: {
  piece: Piece;
  name: string;
  targets: Piece[];
  /** Cuánto admite un texto. */
  letters: number;
  words: { text: string; write: (text: string) => void } | null;
  edit: (patch: Partial<Piece>, tag?: string) => void;
  /** Sin él, solo adorna. */
  onRole?: (role: Role) => void;
  /** Los de la actividad elegida. Ninguno: todavía no se elige. */
  roles?: Role[];
  feedbackError?: string | undefined;
  onCopy: () => void;
  onOrder: (front: boolean) => void;
  onRemove: () => void;
}) {
  const dragging = targets.some((x) => x.key !== piece.key);
  const written = isWritten(piece);
  const own = piece.color?.startsWith('#') ?? false;
  const [other, setOther] = useState(own);
  return (
    <div role="group" aria-label={name} className="bg-soft grid gap-4 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-lg font-bold break-words">{name}</p>
        <div className="flex gap-1">
          {(
            [
              ...(piece.type === 'field' ? [] : [[t.copy, Copy, onCopy] as const]),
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
              className={`${round} bg-surface`}
            >
              <Icon aria-hidden="true" className="size-5" />
            </button>
          ))}
        </div>
      </div>
      {onRole && (
        <div className="grid gap-4 sm:grid-cols-2">
          {roles.length === 0 ? (
            <p>{t.goalFirst}</p>
          ) : (
            <Select
              label={t.role}
              options={Object.fromEntries(
                [...new Set([...roles, piece.role])].map((role) => [
                  role,
                  role === 'wrong' &&
                  (dragging || roles.includes('target')) &&
                  !roles.includes('correct')
                    ? t.spare
                    : t.roles[role],
                ]),
              )}
              value={piece.role}
              onChange={(e) => onRole(e.target.value as Role)}
            />
          )}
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
      {onRole && (piece.role === 'move' || piece.role === 'wrong') && (
        <SaidField
          label={texts.pieces.feedback}
          hint={texts.pieces.feedbackHint}
          value={piece.feedback ?? ''}
          onChange={(feedback) => edit({ feedback }, 'feedback')}
          error={feedbackError}
        />
      )}
      {(written || piece.type === 'shape') && (
        <div className="grid gap-4 sm:grid-cols-2">
          {words && (
            <Field
              label={t.words}
              value={words.text}
              maxLength={letters}
              onChange={(e) => words.write(e.target.value)}
            />
          )}
          <div className="grid content-start gap-1">
            <p className="font-semibold">{t.color}</p>
            <div role="group" aria-label={t.color} className="flex flex-wrap items-center gap-1">
              {Object.entries(inks).map(([code, ink]) => (
                <button
                  key={code}
                  type="button"
                  aria-label={ink.name}
                  title={ink.name}
                  aria-pressed={piece.color === code}
                  onClick={() => {
                    setOther(false);
                    edit({ color: code });
                  }}
                  className="aria-pressed:border-brand-ink grid size-11 place-items-center rounded-full border-3 border-transparent"
                >
                  <span
                    className="border-muted size-8 rounded-full border"
                    style={{ background: ink.color }}
                  />
                </button>
              ))}
              <button
                type="button"
                aria-expanded={other}
                onClick={() => setOther(!other)}
                className="text-brand-ink min-h-11 px-2 font-semibold"
              >
                {t.otherColor}
              </button>
            </div>
            {other && (
              <ColorField
                names={[t.otherColor]}
                value={colorOf(piece.color)}
                onChange={(color) => edit({ color }, 'color')}
                error={undefined}
              />
            )}
          </div>
        </div>
      )}
      {written && (
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Select
            label={t.font}
            options={t.fonts}
            value={piece.font ?? ''}
            onChange={(e) => edit({ font: (e.target.value || undefined) as FontKind })}
          />
          <Select
            label={t.align}
            options={t.alignOf}
            value={piece.align ?? ''}
            onChange={(e) => {
              const align = (e.target.value || undefined) as 'left' | 'right';
              // Sin un ancho, no hay lado al que ir
              edit({ align, ...(align && piece.width === undefined && { width: 50 }) });
            }}
          />
          <CheckBox
            checked={piece.bold !== false}
            onChange={(e) => edit({ bold: e.target.checked })}
          >
            {t.bold}
          </CheckBox>
          {piece.type === 'text' && (
            <CheckBox
              checked={piece.plate ?? false}
              onChange={(e) => edit({ plate: e.target.checked })}
            >
              {t.plate}
            </CheckBox>
          )}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Range
          label={t.size}
          min={smallest(piece)}
          max={largest(piece)}
          step={0.5}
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
        {piece.type === 'shape' && (
          <Range
            label={t.height}
            min={0.3}
            max={100}
            step={0.1}
            value={Math.round(piece.size * (piece.tall ?? 1) * 10) / 10}
            onChange={(high) =>
              edit({ tall: Math.min(20, Math.max(0.005, high / piece.size)) }, 'tall')
            }
          />
        )}
        {written && (
          <Range
            label={t.width}
            min={5}
            max={100}
            value={piece.width ?? 92}
            onChange={(width) => edit({ width }, 'width')}
          />
        )}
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

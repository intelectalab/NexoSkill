import { Check, Shapes } from 'lucide-react';
import { useContext } from 'react';

import { ChildContext } from '../../theme/child';
import { plain } from '../../ui/plain';
import { ReadAloud } from '../audio';
import { type Draft, templates } from '../board/draft';
import { Editor } from '../board/Editor';
import { Look, nameOf, placed, Stage, type Thing } from '../board/Stage';
import type { Image } from '../images';
import { SoundSwitch } from '../sounding';
import { texts } from '../texts';
import { define } from './define';
import { useChips } from './useChips';
import { PieceNote, usePieces } from './usePieces';

const t = texts.board;

interface Element extends Thing {
  id: string;
}
interface Prompt {
  stem: string;
  background: string;
  image: Image | null;
  elements: Element[];
  /** Lo que se toca o se arrastra. */
  items: string[];
  /** Dónde se deja. Sin lugares, la lámina es de tocar. */
  targets: string[];
  many: boolean;
  /** El docente apagó el sonido. */
  silent?: true;
}
/** Lo tocado, o de cada cosa su lugar. */
interface Answer {
  selected?: string[];
  places?: Record<string, string>;
}

const nameIn = (elements: Element[], id: string | undefined) => {
  const found = elements.find((e) => e.id === id);
  return found ? nameOf(found) : '';
};

/** Dónde se dibuja lo que ya está en su lugar: en filas de tres, alrededor del centro. */
function inPlace(item: Element, target: Element, at: number, total: number): Element {
  const perRow = Math.min(3, total);
  const [col, row] = [at % perRow, Math.floor(at / perRow)];
  const inRow = Math.min(perRow, total - row * perRow);
  const size = item.type === 'text' ? item.size : Math.min(item.size, 14);
  const step = item.type === 'text' ? size * 1.3 : size * 0.85;
  const within = (n: number) => Math.min(94, Math.max(6, n));
  return {
    ...item,
    size,
    x: within(target.x + (col - (inRow - 1) / 2) * step),
    // El alto de la lámina es tres cuartos de su ancho
    y: within(target.y + ((row - (Math.ceil(total / perRow) - 1) / 2) * step * 4) / 3),
  };
}

const arranged = (elements: Element[], places: Record<string, string>) =>
  elements.map((e) => {
    const target = elements.find((x) => x.id === places[e.id]);
    if (!target) return e;
    const there = elements.filter((x) => places[x.id] === target.id);
    return inPlace(e, target, there.indexOf(e), there.length);
  });

const Mark = ({ right = false }: { right?: boolean }) => (
  <span
    aria-hidden="true"
    className={`border-surface absolute -top-3 -right-3 grid size-6 place-items-center rounded-full border-2 sm:size-7 ${right ? 'bg-ok text-surface' : 'bg-brand text-on-brand'}`}
  >
    <Check className="size-3.5" strokeWidth={4} />
  </span>
);

export const board = define<Draft, Prompt, Answer, Answer>({
  name: 'Lámina interactiva',
  detail: 'Tocar lo correcto o arrastrar cada cosa a su lugar, con dibujos, textos y fotos',
  icon: Shapes,
  sounds: true,
  empty: { background: 'meadow', image: null, elements: [] },
  stemHint: 'Una indicación corta. El alumno también puede escucharla.',
  sample: {
    stem: templates[1]?.stem ?? '',
    hint: 'Las frutas se comen.',
    explanation: 'La manzana, el plátano y las uvas son frutas. La pelota es un juguete.',
    content: templates[1]?.make() ?? { background: 'white', image: null, elements: [] },
  },
  Form: Editor,
  Answer: function Answer({ prompt, value, onChange, disabled }) {
    // Ahí la pregunta entera ya trae su voz
    const child = useContext(ChildContext);
    const { elements, items, targets, many, silent } = prompt;
    const { told, place, clear } = usePieces(silent);
    const selected = value?.selected ?? [];
    const places = value?.places ?? {};
    // useChips guarda una ficha por espacio; aquí cada cosa que ya está en un lugar ocupa «lugar|cosa»
    const chips = useChips(
      Object.fromEntries(Object.entries(places).map(([item, to]) => [`${to}|${item}`, item])),
      (next) => {
        const now = Object.fromEntries(
          Object.entries(next).map(([slot, item]) => [item, slot.split('|')[0] ?? '']),
        );
        onChange({ places: now });
        const put = Object.entries(now).find(([item, to]) => places[item] !== to);
        if (put) place(...put);
        else clear();
      },
    );
    const touch = (id: string) => {
      const rest = selected.filter((x) => x !== id);
      const off = rest.length < selected.length;
      onChange({ selected: off ? rest : many ? [...rest, id] : [id] });
      if (off) clear();
      else place(id, '');
    };
    const dragging = targets.length > 0;
    const wrong = (id: string) =>
      told?.right === false && told.piece === id ? 'ring-warn ring-4' : '';

    return (
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {!child && <ReadAloud text={plain(prompt.stem)} />}
          {!disabled && (
            <p className="text-muted">
              {!dragging ? (many ? t.touchMany : t.touchOne) : chips.held ? t.drop : t.drag}
            </p>
          )}
          {!disabled && !silent && <SoundSwitch />}
        </div>
        <Stage
          background={prompt.background}
          image={prompt.image}
          things={elements}
          label={t.stage}
        >
          {arranged(elements, places).map((e) => {
            const base = 'absolute rounded-2xl';
            if (targets.includes(e.id)) {
              const inside = items
                .filter((x) => places[x] === e.id)
                .map((x) => nameIn(elements, x))
                .join(', ');
              return (
                <button
                  key={e.id}
                  type="button"
                  disabled={disabled}
                  data-slot={e.id}
                  aria-label={t.dropIn(nameOf(e), inside)}
                  onClick={() => {
                    if (chips.held) chips.tapSlot(e.id);
                  }}
                  style={placed(e)}
                  className={`${base} outline-3 outline-offset-2 outline-dashed ${chips.held ? 'outline-brand-ink bg-surface/50' : 'outline-transparent'}`}
                >
                  <Look thing={e} hidden />
                </button>
              );
            }
            if (!items.includes(e.id))
              return (
                <div key={e.id} style={placed(e)} className="pointer-events-none absolute">
                  <Look thing={e} />
                </div>
              );
            if (!dragging) {
              const on = selected.includes(e.id);
              return (
                <button
                  key={e.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={on}
                  aria-label={nameOf(e)}
                  onClick={() => touch(e.id)}
                  style={placed(e)}
                  className={`${base} touch-manipulation ${wrong(e.id) || (on ? 'ring-brand bg-surface/70 ring-4' : '')}`}
                >
                  <Look thing={e} hidden />
                  {on && <Mark />}
                </button>
              );
            }
            const to = places[e.id];
            const drag = disabled ? null : chips.chipProps(e.id);
            return (
              <button
                key={e.id}
                type="button"
                disabled={disabled}
                {...(to === undefined
                  ? { 'aria-pressed': chips.held === e.id, 'aria-label': nameOf(e) }
                  : { 'data-slot': to, 'aria-label': t.isIn(nameOf(e), nameIn(elements, to)) })}
                onClick={() => {
                  if (to === undefined) chips.pick(e.id);
                  else chips.tapSlot(chips.held ? to : `${to}|${e.id}`);
                }}
                onPointerDown={drag?.onPointerDown}
                style={{ ...placed(e), ...drag?.style }}
                className={`${base} cursor-grab touch-none disabled:cursor-default ${chips.held === e.id ? 'ring-brand bg-surface/70 ring-4' : wrong(e.id)}`}
              >
                <Look thing={e} hidden />
              </button>
            );
          })}
        </Stage>
        {!disabled && <PieceNote told={told} name={nameIn(elements, told?.piece)} />}
      </div>
    );
  },
  ready: (_, value) =>
    (value.selected ?? []).length > 0 || Object.keys(value.places ?? {}).length > 0,
  Solution: ({ prompt, solution }) => {
    const places = solution.places ?? {};
    const right = solution.selected ?? Object.keys(places);
    return (
      <div className="grid gap-3">
        <Stage
          background={prompt.background}
          image={prompt.image}
          things={prompt.elements}
          label={t.stage}
        >
          {arranged(prompt.elements, places).map((e) => {
            const spare = prompt.items.includes(e.id) && !right.includes(e.id);
            return (
              <div
                key={e.id}
                style={placed(e)}
                className={`absolute rounded-2xl ${spare ? 'opacity-35' : ''}`}
              >
                <Look thing={e} />
                {right.includes(e.id) && <Mark right />}
              </div>
            );
          })}
        </Stage>
        <ul className="list-disc pl-6">
          {right.map((id) => (
            <li key={id}>
              {places[id]
                ? t.goesTo(nameIn(prompt.elements, id), nameIn(prompt.elements, places[id]))
                : nameIn(prompt.elements, id)}
            </li>
          ))}
        </ul>
      </div>
    );
  },
});

import { ArrowLeft, ArrowRight, Copy, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { type Draft, newKey } from '../questions/board/draft';
import { Editor } from '../questions/board/Editor';
import { blank, slideTemplatesFor, toDraft } from '../questions/board/lookOnly';
import { SceneView } from '../questions/board/SceneView';
import type { Level } from '../theme/palette';
import type { Slide } from './api';
import { texts } from './texts';

const t = texts.slides;
const MAX = 30;

export interface EditedSlide {
  key: string;
  scene: Draft;
  text: string;
}
export const startSlides = (saved: Slide[] = []): EditedSlide[] =>
  saved.length > 0
    ? saved.map((s) => ({ key: newKey(), scene: toDraft(s), text: s.text ?? '' }))
    : [{ key: newKey(), scene: blank(), text: '' }];

/** Una o varias láminas: arriba, todas en pequeño; debajo, la que se está editando. */
export function SlidesField({
  value,
  level,
  onChange,
  errors,
}: {
  value: EditedSlide[];
  /** El de los alumnos del curso: a los adultos, primero fotos y esquemas. */
  level: Level;
  onChange: (next: EditedSlide[]) => void;
  errors: Record<string, string>;
}) {
  const [at, setAt] = useState(0);
  const [removed, setRemoved] = useState<{ slide: EditedSlide; at: number } | null>(null);
  const current = value[at] ?? value[0];

  /** «slides.2.elements» es un problema de la tercera. */
  const bad = new Set(
    Object.keys(errors)
      .flatMap((name) => /^slides\.(\d+)/.exec(name)?.[1] ?? [])
      .map(Number),
  );
  // Al guardar con un problema, abre la primera que lo tiene
  const first = bad.size > 0 ? Math.min(...bad) : null;
  const [seen, setSeen] = useState(first);
  if (first !== seen) {
    setSeen(first);
    if (first !== null) setAt(first);
  }

  if (!current) return null;
  const mine = Object.fromEntries(
    Object.entries(errors)
      .filter(([name]) => name.startsWith(`slides.${String(at)}.`))
      .map(([name, message]) => [name.split('.').slice(2).join('.'), message]),
  );
  const patch = (next: Partial<EditedSlide>) =>
    onChange(value.map((s) => (s.key === current.key ? { ...s, ...next } : s)));
  const insert = (slide: EditedSlide, where: number) => {
    onChange([...value.slice(0, where), slide, ...value.slice(where)]);
    setAt(where);
    setRemoved(null);
  };
  const move = (step: number) => {
    const rest = value.filter((s) => s.key !== current.key);
    onChange([...rest.slice(0, at + step), current, ...rest.slice(at + step)]);
    setAt(at + step);
  };
  const full = value.length >= MAX;
  const tool =
    'border-line hover:bg-soft grid size-11 place-items-center rounded-full border-2 disabled:opacity-40';

  return (
    <div className="grid gap-4">
      <ol aria-label={t.all} className="flex gap-2 overflow-x-auto p-1">
        {value.map((slide, i) => (
          <li key={slide.key} className="w-28 shrink-0">
            <button
              type="button"
              aria-label={bad.has(i) ? t.withProblem(i + 1) : t.one(i + 1)}
              aria-current={i === at ? 'true' : undefined}
              onClick={() => setAt(i)}
              className={`w-full rounded-xl border-4 p-0.5 ${i === at ? 'border-brand-ink' : bad.has(i) ? 'border-bad' : 'border-transparent'}`}
            >
              <span inert className="block">
                <SceneView scene={slide.scene} mini />
              </span>
              <span className="font-semibold tabular-nums">{i + 1}</span>
            </button>
          </li>
        ))}
        <li className="w-28 shrink-0 p-1.5">
          <button
            type="button"
            aria-label={t.add}
            title={t.add}
            disabled={full}
            onClick={() => insert({ key: newKey(), scene: blank(), text: '' }, value.length)}
            className="border-muted text-brand-ink hover:bg-soft grid aspect-4/3 w-full place-items-center rounded-xl border-2 border-dashed disabled:opacity-40"
          >
            <Plus aria-hidden="true" className="size-7" />
          </button>
        </li>
      </ol>
      {errors.slides && (
        <p aria-invalid="true" className="text-bad font-semibold">
          {errors.slides}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-lg font-bold">{t.of(at + 1, value.length)}</p>
        {(
          [
            [t.earlier, ArrowLeft, at === 0, () => move(-1)],
            [t.later, ArrowRight, at === value.length - 1, () => move(1)],
            [
              t.copy,
              Copy,
              full,
              () => insert({ ...current, key: newKey(), scene: toDraft(current.scene) }, at + 1),
            ],
            [
              t.remove,
              Trash2,
              value.length === 1,
              () => {
                onChange(value.filter((s) => s.key !== current.key));
                setRemoved({ slide: current, at });
                setAt(Math.max(0, at - 1));
              },
            ],
          ] as const
        ).map(([label, Icon, off, act]) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            title={label}
            disabled={off}
            onClick={act}
            className={tool}
          >
            <Icon aria-hidden="true" className="size-5" />
          </button>
        ))}
      </div>
      <p
        role="status"
        className={removed ? 'bg-soft flex items-center gap-3 rounded-xl px-4 py-1' : 'sr-only'}
      >
        {removed && (
          <>
            {t.removed(removed.at + 1)}
            <button
              type="button"
              onClick={() => insert(removed.slide, removed.at)}
              className="text-brand-ink min-h-11 font-semibold underline"
            >
              {t.undo}
            </button>
          </>
        )}
      </p>
      <Editor
        key={current.key}
        value={current.scene}
        onChange={(scene) => patch({ scene })}
        errors={mine}
        still={{ templates: slideTemplatesFor(level), level }}
      />
      <label className="grid gap-1">
        <span className="font-semibold">{t.text}</span>
        <textarea
          value={current.text}
          rows={2}
          maxLength={600}
          aria-invalid={mine.text ? true : undefined}
          onChange={(e) => patch({ text: e.target.value })}
          className="border-muted bg-surface rounded-xl border px-4 py-3"
        />
        <span className="text-muted">{t.textHint}</span>
        {mine.text && <span className="text-bad font-semibold">{mine.text}</span>}
      </label>
    </div>
  );
}

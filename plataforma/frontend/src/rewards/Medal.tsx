import {
  BookOpen,
  Brain,
  Crown,
  Flame,
  FlaskConical,
  Globe,
  Heart,
  Leaf,
  type LucideIcon,
  Medal as MedalIcon,
  Music,
  Pencil,
  Puzzle,
  Rocket,
  Star,
  Target,
  Trophy,
} from 'lucide-react';

import { worldColors } from '../courses/world';
import { type Drawing, drawings, type Look } from './api';
import { texts } from './texts';

const t = texts.form;
const icons: Record<Drawing, LucideIcon> = {
  medal: MedalIcon,
  star: Star,
  trophy: Trophy,
  rocket: Rocket,
  book: BookOpen,
  brain: Brain,
  flame: Flame,
  crown: Crown,
  leaf: Leaf,
  heart: Heart,
  puzzle: Puzzle,
  target: Target,
  flask: FlaskConical,
  globe: Globe,
  music: Music,
  pencil: Pencil,
};
const colorOf = (color: number) => worldColors[color - 1] ?? worldColors[0];

/** Una insignia. La que falta ganar se ve en contorno, para que se note a la primera. */
export function Medal({
  look,
  earned = true,
  large = false,
}: {
  look: Pick<Look, 'drawing' | 'color'>;
  earned?: boolean;
  large?: boolean;
}) {
  const Icon = icons[look.drawing];
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full ${large ? 'size-28' : 'size-16'} ${
        earned
          ? `${colorOf(look.color)} text-white ring-4 ring-white/40 ring-inset`
          : 'border-muted text-muted border-2 border-dashed'
      }`}
    >
      <Icon className={large ? 'size-14' : 'size-8'} />
    </span>
  );
}

/** Elegir el dibujo y el color, viendo cómo queda. */
export function MedalPicker({
  look,
  onChange,
}: {
  look: Pick<Look, 'drawing' | 'color'>;
  onChange: (next: Pick<Look, 'drawing' | 'color'>) => void;
}) {
  const box =
    'has-checked:outline-brand-ink has-focus-visible:outline-brand-ink grid size-12 cursor-pointer place-items-center rounded-xl has-checked:outline-3 has-checked:outline-offset-2 has-focus-visible:outline-3';
  return (
    <div className="flex flex-wrap items-start gap-5">
      <Medal look={look} large />
      <div className="grid min-w-0 flex-1 basis-60 gap-4">
        <fieldset>
          <legend className="mb-2 font-semibold">{t.drawing}</legend>
          <div className="flex flex-wrap gap-2">
            {drawings.map((name) => {
              const Icon = icons[name];
              return (
                <label key={name} className={`${box} border-line border`}>
                  <input
                    type="radio"
                    name="drawing"
                    className="sr-only"
                    checked={look.drawing === name}
                    onChange={() => onChange({ ...look, drawing: name })}
                  />
                  <Icon aria-hidden="true" className="size-6" />
                  <span className="sr-only">{texts.drawings[name]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 font-semibold">{t.color}</legend>
          <div className="flex flex-wrap gap-3">
            {worldColors.map((color, i) => (
              <label key={color} className={`${box} ${color}`}>
                <input
                  type="radio"
                  name="color"
                  className="sr-only"
                  checked={look.color === i + 1}
                  onChange={() => onChange({ ...look, color: i + 1 })}
                />
                <span className="sr-only">{t.colorOf(i + 1)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}

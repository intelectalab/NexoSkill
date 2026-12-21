import { SquareSplitHorizontal } from 'lucide-react';
import { useState } from 'react';

import { Field } from '../../ui/Field';
import { ImageField } from '../ImageField';
import { type Image, lookOf, sampleImage } from '../images';
import { Credit, Picture } from '../Picture';
import { texts } from '../texts';
import { type Chip, define, textOf } from './define';
import { option, type OptionList, OptionsAnswer, OptionsForm } from './options';

const t = texts.compare;

interface Side<I> {
  image: I;
  label: string;
}
interface Pair<I> {
  before: Side<I>;
  after: Side<I>;
}

/** La segunda imagen se descubre encima de la primera al mover el control. */
function Slider({ before, after }: Pair<Image>) {
  const [cut, setCut] = useState(50);
  const second = lookOf(after.image);
  const tag = 'bg-surface/90 absolute top-2 rounded-full px-3 py-0.5 font-semibold';
  return (
    <div className="grid gap-2">
      <p className="text-muted">{t.help}</p>
      <div className="has-focus-visible:outline-brand-ink rounded-xl has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
        <Picture image={before.image} credit={false}>
          {second.url !== null && (
            <img
              src={second.url}
              alt={second.alt}
              draggable={false}
              className="absolute inset-0 size-full object-cover select-none"
              style={{ clipPath: `inset(0 0 0 ${String(cut)}%)` }}
            />
          )}
          <span className={`${tag} left-2`}>{before.label}</span>
          <span className={`${tag} right-2`}>{after.label}</span>
          <span
            aria-hidden="true"
            className="bg-surface absolute inset-y-0 w-1 -translate-x-1/2"
            style={{ left: `${String(cut)}%` }}
          >
            <span className="bg-surface text-ink absolute top-1/2 left-1/2 grid h-10 w-12 -translate-1/2 place-items-center rounded-full font-bold shadow-md">
              ⟨ ⟩
            </span>
          </span>
          {/* Cubre toda la imagen: se arrastra en cualquier parte, y con el teclado van las flechas */}
          <input
            type="range"
            min={0}
            max={100}
            value={cut}
            aria-label={t.slider(before.label, after.label)}
            onChange={(e) => setCut(Number(e.target.value))}
            className="absolute inset-0 size-full cursor-ew-resize opacity-0"
          />
        </Picture>
      </div>
      <p className="grid gap-0.5">
        <Credit image={before.image} />
        {after.image.id !== before.image.id && <Credit image={after.image} />}
      </p>
    </div>
  );
}

export const compareImages = define<
  Pair<Image | null> & OptionList,
  Pair<Image> & { options: Chip[] },
  { selected: string },
  { selected: string }
>({
  name: 'Antes y después',
  detail: 'Comparar dos imágenes y decir qué cambió',
  icon: SquareSplitHorizontal,
  empty: {
    before: { image: null, label: 'Antes' },
    after: { image: null, label: 'Después' },
    options: [option('', true), option(''), option('')],
  },
  sample: {
    stem: 'Compara el nevado en los dos años. ¿Qué cambió?',
    hint: 'Fíjate en la parte blanca de la montaña.',
    explanation:
      'Con más calor el glaciar pierde hielo. Al principio el río crece, pero después baja menos agua.',
    content: {
      before: { image: sampleImage('02'), label: '1990' },
      after: { image: sampleImage('03'), label: '2020' },
      options: [
        option('El glaciar perdió hielo y el río lleva menos agua', true),
        option('Hay más hielo que antes', false, 'Compara cuánta nieve cubre la cumbre.'),
        option('La montaña es más baja', false, 'La forma de la montaña es la misma.'),
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-6">
      <p className="text-muted">{t.formHint}</p>
      <div className="grid gap-6 sm:grid-cols-2">
        {(['before', 'after'] as const).map((side) => (
          <div key={side} className="grid content-start gap-4">
            <ImageField
              label={t[side]}
              value={value[side].image}
              onChange={(image) => onChange({ ...value, [side]: { ...value[side], image } })}
              error={errors[`${side}.image`]}
            />
            <Field
              label={t.name(t[side])}
              value={value[side].label}
              maxLength={40}
              onChange={(e) =>
                onChange({ ...value, [side]: { ...value[side], label: e.target.value } })
              }
              error={errors[`${side}.label`]}
            />
          </div>
        ))}
      </div>
      <OptionsForm
        value={value}
        onChange={({ options }) => onChange({ ...value, options })}
        errors={errors}
        many={false}
        max={6}
      />
    </div>
  ),
  Answer: ({ prompt, value, onChange, ...props }) => (
    <div className="grid gap-5">
      <Slider before={prompt.before} after={prompt.after} />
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
  Solution: ({ prompt, solution }) => <p>{textOf(prompt.options, solution.selected)}</p>,
});

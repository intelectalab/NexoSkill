import { ImagePlus } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Library } from '../ImageField';
import { type Image, lookOf } from '../images';
import { texts } from '../texts';

const t = texts.faces;

/** Un lado de una carta: texto, imagen o las dos cosas. */
export interface Face {
  text: string;
  image?: Image | undefined;
}

/** Lo que oye quien no ve la carta. */
export const faceLabel = (text: string, image: Image | undefined) => {
  const alt = image ? lookOf(image).alt : '';
  return [text, alt === text ? '' : alt].filter((x) => x !== '').join(', ');
};

export function FaceEditor({
  label,
  value,
  onChange,
  maxLength,
  error,
}: {
  label: string;
  value: Face;
  onChange: (next: Face) => void;
  maxLength: number;
  error: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const { image } = value;
  return (
    <div className="grid content-start justify-items-start gap-2">
      <div className="w-full">
        <Field
          label={image ? t.optional(label) : label}
          value={value.text}
          maxLength={maxLength}
          onChange={(e) => onChange({ ...value, text: e.target.value })}
          error={error}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {image && (
          <img
            src={lookOf(image).url ?? ''}
            alt={lookOf(image).alt}
            className="bg-soft size-16 rounded-lg object-contain"
          />
        )}
        <Button
          look="plain"
          aria-label={image ? t.changeOf(label) : t.addTo(label)}
          onClick={() => setOpen(true)}
        >
          <ImagePlus aria-hidden="true" className="-ml-1 mr-1 inline size-5" />
          {image ? t.change : t.add}
        </Button>
        {image && (
          <Button
            look="plain"
            aria-label={t.takeOutOf(label)}
            onClick={() => onChange({ text: value.text })}
          >
            {t.takeOut}
          </Button>
        )}
      </div>
      {open &&
        // Fuera del formulario de la pregunta: buscar o subir no la envía
        createPortal(
          <Library
            onPick={(next) => {
              onChange({ ...value, image: next });
              setOpen(false);
            }}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </div>
  );
}

/** El tamaño de la letra según lo largo: la carta no crece. */
const letters = (text: string) =>
  text.length > 40
    ? 'text-[0.625rem] leading-tight sm:text-sm'
    : text.length > 14
      ? 'text-xs leading-tight sm:text-base'
      : 'text-sm leading-tight sm:text-base';

/** Por dentro de una carta de tamaño fijo. La imagen se ve entera; si no carga, se lee qué mostraba. */
export function FaceView({ text, image }: Face) {
  const [failed, setFailed] = useState(false);
  const look = image ? lookOf(image) : null;
  const shown = look !== null && look.url !== null && !failed ? look.url : null;
  const words = text === '' && shown === null ? (look?.alt ?? '') : text;
  return (
    <span className="flex size-full min-h-0 min-w-0 flex-col items-center justify-center gap-1">
      {shown !== null && (
        <img
          src={shown}
          alt=""
          draggable={false}
          onError={() => setFailed(true)}
          className="min-h-0 w-full flex-1 rounded-xl object-contain select-none"
        />
      )}
      {words !== '' && (
        <span
          title={words}
          className={`max-w-full ${letters(words)} ${shown === null ? '' : 'line-clamp-2 shrink-0'}`}
        >
          {words}
        </span>
      )}
    </span>
  );
}

/** Una carta en un renglón, como en la solución. */
export function FaceText({ face: { text, image } }: { face: Face }) {
  if (!image) return <>{text}</>;
  const { url, alt } = lookOf(image);
  return (
    <span className="inline-flex items-center gap-2">
      {url === null ? (
        text === '' && alt
      ) : (
        <img src={url} alt={alt} className="bg-soft size-16 rounded-lg object-contain" />
      )}
      {text}
    </span>
  );
}

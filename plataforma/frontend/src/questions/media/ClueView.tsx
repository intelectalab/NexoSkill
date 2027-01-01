import { Clapperboard, Pause, Volume2 } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { readSource } from '../../participation/players';
import { VideoFrame } from '../../participation/VideoFrame';
import { Dialog } from '../../ui/Dialog';
import { WithFormulas } from '../../ui/RichText';
import { type Image, lookOf } from '../images';
import { Credit, Figure } from '../Picture';
import { chipName, type Clip, type Clue, type Media } from './clue';
import { clueTexts as t } from './clueTexts';

const key =
  'border-line bg-surface text-ink enabled:hover:bg-soft inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 font-semibold disabled:opacity-60';

/** Suena uno solo a la vez. */
let playing: HTMLAudioElement | null = null;

function Sound({ clip, label }: { clip: Clip; label: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = clip.url ?? null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-label={on ? `${t.pause}: ${label}` : t.listenTo(label)}
        disabled={url === null}
        title={url === null ? t.notYet : undefined}
        className={key}
        onClick={() => {
          const el = audio.current;
          if (!el) return;
          if (on) {
            el.pause();
            return;
          }
          if (playing !== el) playing?.pause();
          playing = el;
          setFailed(false);
          el.play().catch(() => setFailed(true));
        }}
      >
        {on ? (
          <Pause aria-hidden="true" className="size-5" />
        ) : (
          <Volume2 aria-hidden="true" className="size-5" />
        )}
        {on ? t.pause : t.listen}
      </button>
      {url !== null && (
        <audio
          ref={audio}
          src={url}
          preload="none"
          onPlay={() => setOn(true)}
          onPause={() => setOn(false)}
          onEnded={() => setOn(false)}
        />
      )}
      <span role="status" className="text-bad empty:hidden">
        {failed && t.failed}
      </span>
    </span>
  );
}

function Film({ clip, label }: { clip: Clip; label: string }) {
  const [open, setOpen] = useState(false);
  const url = clip.url ?? null;
  // El que se subió aquí se ve con el reproductor del navegador
  const source = clip.id === undefined && url !== null ? readSource(url) : null;
  return (
    <>
      <button
        type="button"
        aria-label={t.watchTo(label)}
        disabled={url === null}
        title={url === null ? t.notYet : undefined}
        className={key}
        onClick={() => {
          playing?.pause();
          setOpen(true);
        }}
      >
        <Clapperboard aria-hidden="true" className="size-5" /> {t.watch}
      </button>
      {open &&
        url !== null &&
        // Fuera de la pregunta: lo que se toque en el video no la responde
        createPortal(
          <Dialog title={label} size="full" onClose={() => setOpen(false)}>
            <div className="grid gap-3">
              {source === null ? (
                <video
                  src={url}
                  controls
                  autoPlay
                  playsInline
                  aria-label={label}
                  className="bg-side max-h-[70dvh] w-full rounded-2xl"
                />
              ) : (
                <>
                  <VideoFrame
                    source={source}
                    title={label}
                    onTime={() => undefined}
                    onControl={() => undefined}
                  />
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand-ink justify-self-start font-semibold underline"
                  >
                    {t.openApart}
                  </a>
                </>
              )}
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
}

/** Los botones para oír y ver. Van al lado de una ficha, nunca dentro: un botón no lleva otro. */
export function ClipButtons({ media, label }: { media: Media | undefined; label: string }) {
  if (!media?.audio && !media?.video) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {media.audio && <Sound clip={media.audio} label={label} />}
      {media.video && <Film clip={media.video} label={label} />}
    </span>
  );
}

/** Una pista entera: su texto, su imagen con su crédito y lo que suena o se mueve. */
export function ClueView({
  clue: { text, media },
  label,
  children,
}: {
  clue: Clue;
  /** Cómo se nombra al oírla. */
  label: string;
  /** Algo más al lado del texto. */
  children?: ReactNode;
}) {
  return (
    <span className="grid justify-items-start gap-2">
      {(text !== '' || children) && (
        <span className="break-words">
          {text !== '' && <WithFormulas text={text} />}
          {children}
        </span>
      )}
      {media?.image && (
        <span className="block w-full max-w-60">
          <Figure image={media.image} />
        </span>
      )}
      <ClipButtons media={media} label={label} />
    </span>
  );
}

/** Lo que se ve dentro de una ficha: un botón que se arrastra o se toca. */
export function ChipFace({ clue: { text, media } }: { clue: Clue }) {
  const [failed, setFailed] = useState(false);
  const look = media?.image ? lookOf(media.image) : null;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2">
      {look !== null &&
        (look.url === null || failed ? (
          text === '' && <span>{look.alt}</span>
        ) : (
          <img
            src={look.url}
            alt={look.alt}
            draggable={false}
            onError={() => setFailed(true)}
            className="bg-soft max-h-28 max-w-full rounded-lg object-contain"
          />
        ))}
      {text !== '' && <WithFormulas text={text} />}
      {media?.audio && <Volume2 aria-hidden="true" className="size-6 shrink-0" />}
      {media?.video && <Clapperboard aria-hidden="true" className="size-6 shrink-0" />}
    </span>
  );
}

/** Una ficha de una lista, para leerla: en la solución. */
export const ChipOf = ({
  chips,
  id,
}: {
  chips: (Clue & { id: string })[];
  id: string | undefined;
}) => {
  const chip = chips.find((c) => c.id === id);
  if (!chip) return null;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2">
      <ChipFace clue={chip} />
      <ClipButtons media={chip.media} label={chipName(chips, id)} />
    </span>
  );
};

/** Las que son de otro llevan a la vista a quién se deben. */
export function Owed({ images }: { images: (Image | undefined)[] }) {
  const all = images.filter((x) => x !== undefined);
  const owed = all.filter(
    (x, i) => all.findIndex((y) => y.id === x.id) === i && x.author && x.license !== 'OWN',
  );
  if (owed.length === 0) return null;
  return (
    <div className="text-muted grid gap-1">
      <p>{t.owed}</p>
      {owed.map((image) => (
        <Credit key={image.id} image={image} />
      ))}
    </div>
  );
}

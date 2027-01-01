import { ImagePlus, Link2, Mic, Paperclip, Upload, Video as VideoIcon } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { files, scanned } from '../../files';
import { asApiError } from '../../http';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { RecordDialog } from '../../ui/text/SmallDialogs';
import { questions } from '../api';
import { Library } from '../ImageField';
import { lookOf } from '../images';
import { type Clue, isEmpty, type Media, readClip, tells, withMedia } from './clue';
import { clueTexts as t } from './clueTexts';
import { ClipButtons } from './ClueView';

const key =
  'border-line bg-surface hover:bg-soft inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 font-semibold disabled:opacity-50';

/** Una pista: su texto y, si se quiere, una imagen, un audio o un video. Sirve igual para una ficha o un lado de una pareja. */
export function ClueField({
  label,
  value,
  onChange,
  maxLength,
  error,
  answer,
  mediaError,
}: {
  label: string;
  value: Clue;
  onChange: (next: Clue) => void;
  maxLength: number;
  error?: string | undefined;
  /** Lo que la pista no puede decir. */
  answer?: string | undefined;
  mediaError?: string | undefined;
}) {
  const { media } = value;
  return (
    <div className="grid content-start gap-2">
      <Field
        label={isEmpty(media) ? label : t.optional(label.replace(/ \(opcional\)$/, ''))}
        value={value.text}
        maxLength={maxLength}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        error={error}
      />
      <MediaField
        label={label}
        value={media}
        answer={answer}
        error={mediaError}
        onChange={(next) => onChange(withMedia({ text: value.text }, next))}
      />
    </div>
  );
}

/** Los errores de los medios de un lugar del formulario, en una línea. */
export const mediaErrorOf = (errors: Record<string, string>, at: string) =>
  ['image', 'audio', 'video'].map((x) => errors[`${at}.${x}`]).find((x) => x !== undefined);

export function MediaField({
  label,
  value,
  onChange,
  answer,
  error,
  image: withImage = true,
}: {
  label: string;
  value: Media | undefined;
  onChange: (next: Media | undefined) => void;
  answer?: string | undefined;
  error?: string | undefined;
  /** En falso, la imagen se elige en otro lado. */
  image?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<'image' | 'record' | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Mientras sube se puede seguir escribiendo: se agrega a lo último
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });

  const add = (next: Media) => {
    latest.current.onChange({ ...latest.current.value, ...next });
    setAsk(null);
    setLink(null);
    setOpen(false);
    setProblem(null);
  };
  const send = async (file: File, kind: 'audio' | 'video') => {
    setAsk(null);
    setProblem(null);
    setBusy(t.uploading);
    try {
      const stored = await files.upload(file, kind, 'question');
      setBusy(t.scanning);
      if ((await scanned(stored.id)) === 'INFECTED') setProblem(t.infected);
      else {
        // Para oírlo aquí mismo; si no se puede, se oye al guardar
        const url = await questions.audio(stored.id).catch(() => undefined);
        add({ [kind]: { id: stored.id, name: stored.name, ...(url && { url }) } });
      }
    } catch (e) {
      const failed = asApiError(e);
      setProblem(failed.fields.file ?? failed.message);
    }
    setBusy(null);
  };
  const put = () => {
    const found = readClip(link ?? '');
    if (found) add(found);
    else setProblem(t.linkBad);
  };

  const image = value?.image;
  const gives = image !== undefined && tells(lookOf(image).alt, answer);
  const clips = (['audio', 'video'] as const).filter((x) => value?.[x]);
  const drop = (what: keyof Media) => onChange({ ...value, [what]: undefined });
  const take = (what: keyof Media): ReactNode => (
    <button
      type="button"
      aria-label={t.remove(t.names[what], label)}
      className={key}
      onClick={() => drop(what)}
    >
      {t.removeShort}
    </button>
  );
  const message = problem ?? error;

  return (
    <div className="grid justify-items-start gap-2">
      {image && withImage && (
        <div className="grid w-full gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <img
              src={lookOf(image).url ?? ''}
              alt={lookOf(image).alt}
              className="bg-soft size-16 rounded-lg object-contain"
            />
            {take('image')}
          </div>
          {(gives || image.say !== undefined) && (
            <Field
              label={t.say}
              hint={gives ? t.tells : undefined}
              value={image.say ?? ''}
              maxLength={300}
              onChange={(e) =>
                onChange({
                  ...value,
                  image: { ...image, alt: e.target.value, say: e.target.value },
                })
              }
            />
          )}
        </div>
      )}
      {clips.map((what) => {
        const clip = value?.[what];
        const address = clip?.id === undefined ? (clip?.url ?? '') : '';
        return (
          <div key={what} className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              {clip?.url != null && <ClipButtons media={{ [what]: clip }} label={label} />}
              <span className="text-muted break-all">
                {address === '' ? clip?.name : `${t.fromLink}: ${address.slice(0, 60)}`}
              </span>
              {take(what)}
            </div>
            {tells(decoded(address), answer) && (
              <p role="status" className="text-warn font-semibold">
                {t.linkTells}
              </p>
            )}
          </div>
        );
      })}
      <button
        type="button"
        aria-label={open ? undefined : t.addTo(label)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={busy !== null}
        onClick={() => setOpen(!open)}
        className="text-brand-ink flex min-h-11 items-center gap-2 text-left font-semibold disabled:opacity-50"
      >
        <Paperclip aria-hidden="true" className="size-5 shrink-0" /> {open ? t.close : t.add}
      </button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={t.tools(label)}
          className="bg-soft grid w-full gap-3 rounded-xl p-3"
        >
          <div className="flex flex-wrap gap-2">
            {withImage && (
              <button type="button" className={key} onClick={() => setAsk('image')}>
                <ImagePlus aria-hidden="true" className="size-5" /> {t.image}
              </button>
            )}
            <Pick label={t.audio} accept="audio/*,.m4a" onFile={(f) => void send(f, 'audio')}>
              <Upload aria-hidden="true" className="size-5" />
            </Pick>
            <button type="button" className={key} onClick={() => setAsk('record')}>
              <Mic aria-hidden="true" className="size-5" /> {t.record}
            </button>
            <Pick
              label={t.video}
              accept="video/mp4,video/webm"
              onFile={(f) => void send(f, 'video')}
            >
              <VideoIcon aria-hidden="true" className="size-5" />
            </Pick>
            <button
              type="button"
              className={key}
              aria-expanded={link !== null}
              onClick={() => setLink(link === null ? '' : null)}
            >
              <Link2 aria-hidden="true" className="size-5" /> {t.link}
            </button>
          </div>
          {link !== null && (
            <div className="grid items-end gap-2">
              <Field
                label={t.linkLabel}
                hint={t.linkHint}
                type="url"
                inputMode="url"
                autoFocus
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setProblem(null);
                }}
                onKeyDown={(e) => {
                  // Está dentro del formulario de la pregunta: Enter agrega, no guarda
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  put();
                }}
              />
              <Button className="justify-self-start" onClick={put}>
                {t.linkAdd}
              </Button>
            </div>
          )}
        </div>
      )}
      <p role="status" className="text-muted empty:hidden">
        {busy}
      </p>
      {message && (
        <p role="alert" aria-invalid="true" className="text-bad font-semibold">
          {message}
        </p>
      )}
      {ask &&
        // Fuera del formulario de la pregunta: buscar o grabar no la envía
        createPortal(
          ask === 'image' ? (
            <Library onPick={(next) => add({ image: next })} onClose={() => setAsk(null)} />
          ) : (
            <RecordDialog onDone={(f) => void send(f, 'audio')} onClose={() => setAsk(null)} />
          ),
          document.body,
        )}
    </div>
  );
}

const decoded = (address: string) => {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
};

function Pick({
  label,
  accept,
  onFile,
  children,
}: {
  label: string;
  accept: string;
  onFile: (file: File) => void;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={key} onClick={() => input.current?.click()}>
        {children} {label}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={label}
        accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}

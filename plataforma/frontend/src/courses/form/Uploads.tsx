import { ArrowDown, ArrowUp, Paperclip, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { type FileInfo, files, scanned, type UploadKind } from '../../files';
import { asApiError } from '../../http';
import { megabytes } from '../../limits';
import { Button } from '../../ui/Button';
import { size, texts } from '../texts';

const t = texts.item;

const kinds = {
  document: '.pdf,.docx,.xlsx,.pptx,.jpg,.jpeg,.png,.webp,.txt',
  audio: 'audio/*',
  video: '.mp4,.m4v,.webm',
};
const upTo = (hint: string, kind: UploadKind) => `${hint}. ${t.upTo(megabytes[kind])}`;

/** Un lugar donde soltar archivos, o elegirlos con el botón. Qué se hace con ellos lo decide quien lo usa. */
export function Drop({
  label,
  hint,
  accept,
  multiple = false,
  busy = null,
  error,
  onFiles,
}: {
  label: string;
  hint: string;
  accept: string;
  multiple?: boolean;
  /** Lo que se está haciendo con lo elegido. */
  busy?: string | null;
  error?: string | null | undefined;
  onFiles: (chosen: File[]) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => {
    const chosen = [...(list ?? [])].slice(0, multiple ? 30 : 1);
    if (chosen.length > 0 && busy === null) onFiles(chosen);
  };
  return (
    <div className="grid gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
        className={`grid content-center justify-items-center gap-1.5 rounded-xl border-2 border-dashed p-5 text-center ${over ? 'border-brand bg-brand-tint' : error ? 'border-bad' : 'border-line'}`}
      >
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <span id={`${id}-hint`} role="status" className="text-muted text-[0.9375rem]">
          {busy ?? hint}
        </span>
        <input
          ref={input}
          id={id}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={busy !== null}
          aria-describedby={`${id}-hint`}
          aria-invalid={error ? true : undefined}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            take(e.target.files);
            e.target.value = '';
          }}
        />
        <Button look="plain" disabled={busy !== null} onClick={() => input.current?.click()}>
          {t.choose}
        </Button>
      </div>
      {error && <p className="text-bad font-semibold">{error}</p>}
    </div>
  );
}

/** Sube a la biblioteca del curso, uno por uno, y espera a que el antivirus los revise. */
export function useUpload(
  kind: UploadKind,
  onUploaded: (file: FileInfo, chosen: File) => void,
  use?: 'task',
) {
  const [state, setState] = useState<'uploading' | 'scanning' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = async (chosen: File[]) => {
    setError(null);
    for (const file of chosen) {
      setState('uploading');
      try {
        const stored = await files.upload(file, kind, use);
        setState('scanning');
        const status = stored.status === 'PENDING' ? await scanned(stored.id) : stored.status;
        if (status === 'INFECTED') setError(t.infected);
        else onUploaded({ ...stored, status }, file);
      } catch (e) {
        const problem = asApiError(e);
        setError(problem.fields.file ?? problem.message);
      }
    }
    setState(null);
  };
  return { busy: state && t[state], error, send: (chosen: File[]) => void send(chosen) };
}

export function Upload({
  kind,
  multiple = false,
  use,
  label,
  hint,
  error,
  onUploaded,
}: {
  kind: UploadKind;
  /** Para qué es, si no es material del curso. */
  use?: 'task';
  label?: string;
  hint?: string;
  multiple?: boolean;
  error?: string | undefined;
  onUploaded: (file: FileInfo, chosen: File) => void;
}) {
  const upload = useUpload(kind, onUploaded, use);
  return (
    <Drop
      label={label ?? (kind === 'audio' ? t.dropAudio : multiple ? t.dropAll : t.drop)}
      hint={
        hint ?? upTo(kind === 'audio' ? t.audioKinds : multiple ? t.dropAllHint : t.dropHint, kind)
      }
      accept={kinds[kind]}
      multiple={multiple}
      busy={upload.busy}
      error={upload.error ?? error}
      onFiles={upload.send}
    />
  );
}

const icon = 'grid size-11 place-items-center rounded-full hover:bg-surface disabled:opacity-30';

export function FileRow({
  file,
  onRemove,
  onUp,
  onDown,
}: {
  file: FileInfo;
  onRemove?: () => void;
  /** Sin función no se mueve; null: ya está en ese extremo. */
  onUp?: (() => void) | null;
  onDown?: (() => void) | null;
}) {
  return (
    <li className="bg-soft flex items-center justify-between gap-3 rounded-xl px-4 py-2">
      <span className="flex min-w-0 items-center gap-2">
        <Paperclip aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{file.name}</span>
        <span className="text-muted shrink-0">{size(file.size)}</span>
      </span>
      <span className="flex shrink-0">
        {onUp !== undefined && (
          <button
            type="button"
            className={icon}
            disabled={onUp === null}
            aria-label={t.up(file.name)}
            onClick={() => onUp?.()}
          >
            <ArrowUp aria-hidden="true" className="size-5" />
          </button>
        )}
        {onDown !== undefined && (
          <button
            type="button"
            className={icon}
            disabled={onDown === null}
            aria-label={t.down(file.name)}
            onClick={() => onDown?.()}
          >
            <ArrowDown aria-hidden="true" className="size-5" />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            className={icon}
            aria-label={`${texts.remove} ${file.name}`}
            onClick={onRemove}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        )}
      </span>
    </li>
  );
}

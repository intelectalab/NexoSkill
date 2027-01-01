import { Status } from '../ui/Status';
import { ArrowDown, Heart } from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, useState } from 'react';

import { when } from '../dates';
import { type FileInfo, scanned } from '../files';
import { FileLine } from '../grades/Task';
import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { type Author, type Room, upload } from './api';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts;

export const card = 'border-line bg-surface grid gap-4 rounded-2xl border p-5';

/** Lo que escribe un alumno: tal cual, sin formato, con sus enlaces. */
export function PlainText({ text }: { text: string }) {
  return (
    <p className="break-words whitespace-pre-wrap">
      {text.split(/(https:\/\/[^\s<>"]*[^\s<>".,;:!?)])/).map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-brand-ink underline"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}

export function By({
  author,
  at,
  children,
}: {
  author: Author | null;
  at?: string;
  children?: ReactNode;
}) {
  const say = useSay();
  return (
    <p className="text-muted flex flex-wrap items-center gap-x-2 text-[0.9375rem]">
      <span className="text-ink font-semibold break-words">
        {author === null ? t.someone : author.me ? t.you : author.name}
      </span>
      {author?.staff && !author.me && <Tag>{say(t.teacher)}</Tag>}
      {at && <span>{when(at)}</span>}
      {children}
    </p>
  );
}

/** Una etiqueta. Con `ok`, `warn` o `bad` dice además cómo está algo; si valen varias, manda la más seria. */
export function Tag({
  children,
  ok = false,
  warn = false,
  bad = false,
}: {
  children: ReactNode;
  ok?: boolean;
  warn?: boolean;
  bad?: boolean;
}) {
  return <Status tone={bad ? 'bad' : warn ? 'warn' : ok ? 'ok' : 'plain'}>{children}</Status>;
}

export const quiet =
  'text-brand-ink hover:bg-soft inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold disabled:opacity-50';

/** Un botón discreto, para lo que va al pie de una publicación. */
export function Quiet({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`${quiet} ${className}`} {...props} />;
}

export function Like({
  count,
  on,
  onToggle,
  disabled = false,
}: {
  count: number;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <Quiet aria-pressed={on} onClick={onToggle} disabled={disabled}>
      <Heart aria-hidden="true" className={`size-5 ${on ? 'fill-current' : ''}`} />
      {t.like(count)}
    </Quiet>
  );
}

export function More({ onClick }: { onClick: () => void }) {
  return (
    <Button look="plain" className="justify-self-center" onClick={onClick}>
      <ArrowDown aria-hidden="true" className="-ml-1 inline size-5" /> {t.more}
    </Button>
  );
}

/** Las fotos se ven; lo demás se descarga. */
export function PostFiles({ files }: { files: FileInfo[] }) {
  const isPhoto = (f: FileInfo) => f.mime.startsWith('image/') && Boolean(f.url);
  const photos = files.filter(isPhoto);
  const others = files.filter((f) => !isPhoto(f));
  return (
    <>
      {photos.length > 0 && (
        <ul className={`grid gap-3 ${photos.length > 1 ? 'sm:grid-cols-2' : ''}`}>
          {photos.map((f) => (
            <li key={f.id}>
              <a href={f.url ?? undefined} target="_blank" rel="noopener noreferrer">
                <img
                  src={f.url ?? undefined}
                  alt={f.name}
                  className="bg-soft max-h-[65dvh] w-full rounded-xl object-contain"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="grid gap-2">
          {others.map((f) => (
            <FileLine key={f.id} file={f} />
          ))}
        </ul>
      )}
    </>
  );
}

/** Sube uno por uno y espera al antivirus. */
export function Attach({
  room,
  files,
  onChange,
  onBusy,
  error,
  max = 10,
  onlyPhotos = false,
  label = onlyPhotos ? t.files.addPhotos : t.files.add,
}: {
  onlyPhotos?: boolean;
  room: Room;
  files: FileInfo[];
  onChange: (change: (now: FileInfo[]) => FileInfo[]) => void;
  onBusy: (busy: boolean) => void;
  error: string | undefined;
  max?: number;
  label?: string;
}) {
  const [state, setState] = useState<'idle' | 'uploading' | 'scanning'>('idle');
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (chosen: File[]) => {
    setProblem(null);
    onBusy(true);
    for (const file of chosen) {
      setState('uploading');
      try {
        const stored = await upload(room, file);
        setState('scanning');
        const status = stored.status === 'PENDING' ? await scanned(stored.id) : stored.status;
        if (status === 'INFECTED') setProblem(t.files.infected);
        else onChange((now) => [...now, { ...stored, status }]);
      } catch (e) {
        setProblem(asApiError(e).fields.file ?? asApiError(e).message);
      }
    }
    setState('idle');
    onBusy(false);
  };

  return (
    <div className="grid gap-3">
      {files.length > 0 && (
        <ul className="grid gap-2">
          {files.map((f) => (
            <FileLine
              key={f.id}
              file={f}
              onRemove={() => onChange((now) => now.filter((x) => x.id !== f.id))}
            />
          ))}
        </ul>
      )}
      {files.length < max && (
        <Field
          label={label}
          hint={
            state === 'idle'
              ? (onlyPhotos ? t.files.photosHint : t.files.hint)(max)
              : t.files[state]
          }
          type="file"
          multiple={max > 1}
          accept={`image/jpeg,image/png,image/webp${onlyPhotos ? '' : ',.pdf,.docx,.xlsx'}`}
          disabled={state !== 'idle'}
          className="py-2.5"
          onChange={(e) => {
            const chosen = [...(e.target.files ?? [])].slice(0, max - files.length);
            e.target.value = '';
            void add(chosen);
          }}
          error={problem ?? error}
        />
      )}
    </div>
  );
}

/** Agrega una página sin repetir lo que ya se ve: pudo llegar algo nuevo entre una y otra. */
export const joined = <T extends { id: string }>(now: T[], next: T[]) => [
  ...now,
  ...next.filter((n) => !now.some((x) => x.id === n.id)),
];

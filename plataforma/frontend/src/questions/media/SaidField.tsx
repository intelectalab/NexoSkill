import { Film, Image as Picture, Link2, Mic, Music, Paperclip, Upload } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { asApiError } from '../../http';
import { EmbedView } from '../../ui/RichText';
import { ImageDialog } from '../../ui/text/ImageDialog';
import type { Embed } from '../../ui/text/read';
import { OutsideDialog, RecordDialog } from '../../ui/text/SmallDialogs';
import { texts as editor } from '../../ui/text/texts';
import { TextToolsContext, type UploadKind } from '../../ui/text/upload';
import { TextArea } from '../../ui/TextArea';
import { joined, split } from './said';
import { texts as t } from './texts';

const key =
  'border-line bg-surface hover:bg-soft inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 font-semibold disabled:opacity-50';

/**
 * Un texto corto que también admite audio, video e imagen, subidos o enlazados. Guarda un solo texto, con las marcas del
 * editor: sin nada agregado, es el mismo texto de siempre. Lo que se agrega va debajo de lo escrito.
 */
export function SaidField({
  label,
  hint,
  value,
  onChange,
  error,
  maxLength = 500,
  rows = 2,
  disabled = false,
}: {
  label: string;
  hint?: string | undefined;
  value: string;
  onChange: (next: string) => void;
  error?: string | undefined;
  maxLength?: number;
  rows?: number;
  disabled?: boolean;
}) {
  const tools = useContext(TextToolsContext);
  const id = useId();
  const { text, media } = split(value);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<'image' | 'record' | 'link' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Mientras sube se puede seguir escribiendo: se agrega a lo último
  const latest = useRef<{ value: string; onChange: (next: string) => void } | null>(null);
  useEffect(() => {
    latest.current = { value, onChange };
  });
  useEffect(() => () => void (latest.current = null), []);

  const add = (block: Embed) => {
    // Se cerró mientras subía: ya no hay dónde ponerlo
    if (!latest.current) return;
    const now = split(latest.current.value);
    latest.current.onChange(joined(now.text, [...now.media, block]));
    setAsk(null);
    setOpen(false);
  };
  const send = async (file: File, kind: Exclude<UploadKind, 'file'>) => {
    setAsk(null);
    setProblem(null);
    setBusy(editor.uploading(file.name));
    try {
      const stored = await tools.upload(file, kind);
      if (stored.status === 'CLEAN')
        add({ type: kind === 'video' ? 'movie' : 'audio', id: stored.id, name: file.name });
      else setProblem(stored.status === 'INFECTED' ? editor.infected : editor.slow);
    } catch (e) {
      const failed = asApiError(e);
      setProblem(failed.fields.file ?? failed.message);
    }
    setBusy(null);
  };

  return (
    <div className="grid gap-2">
      <TextArea
        label={label}
        hint={hint}
        error={error}
        rows={rows}
        maxLength={maxLength}
        disabled={disabled}
        value={text}
        onChange={(e) => onChange(joined(e.target.value, media))}
      />
      {media.length > 0 && (
        <ul className="grid gap-3">
          {media.map((block, i) => (
            <li key={i} className="border-line grid gap-2 rounded-xl border p-3">
              <EmbedView block={block} />
              {!disabled && (
                <button
                  type="button"
                  aria-label={t.remove(nameOf(block))}
                  className={`${key} justify-self-start`}
                  onClick={() =>
                    onChange(
                      joined(
                        text,
                        media.filter((_, j) => j !== i),
                      ),
                    )
                  }
                >
                  {t.removeShort}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            disabled={busy !== null}
            onClick={() => setOpen(!open)}
            className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold disabled:opacity-50"
          >
            <Paperclip aria-hidden="true" className="size-5" /> {open ? t.close : t.add}
          </button>
          {open && (
            <div
              id={id}
              role="group"
              aria-label={t.tools}
              className="bg-soft grid gap-2 rounded-xl p-3"
            >
              <div className="flex flex-wrap gap-2">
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
                  <Film aria-hidden="true" className="size-5" />
                </Pick>
                <button type="button" className={key} onClick={() => setAsk('image')}>
                  <Picture aria-hidden="true" className="size-5" /> {t.image}
                </button>
                <button type="button" className={key} onClick={() => setAsk('link')}>
                  <Link2 aria-hidden="true" className="size-5" /> {t.link}
                </button>
              </div>
              <p className="text-muted flex items-center gap-2">
                <Music aria-hidden="true" className="size-5 shrink-0" /> {t.save}
              </p>
            </div>
          )}
        </>
      )}
      <p role="status" className="text-muted empty:hidden">
        {busy}
      </p>
      {problem && (
        <p role="alert" className="text-bad font-semibold">
          {problem}
        </p>
      )}
      {ask &&
        createPortal(
          ask === 'image' ? (
            <ImageDialog editing={null} dropped={null} onDone={add} onClose={() => setAsk(null)} />
          ) : ask === 'record' ? (
            <RecordDialog onDone={(f) => void send(f, 'audio')} onClose={() => setAsk(null)} />
          ) : (
            <OutsideDialog what="media" url="" onDone={add} onClose={() => setAsk(null)} />
          ),
          document.body,
        )}
    </div>
  );
}

const nameOf = (block: Embed) =>
  ('name' in block ? block.name : 'alt' in block ? block.alt : '') || t.names[block.type];

function Pick({
  label,
  accept,
  onFile,
  children,
}: {
  label: string;
  accept: string;
  onFile: (file: File) => void;
  children: React.ReactNode;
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

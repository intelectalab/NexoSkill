import { ImagePlus } from 'lucide-react';
import { useContext, useState } from 'react';

import { DrawingPicker } from '../../questions/board/DrawingPicker';
import { drawing } from '../../questions/board/catalog';
import type { LibraryImage } from '../../questions/images';
import { texts as questionTexts } from '../../questions/texts';
import { Button } from '../Button';
import { Dialog } from '../Dialog';
import { Field } from '../Field';
import { Notice } from '../Notice';
import { Select } from '../Select';
import { useLoad } from '../useLoad';
import { useSubmit } from '../useSubmit';
import { fileUrl, TextFiles } from './place';
import type { ImageBlock, ImagePlace, ImageSize } from './read';
import { texts } from './texts';
import { TextToolsContext } from './upload';

const t = texts.images;
type Tab = keyof typeof t.tabs;
const about = questionTexts.images;

/** Subir, elegir de la biblioteca o un dibujo; y siempre, qué se ve en ella. */
export function ImageDialog({
  editing,
  dropped,
  onDone,
  onClose,
}: {
  editing: ImageBlock | null;
  /** La que se pegó o se arrastró al texto. */
  dropped: File | null;
  onDone: (block: ImageBlock) => void;
  onClose: () => void;
}) {
  const tools = useContext(TextToolsContext);
  const base = useContext(TextFiles);
  const [tab, setTab] = useState<Tab>(editing?.ref.startsWith('dibujo:') ? 'drawings' : 'upload');
  const [file, setFile] = useState<File | null>(dropped);
  const [picked, setPicked] = useState<LibraryImage | null>(null);
  const [draft, setDraft] = useState<ImageBlock>(
    editing ?? { type: 'image', ref: '', alt: '', size: 'mediana', place: 'centro', credit: '' },
  );
  const [missing, setMissing] = useState(false);
  const set = (change: Partial<ImageBlock>) => setDraft((now) => ({ ...now, ...change }));
  const hasImage = file !== null || picked !== null || draft.ref !== '';

  const done = useSubmit(async () => {
    let ref = draft.ref;
    if (file) ref = `imagen:${(await tools.upload(file, 'image')).id}`;
    else if (picked) ref = `imagen:${(await tools.copy(picked.id)).id}`;
    onDone({ ...draft, ref });
  });
  const choose = (next: File | undefined) => {
    if (!next) return;
    setFile(next);
    setPicked(null);
  };
  const tabs = (Object.keys(t.tabs) as Tab[]).filter((k) => k !== 'library' || tools.library);
  const drawn = draft.ref.startsWith('dibujo:') ? draft.ref.slice(7) : null;
  const shown = file
    ? null
    : (picked?.url ??
      (drawn ? drawing(drawn).url : draft.ref ? fileUrl(base, draft.ref.slice(7)) : null));

  return (
    <Dialog title={editing ? t.edit : t.add} onClose={onClose} wide>
      <div className="grid gap-5">
        <div role="tablist" aria-label={t.add} className="border-line flex flex-wrap border-b">
          {tabs.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className="aria-selected:border-brand-ink min-h-12 border-b-4 border-transparent px-4 font-semibold"
            >
              {t.tabs[k]}
            </button>
          ))}
        </div>
        {tab === 'upload' && (
          <label
            className="border-line hover:bg-soft focus-within:outline-brand-ink grid cursor-pointer justify-items-center gap-1 rounded-xl border-2 border-dashed p-6 text-center focus-within:outline-2"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              choose(e.dataTransfer.files[0]);
            }}
          >
            <ImagePlus aria-hidden="true" className="text-brand-ink size-8" />
            <span className="font-bold">{t.drop}</span>
            <span className="text-muted">{t.dropHint}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label={t.pick}
              className="sr-only"
              onChange={(e) => choose(e.target.files?.[0])}
            />
          </label>
        )}
        {tab === 'library' && tools.library && (
          <Library
            list={tools.library}
            picked={picked}
            onPick={(image) => {
              setPicked(image);
              setFile(null);
              set({
                alt: image.alt,
                credit: image.author
                  ? about.credit(image.author, about.licenses[image.license])
                  : '',
              });
            }}
          />
        )}
        {tab === 'drawings' && (
          <DrawingPicker
            value={drawn}
            onPick={(code) => {
              setFile(null);
              setPicked(null);
              set({ ref: `dibujo:${code}`, credit: '', alt: draft.alt || drawing(code).name });
            }}
          />
        )}
        {(file ?? shown) && (
          <p className="flex min-w-0 items-center gap-3">
            <span className="font-semibold">{t.chosen}</span>
            {file ? (
              <span className="min-w-0 break-words">{file.name}</span>
            ) : (
              <img src={shown ?? ''} alt="" className="bg-soft h-20 rounded-lg object-contain" />
            )}
          </p>
        )}
        {missing && !hasImage && <Notice>{t.noImage}</Notice>}
        <Field
          label={t.alt}
          hint={t.altHint}
          value={draft.alt}
          maxLength={300}
          onChange={(e) => set({ alt: e.target.value })}
          error={missing && draft.alt.trim() === '' ? t.noAlt : undefined}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t.size}
            options={t.sizes}
            value={draft.size}
            onChange={(e) => set({ size: e.target.value as ImageSize })}
          />
          <Select
            label={t.place}
            options={t.places}
            value={draft.place}
            onChange={(e) => set({ place: e.target.value as ImagePlace })}
          />
        </div>
        <Field
          label={t.credit}
          hint={t.creditHint}
          value={draft.credit}
          maxLength={200}
          onChange={(e) => set({ credit: e.target.value })}
        />
        {done.message && <Notice>{done.fields.file ?? done.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button
            disabled={done.busy}
            onClick={() => {
              const ready = hasImage && draft.alt.trim() !== '';
              setMissing(!ready);
              if (ready) done.run();
            }}
          >
            {done.busy ? texts.uploading('') : editing ? texts.save : texts.insert}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Library({
  list,
  picked,
  onPick,
}: {
  list: NonNullable<React.ContextType<typeof TextToolsContext>['library']>;
  picked: LibraryImage | null;
  onPick: (image: LibraryImage) => void;
}) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [found, error] = useLoad(
    (signal) => list(q.trim(), page, signal),
    JSON.stringify([q.trim(), page]),
  );
  return (
    <div className="grid gap-4">
      <Field
        label={t.search}
        value={q}
        maxLength={100}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
      />
      {error ? (
        <Notice>{error}</Notice>
      ) : found === null ? (
        <p role="status">{questionTexts.loading}</p>
      ) : found.data.length === 0 ? (
        <p>{q.trim() === '' ? t.empty : t.none}</p>
      ) : (
        <ul className="grid max-h-80 grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-4">
          {found.data.map((image) => (
            <li key={image.id}>
              <button
                type="button"
                aria-label={image.alt}
                aria-pressed={picked?.id === image.id}
                title={image.alt}
                onClick={() => onPick(image)}
                className="border-line hover:border-brand-ink aria-pressed:border-brand-ink bg-soft h-28 w-full overflow-hidden rounded-xl border-4"
              >
                <img
                  src={image.url ?? ''}
                  alt=""
                  loading="lazy"
                  className="size-full object-contain"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      {found !== null && found.meta.pages > 1 && (
        <div className="flex gap-3">
          <Button look="plain" disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t.previous}
          </Button>
          <Button
            look="plain"
            disabled={page >= found.meta.pages}
            onClick={() => setPage(page + 1)}
          >
            {t.next}
          </Button>
        </div>
      )}
    </div>
  );
}

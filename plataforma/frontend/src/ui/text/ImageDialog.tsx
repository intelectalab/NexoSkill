import { useContext, useState } from 'react';

import { DrawingPicker } from '../../questions/board/DrawingPicker';
import { drawing } from '../../questions/board/catalog';
import { FreeBank } from '../../questions/FreeBank';
import { type FreeImage, images, type LibraryImage } from '../../questions/images';
import { texts as questionTexts } from '../../questions/texts';
import { Button } from '../Button';
import { Check } from '../Check';
import { Dialog } from '../Dialog';
import { DropImage } from '../DropImage';
import { Field } from '../Field';
import { LocalImage } from '../LocalImage';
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

/** De quién es, con la página de donde salió. */
const creditOf = (image: LibraryImage | FreeImage) =>
  image.author
    ? about.credit(image.author, about.licenses[image.license]) +
      (image.license !== 'OWN' && image.source.startsWith('https://') ? ` · ${image.source}` : '')
    : '';

/** El recordatorio de los derechos se muestra una vez. */
const SEEN = 'derechos-de-imagen';
const isWarned = () => {
  try {
    return localStorage.getItem(SEEN) !== null;
  } catch {
    return false;
  }
};
const remember = () => {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    // Sin memoria en el navegador se vuelve a mostrar
  }
};

/** Subir, elegir de la biblioteca o un dibujo; y siempre, qué se ve en ella. */
export function ImageDialog({
  plain = false,
  editing,
  dropped,
  onDone,
  onClose,
}: {
  /** Para un correo: sin dibujos, tamaño ni posición, que cada programa entiende a su manera. */
  plain?: boolean;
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
  const [free, setFree] = useState<FreeImage | null>(null);
  const isStaff = tools.library !== null;
  const [hasFree] = useLoad(
    (signal) => (isStaff ? images.freeOpen(signal) : Promise.resolve(false)),
    'banco-libre',
  );
  const [warned, setWarned] = useState(isWarned);
  const [draft, setDraft] = useState<ImageBlock>(
    editing ?? { type: 'image', ref: '', alt: '', size: 'mediana', place: 'centro', credit: '' },
  );
  const [missing, setMissing] = useState(false);
  /** Salió del campo sin escribir qué se ve: se le avisa ahí mismo, no al final. */
  const [passed, setPassed] = useState(false);
  const [decorative, setDecorative] = useState(editing !== null && editing.alt === '');
  const set = (change: Partial<ImageBlock>) => setDraft((now) => ({ ...now, ...change }));
  const alt = decorative ? '' : draft.alt.trim();
  const hasImage = file !== null || picked !== null || free !== null || draft.ref !== '';
  // A quién se debe una de un banco libre no se escribe ni se borra
  const owed =
    free !== null ||
    picked?.free === true ||
    (file === null && / · https:\/\/\S+$/.test(draft.credit));

  const done = useSubmit(async () => {
    let ref = draft.ref;
    if (file) ref = `imagen:${(await tools.upload(file, 'image')).id}`;
    else if (free) {
      const taken = await images.takeFree(free.key, alt || creditOf(free));
      ref = `imagen:${(await tools.copy(taken.id)).id}`;
    } else if (picked) ref = `imagen:${(await tools.copy(picked.id)).id}`;
    onDone({ ...draft, alt, ref });
  });
  const choose = (next: File) => {
    setFile(next);
    if (picked !== null || free !== null || owed) set({ credit: '' });
    setPicked(null);
    setFree(null);
  };
  const tabs = (Object.keys(t.tabs) as Tab[]).filter((k) =>
    k === 'library' ? isStaff : k === 'drawings' ? !plain : k !== 'free' || hasFree === true,
  );
  const drawn = draft.ref.startsWith('dibujo:') ? draft.ref.slice(7) : null;
  const shown = file
    ? null
    : (free?.url ??
      picked?.url ??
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
          <>
            {!warned && (
              <div className="bg-soft grid justify-items-start gap-2 rounded-xl px-4 py-3">
                <p>{t.rights}</p>
                <Button
                  look="plain"
                  onClick={() => {
                    remember();
                    setWarned(true);
                  }}
                >
                  {t.gotIt}
                </Button>
              </div>
            )}
            <DropImage onFile={choose} />
          </>
        )}
        {tab === 'library' && tools.library && (
          <Library
            list={tools.library}
            picked={picked}
            onPick={(image) => {
              setPicked(image);
              setFile(null);
              setFree(null);
              set({ alt: image.alt, credit: creditOf(image) });
            }}
          />
        )}
        {tab === 'free' && (
          <FreeBank
            picked={free}
            onPick={(image) => {
              setFree(image);
              setPicked(null);
              setFile(null);
              set({ credit: creditOf(image) });
            }}
          />
        )}
        {tab === 'drawings' && (
          <DrawingPicker
            value={drawn}
            onPick={(code) => {
              setFile(null);
              setPicked(null);
              setFree(null);
              set({ ref: `dibujo:${code}`, credit: '', alt: draft.alt || drawing(code).name });
            }}
          />
        )}
        {(file ?? shown) && (
          <p className="flex min-w-0 flex-wrap items-center gap-3">
            <span className="font-semibold">{t.chosen}</span>
            {file ? (
              <>
                <LocalImage file={file} />
                <span className="min-w-0 break-words">{file.name}</span>
              </>
            ) : (
              <img src={shown ?? ''} alt="" className="bg-soft h-20 rounded-lg object-contain" />
            )}
          </p>
        )}
        {missing && !hasImage && <Notice>{t.noImage}</Notice>}
        <Field
          label={t.alt}
          hint={t.altHint}
          value={decorative ? '' : draft.alt}
          maxLength={300}
          required
          disabled={decorative}
          onChange={(e) => set({ alt: e.target.value })}
          onBlur={() => setPassed(true)}
          error={!decorative && (missing || passed) && alt === '' ? t.noAlt : undefined}
        />
        <Check checked={decorative} onChange={(e) => setDecorative(e.target.checked)}>
          {t.decorative}
        </Check>
        {!plain && (
          <>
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
              readOnly={owed}
              hint={owed ? t.freeCredit : t.creditHint}
              value={draft.credit}
              {...(owed ? {} : { maxLength: 200 })}
              onChange={(e) => set({ credit: e.target.value })}
            />
          </>
        )}
        {done.message && <Notice>{done.fields.file ?? done.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button
            disabled={done.busy}
            onClick={() => {
              const ready = hasImage && (decorative || alt !== '');
              setMissing(!ready);
              if (ready) done.run();
            }}
          >
            {done.busy
              ? file
                ? texts.uploading(file.name || t.unnamed)
                : questionTexts.images.saving
              : editing
                ? texts.save
                : texts.insert}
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

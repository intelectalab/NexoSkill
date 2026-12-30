import { Ban, ImagePlus, Pencil, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { createPortal } from 'react-dom';

import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { DropImage } from '../ui/DropImage';
import { Field } from '../ui/Field';
import { LocalImage } from '../ui/LocalImage';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { tabLook, tabRow } from '../ui/tab';
import { useSubmit } from '../ui/useSubmit';
import { drawing } from './board/catalog';
import { DrawingPicker } from './board/DrawingPicker';
import { fitsWide } from './crop';
import { Cropper } from './Cropper';
import { FreeBank } from './FreeBank';
import {
  addDrawing,
  type FreeImage,
  type Image,
  type ImageData,
  images,
  type LibraryImage,
} from './images';
import { Credit, Picture } from './Picture';
import { texts } from './texts';

const t = texts.images;

/** Elige una imagen de la biblioteca, o sube una nueva sin salir de la pregunta. */
export function ImageField({
  label = t.label,
  value,
  onChange,
  error,
  optional = false,
  show = true,
}: {
  label?: string;
  value: Image | null;
  onChange: (next: Image | null) => void;
  error?: string | undefined;
  optional?: boolean;
  /** Si no, la dibuja quien lo usa. */
  show?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="grid justify-items-start gap-2">
      <p id={id} className="font-semibold">
        {label}
        {optional && <span className="text-muted font-normal"> {t.optional}</span>}
      </p>
      {value && show && (
        <div className="w-full max-w-72">
          <Picture image={value} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button look="plain" onClick={() => setOpen(true)}>
          <ImagePlus aria-hidden="true" className="-ml-1 mr-1 inline size-5" />
          {value ? t.change : t.choose}
        </Button>
        {value && optional && (
          <Button look="plain" onClick={() => onChange(null)}>
            {t.takeOut}
          </Button>
        )}
      </div>
      {error && (
        <p className="text-bad font-semibold" aria-invalid="true">
          {error}
        </p>
      )}
      {open &&
        // Fuera del formulario de la pregunta: buscar o subir no la envía
        createPortal(
          <Library
            onPick={(image) => {
              onChange(image);
              setOpen(false);
            }}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </div>
  );
}

type Tab = keyof typeof t.tabs;
type View = Tab | LibraryImage;

export function Library({
  crop = false,
  file = null,
  onPick,
  onClose,
}: {
  /** Va a lo ancho, como la imagen de un curso: antes se elige qué parte se ve. */
  crop?: boolean;
  /** Ya soltó una: empieza por ella. */
  file?: File | null;
  onPick: (image: LibraryImage) => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>('upload');
  const [cutting, setCutting] = useState<{ image: LibraryImage; photo: Blob } | null>(null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [removing, setRemoving] = useState<LibraryImage | null>(null);
  // Sin un banco donde buscar, no se ofrece
  const [hasFree] = useLoad(images.freeOpen, 'banco-libre');
  const [withdrawing, setWithdrawing] = useState<LibraryImage | null>(null);
  const [found, error] = useLoad(
    (signal) => images.list(q.trim(), page, signal),
    JSON.stringify([q.trim(), page, version]),
  );

  /** Una que ya está en la biblioteca: si no es tan ancha, se recorta y queda como otra, con los mismos datos. */
  const [opening, setOpening] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const choose = (image: LibraryImage) => {
    if (!crop || image.url === null || fitsWide(image.ratio)) return onPick(image);
    setOpening(image.id);
    setClosed(null);
    fetch(image.url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then(
        (photo) => setCutting({ image, photo }),
        () => setClosed(t.crop.failed),
      )
      .finally(() => setOpening(null));
  };
  const [saving, setSaving] = useState(false);

  if (cutting !== null) {
    const { alt, author, license, source } = cutting.image;
    return (
      <Dialog title={t.crop.label} onClose={onClose} wide>
        <div className="grid gap-4">
          {closed && <Notice>{closed}</Notice>}
          <Cropper
            photo={cutting.photo}
            busy={saving}
            onDone={(file) => {
              setSaving(true);
              setClosed(null);
              images
                .add(file, { alt, author, license, source })
                .then(onPick, (e: unknown) => setClosed(asApiError(e).message))
                .finally(() => setSaving(false));
            }}
            onBack={() => {
              setCutting(null);
              setClosed(null);
            }}
          />
        </div>
      </Dialog>
    );
  }

  if (typeof view !== 'string')
    return (
      <Dialog title={t.edit} onClose={onClose} wide>
        <AboutForm
          editing={view}
          crop={false}
          first={null}
          onSaved={() => {
            setVersion(version + 1);
            setView('library');
          }}
          onBack={() => setView('library')}
        />
      </Dialog>
    );

  const icon = 'hover:bg-soft grid size-11 place-items-center rounded-full';
  const list = (
    <>
      <p className="text-muted">{t.shared}</p>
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
        <p role="status">{texts.loading}</p>
      ) : found.data.length === 0 ? (
        <p>{q.trim() === '' ? t.empty : t.noResults}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {found.data.map((image) => (
            <li key={image.id} className="grid content-between gap-1">
              <button
                type="button"
                aria-label={t.pick(image.alt)}
                disabled={opening !== null}
                onClick={() => choose(image)}
                className="border-line hover:border-brand-ink bg-soft h-32 overflow-hidden rounded-xl border-2"
              >
                <img
                  src={image.url ?? ''}
                  alt=""
                  loading="lazy"
                  className="size-full object-contain"
                />
              </button>
              <span className="leading-snug font-semibold break-words">{image.alt}</span>
              <Credit image={image} />
              <span className="flex empty:hidden">
                {image.can_change && (
                  <>
                    <button
                      type="button"
                      className={icon}
                      aria-label={t.editOne(image.alt)}
                      onClick={() => setView(image)}
                    >
                      <Pencil aria-hidden="true" className="size-5" />
                    </button>
                    <button
                      type="button"
                      className={icon}
                      aria-label={t.removeOne(image.alt)}
                      onClick={() => setRemoving(image)}
                    >
                      <Trash2 aria-hidden="true" className="size-5" />
                    </button>
                  </>
                )}
                {image.can_withdraw && image.license !== 'OWN' && (
                  <button
                    type="button"
                    className={icon}
                    aria-label={t.withdrawOne(image.alt)}
                    onClick={() => setWithdrawing(image)}
                  >
                    <Ban aria-hidden="true" className="size-5" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {found !== null && found.meta.pages > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button look="plain" disabled={page === 1} onClick={() => setPage(page - 1)}>
            {texts.bank.previous}
          </Button>
          <span>{texts.bank.page(found.meta.page, found.meta.pages)}</span>
          <Button
            look="plain"
            disabled={page >= found.meta.pages}
            onClick={() => setPage(page + 1)}
          >
            {texts.bank.next}
          </Button>
        </div>
      )}
    </>
  );
  return (
    <Dialog title={t.title} onClose={onClose} wide>
      <div className="grid gap-5">
        <div role="tablist" aria-label={t.title} className={tabRow}>
          {(Object.keys(t.tabs) as Tab[])
            // Un dibujo no llena una portada a lo ancho: ahí se elige aparte
            .filter((k) => (k !== 'drawings' || !crop) && (k !== 'free' || hasFree === true))
            .map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={view === k}
                onClick={() => {
                  setClosed(null);
                  setView(k);
                }}
                className={tabLook(view === k)}
              >
                {t.tabs[k]}
              </button>
            ))}
        </div>
        {closed && <Notice>{closed}</Notice>}
        {view === 'upload' && (
          <AboutForm editing={null} crop={crop} first={file} onSaved={onPick} onBack={onClose} />
        )}
        {view === 'free' && <FreeForm onTaken={choose} />}
        {view === 'drawings' && (
          <>
            <p className="text-muted">{t.drawingsHint}</p>
            <DrawingPicker
              value={opening}
              onPick={(code) => {
                const { name, url } = drawing(code);
                if (opening !== null || url === undefined) return;
                setOpening(code);
                setClosed(null);
                addDrawing(code, name, url)
                  .then(onPick, (e: unknown) => setClosed(asApiError(e).message))
                  .finally(() => setOpening(null));
              }}
            />
          </>
        )}
        {view === 'library' && list}
      </div>
      {removing && (
        <Confirm
          title={t.removeTitle}
          detail={t.removeDetail}
          action={t.removeAction}
          onConfirm={async () => {
            await images.remove(removing.id);
            setVersion(version + 1);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
      {withdrawing && (
        <Confirm
          title={t.withdrawTitle}
          detail={t.withdrawDetail}
          action={t.withdrawAction}
          onConfirm={async () => {
            await images.withdraw(withdrawing.id);
            setVersion(version + 1);
          }}
          onClose={() => setWithdrawing(null)}
        />
      )}
    </Dialog>
  );
}

/** La elegida se copia a la biblioteca al decir qué se ve en ella. */
function FreeForm({ onTaken }: { onTaken: (image: LibraryImage) => void }) {
  const [picked, setPicked] = useState<FreeImage | null>(null);
  const [alt, setAlt] = useState('');
  /** Salió del campo sin escribir qué se ve: se le avisa ahí mismo. */
  const [passed, setPassed] = useState(false);
  const form = useSubmit(async () => {
    if (picked) onTaken(await images.takeFree(picked.key, alt));
  });
  return (
    <div className="grid gap-5">
      <FreeBank picked={picked} onPick={setPicked} />
      {picked && (
        <>
          <Field
            label={t.alt}
            hint={t.altHint}
            value={alt}
            maxLength={300}
            required
            onChange={(e) => setAlt(e.target.value)}
            onBlur={() => setPassed(true)}
            error={passed && alt.trim() === '' ? t.noAlt : form.fields.alt}
          />
          {form.message && <Notice>{form.fields.image ?? form.message}</Notice>}
          <Button
            className="justify-self-start"
            disabled={form.busy || alt.trim() === ''}
            onClick={form.run}
          >
            {form.busy ? t.free.taking : t.free.use}
          </Button>
        </>
      )}
    </div>
  );
}

/** Sin estos datos no entra a la biblioteca. */
function AboutForm({
  editing,
  crop,
  first,
  onSaved,
  onBack,
}: {
  editing: LibraryImage | null;
  crop: boolean;
  first: File | null;
  onSaved: (image: LibraryImage) => void;
  onBack: () => void;
}) {
  const [file, setFile] = useState<File | null>(first);
  const [cut, setCut] = useState(false);
  const [passed, setPassed] = useState(false);
  const [about, setAbout] = useState<ImageData>({
    alt: editing?.alt ?? '',
    author: editing?.author ?? '',
    license: editing?.license ?? '',
    source: editing && editing.license !== 'OWN' ? editing.source : '',
  });
  const set = (change: Partial<ImageData>) => setAbout({ ...about, ...change });
  const form = useSubmit(async () => {
    if (editing) onSaved(await images.change(editing.id, about));
    else if (file) onSaved(await images.add(file, about));
  });
  const e = form.fields;
  if (crop && file && !cut)
    return (
      <Cropper
        photo={file}
        onDone={(part) => {
          setFile(part);
          setCut(true);
        }}
        onBack={first ? onBack : () => setFile(null)}
      />
    );
  return (
    <div className="grid gap-5">
      {editing ? (
        <div className="max-w-72">
          <Picture image={editing} credit={false} />
        </div>
      ) : (
        <>
          <DropImage
            onFile={(next) => {
              setFile(next);
              setCut(false);
            }}
          />
          {file && !cut && (
            <p className="flex min-w-0 flex-wrap items-center gap-3">
              <strong>{t.chosenFile}</strong>
              <LocalImage file={file} />
              <span className="min-w-0 break-words">{file.name}</span>
            </p>
          )}
          {e.file && <Notice>{e.file}</Notice>}
        </>
      )}
      {cut && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-ok font-semibold">{t.crop.ready}</p>
          <Button
            look="plain"
            onClick={() => {
              setFile(null);
              setCut(false);
            }}
          >
            {t.crop.other}
          </Button>
        </div>
      )}
      <Field
        label={t.alt}
        hint={t.altHint}
        value={about.alt}
        maxLength={300}
        required
        onChange={(event) => set({ alt: event.target.value })}
        onBlur={() => setPassed(true)}
        error={passed && about.alt.trim() === '' ? t.noAlt : e.alt}
      />
      {editing?.free ? (
        <p className="text-muted">{t.freeOwner}</p>
      ) : (
        <>
          <Select
            label={t.license}
            options={{ '': t.chooseLicense, ...t.licenseNames }}
            value={about.license}
            onChange={(event) => set({ license: event.target.value as ImageData['license'] })}
            error={e.license}
          />
          <p className="text-muted -mt-3">{t.licenseHint}</p>
          <Field
            label={t.author}
            value={about.author}
            maxLength={200}
            onChange={(event) => set({ author: event.target.value })}
            error={e.author}
          />
          {about.license !== 'OWN' && (
            <Field
              label={t.from}
              hint={t.fromHint}
              value={about.source}
              maxLength={500}
              onChange={(event) => set({ source: event.target.value })}
              error={e.source}
            />
          )}
        </>
      )}
      {form.message && <Notice>{form.message}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={form.busy || (editing === null && file === null)} onClick={form.run}>
          {form.busy ? t.saving : editing ? texts.save : t.add}
        </Button>
        <Button look="plain" onClick={onBack}>
          {editing ? t.back : texts.close}
        </Button>
      </div>
    </div>
  );
}

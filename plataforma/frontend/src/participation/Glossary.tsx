import { buttonTexts } from '../ui/dialogTexts';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import type { FileInfo } from '../files';
import { asApiError } from '../http';
import { readOnly, useGuest } from '../teachers/guest';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { act, type GlossaryState, read, type Room, roomOf } from './api';
import { Attach, card, PlainText, PostFiles, Quiet, Tag } from './common';
import { texts } from './texts';
import { Cut } from '../ui/Cut';
import { useSay } from '../template';

const t = texts.glossary;

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Con `sample` no pide nada: es la vista previa de un formulario. */
export function Glossary({
  courseId,
  itemId,
  sample,
}: {
  courseId: string;
  itemId: string;
  sample?: GlossaryState;
}) {
  const say = useSay();
  const room = roomOf('glossary', courseId, itemId);
  const guest = useGuest();
  const [loaded, error, setShown] = useLoad(
    (signal) => (sample ? Promise.resolve(sample) : read<GlossaryState>(room, signal)),
    room,
  );
  const shown = readOnly(loaded, guest);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<GlossaryState['entries'][number] | null>(null);
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const reload = async () => setShown(await read<GlossaryState>(room));
  // También las que quedaron de una categoría que el docente ya quitó
  const categories = [
    ...new Set([...(shown.categories ?? []), ...shown.entries.map((e) => e.category ?? '')]),
  ].filter(Boolean);
  const found = shown.entries.filter(
    (e) =>
      plain(e.term).includes(plain(query.trim())) && (category === '' || e.category === category),
  );

  return (
    <div className="grid gap-5">
      {shown.text && <RichText text={shown.text} />}
      {shown.can_add &&
        (adding ? (
          <NewEntry
            room={room}
            categories={shown.categories ?? []}
            review={shown.review && !shown.staff}
            onDone={reload}
            onClose={() => setAdding(false)}
          />
        ) : (
          <Button className="justify-self-start" onClick={() => setAdding(true)}>
            {t.add}
          </Button>
        ))}
      {problem && <Notice>{problem}</Notice>}
      {shown.entries.length === 0 ? (
        <Empty>{t.empty}</Empty>
      ) : (
        <>
          <Field
            label={t.search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Cut shown={shown.entries.length} total={shown.total} />
          {categories.length > 0 && (
            <div role="group" aria-label={t.category} className="flex flex-wrap gap-2">
              {['', ...categories].map((c) => (
                <Button
                  key={c}
                  look={category === c ? 'main' : 'plain'}
                  className="px-4"
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                >
                  {c || t.all}
                </Button>
              ))}
            </div>
          )}
          {found.length === 0 && <p className="text-muted">{t.noResults}</p>}
          <dl className="sheet divide-line divide-y empty:hidden">
            {found.map((e) => (
              <div key={e.id} className="grid gap-1 px-2 py-4">
                <dt className="flex flex-wrap items-center gap-2 text-xl font-bold break-words">
                  {e.term}
                  {e.category && <Tag>{e.category}</Tag>}
                  {e.pending && <Tag warn>{say(texts.pending)}</Tag>}
                </dt>
                <dd className="grid gap-2">
                  <PlainText text={e.meaning} />
                  {e.image && <PostFiles files={[{ ...e.image, name: e.term }]} />}
                  {e.author && !e.author.staff && (
                    <p className="text-muted text-[0.9375rem]">
                      {t.by(e.author.me ? 'ti' : e.author.name)}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1 empty:hidden">
                    {e.pending && shown.staff && (
                      <Button
                        onClick={() => {
                          setProblem(null);
                          act('POST', `${room}/${e.id}/approve`)
                            .then(reload)
                            .catch((x: unknown) => setProblem(asApiError(x).message));
                        }}
                      >
                        {texts.approve}
                      </Button>
                    )}
                    {e.can_delete && (
                      <Quiet
                        aria-label={`${texts.delete}: ${e.term}`}
                        onClick={() => setRemoving(e)}
                      >
                        {texts.delete}
                      </Quiet>
                    )}
                  </div>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {removing && (
        <Confirm
          title={t.deleteTitle(removing.term)}
          detail={t.deleteDetail}
          action={texts.delete}
          onConfirm={async () => {
            await act('DELETE', `${room}/${removing.id}`);
            await reload();
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

function NewEntry({
  room,
  categories,
  review,
  onDone,
  onClose,
}: {
  room: Room;
  categories: string[];
  review: boolean;
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const say = useSay();
  const [key] = useState(() => crypto.randomUUID());
  const [term, setTerm] = useState('');
  const [meaning, setMeaning] = useState('');
  const [category, setCategory] = useState('');
  const [image, setImage] = useState<FileInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const form = useSubmit(async () => {
    await act('POST', room, {
      key,
      term,
      meaning,
      category: category || null,
      image_id: image[0]?.id ?? null,
    });
    await onDone();
    onClose();
  });
  return (
    <form
      className={card}
      noValidate
      onSubmit={(e) => (uploading ? e.preventDefault() : form.onSubmit(e))}
    >
      {form.message && <Notice>{form.message}</Notice>}
      <Field
        label={t.term}
        value={term}
        maxLength={120}
        autoFocus
        onChange={(e) => setTerm(e.target.value)}
        error={form.fields.term}
      />
      <TextArea
        label={t.meaning}
        rows={3}
        maxLength={2000}
        value={meaning}
        onChange={(e) => setMeaning(e.target.value)}
        error={form.fields.meaning}
      />
      {categories.length > 0 && (
        <Select
          label={t.category}
          options={{ '': t.noCategory, ...Object.fromEntries(categories.map((c) => [c, c])) }}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          error={form.fields.category}
        />
      )}
      <Attach
        room={room}
        files={image}
        onChange={setImage}
        onBusy={setUploading}
        error={form.fields.file_ids}
        max={1}
        onlyPhotos
        label={t.image}
      />
      {review && <p className="text-muted">{say(texts.reviewNote)}</p>}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          disabled={form.busy || uploading}
          reason={uploading && buttonTexts.uploading}
        >
          {texts.save}
        </Button>
        <Button look="plain" onClick={onClose}>
          {texts.cancel}
        </Button>
      </div>
    </form>
  );
}

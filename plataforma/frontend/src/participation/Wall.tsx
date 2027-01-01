import { buttonTexts } from '../ui/dialogTexts';
import { Empty } from '../ui/Empty';
import { ArrowRightLeft, MessageCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { FileInfo } from '../files';
import { asApiError } from '../http';
import { readOnly, useGuest } from '../teachers/guest';
import { texts as teacherTexts } from '../teachers/texts';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Menu } from '../ui/Menu';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  act,
  read,
  type Room,
  roomOf,
  type WallAccepts,
  type WallPost,
  type WallState,
} from './api';
import { Comments } from './Comments';
import {
  Attach,
  By,
  card,
  joined,
  Like,
  More,
  PlainText,
  PostFiles,
  Quiet,
  quiet,
  Tag,
} from './common';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.wall;
const MOVING = 'application/x-muro';
/** En una pantalla ancha, las columnas una al lado de otra. */
const wide = 'grid items-start gap-5 md:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]';

/** Con `sample` no pide nada: es la vista previa de un formulario. */
export function Wall({
  courseId,
  itemId,
  sample,
}: {
  courseId: string;
  itemId: string;
  sample?: WallState;
}) {
  const say = useSay();
  const room = roomOf('wall', courseId, itemId);
  const guest = useGuest();
  const [loaded, error, setShown] = useLoad(
    (signal) => (sample ? Promise.resolve(sample) : read<WallState>(room, signal)),
    room,
  );
  const shown = readOnly(loaded, guest);
  const [page, setPage] = useState(1);
  const [problem, setProblem] = useState<string | null>(null);
  const [talking, setTalking] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  /** Lo último que se pasó de columna. */
  const [moved, setMoved] = useState<{ id: string; column: string } | null>(null);
  useEffect(() => {
    // La tarjeta se dibuja en otra columna: quien usa el teclado sigue en ella
    if (moved)
      document
        .getElementById(`muro-${moved.id}`)
        ?.querySelector<HTMLElement>('button[aria-haspopup]')
        ?.focus();
  }, [moved]);
  const more = useSubmit(async () => {
    const next = await read<WallState>(`${room}?page=${String(page + 1)}`);
    setPage(page + 1);
    if (shown) setShown({ ...next, posts: joined(shown.posts, next.posts) });
  });
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const columns = shown.columns ?? [];
  const change = (id: string, next: (post: WallPost) => WallPost) =>
    setShown({ ...shown, posts: shown.posts.map((p) => (p.id === id ? next(p) : p)) });
  const attempt = (sent: Promise<unknown>, id: string, next: (post: WallPost) => WallPost) => {
    setProblem(null);
    sent.then(
      () => change(id, next),
      (e: unknown) => setProblem(asApiError(e).message),
    );
  };

  /** En qué columna se ve: sin una que siga existiendo, en la primera. */
  const placeOf = (p: WallPost) => columns.find((c) => c.id === p.column) ?? columns[0];
  const moves = (p: WallPost) =>
    shown.open &&
    columns.length > 1 &&
    (shown.can_move === 'ALL' || (shown.can_move === 'OWN' && p.author?.me === true));
  const move = (id: string, column: { id: string; label: string }) => {
    const post = shown.posts.find((p) => p.id === id);
    if (!post || !moves(post) || placeOf(post)?.id === column.id) return;
    setProblem(null);
    act('PUT', `${room}/${id}/column`, { column_id: column.id }).then(
      () => {
        change(id, (x) => ({ ...x, column: column.id }));
        setMoved({ id, column: column.label });
      },
      (e: unknown) => setProblem(asApiError(e).message),
    );
  };

  return (
    <div className="grid gap-5">
      {shown.text && <RichText text={shown.text} />}
      {shown.open ? (
        <NewPost
          room={room}
          columns={columns}
          accepts={shown.accepts ?? 'ALL'}
          review={shown.review && !shown.staff}
          onDone={async () => {
            setShown(await read<WallState>(room));
            setPage(1);
          }}
        />
      ) : (
        <p className="font-semibold">{guest ? teacherTexts.guestNote : texts.closed}</p>
      )}
      {problem && <Notice>{problem}</Notice>}
      <p role="status" className="sr-only">
        {moved && t.moved(moved.column)}
      </p>
      {shown.posts.length === 0 && <Empty>{shown.open ? t.empty : t.emptyClosed}</Empty>}
      <div className={columns.length > 0 ? wide : 'grid gap-5'}>
        {(columns.length > 0 ? columns : [null]).map((column) => {
          const posts = shown.posts.filter((p) => column === null || placeOf(p) === column);
          return (
            <section
              key={column?.id ?? 'todas'}
              aria-label={column?.label}
              className="grid content-start gap-3 self-stretch"
              {...(column && {
                onDragOver: (e) => {
                  if (e.dataTransfer.types.includes(MOVING)) e.preventDefault();
                },
                onDrop: (e) => {
                  e.preventDefault();
                  move(e.dataTransfer.getData(MOVING), column);
                },
              })}
            >
              {column && <h2 className="text-xl font-bold break-words">{column.label}</h2>}
              <ul className={`grid items-start gap-4 ${column ? '' : 'sm:grid-cols-2'}`}>
                {posts.map((p) => (
                  <li
                    key={p.id}
                    id={`muro-${p.id}`}
                    draggable={moves(p)}
                    onDragStart={(e) => {
                      if (!moves(p)) return;
                      e.dataTransfer.setData(MOVING, p.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    className={`${card} ${moves(p) ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  >
                    <By author={p.author} at={p.at} />
                    {p.pending && (
                      <p>
                        <Tag warn>{say(texts.pending)}</Tag>
                      </p>
                    )}
                    {p.body && <PlainText text={p.body} />}
                    <PostFiles files={p.files} />
                    <div className="flex flex-wrap items-center gap-1">
                      {!p.pending && shown.likes !== false && (
                        <Like
                          count={p.likes}
                          on={p.liked}
                          disabled={!shown.open}
                          onToggle={() =>
                            attempt(
                              act('PUT', `${room}/${p.id}/like`, { on: !p.liked }),
                              p.id,
                              (x) => ({
                                ...x,
                                liked: !p.liked,
                                likes: p.likes + (p.liked ? -1 : 1),
                              }),
                            )
                          }
                        />
                      )}
                      {p.pending && shown.staff && (
                        <Button
                          onClick={() =>
                            attempt(act('POST', `${room}/${p.id}/approve`), p.id, (x) => ({
                              ...x,
                              pending: false,
                            }))
                          }
                        >
                          {texts.approve}
                        </Button>
                      )}
                      {shown.comments && !p.pending && (
                        <Quiet
                          aria-expanded={talking === p.id}
                          onClick={() => setTalking(talking === p.id ? null : p.id)}
                        >
                          <MessageCircle aria-hidden="true" className="size-5" />
                          {texts.comments.count(p.comments ?? 0)}
                        </Quiet>
                      )}
                      {moves(p) && (
                        <Menu
                          label={t.moveOne(p.body.slice(0, 60) || t.file)}
                          triggerClass={quiet}
                          trigger={
                            <>
                              <ArrowRightLeft aria-hidden="true" className="size-5" />
                              {t.move}
                            </>
                          }
                          actions={columns
                            .filter((c) => c !== placeOf(p))
                            .map((c) => ({ label: c.label, run: () => move(p.id, c) }))}
                        />
                      )}
                      {p.can_delete && (
                        <Quiet onClick={() => setRemoving(p.id)}>{texts.delete}</Quiet>
                      )}
                    </div>
                    {talking === p.id && (
                      <Comments
                        path={`${room}/${p.id}/comments`}
                        onCount={(comments) => change(p.id, (x) => ({ ...x, comments }))}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {more.message && <Notice>{more.message}</Notice>}
      {shown.more && <More onClick={more.run} />}
      {removing && (
        <Confirm
          title={t.deleteTitle}
          detail={t.deleteDetail}
          action={texts.delete}
          onConfirm={async () => {
            await act('DELETE', `${room}/${removing}`);
            setShown({ ...shown, posts: shown.posts.filter((p) => p.id !== removing) });
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

function NewPost({
  room,
  columns,
  accepts,
  review,
  onDone,
}: {
  room: Room;
  accepts: WallAccepts;
  columns: { id: string; label: string }[];
  review: boolean;
  onDone: () => Promise<void>;
}) {
  const say = useSay();
  // La misma en cada reintento: si la red falla, no se publica dos veces
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState('');
  const [column, setColumn] = useState(columns[0]?.id);
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const form = useSubmit(async () => {
    await act('POST', room, {
      key,
      body,
      ...(column && { column_id: column }),
      file_ids: files.map((f) => f.id),
    });
    setKey(crypto.randomUUID());
    setBody('');
    setFiles([]);
    await onDone();
  });
  return (
    <form
      className={card}
      noValidate
      onSubmit={(e) => (uploading ? e.preventDefault() : form.onSubmit(e))}
    >
      {form.message && <Notice>{form.message}</Notice>}
      <TextArea
        label={accepts === 'TEXT' ? t.labelText : t.label}
        rows={3}
        maxLength={5000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        error={form.fields.body}
      />
      {columns.length > 0 && (
        <Select
          label={t.column}
          options={Object.fromEntries(columns.map((c) => [c.id, c.label]))}
          value={column}
          onChange={(e) => setColumn(e.target.value)}
          error={form.fields.column_id}
        />
      )}
      {accepts !== 'TEXT' && (
        <Attach
          room={room}
          files={files}
          onChange={setFiles}
          onBusy={setUploading}
          error={form.fields.file_ids}
          onlyPhotos={accepts === 'PHOTOS'}
        />
      )}
      {review && <p className="text-muted">{say(texts.reviewNote)}</p>}
      <Button
        type="submit"
        className="justify-self-start"
        disabled={form.busy || uploading}
        reason={uploading && buttonTexts.uploading}
      >
        {t.post}
      </Button>
    </form>
  );
}

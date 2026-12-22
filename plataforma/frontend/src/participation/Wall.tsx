import { useState } from 'react';

import type { FileInfo } from '../files';
import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { act, read, type Room, roomOf, type WallPost, type WallState } from './api';
import { Attach, By, card, joined, Like, More, PlainText, PostFiles, Quiet, Tag } from './common';
import { texts } from './texts';

const t = texts.wall;

export function Wall({ courseId, itemId }: { courseId: string; itemId: string }) {
  const room = roomOf('wall', courseId, itemId);
  const [shown, error, setShown] = useLoad((signal) => read<WallState>(room, signal), room);
  const [page, setPage] = useState(1);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const more = useSubmit(async () => {
    const next = await read<WallState>(`${room}?page=${String(page + 1)}`);
    setPage(page + 1);
    if (shown) setShown({ ...next, posts: joined(shown.posts, next.posts) });
  });
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const change = (id: string, next: (post: WallPost) => WallPost) =>
    setShown({ ...shown, posts: shown.posts.map((p) => (p.id === id ? next(p) : p)) });
  const attempt = (sent: Promise<unknown>, id: string, next: (post: WallPost) => WallPost) => {
    setProblem(null);
    sent.then(
      () => change(id, next),
      (e: unknown) => setProblem(asApiError(e).message),
    );
  };

  return (
    <div className="grid gap-5">
      {shown.text && <RichText text={shown.text} />}
      {shown.open ? (
        <NewPost
          room={room}
          review={shown.review && !shown.staff}
          onDone={async () => {
            setShown(await read<WallState>(room));
            setPage(1);
          }}
        />
      ) : (
        <p className="font-semibold">{texts.closed}</p>
      )}
      {problem && <Notice>{problem}</Notice>}
      {shown.posts.length === 0 && (
        <p className="text-muted text-lg">{shown.open ? t.empty : t.emptyClosed}</p>
      )}
      <ul className="grid items-start gap-4 sm:grid-cols-2">
        {shown.posts.map((p) => (
          <li key={p.id} className={card}>
            <By author={p.author} at={p.at} />
            {p.pending && (
              <p>
                <Tag warn>{texts.pending}</Tag>
              </p>
            )}
            {p.body && <PlainText text={p.body} />}
            <PostFiles files={p.files} />
            <div className="flex flex-wrap items-center gap-1">
              {!p.pending && (
                <Like
                  count={p.likes}
                  on={p.liked}
                  disabled={!shown.open}
                  onToggle={() =>
                    attempt(act('PUT', `${room}/${p.id}/like`, { on: !p.liked }), p.id, (x) => ({
                      ...x,
                      liked: !p.liked,
                      likes: p.likes + (p.liked ? -1 : 1),
                    }))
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
              {p.can_delete && <Quiet onClick={() => setRemoving(p.id)}>{texts.delete}</Quiet>}
            </div>
          </li>
        ))}
      </ul>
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
  review,
  onDone,
}: {
  room: Room;
  review: boolean;
  onDone: () => Promise<void>;
}) {
  // La misma en cada reintento: si la red falla, no se publica dos veces
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const form = useSubmit(async () => {
    await act('POST', room, { key, body, file_ids: files.map((f) => f.id) });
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
        label={t.label}
        rows={3}
        maxLength={5000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        error={form.fields.body}
      />
      <Attach
        room={room}
        files={files}
        onChange={setFiles}
        onBusy={setUploading}
        error={form.fields.file_ids}
      />
      {review && <p className="text-muted">{texts.reviewNote}</p>}
      <Button type="submit" className="justify-self-start" disabled={form.busy || uploading}>
        {t.post}
      </Button>
    </form>
  );
}

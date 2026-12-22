import { ArrowLeft, Lock, MessageCircle, Pin } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { when } from '../dates';
import type { FileInfo } from '../files';
import { asApiError } from '../http';
import { navigate, usePath } from '../router';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type ForumState, type Post, read, type Room, roomOf, send, type TopicState } from './api';
import { Attach, By, card, joined, Like, More, PlainText, PostFiles, Quiet, Tag } from './common';
import { texts } from './texts';

const t = texts.forum;

/** La lista de temas, o uno abierto: cada tema tiene su dirección. */
export function Forum({ courseId, itemId }: { courseId: string; itemId: string }) {
  const topic = usePath().split('/')[4];
  const room = roomOf('forum', courseId, itemId);
  const base = `/cursos/${courseId}/${itemId}`;
  return topic ? (
    <Topic key={topic} room={room} base={base} id={topic} />
  ) : (
    <Topics room={room} base={base} />
  );
}

function Topics({ room, base }: { room: Room; base: string }) {
  const [shown, error, setShown] = useLoad((signal) => read<ForumState>(room, signal), room);
  const [writing, setWriting] = useState(false);
  const [page, setPage] = useState(1);
  const more = useSubmit(async () => {
    const next = await read<ForumState>(`${room}?page=${String(page + 1)}`);
    setPage(page + 1);
    if (shown) setShown({ ...next, topics: joined(shown.topics, next.topics) });
  });
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  return (
    <div className="grid gap-5">
      {shown.text && <RichText text={shown.text} />}
      {!shown.open && <p className="font-semibold">{texts.closed}</p>}
      {shown.open &&
        (writing ? (
          <NewTopic
            room={room}
            attach={shown.attach}
            onDone={(id) => navigate(`${base}/${id}`)}
            onClose={() => setWriting(false)}
          />
        ) : (
          <Button className="justify-self-start" onClick={() => setWriting(true)}>
            {t.new}
          </Button>
        ))}
      {shown.topics.length === 0 ? (
        <p className="text-muted text-lg">{shown.open ? t.empty : t.emptyClosed}</p>
      ) : (
        <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
          {shown.topics.map((x) => (
            <li key={x.id}>
              <Link
                to={`${base}/${x.id}`}
                className="hover:bg-soft grid min-h-16 gap-1 px-5 py-4 no-underline"
              >
                <span className="flex flex-wrap items-center gap-2">
                  {x.pinned && <Pin aria-label={t.pinned} className="text-brand-ink size-5" />}
                  {x.locked && <Lock aria-label={t.locked} className="text-lock size-5" />}
                  <span className="min-w-0 text-lg font-semibold break-words">{x.title}</span>
                  {x.hidden && <Tag warn>{texts.hidden}</Tag>}
                </span>
                <By author={x.author}>
                  <span className="inline-flex items-center gap-1">
                    <MessageCircle aria-hidden="true" className="size-4" /> {t.replies(x.replies)}
                  </span>
                  <span>{when(x.last_at ?? x.at)}</span>
                </By>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {more.message && <Notice>{more.message}</Notice>}
      {shown.more && <More onClick={more.run} />}
    </div>
  );
}

function NewTopic({
  room,
  attach,
  onDone,
  onClose,
}: {
  room: Room;
  attach: boolean;
  onDone: (id: string) => void;
  onClose: () => void;
}) {
  // La misma en cada reintento: si la red falla, no se publica dos veces
  const [key] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const form = useSubmit(async () => {
    await send('POST', room, { key, title, body, file_ids: files.map((f) => f.id) });
    onDone(key);
  });
  return (
    <form
      className={card}
      noValidate
      onSubmit={(e) => (uploading ? e.preventDefault() : form.onSubmit(e))}
    >
      <h2 className="text-2xl font-bold">{t.new}</h2>
      {form.message && <Notice>{form.message}</Notice>}
      <Field
        label={t.title}
        value={title}
        maxLength={160}
        autoFocus
        onChange={(e) => setTitle(e.target.value)}
        error={form.fields.title}
      />
      <TextArea
        label={t.body}
        rows={6}
        maxLength={10000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        error={form.fields.body}
      />
      {attach && (
        <Attach
          room={room}
          files={files}
          onChange={setFiles}
          onBusy={setUploading}
          error={form.fields.file_ids}
        />
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.busy || uploading}>
          {t.post}
        </Button>
        <Button look="plain" onClick={onClose}>
          {texts.cancel}
        </Button>
      </div>
    </form>
  );
}

function Topic({ room, base, id }: { room: Room; base: string; id: string }) {
  const at = `${room}/${id}`;
  const [shown, error, setShown] = useLoad((signal) => read<TopicState>(at, signal), at);
  const [problem, setProblem] = useState<string | null>(null);
  const put = (path: string, body: object) => {
    setProblem(null);
    send<TopicState>('PUT', at + path, body).then(setShown, (e: unknown) =>
      setProblem(asApiError(e).message),
    );
  };

  const back = (
    <Link
      to={base}
      className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
    >
      <ArrowLeft aria-hidden="true" className="size-5" /> {t.all}
    </Link>
  );
  if (shown === null)
    return (
      <div className="grid gap-4">
        {back}
        {error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>}
      </div>
    );

  return (
    <div className="grid gap-5">
      {back}
      {problem && <Notice>{problem}</Notice>}
      <article className={card}>
        <div className="grid gap-1">
          <h2 className="text-2xl font-bold break-words">{shown.title}</h2>
          <By author={shown.author} at={shown.at}>
            {shown.edited && <span>({texts.edited})</span>}
            {shown.pinned && <Tag>{t.pinned}</Tag>}
            {shown.locked && <Tag>{t.locked}</Tag>}
            {shown.hidden && <Tag warn>{texts.hidden}</Tag>}
          </By>
        </div>
        <Message post={shown} title={shown.title} path={at} onSaved={setShown}>
          <PostFiles files={shown.files} />
        </Message>
        <div className="flex flex-wrap items-center gap-1">
          <Like
            count={shown.likes}
            on={shown.liked}
            disabled={!shown.open}
            onToggle={() => put('/like', { on: !shown.liked })}
          />
          {shown.staff && (
            <>
              <Quiet onClick={() => put('/state', { pinned: !shown.pinned })}>
                {shown.pinned ? t.unpin : t.pin}
              </Quiet>
              <Quiet onClick={() => put('/state', { locked: !shown.locked })}>
                {shown.locked ? t.unlock : t.lock}
              </Quiet>
              <Quiet onClick={() => put('/state', { hidden: !shown.hidden })}>
                {shown.hidden ? t.unhide : t.hide}
              </Quiet>
            </>
          )}
        </div>
      </article>

      <section className="grid gap-3" aria-label={t.replies(shown.replies.length)}>
        <h3 className="text-xl font-bold">
          {shown.replies.length === 0 ? t.noReplies : t.replies(shown.replies.length)}
        </h3>
        <ul className="grid gap-3">
          {shown.replies.map((r) => (
            <li key={r.id} className={card}>
              <By author={r.author} at={r.at}>
                {r.edited && <span>({texts.edited})</span>}
                {r.hidden && <Tag warn>{texts.hidden}</Tag>}
              </By>
              <Message post={r} path={`${at}/replies/${r.id}`} onSaved={setShown} />
              {shown.staff && (
                <Quiet
                  className="justify-self-start"
                  onClick={() => put(`/replies/${r.id}/state`, { hidden: !r.hidden })}
                >
                  {r.hidden ? t.unhide : t.hide}
                </Quiet>
              )}
            </li>
          ))}
        </ul>
      </section>

      {shown.open ? (
        <Reply path={`${at}/replies`} onSaved={setShown} />
      ) : (
        <p className="font-semibold">{shown.locked ? t.lockedNote : texts.closed}</p>
      )}
    </div>
  );
}

/** El texto de un mensaje y, los primeros 30 minutos, el botón para corregirlo. */
function Message({
  post,
  title: firstTitle,
  path,
  onSaved,
  children,
}: {
  post: Post;
  title?: string;
  path: string;
  onSaved: (next: TopicState) => void;
  children?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(post.body);
  const [title, setTitle] = useState(firstTitle);
  const form = useSubmit(async () => {
    onSaved(await send<TopicState>('PUT', path, title === undefined ? { body } : { title, body }));
    setEditing(false);
  });
  if (!editing)
    return (
      <>
        <PlainText text={post.body} />
        {children}
        {post.can_edit && (
          <Quiet
            className="justify-self-start"
            onClick={() => {
              setBody(post.body);
              setTitle(firstTitle);
              setEditing(true);
            }}
          >
            {t.edit}
          </Quiet>
        )}
      </>
    );
  return (
    <form className="grid gap-4" noValidate onSubmit={form.onSubmit}>
      {form.message && <Notice>{form.message}</Notice>}
      {title !== undefined && (
        <Field
          label={t.title}
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
        />
      )}
      <TextArea
        label={t.body}
        rows={5}
        maxLength={10000}
        value={body}
        autoFocus
        onChange={(e) => setBody(e.target.value)}
        error={form.fields.body}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.busy}>
          {texts.save}
        </Button>
        <Button look="plain" onClick={() => setEditing(false)}>
          {texts.cancel}
        </Button>
      </div>
    </form>
  );
}

function Reply({ path, onSaved }: { path: string; onSaved: (next: TopicState) => void }) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState('');
  const form = useSubmit(async () => {
    onSaved(await send<TopicState>('POST', path, { key, body }));
    setBody('');
    setKey(crypto.randomUUID());
  });
  return (
    <form className={card} noValidate onSubmit={form.onSubmit}>
      {form.message && <Notice>{form.message}</Notice>}
      <TextArea
        label={t.reply}
        rows={4}
        maxLength={10000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        error={form.fields.body}
      />
      <Button type="submit" className="justify-self-start" disabled={form.busy}>
        {t.send}
      </Button>
    </form>
  );
}

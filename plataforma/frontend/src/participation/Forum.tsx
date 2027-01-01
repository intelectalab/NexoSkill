import { buttonTexts } from '../ui/dialogTexts';
import { Empty } from '../ui/Empty';
import { ArrowLeft, Lock, MessageCircle, Pin } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { when } from '../dates';
import type { FileInfo } from '../files';
import { ForumBoard, MyForumGrade } from '../grades/ForumBoard';
import { texts as gradeTexts } from '../grades/texts';
import { asApiError } from '../http';
import { navigate, usePath } from '../router';
import { readOnly, useGuest } from '../teachers/guest';
import { texts as teacherTexts } from '../teachers/texts';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  type ForumMode,
  type ForumState,
  type Post,
  read,
  type Room,
  roomOf,
  send,
  type TopicState,
} from './api';
import { Attach, By, card, joined, Like, More, PostFiles, Quiet, Tag } from './common';
import { texts } from './texts';
import { Cut } from '../ui/Cut';
import { useSay } from '../template';

const t = texts.forum;

/** La lista de temas, o uno abierto: cada tema tiene su dirección. */
export function Forum({
  courseId,
  itemId,
  sample,
}: {
  courseId: string;
  itemId: string;
  /** La vista previa de un formulario: no pide nada. */
  sample?: ForumState;
}) {
  const [topic, person] = usePath().split('/').slice(4);
  const room = roomOf('forum', courseId, itemId);
  const base = `/cursos/${courseId}/${itemId}`;
  if (topic === 'calificar' && !sample)
    return <ForumBoard courseId={courseId} itemId={itemId} base={base} student={person} />;
  return topic && !sample ? (
    <Topic key={topic} room={room} base={base} id={topic} />
  ) : (
    <Topics
      room={room}
      base={base}
      sample={sample}
      grade={<MyForumGrade courseId={courseId} itemId={itemId} />}
    />
  );
}

function Topics({
  room,
  base,
  sample,
  grade,
}: {
  room: Room;
  base: string;
  grade: ReactNode;
  sample: ForumState | undefined;
}) {
  const say = useSay();
  const guest = useGuest();
  const [loaded, error, setShown] = useLoad(
    (signal) => (sample ? Promise.resolve(sample) : read<ForumState>(room, signal)),
    room,
  );
  const shown = readOnly(loaded, guest);
  const [writing, setWriting] = useState(false);
  const [page, setPage] = useState(1);
  const more = useSubmit(async () => {
    const next = await read<ForumState>(`${room}?page=${String(page + 1)}`);
    setPage(page + 1);
    if (shown) setShown({ ...next, topics: joined(shown.topics, next.topics) });
  });
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const mode = shown.mode ?? 'OPEN';
  const must = shown.must_post === true;
  return (
    <div className="grid gap-5">
      {shown.text && <RichText text={shown.text} />}
      {shown.graded &&
        !guest &&
        !sample &&
        (shown.staff ? (
          <Link
            to={`${base}/calificar`}
            className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold underline"
          >
            {gradeTexts.forum.title}
          </Link>
        ) : (
          grade
        ))}
      {shown.open && !shown.staff && shown.complete === 'BOTH' && (
        <p className="text-muted">{t.both}</p>
      )}
      {must && <p className="font-semibold">{t.first}</p>}
      {!shown.open && (
        <p className="font-semibold">{guest ? teacherTexts.guestNote : texts.closed}</p>
      )}
      {shown.open &&
        (writing || must ? (
          <NewTopic
            room={room}
            mode={mode}
            attach={shown.attach}
            onDone={async (id) => {
              if (mode !== 'ONE') {
                navigate(`${base}/${id}`);
                return;
              }
              setShown(await read<ForumState>(room));
              setPage(1);
              setWriting(false);
            }}
            onClose={must ? null : () => setWriting(false)}
          />
        ) : (
          <Button className="justify-self-start" onClick={() => setWriting(true)}>
            {t.modes[mode].new}
          </Button>
        ))}
      {must ? null : shown.topics.length === 0 ? (
        <Empty>{shown.open ? t.modes[mode].empty : t.emptyClosed}</Empty>
      ) : (
        <ul className="sheet divide-line divide-y">
          {shown.topics.map((x) => (
            <li key={x.id}>
              {x.body !== undefined && (
                <div className="grid gap-2 px-2 pt-4">
                  <RichText text={x.body} />
                </div>
              )}
              <Link
                to={`${base}/${x.id}`}
                className="hover:bg-soft grid min-h-16 gap-1 px-2 py-4 no-underline"
              >
                <span className="flex flex-wrap items-center gap-2">
                  {x.pinned && <Pin aria-label={t.pinned} className="text-brand-ink size-5" />}
                  {x.locked && <Lock aria-label={t.locked} className="text-lock size-5" />}
                  {x.title !== null && (
                    <span className="min-w-0 text-lg font-semibold break-words">{x.title}</span>
                  )}
                  {x.solved && <Tag>{t.solved}</Tag>}
                  {x.hidden && <Tag warn>{say(texts.hidden)}</Tag>}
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
  mode,
  attach,
  onDone,
  onClose,
}: {
  room: Room;
  mode: ForumMode;
  attach: boolean;
  onDone: (id: string) => void | Promise<void>;
  /** Null: primero hay que escribir. */
  onClose: (() => void) | null;
}) {
  // La misma en cada reintento: si la red falla, no se publica dos veces
  const [key] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const form = useSubmit(async () => {
    await send('POST', room, {
      key,
      ...(mode !== 'ONE' && { title }),
      body,
      file_ids: files.map((f) => f.id),
    });
    await onDone(key);
  });
  return (
    <form
      className={card}
      noValidate
      onSubmit={(e) => (uploading ? e.preventDefault() : form.onSubmit(e))}
    >
      <h2 className="text-2xl font-bold">{t.modes[mode].new}</h2>
      {form.message && <Notice>{form.message}</Notice>}
      {mode !== 'ONE' && (
        <Field
          label={t.title}
          value={title}
          maxLength={160}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
        />
      )}
      <TextEditor
        label={t.body}
        rows={6}
        maxLength={10000}
        value={body}
        onChange={(text) => setBody(text)}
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
        <Button
          type="submit"
          disabled={form.busy || uploading}
          reason={uploading && buttonTexts.uploading}
        >
          {t.post}
        </Button>
        {onClose && (
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        )}
      </div>
    </form>
  );
}

function Topic({ room, base, id }: { room: Room; base: string; id: string }) {
  const say = useSay();
  const at = `${room}/${id}`;
  const guest = useGuest();
  const [loaded, error, setShown] = useLoad((signal) => read<TopicState>(at, signal), at);
  const shown = readOnly(loaded, guest);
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
      <ArrowLeft aria-hidden="true" className="size-5" /> {t.modes[shown?.mode ?? 'OPEN'].all}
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
          <h2 className="text-2xl font-bold break-words">
            {shown.title ??
              t.from(shown.author?.me ? texts.you : (shown.author?.name ?? texts.someone))}
          </h2>
          <By author={shown.author} at={shown.at}>
            {shown.edited && <span>({texts.edited})</span>}
            {shown.pinned && <Tag>{t.pinned}</Tag>}
            {shown.locked && <Tag>{t.locked}</Tag>}
            {shown.hidden && <Tag warn>{say(texts.hidden)}</Tag>}
          </By>
        </div>
        <Message post={shown} title={shown.title ?? undefined} path={at} onSaved={setShown}>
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

      <section
        className="grid gap-3"
        aria-label={t.replies(shown.replies_total ?? shown.replies.length)}
      >
        <h3 className="text-xl font-bold">
          {shown.replies.length === 0
            ? t.noReplies
            : t.replies(shown.replies_total ?? shown.replies.length)}
        </h3>
        <Cut shown={shown.replies.length} total={shown.replies_total} last />
        <ul className="grid gap-3">
          {shown.replies.map((r) => (
            <li key={r.id} className={card}>
              <By author={r.author} at={r.at}>
                {r.edited && <span>({texts.edited})</span>}
                {r.id === shown.answer && <Tag>{t.answer}</Tag>}
                {r.hidden && <Tag warn>{say(texts.hidden)}</Tag>}
              </By>
              <Message post={r} path={`${at}/replies/${r.id}`} onSaved={setShown} />
              {shown.can_solve && shown.open && (
                <Quiet
                  className="justify-self-start"
                  onClick={() => put('/answer', { reply: r.id === shown.answer ? null : r.id })}
                >
                  {r.id === shown.answer ? t.unsolve : t.solve}
                </Quiet>
              )}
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
        <p className="font-semibold">
          {shown.locked ? t.lockedNote : guest ? teacherTexts.guestNote : texts.closed}
        </p>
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
  title?: string | undefined;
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
        <RichText text={post.body} />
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
      <TextEditor
        label={t.body}
        rows={5}
        maxLength={10000}
        value={body}
        autoFocus
        onChange={(text) => setBody(text)}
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
      <TextEditor
        label={t.reply}
        rows={4}
        maxLength={10000}
        value={body}
        onChange={(text) => setBody(text)}
        error={form.fields.body}
      />
      <Button type="submit" className="justify-self-start" disabled={form.busy}>
        {t.send}
      </Button>
    </form>
  );
}

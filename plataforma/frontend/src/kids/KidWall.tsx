import { Camera } from 'lucide-react';
import { useRef, useState } from 'react';

import { scanned } from '../files';
import { asApiError } from '../http';
import { act, read, roomOf, upload, type WallPost, type WallState } from '../participation/api';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { pressable, Speaker } from './games/parts';
import { say } from './say';
import { texts } from './texts';

const t = texts.wall;

/** El muro de un niño: mira las fotos y pone la suya. No escribe, y nadie la ve antes que su docente. */
export function KidWall({ courseId, itemId }: { courseId: string; itemId: string }) {
  const room = roomOf('wall', courseId, itemId);
  const [wall, error, setWall] = useLoad((signal) => read<WallState>(room, signal), room);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const add = async (photo: File) => {
    setProblem(null);
    setSending(true);
    try {
      const stored = await upload(room, photo);
      const status = stored.status === 'PENDING' ? await scanned(stored.id) : stored.status;
      if (status === 'INFECTED') setProblem(t.notThis);
      else {
        await act('POST', room, { key: crypto.randomUUID(), body: '', file_ids: [stored.id] });
        setSent(true);
        say(t.sent);
        setWall(await read<WallState>(room));
      }
    } catch (e) {
      setProblem(asApiError(e).fields.file ?? asApiError(e).message);
    }
    setSending(false);
  };

  return (
    <Loaded value={wall} error={error}>
      {(shown) => (
        <div className="kid-ani grid gap-5">
          {shown.open && (
            <>
              <input
                ref={picker}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label={t.add}
                tabIndex={-1}
                className="sr-only"
                onChange={(e) => {
                  const photo = e.target.files?.[0];
                  e.target.value = '';
                  if (photo) void add(photo);
                }}
              />
              <button
                type="button"
                disabled={sending}
                onClick={() => picker.current?.click()}
                className={`${pressable} flex min-h-20 items-center gap-4 justify-self-start rounded-[26px] px-6 text-[24px] font-extrabold [--drop:7px]`}
              >
                <Camera aria-hidden="true" className="size-11" />
                {sending ? texts.loading : t.add}
              </button>
            </>
          )}
          {sent && (
            <p role="status" className="text-[21px] font-extrabold">
              {t.sent}
            </p>
          )}
          {problem && <Notice>{problem}</Notice>}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.posts.map((post) => (
              <Post key={post.id} post={post} />
            ))}
          </ul>
        </div>
      )}
    </Loaded>
  );
}

function Post({ post }: { post: WallPost }) {
  const name = post.author?.name.split(' ')[0] ?? '';
  return (
    <li className="grid content-start gap-3 rounded-[26px] bg-white p-3 text-[21px] shadow-[0_6px_0_#0002]">
      {post.files
        .filter((f) => f.mime.startsWith('image/') && f.url)
        .map((f) => (
          <img
            key={f.id}
            src={f.url ?? undefined}
            alt={t.photoOf(name)}
            className="aspect-4/3 w-full rounded-[18px] object-cover"
          />
        ))}
      <p className="font-extrabold">{name}</p>
      {post.body && (
        <div className="flex items-center gap-3">
          <Speaker text={post.body} />
          <p className="min-w-0 break-words whitespace-pre-wrap">{post.body}</p>
        </div>
      )}
      {post.pending && <p className="text-[18px]">{t.waiting}</p>}
    </li>
  );
}

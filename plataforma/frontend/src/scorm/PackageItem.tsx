import { useCallback, useState } from 'react';

import { when } from '../dates';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Launch, scorm, type ScormCover } from './api';
import { texts } from './texts';
import { Viewer } from './Viewer';

const t = texts.play;

/** El paquete para el alumno: qué va a hacer, el contenido y cómo le fue. */
export function PackageItem({
  courseId,
  itemId,
  title,
}: {
  courseId: string;
  itemId: string;
  title: string;
}) {
  const [turn, setTurn] = useState(0);
  const [cover, error] = useLoad(
    (signal) => scorm.cover(courseId, itemId, signal),
    `${courseId}/${itemId}/${String(turn)}`,
  );
  const [launch, setLaunch] = useState<Launch | null>(null);
  const attempt = launch?.attempt ?? null;
  const save = useCallback(
    (data: Record<string, string>, ended: boolean) =>
      scorm.commit(courseId, itemId, String(attempt), data, ended),
    [courseId, itemId, attempt],
  );
  if (launch)
    return (
      <Viewer
        title={title}
        launch={launch}
        save={attempt === null ? null : save}
        onLeave={() => {
          setLaunch(null);
          setTurn(turn + 1);
        }}
      />
    );
  return (
    <Loaded value={cover} error={error}>
      {(shown) => (
        <Cover
          cover={shown}
          onOpen={async (again) => setLaunch(await scorm.open(courseId, itemId, again))}
        />
      )}
    </Loaded>
  );
}

export function Cover({
  cover: c,
  onOpen,
}: {
  cover: ScormCover;
  onOpen: (again: boolean) => Promise<void>;
}) {
  const open = useSubmit(() => onOpen(false));
  const again = useSubmit(() => onOpen(true));
  const busy = open.busy || again.busy;
  const more = c.state === 'OVER' && !c.closed && c.attempts_left !== 0;
  const message = open.message ?? again.message;
  return (
    <section className="border-line bg-surface grid gap-5 rounded-2xl border p-5 sm:p-8">
      {c.text && <RichText text={c.text} />}
      <div className="grid gap-1 text-lg">
        <p>
          {c.state === 'STARTED'
            ? t.midway
            : c.attempts_max === null || c.attempts_left === null
              ? t.noLimit
              : t.attempts(c.attempts_left, c.attempts_max)}
        </p>
        {(c.policy === 'NONE' || c.attempts_max !== 1) && <p>{t.policies[c.policy]}</p>}
        {c.closed && <p className="font-semibold">{c.state === 'NEW' ? t.closedNew : t.closed}</p>}
      </div>
      {message && <Notice>{message}</Notice>}
      {!(c.closed && c.state === 'NEW') && (
        <div className="grid justify-items-start gap-2">
          <div className="flex flex-wrap gap-3">
            {more && (
              <Button disabled={busy} onClick={again.run}>
                {t.another}
              </Button>
            )}
            <Button look={more ? 'plain' : 'main'} disabled={busy} onClick={open.run}>
              {c.state === 'NEW' ? t.start : c.state === 'OVER' || c.closed ? t.look : t.resume}
            </Button>
          </div>
          {c.state !== 'OVER' && !c.closed && <p className="text-muted">{t.note}</p>}
        </div>
      )}
      {c.attempts.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-2xl font-bold">{t.mine}</h2>
          <ul className="divide-line divide-y">
            {c.attempts.map((a) => (
              <li key={a.number} className="py-3">
                <p className="font-semibold tabular-nums">
                  {t.attempt(a.number)}: {texts.status[a.status].toLowerCase()}
                  {a.percent !== null &&
                    c.policy !== 'NONE' &&
                    `, ${String(Math.round(a.percent))} %`}
                </p>
                <p className="text-muted">
                  {when(a.at)}, {texts.minutes(a.seconds)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

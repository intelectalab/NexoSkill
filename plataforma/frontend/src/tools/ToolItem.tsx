import { useState } from 'react';

import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type ToolCover, tools } from './api';
import { newWindow } from './newWindow';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.play;

/** La herramienta para el alumno: qué va a hacer, el botón que la abre y su nota. */
export function ToolItem({ courseId, itemId }: { courseId: string; itemId: string }) {
  const [turn, setTurn] = useState(0);
  const [cover, error] = useLoad(
    (signal) => tools.cover(courseId, itemId, signal),
    `${courseId}/${itemId}/${String(turn)}`,
  );
  const refresh = () => setTurn((n) => n + 1);
  return (
    <Loaded value={cover} error={error}>
      {(shown) => (
        <Cover
          cover={shown}
          onOpen={async () => {
            await newWindow(() => tools.open(courseId, itemId));
            refresh();
          }}
          onRefresh={refresh}
        />
      )}
    </Loaded>
  );
}

export function Cover({
  cover: c,
  onOpen,
  onRefresh,
}: {
  cover: ToolCover;
  onOpen: () => Promise<void>;
  onRefresh: () => void;
}) {
  const say = useSay();
  const form = useSubmit(onOpen);
  const waits = c.policy !== 'NONE' && (c.state === 'OPEN' || c.state === 'REVIEW');
  return (
    <section className="border-line bg-surface grid gap-5 rounded-2xl border p-5 sm:p-8">
      {c.text && <RichText text={c.text} />}
      {c.percent !== null && <p className="text-2xl font-bold">{t.grade(c.percent)}</p>}
      {c.state === 'REVIEW' && c.policy !== 'NONE' && <p className="text-lg">{t.review}</p>}
      {!c.open ? (
        <p className="text-lg font-semibold">{say(t.off)}</p>
      ) : c.closed ? (
        <p className="text-lg font-semibold">{t.closed}</p>
      ) : (
        <>
          <p className="text-lg">
            {t.window(c.tool)} {c.names ? t.names : t.noNames}{' '}
            {c.policy === 'NONE' ? t.noScores : t.scores}
          </p>
          {form.message && <Notice>{form.message}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button disabled={form.busy} onClick={form.run}>
              {c.state === 'NEW' ? t.open : t.again}
            </Button>
            {waits && (
              <Button look="plain" onClick={onRefresh}>
                {t.refresh}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

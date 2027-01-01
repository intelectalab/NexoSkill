import { Radio } from 'lucide-react';
import { useContext, useState } from 'react';

import { HowToButton } from '../institution/HowTo';
import { toolGuides } from '../institution/itemGuides';
import { allows, Permissions } from '../permissions';
import { StylePicker } from '../questions/StylePicker';
import type { Style } from '../questions/styles';
import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { live, pathOf, type Picks, type Sources } from './api';
import { noPicks, QuestionSource, toAdd, usePicked } from './Questions';
import { texts } from './texts';

const t = texts.start;
export const SECONDS = [10, 20, 30, 60, 90, 120];

/** El docente abre una partida desde su curso: suelta, o la de una actividad de un módulo. */
export function StartButton({ course, item }: { course: string; item?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={item ? 'main' : 'plain'} onClick={() => setOpen(true)}>
        <span className="inline-flex items-center gap-2">
          <Radio aria-hidden="true" className="size-5" />
          {item ? texts.item.open : texts.name}
        </span>
      </Button>
      {open && <Start course={course} {...(item && { item })} onClose={() => setOpen(false)} />}
    </>
  );
}

function Start({ course, item, onClose }: { course: string; item?: string; onClose: () => void }) {
  const say = useSay();
  const writes = allows(useContext(Permissions), 'bank.edit');
  const [sources, error] = useLoad((signal) => live.sources(course, signal), course);
  return (
    <Dialog title={texts.name} onClose={onClose}>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-muted">{say(t.detail)}</p>
          <HowToButton guide={toolGuides.liveGame} name={texts.name} />
        </div>
        <Loaded value={sources} error={error}>
          {(shown) => (
            <>
              {!item && shown.open.length > 0 && (
                <section className="grid gap-2">
                  <h3 className="font-bold">{t.going}</h3>
                  <ul className="grid gap-2">
                    {shown.open.map((game) => (
                      <li key={game.id} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-words">
                          {game.title}{' '}
                          <span className="text-muted tabular-nums">· {game.code}</span>
                        </span>
                        <Button onClick={() => navigate(pathOf(course, game.id))}>
                          {t.resume}
                          <span className="sr-only">: {game.title}</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {shown.quizzes.length + shown.topics.length === 0 && !writes ? (
                <p>{t.none}</p>
              ) : (
                <Form course={course} {...(item && { item })} sources={shown} onClose={onClose} />
              )}
            </>
          )}
        </Loaded>
      </div>
    </Dialog>
  );
}

function Form({
  course,
  item,
  sources,
  onClose,
}: {
  course: string;
  item?: string;
  sources: Sources;
  onClose: () => void;
}) {
  const say = useSay();
  const [picks, setPicks] = useState<Picks>(noPicks);
  const [seconds, setSeconds] = useState(20);
  const [style, setStyle] = useState<Style>('INTENSE');
  const picked = usePicked(course, sources, picks);
  const { entering, waiting } = picked;

  const form = useSubmit(async () => {
    const { id: game } = await live.start(course, {
      ...toAdd(picks),
      ...(item && { item }),
      seconds,
      style,
    });
    navigate(pathOf(course, game));
  });

  return (
    <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
      {form.message && <Notice>{form.message}</Notice>}
      <QuestionSource
        sources={sources}
        picks={picks}
        onChange={setPicks}
        picked={picked}
        errors={form.fields}
      />
      <Select
        label={t.seconds}
        value={seconds}
        error={form.fields.seconds}
        onChange={(e) => setSeconds(Number(e.target.value))}
        options={Object.fromEntries(SECONDS.map((n) => [String(n), t.each(n)]))}
      />
      <StylePicker value={style} onChange={setStyle} label={t.style} error={form.fields.style} />
      <p role="status" className="font-semibold empty:hidden">
        {entering > 0 && t.some(entering, picked.total)}
      </p>
      {picks.quizzes.length > 0 && (
        <p className="bg-warn-soft text-warn rounded-xl px-4 py-3">{say(t.shows)}</p>
      )}
      <div className="flex flex-wrap items-start gap-3">
        <Button
          type="submit"
          disabled={form.busy || waiting || entering === 0}
          reason={!waiting && entering === 0 && t.pick}
        >
          {t.open}
        </Button>
        <Cancel onClose={onClose}>{t.cancel}</Cancel>
      </div>
    </form>
  );
}

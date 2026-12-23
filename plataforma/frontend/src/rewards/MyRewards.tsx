import { CircleCheck, Sparkles } from 'lucide-react';
import { useState } from 'react';

import { day } from '../dates';
import { asApiError } from '../http';
import { card, Tag } from '../participation/common';
import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { type MyBadge, type MyChallenge, rewards } from './api';
import { Medal } from './Medal';
import { type Tab, Tabs } from './Tabs';
import { texts } from './texts';

export function MyRewards({ tab }: { tab: Tab }) {
  const [data, error] = useLoad((signal) => rewards.mine(signal), tab);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const start = async (id: string) => {
    setBusy(true);
    setProblem(null);
    try {
      navigate(`/retos/intento/${(await rewards.start(id)).id}`);
    } catch (e) {
      setProblem(asApiError(e).message);
    }
    setBusy(false);
  };

  return (
    <section className="grid gap-6">
      <Tabs tab={tab}>
        {data && (
          <div className="grid gap-1">
            <p className="flex items-center gap-3 text-2xl font-bold tabular-nums">
              <Sparkles aria-hidden="true" className="text-brand-ink size-7" />
              {texts.points(data.points)}
            </p>
            <p className="text-muted">{texts.about}</p>
          </div>
        )}
      </Tabs>
      {problem && <Notice>{problem}</Notice>}
      <Loaded value={data} error={error}>
        {({ challenges, badges }) =>
          tab === 'challenges' ? (
            challenges.length === 0 ? (
              <p className="text-muted text-lg">{texts.challenges.empty}</p>
            ) : (
              <ul className="grid gap-4 lg:grid-cols-2">
                {challenges.map((c) => (
                  <Challenge key={c.id} item={c} busy={busy} onStart={() => void start(c.id)} />
                ))}
              </ul>
            )
          ) : badges.length === 0 ? (
            <p className="text-muted text-lg">{texts.badges.empty}</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {badges.map((b) => (
                <Badge key={b.id} item={b} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}

function Challenge({
  item: c,
  busy,
  onStart,
}: {
  item: MyChallenge;
  busy: boolean;
  onStart: () => void;
}) {
  const state = texts.challenges.states[c.state];
  return (
    <li className={`${card} content-between`}>
      <div className="flex items-start gap-4">
        <Medal look={c.badge} earned={c.won} />
        <div className="grid min-w-0 flex-1 gap-1">
          <h2 className="text-xl font-bold break-words">{c.title}</h2>
          <p className="text-muted">
            {c.topics.join(', ')} · {texts.level(c.level)}
          </p>
          {c.description && <p className="break-words">{c.description}</p>}
          <p>{texts.facts(c.questions, c.goal, c.minutes)}</p>
          <p className="font-semibold">{texts.prize(c.points, c.badge.name)}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {c.playable && (
          <Button look={c.state === 'WON' ? 'plain' : 'main'} disabled={busy} onClick={onStart}>
            {texts.challenges.actions[c.state]}
            <span className="sr-only">: {c.title}</span>
          </Button>
        )}
        {state && (
          <p
            className={`flex items-center gap-2 font-semibold ${c.state === 'WON' ? 'text-ok' : 'text-warn'}`}
          >
            {c.state === 'WON' && <CircleCheck aria-hidden="true" className="size-5" />}
            {state}
          </p>
        )}
        {c.best !== null && <p className="text-muted">{texts.challenges.best(c.best)}</p>}
      </div>
    </li>
  );
}

function Badge({ item: b }: { item: MyBadge }) {
  return (
    <li className={`${card} content-start`}>
      <div className="flex items-start gap-4">
        <Medal look={b} earned={b.earned_at !== null} />
        <div className="grid min-w-0 flex-1 gap-1">
          <h2 className="text-xl font-bold break-words">{b.name}</h2>
          <p>{b.rule === 'COURSES' && b.course ? texts.finishThis : texts.rules[b.rule](b.goal)}</p>
          {b.description && <p className="text-muted break-words">{b.description}</p>}
        </div>
      </div>
      {b.course && (
        <p>
          <Tag>{b.course}</Tag>
        </p>
      )}
      {b.earned_at !== null ? (
        <p className="text-ok flex items-center gap-2 font-semibold">
          <CircleCheck aria-hidden="true" className="size-5" />{' '}
          {texts.badges.earned(day(b.earned_at))}
        </p>
      ) : (
        <div className="grid gap-1">
          <span
            role="progressbar"
            aria-label={b.name}
            aria-valuemin={0}
            aria-valuemax={b.goal}
            aria-valuenow={b.value}
            className="bg-soft block h-3 overflow-hidden rounded-full"
          >
            <span
              className="bg-brand block h-full"
              style={{ width: `${String((100 * b.value) / b.goal)}%` }}
            />
          </span>
          <p className="text-muted tabular-nums">
            {texts.badges.progress(b.value, b.goal, b.rule)}
          </p>
        </div>
      )}
    </li>
  );
}

import { useState } from 'react';

import { plainDay } from '../dates';
import { gameNames } from '../kids/games/generators';
import { stopsOf, worlds } from '../kids/games/worlds';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Child, family } from './api';
import { texts } from './texts';

const t = texts.play;
const box = 'border-box-line bg-box grid content-start gap-3 rounded-2xl border px-5 py-4.5';

/** «Jugar en casa»: lo que pidió su maestra, cuánto juega por día y la puerta a su espacio. */
export function HomeGames({ child }: { child: Child }) {
  const [data, error, setData] = useLoad((signal) => family.games(child.id, signal), child.id);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState(false);
  const enter = useSubmit(async () => {
    await family.enter(child.id);
    // La cuenta cambió entera: la página empieza de nuevo, ya como él
    location.assign(hrefOf('/'));
  });
  const choose = (minutes: number) => {
    setProblem(false);
    family.limit(child.id, minutes).then(setData, () => setProblem(true));
  };
  return (
    <Loaded value={data} error={error}>
      {({ age_group, today, time, choices }) => (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className={box}>
            <h2 className="text-2xl font-bold">{t.asked}</h2>
            {today.length === 0 && <p className="text-muted">{t.nothing}</p>}
            <ul className="divide-line divide-y">
              {today.map((task) => {
                const game = stopsOf(age_group, task.world)[task.stop - 1]?.game;
                return (
                  <li
                    key={`${task.world}${String(task.stop)}`}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="font-semibold">
                        {worlds[task.world]}
                        {game && `: ${gameNames[game]}`}
                      </p>
                      <p className="text-muted text-[15px]">{t.until(plainDay(task.due_on))}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-[15px] font-semibold ${task.done ? 'bg-ok-soft text-ok' : 'bg-surface'}`}
                    >
                      {task.done ? t.done : t.pending}
                    </span>
                  </li>
                );
              })}
            </ul>
            {opening ? (
              <div className="bg-surface grid justify-items-start gap-3 rounded-xl p-4">
                <p>{t.openDetail(child.first_name)}</p>
                {enter.message && <Notice>{enter.message}</Notice>}
                <div className="flex flex-wrap gap-3">
                  <Button onClick={enter.run} disabled={enter.busy}>
                    {t.openYes}
                  </Button>
                  <Button look="plain" onClick={() => setOpening(false)}>
                    {t.back}
                  </Button>
                </div>
              </div>
            ) : (
              <Button className="justify-self-start" onClick={() => setOpening(true)}>
                {t.open(child.first_name)}
              </Button>
            )}
          </section>
          <section className={box}>
            <h2 className="text-2xl font-bold">{t.limit}</h2>
            <p>{t.limitDetail}</p>
            {problem && <Notice>{t.limitFailed}</Notice>}
            <div role="group" aria-label={t.limit} className="flex flex-wrap gap-2">
              {choices.map((minutes) => (
                <Button
                  key={minutes}
                  look={minutes === time.limit ? 'main' : 'plain'}
                  aria-pressed={minutes === time.limit}
                  onClick={() => choose(minutes)}
                >
                  {t.minutes(minutes)}
                </Button>
              ))}
            </div>
            <p className="font-semibold">{t.played(time.minutes)}</p>
            <p className="text-muted text-[15px]">{t.safe}</p>
          </section>
        </div>
      )}
    </Loaded>
  );
}

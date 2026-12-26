import { Player } from '../questions/Player';
import { StageContext } from '../questions/stage';
import { Sheet } from '../ui/Sheet';
import type { Summary } from './api';
import { texts } from './texts';

const t = texts.page;

/** Lo que un docente hizo con su grupo. Es lo mismo antes de compartirlo y en la página que recibe su institución. */
export function SummaryView({ of }: { of: Summary }) {
  const { people, answers, percent, hardest } = of.figures;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <section className="grid gap-4">
        <h2 className="text-2xl font-bold">{t.figures}</h2>
        <dl className="flex flex-wrap gap-x-12 gap-y-4">
          {(
            [
              [people, t.people(people)],
              [answers, t.answers(answers)],
              ...(percent === null ? [] : [[`${String(percent)} %`, t.percent]]),
            ] as [number | string, string][]
          ).map(([n, name]) => (
            <div key={name} className="flex flex-col-reverse">
              <dt>{name}</dt>
              <dd className="text-4xl leading-none font-bold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        {percent === null && <p className="text-muted">{t.few}</p>}
        {hardest && (
          <p className="break-words">
            <strong>{t.hardest}: </strong>
            {t.hardestText(hardest.topic, hardest.percent)}
          </p>
        )}
      </section>
      {of.samples.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <h2 className="text-2xl font-bold">{t.samples}</h2>
          <StageContext
            value={{
              record: () => Promise.reject(new Error('Solo se mira')),
              renewAudio: null,
              voice: '',
            }}
          >
            {of.samples.map((s, i) => (
              <Sheet key={i} inert aria-label={t.sample(i + 1)}>
                <Player
                  still
                  kind={s.kind}
                  prompt={s.prompt}
                  response={null}
                  result={null}
                  onCheck={() => Promise.reject(new Error('Solo se mira'))}
                />
              </Sheet>
            ))}
          </StageContext>
        </section>
      )}
    </div>
  );
}

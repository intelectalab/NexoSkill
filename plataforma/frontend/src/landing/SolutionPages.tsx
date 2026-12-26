import type { Landing, SolutionKind } from './api';
import {
  allQuestions,
  Band,
  Closing,
  H3,
  Ideas,
  PageHead,
  Questions,
  Sheet,
  Steps,
  TWO,
} from './blocks';
import { opens, pages, solutionPath, SOLUTIONS } from './pages';
import { pageTexts } from './pageTexts';
import { Panel } from './Panel';
import { Go, GoButton, H2, hasPhoto, Label, More, Photo, Ticks } from './parts';
import { solutionFor } from './solutions';
import { texts } from './texts';
import { Movie } from './tour/Movie';
import { movieFor } from './tour/movies';

const t = pageTexts.solution;

export function SolutionList({
  landing,
  title,
  description,
}: {
  landing: Landing;
  title: string;
  description: string;
}) {
  return (
    <>
      <PageHead label={texts.nav.solutions} title={title} description={description} />
      <Band>
        <ul className="grid gap-4.5 @[560px]:grid-cols-2 @[980px]:grid-cols-3">
          {SOLUTIONS.map((kind) => {
            const one = solutionFor(kind, landing.ready);
            return (
              <li key={kind} className="grid">
                <Go
                  to={solutionPath(kind)}
                  className="border-line hover:border-brand hover:bg-site-mist flex flex-col gap-2 rounded-xl border p-7 no-underline"
                >
                  <h2 className={H3}>{one.name}</h2>
                  <span className="text-muted">{one.title}</span>
                  <span className="text-brand-ink mt-auto flex min-h-11 items-center font-semibold">
                    {pageTexts.solutions.see}
                  </span>
                </Go>
              </li>
            );
          })}
        </ul>
      </Band>
      <Closing landing={landing} />
    </>
  );
}

/** La página de un tipo de institución. */
export function SolutionPage({ landing, kind }: { landing: Landing; kind: SolutionKind }) {
  const one = solutionFor(kind, landing.ready);
  const movie = movieFor(one.movie, landing);
  const general = allQuestions(landing).slice(0, 2);
  return (
    <>
      <PageHead
        label={one.name}
        title={one.title}
        description={one.text}
        over={<Panel kind={kind} ready={landing.ready} />}
      >
        {opens(landing, 'demo') && <GoButton to={pages.demo}>{texts.demo}</GoButton>}
        <GoButton to={pages.activities} look="line">
          {t.try}
        </GoButton>
      </PageHead>
      <Band>
        <Ideas list={one.blocks} />
      </Band>
      <Band tone="tint">
        <div className={TWO}>
          <div>
            <Label>{t.includes}</Label>
            <h2 className={`${H2} mb-6.5`}>{t.firstDay}</h2>
            <Ticks list={one.includes} className="gap-x-6 gap-y-3 @[560px]:grid-cols-2" />
          </div>
          {hasPhoto(landing, kind) ? (
            <Photo landing={landing} box={kind} className="max-h-105 w-full rounded-2xl" />
          ) : (
            <Sheet>
              <Label>{t.arrival}</Label>
              <h3 className={H3}>{one.arrival[0]}</h3>
              <p className="text-muted">{one.arrival[1]}</p>
            </Sheet>
          )}
        </div>
      </Band>
      <Band>
        <div className={TWO}>
          <Movie key={one.movie} name={one.movie} landing={landing} />
          <div>
            <Label>{t.video}</Label>
            <h2 className={`${H2} mb-5`}>{movie.title}</h2>
            <p className="text-muted mb-3">{movie.captions.map(([, said]) => said).join(' ')}</p>
            <More to={pages.videos}>{t.allVideos}</More>
          </div>
        </div>
      </Band>
      <Band>
        <Label>{t.start}</Label>
        <h2 className={`${H2} mb-6.5`}>{t.startTitle}</h2>
        <Steps landing={landing} />
      </Band>
      <Questions list={[...one.questions, ...general]} tone="tint" />
      <Band>
        <h2 className={`${H2} mb-6.5`}>{t.others}</h2>
        <ul className="flex flex-wrap gap-3">
          {SOLUTIONS.filter((other) => other !== kind).map((other) => (
            <li key={other}>
              <Go
                to={solutionPath(other)}
                className="border-site-edge hover:border-brand flex min-h-11 items-center rounded-lg border px-4.5 py-2.5 font-semibold no-underline"
              >
                {solutionFor(other, landing.ready).name}
              </Go>
            </li>
          ))}
        </ul>
      </Band>
      <Closing landing={landing} title={t.closing(one.name.toLowerCase())} />
    </>
  );
}

import { useState } from 'react';

import type { Landing, SolutionKind } from './api';
import { PostCards } from './BlogPage';
import { allQuestions, Closing, Course, Doors, Questions, Steps } from './blocks';
import { pages, shows, solutionPath, SOLUTIONS } from './pages';
import { Panel } from './Panel';
import { GoButton, H2, hasPhoto, Label, More, Photo, Ticks, WIDE } from './parts';
import { Plans } from './Plans';
import { solutionFor } from './solutions';
import { texts } from './texts';
import { Movie } from './tour/Movie';
import { Chips, TryIt } from './TryIt';

const PLAIN = 'scroll-mt-18 py-14.5 @[820px]:py-22';
const TINT = `${PLAIN} bg-site-mist`;

/** La portada de NexoSkill. El tamaño depende del sitio que tenga y no de la pantalla: así también sirve de vista previa. */
export function LandingView({ landing }: { landing: Landing }) {
  const { ready, form } = landing;
  const show = (section: Parameters<typeof shows>[1]) => shows(landing, section);
  const has = (what: Landing['ready'][number]) => ready.includes(what);

  const works = [
    ...(has('moodle') ? [texts.worksWith.moodle] : []),
    ...(has('scorm') ? [texts.worksWith.scorm] : []),
    ...texts.worksWith.list,
  ];
  return (
    <>
      <section id="tour" className="bg-site-plum overflow-hidden pt-12.5 text-white @[820px]:pt-14">
        <div className={`${WIDE} grid justify-items-center text-center`}>
          <h1 className="max-w-[17ch] text-[clamp(2.375rem,5.2cqw,4.25rem)] leading-[1.04] font-bold tracking-[-0.035em] text-balance break-words">
            {landing.title}
          </h1>
          {landing.subtitle && (
            <p className="text-site-lilac mt-5 max-w-[58ch] text-lg text-balance @[560px]:text-xl">
              {landing.subtitle.replaceAll('{tipos}', String(landing.kinds))}
            </p>
          )}
          <div className="mt-7 flex flex-wrap justify-center gap-2.5">
            {form && <GoButton to={pages.demo}>{landing.first_button}</GoButton>}
            <GoButton to={pages.how} look="line">
              {landing.second_button}
            </GoButton>
          </div>
          {show('tour') ? (
            <div className="mt-8 w-full max-w-[60rem] pb-14">
              <Movie name="tour" landing={landing} />
              {landing.video_url && (
                <a
                  href={landing.video_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex min-h-11 items-center font-semibold underline"
                >
                  {texts.tour.full}
                </a>
              )}
            </div>
          ) : (
            <div className="mt-13 w-full pb-14">
              <Panel kind="company" ready={ready} />
            </div>
          )}
        </div>
      </section>

      <div className="border-site-hair border-b py-6.5">
        <p
          className={`${WIDE} text-muted flex flex-wrap items-center justify-center gap-x-7.5 gap-y-2`}
        >
          <b className="text-ink font-semibold">{texts.worksWith.title}</b>
          {works.map((one) => (
            <span key={one}>{one}</span>
          ))}
        </p>
      </div>

      {show('steps') && (
        <section id="steps" className={PLAIN}>
          <div className={WIDE}>
            <Label>{texts.steps.label}</Label>
            <h2 className={`${H2} mb-6.5 max-w-[24ch]`}>{texts.steps.title}</h2>
            <div className="mb-14">
              <Steps landing={landing} />
            </div>
            <Doors landing={landing} />
          </div>
        </section>
      )}

      {show('course') && (
        <section id="course" className={TINT}>
          <div className={WIDE}>
            <Label>{texts.course.label}</Label>
            <h2 className={`${H2} mb-6.5`}>{texts.course.title}</h2>
            <Course landing={landing} />
          </div>
        </section>
      )}

      {show('solutions') && <Solutions landing={landing} />}

      {show('try') && (
        <section id="try" className={PLAIN}>
          <div className={WIDE}>
            <TryIt kinds={landing.kinds} />
          </div>
        </section>
      )}

      {show('plans') && (
        <section id="plans" className={TINT}>
          <div className={`${WIDE} grid justify-items-center text-center`}>
            <Label>{texts.plans.label}</Label>
            <h2 className={`${H2} mb-5`}>{texts.plans.title}</h2>
            <Plans plans={landing.plans} landing={landing} />
          </div>
        </section>
      )}

      {landing.quotes.length > 0 && (
        <section className={PLAIN}>
          <div className={WIDE}>
            <h2 className={`${H2} mb-6.5`}>{texts.quotes}</h2>
            <ul className="grid gap-x-16 gap-y-8 @[820px]:grid-cols-2">
              {landing.quotes.map((quote, i) => (
                <li key={i}>
                  <figure className="border-site-amber grid gap-2 border-l-4 pl-4.5">
                    <blockquote className="text-xl break-words">{quote.text}</blockquote>
                    <figcaption className="font-semibold break-words">{quote.title}</figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {show('posts') && (
        <section id="posts" className={PLAIN}>
          <div className={WIDE}>
            <div className="mb-6.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div>
                <Label>{texts.blog.title}</Label>
                <h2 className={H2}>{texts.blog.ideas}</h2>
              </div>
              <More to={pages.blog}>{texts.blog.see}</More>
            </div>
            <PostCards posts={landing.posts.slice(0, 3)} under="h3" />
          </div>
        </section>
      )}

      {show('questions') && <Questions list={allQuestions(landing)} tone="tint" />}

      {show('closing') && <Closing landing={landing} />}
    </>
  );
}

function Solutions({ landing }: { landing: Landing }) {
  const [index, setIndex] = useState(SOLUTIONS.indexOf('school'));
  const kind: SolutionKind = SOLUTIONS[index] ?? 'company';
  const { name, title, text, blocks } = solutionFor(kind, landing.ready);
  return (
    <section id="solutions" className={`${PLAIN} bg-site-mint`}>
      <div className={WIDE}>
        <Label className="text-ink">{texts.solutions.label}</Label>
        <h2 className={`${H2} mb-6.5`}>{texts.solutions.title}</h2>
        <Chips
          list={SOLUTIONS.map((one) => solutionFor(one, landing.ready).name)}
          chosen={index}
          onChoose={setIndex}
          tone="bg-site-deep/11"
        />
        <div className="mt-7.5 grid items-center gap-x-16 gap-y-8 @[820px]:grid-cols-2">
          <div className="grid gap-3.5" aria-live="polite">
            <h3 className="text-[1.3rem] leading-tight font-bold tracking-[-0.02em]">{title}</h3>
            <p className="max-w-[60ch]">{text}</p>
            <Ticks list={blocks.map(([one]) => one)} mark="text-ink" />
            <More to={solutionPath(kind)} className="text-ink justify-self-start">
              {texts.solutions.see(name.toLowerCase())}
            </More>
          </div>
          {hasPhoto(landing, kind) ? (
            <Photo landing={landing} box={kind} className="max-h-105 w-full rounded-2xl" />
          ) : (
            <Panel kind={kind} ready={landing.ready} small />
          )}
        </div>
      </div>
    </section>
  );
}

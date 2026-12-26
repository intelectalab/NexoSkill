import { useEffect, useState } from 'react';

import { mainDomain } from '../place';
import type { Entry, Landing } from './api';
import { PostCards } from './BlogPage';
import { opens, pages, sectionAt, shows, solutionAt, SOLUTIONS } from './pages';
import { Panel } from './Panel';
import { GoButton, goToSection, H2, hasPhoto, Label, More, Photo, Ticks, WIDE } from './parts';
import { Plans } from './Plans';
import { solutionFor } from './solutions';
import { texts } from './texts';
import { Tour } from './tour/Tour';
import { Chips, TryIt } from './TryIt';

const PLAIN = 'scroll-mt-18 py-14.5 @[820px]:py-22';
const TINT = `${PLAIN} bg-site-mist`;

/**
 * La portada de NexoSkill. El tamaño depende del sitio que tenga y no de la pantalla: así también sirve de vista previa.
 * Con la dirección de una de sus partes, abre en ella.
 */
export function LandingView({ landing, path = '/' }: { landing: Landing; path?: string }) {
  const { ready, form } = landing;
  const show = (section: Parameters<typeof shows>[1]) => shows(landing, section);
  const has = (what: Landing['ready'][number]) => ready.includes(what);
  useEffect(() => {
    const section = sectionAt(path);
    if (section) goToSection(section);
  }, [path]);

  const works = [
    ...(has('moodle') ? [texts.worksWith.moodle] : []),
    ...(has('scorm') ? [texts.worksWith.scorm] : []),
    ...texts.worksWith.list,
  ];
  const promised = (['moodle', 'scorm', 'domain', 'export'] as const)
    .filter(has)
    .map((what) => texts.promised[what]);
  const questions: Entry[] = [...promised, ...landing.questions];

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
            {show('steps') && (
              <GoButton to={pages.how} look="line">
                {landing.second_button}
              </GoButton>
            )}
          </div>
          {show('tour') ? (
            <div className="mt-8 w-full max-w-[60rem] pb-14">
              <Tour
                address={has('domain') ? 'aula.tuinstitucion.pe' : `${mainDomain()}/tu-institucion`}
                topics={has('topics')}
                cover={landing.images.tour}
              />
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
            <Steps domain={has('domain')} />
            <Doors account={has('account')} domain={has('domain')} />
          </div>
        </section>
      )}

      {show('course') && (
        <section id="course" className={TINT}>
          <div className={WIDE}>
            <Label>{texts.course.label}</Label>
            <h2 className={`${H2} mb-6.5`}>{texts.course.title}</h2>
            <Course scorm={has('scorm')} />
          </div>
        </section>
      )}

      {show('solutions') && (
        // Con otra dirección, empieza en la institución que esa nombra
        <Solutions key={solutionAt(path)} landing={landing} first={solutionAt(path)} />
      )}

      {show('try') && (
        <section id="try" className={PLAIN}>
          <div className={WIDE}>
            <TryIt />
          </div>
        </section>
      )}

      {show('plans') && (
        <section id="plans" className={TINT}>
          <div className={`${WIDE} grid justify-items-center text-center`}>
            <Label>{texts.plans.label}</Label>
            <h2 className={`${H2} mb-5`}>{texts.plans.title}</h2>
            <Plans plans={landing.plans} ask={form} />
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

      {show('questions') && questions.length > 0 && (
        <section id="questions" className={TINT}>
          <div className={`${WIDE} grid gap-x-16 gap-y-6 @[820px]:grid-cols-2`}>
            <h2 className={H2}>{texts.questions}</h2>
            <div className="border-line divide-line divide-y border-y">
              {questions.map((question, i) => (
                <details key={i} className="group">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-4.5 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 break-words">{question.title}</span>
                    <span aria-hidden="true" className="text-2xl leading-none font-normal">
                      <span className="group-open:hidden">+</span>
                      <span className="hidden group-open:inline">−</span>
                    </span>
                  </summary>
                  <p className="text-muted pb-5 break-words whitespace-pre-line">{question.text}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {show('closing') && <Closing landing={landing} />}
    </>
  );
}

function Steps({ domain }: { domain: boolean }) {
  return (
    <ol className="mb-14 grid gap-7 @[560px]:grid-cols-2 @[820px]:grid-cols-4">
      {texts.steps.list(domain).map(([title, text], i) => (
        <li key={title}>
          <span
            aria-hidden="true"
            className="bg-site-plum mb-3.5 grid size-9 place-items-center rounded-full font-bold text-white"
          >
            {i + 1}
          </span>
          <h3 className="text-[1.3rem] leading-tight font-bold tracking-[-0.02em]">{title}</h3>
          <p className="text-muted mt-1.75">{text}</p>
        </li>
      ))}
    </ol>
  );
}

/** Quien contrata y quien aprende entran por lugares distintos. */
function Doors({ account, domain }: { account: boolean; domain: boolean }) {
  const { hire, learn } = texts.doors;
  const title = 'text-[1.3rem] leading-tight font-bold tracking-[-0.02em]';
  return (
    <div className="border-line grid overflow-hidden rounded-2xl border @[820px]:grid-cols-2">
      <div className="grid content-start gap-2.5 p-6 @[560px]:p-8">
        <Label className="text-brand-ink break-words">{mainDomain()}</Label>
        <h3 className={title}>{hire.title}</h3>
        <p className="text-muted">{hire.text}</p>
        <Ticks list={account ? hire.account : hire.list} className="text-muted gap-2.5" />
        <More to={pages.signIn} className="text-brand-ink justify-self-start">
          {account ? hire.enterAccount : hire.enter}
        </More>
      </div>
      <div className="bg-site-deep text-site-lilac grid content-start gap-2.5 p-6 @[560px]:p-8">
        <Label className="text-site-amber break-words">
          {domain ? 'aula.tuinstitucion.pe' : `${mainDomain()}/tu-institucion`}
        </Label>
        <h3 className={`${title} text-white`}>{learn.title}</h3>
        <p>{learn.text}</p>
        <Ticks list={learn.list} mark="text-site-amber" />
      </div>
    </div>
  );
}

function Course({ scorm }: { scorm: boolean }) {
  const [index, setIndex] = useState(0);
  const steps = texts.course.steps(scorm);
  const step = steps[index];
  if (!step) return null;
  return (
    <div className="grid items-center gap-x-16 gap-y-8 @[820px]:grid-cols-2">
      <div className="grid">
        {steps.map(({ name }, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className={`flex min-h-15 items-center gap-5 border-l-3 px-4.5 py-3.5 text-left text-lg ${i === index ? 'border-brand bg-surface font-bold' : 'border-line hover:bg-site-veil'}`}
          >
            <span aria-hidden="true" className="text-brand-ink font-semibold">
              0{i + 1}
            </span>
            {name}
          </button>
        ))}
      </div>
      <div className="bg-site-deep rounded-2xl p-4 @[560px]:p-8">
        <div
          aria-live="polite"
          className="border-t-site-amber bg-surface grid gap-2 rounded-lg border-t-5 p-5 @[560px]:p-7"
        >
          <Label>{texts.course.step(index + 1, steps.length)}</Label>
          <h3 className="text-[1.3rem] leading-tight font-bold tracking-[-0.02em]">{step.title}</h3>
          <p className="text-muted">{step.text}</p>
          <div className="[&_li]:border-site-hair mt-2.5 [&_li]:border-t [&_li]:pt-2.5">
            <Ticks list={step.list} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Solutions({
  landing,
  first,
}: {
  landing: Landing;
  first: (typeof SOLUTIONS)[number] | null;
}) {
  const [index, setIndex] = useState(SOLUTIONS.indexOf(first ?? 'school'));
  const kind = SOLUTIONS[index] ?? 'company';
  const { title, text, points } = solutionFor(kind, landing.ready);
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
            <Ticks list={points} mark="text-ink" />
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

/** El cierre de cada página: pedir la demostración. */
export function Closing({ landing }: { landing: Landing }) {
  const demo = opens(landing, 'demo');
  const plans = opens(landing, 'plans');
  if (!demo && !plans) return null;
  return (
    <section className="bg-site-plum py-16.5 text-white">
      <div className={`${WIDE} flex flex-wrap items-center justify-between gap-7.5`}>
        <div>
          <h2 className="max-w-[22ch] text-[clamp(1.7rem,3cqw,2.375rem)] leading-tight font-bold tracking-[-0.035em]">
            {texts.closing.title}
          </h2>
          <p className="text-site-lilac mt-3 max-w-[54ch]">{texts.closing.text}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {demo && <GoButton to={pages.demo}>{texts.demo}</GoButton>}
          {plans && (
            <GoButton to={pages.plans} look="line">
              {texts.plansLink}
            </GoButton>
          )}
        </div>
      </div>
    </section>
  );
}

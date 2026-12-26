import { type ReactNode, useState } from 'react';

import { mainDomain } from '../place';
import type { Entry, Landing } from './api';
import { opens, pages } from './pages';
import { GoButton, H2, Label, More, Ticks, WIDE } from './parts';
import { texts } from './texts';

const tones = { plain: '', tint: 'bg-site-mist', mint: 'bg-site-mint' };
export const H3 = 'text-[1.3rem] leading-tight font-bold tracking-[-0.02em]';
/** Un texto a la izquierda y algo al costado. */
export const TWO = 'grid items-center gap-x-16 gap-y-8 @[820px]:grid-cols-2';

/** Una franja de la página. */
export function Band({
  id,
  tone = 'plain',
  children,
}: {
  id?: string;
  tone?: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <section id={id} className={`scroll-mt-18 py-14.5 @[820px]:py-22 ${tones[tone]}`}>
      <div className={WIDE}>{children}</div>
    </section>
  );
}

/** La cabecera de cada página. Con `over`, lo que sigue sube encima de ella: el panel o el video. */
export function PageHead({
  label,
  title,
  description: text,
  over,
  children,
}: {
  label: string;
  title: string;
  description: string;
  over?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <>
      <section
        className={`bg-site-plum pt-12.5 text-white @[820px]:pt-19 print:hidden ${over ? 'pb-32.5' : 'pb-11.5 @[820px]:pb-16.5'}`}
      >
        <div className={WIDE}>
          <Label className="text-site-amber">{label}</Label>
          <h1 className="max-w-[20ch] text-[clamp(2.125rem,4.6cqw,3.625rem)] leading-[1.06] font-bold tracking-[-0.035em] text-balance break-words">
            {title}
          </h1>
          {text && <p className="text-site-lilac mt-4.5 max-w-[60ch] text-xl">{text}</p>}
          {children && <div className="mt-7 flex flex-wrap gap-2.5">{children}</div>}
        </div>
      </section>
      {over && <div className={`${WIDE} -mt-17.5 pb-5`}>{over}</div>}
    </>
  );
}

/** Tres ideas, una al lado de la otra. */
export function Ideas({ list }: { list: readonly (readonly [title: string, text: string])[] }) {
  return (
    <ul className="grid gap-9 @[820px]:grid-cols-3">
      {list.map(([title, text]) => (
        <li key={title}>
          <h3 className={H3}>{title}</h3>
          <p className="text-muted mt-1.75">{text}</p>
        </li>
      ))}
    </ul>
  );
}

/** Lo que ya se anuncia responde solo sus preguntas; las demás las escribe el equipo. */
export const allQuestions = (landing: Landing): Entry[] => [
  ...(['moodle', 'scorm', 'domain', 'export'] as const)
    .filter((what) => landing.ready.includes(what))
    .map((what) => texts.promised[what]),
  ...landing.questions,
];

export function Questions({
  title = texts.questions,
  list,
  tone = 'plain',
}: {
  title?: string;
  list: Entry[];
  tone?: keyof typeof tones;
}) {
  if (list.length === 0) return null;
  return (
    <Band id="questions" tone={tone}>
      <div className="grid gap-x-16 gap-y-6 @[820px]:grid-cols-2">
        <h2 className={H2}>{title}</h2>
        <div className="border-line divide-line divide-y border-y">
          {list.map((question, i) => (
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
    </Band>
  );
}

export function Steps({ landing }: { landing: Landing }) {
  return (
    <ol className="grid gap-7 @[560px]:grid-cols-2 @[820px]:grid-cols-4">
      {texts.steps.list(landing.ready.includes('domain')).map(([title, text], i) => (
        <li key={title}>
          <span
            aria-hidden="true"
            className="bg-site-plum mb-3.5 grid size-9 place-items-center rounded-full font-bold text-white"
          >
            {i + 1}
          </span>
          <h3 className={H3}>{title}</h3>
          <p className="text-muted mt-1.75">{text}</p>
        </li>
      ))}
    </ol>
  );
}

/** La dirección de muestra: con dominio propio o la que hoy recibe cada institución. */
export const sampleAddress = (landing: Landing) =>
  landing.ready.includes('domain') ? 'aula.tuinstitucion.pe' : `${mainDomain()}/tu-institucion`;

/** Quien contrata y quien aprende entran por lugares distintos. */
export function Doors({ landing }: { landing: Landing }) {
  const { hire, learn } = texts.doors;
  const account = landing.ready.includes('account');
  return (
    <div className="border-line bg-surface grid overflow-hidden rounded-2xl border @[820px]:grid-cols-2">
      <div className="grid content-start gap-2.5 p-6 @[560px]:p-8">
        <Label className="text-brand-ink break-words">{mainDomain()}</Label>
        <h3 className={H3}>{hire.title}</h3>
        <p className="text-muted">{hire.text}</p>
        <Ticks list={account ? hire.account : hire.list} className="text-muted gap-2.5" />
        <More to={pages.signIn} className="text-brand-ink justify-self-start">
          {account ? hire.enterAccount : hire.enter}
        </More>
      </div>
      <div className="bg-site-deep text-site-lilac grid content-start gap-2.5 p-6 @[560px]:p-8">
        <Label className="text-site-amber break-words">{sampleAddress(landing)}</Label>
        <h3 className={`${H3} text-white`}>{learn.title}</h3>
        <p>{learn.text}</p>
        <Ticks list={learn.list} mark="text-site-amber" />
      </div>
    </div>
  );
}

/** Una hoja sobre fondo ciruela. */
export function Sheet({ children }: { children: ReactNode }) {
  return (
    <div className="bg-site-deep rounded-2xl p-4 @[560px]:p-8">
      <div
        aria-live="polite"
        className="border-t-site-amber bg-surface grid gap-2 rounded-lg border-t-5 p-5 @[560px]:p-7"
      >
        {children}
      </div>
    </div>
  );
}

/** Del primer módulo al certificado, paso a paso. */
export function Course({ landing }: { landing: Landing }) {
  const [index, setIndex] = useState(0);
  const steps = texts.course.steps(landing.ready.includes('scorm'));
  const step = steps[index];
  if (!step) return null;
  return (
    <div className={TWO}>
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
      <Sheet>
        <Label>{texts.course.step(index + 1, steps.length)}</Label>
        <h3 className={H3}>{step.title}</h3>
        <p className="text-muted">{step.text}</p>
        <div className="[&_li]:border-site-hair mt-2.5 [&_li]:border-t [&_li]:pt-2.5">
          <Ticks list={step.list} />
        </div>
      </Sheet>
    </div>
  );
}

/** El cierre de cada página: pedir la demostración. */
export function Closing({
  landing,
  title = texts.closing.title,
}: {
  landing: Landing;
  title?: string;
}) {
  const demo = opens(landing, 'demo');
  const plans = opens(landing, 'plans');
  if (!demo && !plans) return null;
  return (
    <section className="bg-site-plum py-16.5 text-white">
      <div className={`${WIDE} flex flex-wrap items-center justify-between gap-7.5`}>
        <div>
          <h2 className="max-w-[22ch] text-[clamp(1.7rem,3cqw,2.375rem)] leading-tight font-bold tracking-[-0.035em]">
            {title}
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

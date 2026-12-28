import { Check } from 'lucide-react';

import type { Tariff } from '../ai/api';
import { texts as aiTexts } from '../ai/texts';
import { soles } from '../leads/look';
import type { Landing } from './api';
import {
  allQuestions,
  Band,
  Closing,
  Course,
  Doors,
  H3,
  Ideas,
  PageHead,
  Questions,
  Steps,
} from './blocks';
import { comparePlans } from './compare';
import { opens, pages, shows } from './pages';
import { pageTexts } from './pageTexts';
import { Panel } from './Panel';
import { Go, GoButton, H2, Label, Ticks } from './parts';
import { Plans } from './Plans';
import { texts } from './texts';
import { Movie } from './tour/Movie';
import { movieFor } from './tour/movies';
import { TryIt } from './TryIt';

export interface PageProps {
  landing: Landing;
  title: string;
  description: string;
}

/** De la contratación a la primera clase, y quién le paga a quién. */
export function HowPage({ landing, ...head }: PageProps) {
  const t = pageTexts.how;
  return (
    <>
      <PageHead label={texts.nav.how} {...head} />
      <Band>
        <Steps landing={landing} />
      </Band>
      <Band tone="tint">
        <Label>{t.doors}</Label>
        <h2 className={`${H2} mb-6.5 max-w-[24ch]`}>{t.doorsTitle}</h2>
        <Doors landing={landing} />
      </Band>
      <Band>
        <Label>{t.pay}</Label>
        <h2 className={`${H2} mb-6.5`}>{t.payTitle}</h2>
        <Ideas list={t.payList as [string, string][]} />
      </Band>
      <Band tone="tint">
        <Label>{texts.course.label}</Label>
        <h2 className={`${H2} mb-6.5`}>{texts.course.title}</h2>
        <Course landing={landing} />
      </Band>
      <Questions list={allQuestions(landing)} />
      <Closing landing={landing} />
    </>
  );
}

/** Todo lo que incluye, por grupos. */
export function PlatformPage({ landing, ...head }: PageProps) {
  const t = pageTexts.platform;
  return (
    <>
      <PageHead
        label={texts.nav.platform}
        {...head}
        over={<Panel kind="higher" ready={landing.ready} />}
      >
        <GoButton to={pages.activities}>{pageTexts.solution.try}</GoButton>
        {opens(landing, 'demo') && (
          <GoButton to={pages.demo} look="line">
            {texts.demo}
          </GoButton>
        )}
      </PageHead>
      <Band>
        <div className="grid gap-x-9 gap-y-11 @[560px]:grid-cols-2 @[980px]:grid-cols-3">
          {t.groups(landing).map(([name, list]) => (
            <section key={name}>
              <h2 className={`${H3} border-site-plum mb-3.5 border-b-2 pb-3`}>{name}</h2>
              <Ticks list={list} />
            </section>
          ))}
        </div>
      </Band>
      <Band tone="tint">
        <Label>{t.look}</Label>
        <h2 className={`${H2} mb-6.5 max-w-[24ch]`}>{t.lookTitle}</h2>
        <Ideas list={t.looks as [string, string][]} />
      </Band>
      <Band>
        <TryIt kinds={landing.kinds} />
      </Band>
      <Closing landing={landing} />
    </>
  );
}

export function VideosPage({ landing, ...head }: PageProps) {
  return (
    <>
      <PageHead
        label={texts.nav.videos}
        {...head}
        over={
          <>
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
          </>
        }
      />
      <Band>
        <ul className="grid gap-9 @[560px]:grid-cols-2 @[980px]:grid-cols-3">
          {(['topics', 'course', 'exam', 'badge'] as const).map((name) => (
            <li key={name} className="grid content-start gap-3.5">
              <Movie name={name} landing={landing} small />
              <h2 className={H3}>{movieFor(name, landing).title}</h2>
            </li>
          ))}
        </ul>
      </Band>
      <Closing landing={landing} />
    </>
  );
}

/** Lo que cuesta crear con IA: los paquetes y en qué se gastan. */
function CreditsBand({
  credits: { packs, tariffs },
}: {
  credits: NonNullable<Landing['credits']>;
}) {
  const t = pageTexts.plans.credits;
  return (
    <Band>
      <h2 className={`${H2} mb-3`}>{t.title}</h2>
      <p className="max-w-[62ch]">{t.about}</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-3">
        {packs.map((p) => (
          <li
            key={`${String(p.credits)}-${String(p.valid_months)}`}
            className="border-line grid content-start gap-1 rounded-2xl border p-5"
          >
            <span className="font-semibold">{t.pack(p.credits)}</span>
            <strong className="text-3xl font-bold tabular-nums">{soles(String(p.price))}</strong>
            <span className="text-muted">
              {t.each(`S/ ${(p.price / p.credits).toFixed(2)}`, p.valid_months)}
            </span>
          </li>
        ))}
      </ul>
      <h3 className={`${H3} mt-8 mb-2`}>{t.spent}</h3>
      <ul className="divide-line border-line max-w-2xl divide-y border-y">
        {Object.entries(aiTexts.tariff).map(([code, [name]]) => (
          <li key={code} className="flex justify-between gap-4 py-2.5">
            <span>{name}</span>
            <span className="shrink-0 tabular-nums">{t.cost(tariffs[code as keyof Tariff])}</span>
          </li>
        ))}
      </ul>
      <p className="text-muted mt-3">{t.free}</p>
    </Band>
  );
}

export function PlansPage({ landing, ...head }: PageProps) {
  const t = pageTexts.plans;
  const { plans } = landing;
  const rows = plans.length > 1 ? comparePlans(plans) : [];
  return (
    <>
      <PageHead label={texts.nav.plans} {...head} />
      <Band>
        <div className="grid justify-items-center text-center">
          <Plans plans={plans} landing={landing} />
        </div>
      </Band>
      {rows.length > 0 && (
        <Band tone="tint">
          <h2 className={`${H2} mb-6.5`}>{t.compare}</h2>
          <div
            className="relative overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label={t.compare}
          >
            <table className="w-full min-w-150">
              <thead>
                <tr className="text-muted text-left text-[0.94rem]">
                  <th scope="col" className="p-3 font-semibold">
                    {t.what}
                  </th>
                  {plans.map((plan, i) => (
                    <th key={i} scope="col" className="p-3 text-center font-semibold">
                      {plan.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name} className="border-line border-t">
                    <th scope="row" className="p-3 text-left font-normal">
                      {row.name}
                    </th>
                    {row.cells.map((cell, i) => (
                      <td key={i} className="p-3 text-center tabular-nums">
                        {cell === true ? (
                          <>
                            <Check
                              aria-hidden="true"
                              strokeWidth={3}
                              className="text-site-leaf mx-auto size-5"
                            />
                            <span className="sr-only">{t.yes}</span>
                          </>
                        ) : (
                          cell || <span className="text-muted">{t.no}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {opens(landing, 'contact') && (
            <p className="mt-4">
              {t.more}{' '}
              <Go to={pages.contact} className="text-brand-ink font-semibold underline">
                {t.talk}
              </Go>
            </p>
          )}
        </Band>
      )}
      {landing.credits && shows(landing, 'credits') && <CreditsBand credits={landing.credits} />}
      <Questions title={t.questions} list={landing.plan_questions} />
      <Closing landing={landing} />
    </>
  );
}

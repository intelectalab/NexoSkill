import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Cover } from '../courses/Cover';
import type { Institution } from '../institution/api';
import { askInstitution } from '../leads/api';
import { AskForm } from '../leads/AskForm';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { NameTag } from '../ui/NameTag';
import { plain } from '../ui/plain';
import { RichText } from '../ui/RichText';
import { TextFiles } from '../ui/text/place';
import { useLoad } from '../ui/useLoad';
import { eachPart, money, shop, type WebBundle, type WebCourse } from './api';
import { PlanDetail } from './PlanDetail';
import { texts } from './texts';

const t = texts.web.page;
const box = 'border-line bg-surface grid content-start gap-3 rounded-2xl border-2 p-5';
interface Asking {
  title: string;
  product: { id: string; bundle: boolean } | null;
}

/** Los cursos y sus precios, para quien todavía no tiene cuenta. */
export function WebPage({ institution }: { institution: Institution }) {
  const say = useSay();
  const [page, error] = useLoad(shop.web, 'web');
  const [asking, setAsking] = useState<Asking | null>(null);
  useEffect(() => {
    document.title = `${say(t.title)} · ${institution.name}`;
  }, [say, institution.name]);
  const ask = (item: { id: string; title: string }, bundle: boolean) =>
    setAsking({ title: t.askAbout(item.title), product: { id: item.id, bundle } });
  return (
    <main className="mx-auto grid max-w-5xl gap-8 px-4 py-8 sm:py-12">
      <a href={hrefOf('/')} className="flex min-h-11 items-center gap-2 justify-self-start">
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.signIn}
      </a>
      <div className="justify-self-start">
        <NameTag title={institution.name} logo={institution.logo} />
      </div>
      <Loaded value={page} error={error}>
        {({ photo, intro, whatsapp, courses, bundles, plans }) => (
          <>
            <header className={`grid items-center gap-8 ${photo ? 'md:grid-cols-2' : ''}`}>
              <div className="grid gap-4">
                <h1 className="text-4xl font-bold text-balance">{say(t.title)}</h1>
                {intro && (
                  <TextFiles value="/api/v1/web/files/">
                    <div className="max-w-prose text-lg">
                      <RichText text={intro} />
                    </div>
                  </TextFiles>
                )}
                <div className="flex flex-wrap items-center gap-4">
                  <Button onClick={() => setAsking({ title: t.ask, product: null })}>
                    {t.ask}
                  </Button>
                  {whatsapp && (
                    <a
                      href={`https://wa.me/${whatsapp}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-11 items-center font-semibold underline"
                    >
                      {t.whatsapp}
                    </a>
                  )}
                </div>
              </div>
              {photo && (
                <img src={photo} alt="" className="aspect-[3/2] w-full rounded-2xl object-cover" />
              )}
            </header>
            {courses.length + bundles.length + plans.length === 0 && (
              <p className="text-lg">{say(t.empty)}</p>
            )}
            <CourseCards
              title={say(texts.catalog.featured)}
              courses={courses.filter((c) => c.featured)}
              onAsk={ask}
            />
            {plans.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{texts.catalog.plans}</h2>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {plans.map((plan) => (
                    <li key={plan.id} className={box}>
                      <PlanDetail plan={plan} />
                      <Button
                        look="plain"
                        className="justify-self-start"
                        aria-label={`${t.want}: ${plan.title}`}
                        onClick={() => ask(plan, false)}
                      >
                        {t.want}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {bundles.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{texts.catalog.bundles}</h2>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {bundles.map((bundle) => (
                    <li key={bundle.id} className={box}>
                      <h3 className="font-display text-xl font-bold break-words">{bundle.title}</h3>
                      {bundle.summary && <p className="text-muted break-words">{bundle.summary}</p>}
                      <ul className="grid list-disc gap-1 pl-5">
                        {bundle.courses.map((course) => (
                          <li key={course} className="break-words">
                            {course}
                          </li>
                        ))}
                      </ul>
                      <Price item={bundle} onAsk={() => ask(bundle, true)} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <CourseCards
              title={
                courses.some((c) => c.featured)
                  ? say(texts.catalog.others)
                  : bundles.length + plans.length > 0
                    ? say(texts.catalog.single)
                    : null
              }
              courses={courses.filter((c) => !c.featured)}
              onAsk={ask}
            />
          </>
        )}
      </Loaded>
      {asking && (
        <Dialog title={asking.title} onClose={() => setAsking(null)}>
          <AskForm send={(lead) => askInstitution(lead, asking.product)} />
        </Dialog>
      )}
    </main>
  );
}

/** Las tarjetas de los cursos, con su portada y su precio. */
function CourseCards({
  title,
  courses,
  onAsk,
}: {
  title: string | null;
  courses: WebCourse[];
  onAsk: (course: WebCourse, bundle: boolean) => void;
}) {
  if (courses.length === 0) return null;
  return (
    <section className="grid gap-3">
      {title && <h2 className="text-2xl font-bold">{title}</h2>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {courses.map((course) => (
          <li key={course.id} className={box}>
            <Cover course={course} />
            {course.summary && (
              <p className="text-muted line-clamp-6 break-words">{plain(course.summary)}</p>
            )}
            {course.sections.length > 0 && (
              <details>
                <summary className="min-h-11 cursor-pointer content-center font-semibold">
                  {texts.catalog.content}
                </summary>
                <ul className="grid gap-2 pb-2">
                  {course.sections.map((section, i) => (
                    <li key={i} className="break-words">
                      {section.title}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {course.free > 0 && <p>{texts.catalog.free(course.free)}</p>}
            <Price item={course} closed={course.closed} onAsk={() => onAsk(course, false)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Price({
  item,
  closed = null,
  onAsk,
}: {
  item: WebCourse | WebBundle;
  /** Por qué no recibe a nadie más. */
  closed?: string | null | undefined;
  onAsk: () => void;
}) {
  return (
    <div className="grid justify-items-start gap-2 self-end">
      <span className="text-2xl font-bold">{money(item.price)}</span>
      {item.parts > 1 && (
        <span>{texts.catalog.upTo(item.parts, money(eachPart(item.price, item.parts)[0]))}</span>
      )}
      {closed && <span className="font-semibold">{closed}</span>}
      <Button look="plain" aria-label={`${t.want}: ${item.title}`} onClick={onAsk}>
        {t.want}
      </Button>
    </div>
  );
}

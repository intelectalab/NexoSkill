import { Empty } from '../ui/Empty';
import { type ReactNode, useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { Cover } from '../courses/Cover';
import { PathsLink } from '../courses/MyPaths';
import { Enroll } from '../courses/OpenCourses';
import { Tag } from '../participation/common';
import { asApiError } from '../http';
import { navigate, useOpening } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  type Catalog as CatalogData,
  type CatalogBundle,
  type CatalogCourse,
  eachPart,
  money,
  type PlanOffer,
  shop,
} from './api';
import { Buy, type Buying } from './Buy';
import { Explore } from './Explore';
import { PlanDetail } from './PlanDetail';
import { texts as moduleTexts } from './moduleTexts';
import { texts } from './texts';

const t = texts.catalog;
const link = 'text-brand-ink inline-flex min-h-11 items-center font-semibold';
const box = 'border-line bg-surface grid content-start gap-3 rounded-2xl border-2 p-5';

/** Los demás de esas categorías siguen abajo, en el catálogo completo. */
const MOST_FOR_YOU = 6;

/** Qué quiere estudiar: se guarda al elegirlo. */
function Interest({
  interest,
  onChosen,
}: {
  interest: NonNullable<CatalogData['interest']>;
  onChosen: (next: CatalogData) => void;
}) {
  const [choice, setChoice] = useState(interest.mine);
  const [problem, setProblem] = useState<string>();
  const pick = (next: string | null) => {
    setChoice(next);
    setProblem(undefined);
    shop.chooseInterest(next).then(onChosen, (e: unknown) => {
      setChoice(interest.mine);
      setProblem(asApiError(e).message);
    });
  };
  return (
    <div className="max-w-md">
      <Select
        label={interest.name}
        options={{
          '': t.noInterest,
          ...Object.fromEntries(interest.choices.map((c) => [`=${c}`, c])),
        }}
        value={choice === null ? '' : `=${choice}`}
        error={problem}
        onChange={(e) => pick(e.target.value.slice(1) || null)}
      />
    </div>
  );
}

/** Lo que el alumno puede comprar. Con `area`, solo los cursos de esa categoría. */
export function Catalog({ area = null }: { area?: string | null }) {
  const say = useSay();
  const [shown, error, setShown] = useLoad(shop.catalog, 'catalog');
  const [taking, setTaking] = useState<PlanOffer | null>(null);
  const [buying, setBuying] = useState<Buying | null>(null);
  // Vuelve de la página pública a la compra que había empezado
  useOpening(shown !== null, (id) => {
    const course = shown?.data.find((c) => c.id === id);
    if (course?.order) navigate('/catalogo/compras');
    else if (course && !course.enrolled && !course.closed && course.with_key == null)
      setBuying({ ...course, bundle: false });
  });
  return (
    <section className="grid gap-6">
      {area === null && (
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid min-w-0 flex-1 basis-72 gap-2">
            <PageTitle>{say(t.title)}</PageTitle>
            <PageNote>{say(t.about)}</PageNote>
          </div>
          <div className="flex flex-wrap gap-x-6">
            <PathsLink />
            <Link to="/catalogo/compras" className={link}>
              {t.purchases}
            </Link>
          </div>
        </header>
      )}
      <Loaded value={shown} error={error}>
        {({ data, bundles, plans, subscription, interest, for_you = [] }) => (
          <>
            {area === null && interest && data.length > 0 && (
              <Interest key={interest.mine ?? ''} interest={interest} onChosen={setShown} />
            )}
            {area === null && for_you.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{t.forYou}</h2>
                <p className="text-muted -mt-2">{t.forYouWhy(interest?.mine ?? '')}</p>
                <ul className="grid gap-4 sm:grid-cols-2">
                  {data
                    .filter((course) => for_you.includes(course.id))
                    .slice(0, MOST_FOR_YOU)
                    .map((course) => (
                      <Course key={course.id} course={course} onBuy={setBuying} />
                    ))}
                </ul>
              </section>
            )}
            {data.length + bundles.length + plans.length === 0 && <Empty>{say(t.empty)}</Empty>}
            {area === null && plans.length > 0 && (
              <Group title={t.plans}>
                {plans.map((plan) => (
                  <li key={plan.id} className={box}>
                    <PlanDetail plan={plan} />
                    {subscription === null ? (
                      <Button
                        className="justify-self-start"
                        aria-label={`${t.subscribe}: ${plan.title}`}
                        onClick={() => setTaking(plan)}
                      >
                        {t.subscribe}
                      </Button>
                    ) : subscription.plan_id === plan.id ? (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        {subscription.active && <Tag>{t.yourPlan}</Tag>}
                        <Link to="/catalogo/compras" className={link}>
                          {subscription.active ? t.seePlan : t.pay}
                        </Link>
                      </div>
                    ) : subscription.active ? (
                      <p className="text-muted">{t.onePlan}</p>
                    ) : (
                      <Button
                        look="plain"
                        className="justify-self-start"
                        aria-label={`${t.subscribe}: ${plan.title}`}
                        onClick={() => setTaking(plan)}
                      >
                        {t.subscribe}
                      </Button>
                    )}
                  </li>
                ))}
              </Group>
            )}
            {area === null && bundles.length > 0 && (
              <Group title={t.bundles}>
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
                    <Offer item={bundle} bundle onBuy={setBuying} />
                  </li>
                ))}
              </Group>
            )}
            {data.length > 0 && (
              <Explore
                courses={data}
                area={area}
                order={shown?.areas ?? []}
                card={(course) => <Course key={course.id} course={course} onBuy={setBuying} />}
              />
            )}
          </>
        )}
      </Loaded>
      {buying && <Buy item={buying} onClose={() => setBuying(null)} />}
      {taking && (
        <Confirm
          title={t.subscribeTitle(taking.title)}
          detail={say(t.subscribeDetail(money(taking.price)))}
          action={t.buyYes}
          onConfirm={async () => {
            await shop.subscribe(taking.id);
            navigate('/catalogo/compras');
          }}
          onClose={() => setTaking(null)}
        />
      )}
    </section>
  );
}

function Course({ course, onBuy }: { course: CatalogCourse; onBuy: (item: Buying) => void }) {
  return (
    <li className={box}>
      <Cover course={course} />
      {course.summary && (
        <p className="text-muted line-clamp-6 break-words">{plain(course.summary)}</p>
      )}
      {course.sections.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            {t.content}
          </summary>
          <ul className="grid gap-2 pb-2">
            {course.sections.map((section, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span className="min-w-0 break-words">{section.title}</span>
                <span className="text-muted shrink-0">{t.count(section.items)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Trial course={course} />
      <Offer item={course} bundle={false} onBuy={onBuy} />
    </li>
  );
}

function Group({ title, children }: { title: string | null; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      {title && <h2 className="text-2xl font-bold">{title}</h2>}
      <ul className="grid gap-4 sm:grid-cols-2">{children}</ul>
    </section>
  );
}

/** Conocerlo antes de comprarlo. Quien ya está dentro no tiene nada que probar. */
function Trial({ course }: { course: CatalogCourse }) {
  const path = `/cursos/${course.id}`;
  const start = useSubmit(async () => {
    await shop.tryOut(course.id);
    navigate(path);
  });
  if (course.enrolled || (course.closed && !course.trial) || (course.free === 0 && !course.trial))
    return null;
  return (
    <div className="grid gap-2">
      {start.message && <Notice>{start.message}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="min-w-0 flex-1 basis-32">{course.free > 0 && t.free(course.free)}</span>
        {course.trial ? (
          <Link to={path} className={link} aria-label={`${t.keepTrying}: ${course.title}`}>
            {t.keepTrying}
          </Link>
        ) : (
          <Button
            look="plain"
            disabled={start.busy}
            aria-label={`${t.tryOut}: ${course.title}`}
            onClick={start.run}
          >
            {t.tryOut}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Lleno: en vez de comprar, puede pedir que le avisen. */
function Wait({ course, says }: { course: CatalogCourse; says: string | null }) {
  const [place, setPlace] = useState(course.waiting ?? null);
  const form = useSubmit(async () => {
    if (place !== null) {
      await shop.leaveWait(course.id);
      setPlace(null);
      return;
    }
    const { data } = await shop.wait(course.id);
    setPlace(data.find((c) => c.id === course.id)?.waiting ?? null);
  });
  const action = place === null ? t.tellMe : t.leaveWait;
  return (
    <div className="grid basis-full justify-items-start gap-2">
      <span role="status" className="font-semibold">
        {place === null ? says : t.waiting(place)}
      </span>
      {(form.message ?? form.fields.course) && (
        <Notice>{form.message ?? form.fields.course}</Notice>
      )}
      <Button
        look="plain"
        disabled={form.busy}
        aria-label={`${action}: ${course.title}`}
        onClick={form.run}
      >
        {action}
      </Button>
    </div>
  );
}

function Free({ course, withKey }: { course: CatalogCourse; withKey: boolean }) {
  const [waits, setWaits] = useState((course.waiting ?? null) !== null);
  return (
    <div className="grid gap-2">
      <span className="text-2xl font-bold">{t.gratis}</span>
      <Enroll
        course={{ ...course, with_key: withKey }}
        closed={course.closed ?? null}
        full={course.full ?? false}
        waits={waits}
        onWait={() => setWaits(true)}
      />
    </div>
  );
}

function Offer({
  item,
  bundle,
  onBuy,
}: {
  item: CatalogCourse | CatalogBundle;
  bundle: boolean;
  onBuy: (item: Buying) => void;
}) {
  const say = useSay();
  const closed = 'closed' in item ? item.closed : null;
  const plan = 'modules' in item ? item.modules : null;
  // Con cuotas por pagar se sigue viendo cómo pagarlas, aunque ya esté dentro
  if (item.enrolled && item.order === null)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tag>{say(bundle ? t.inBundle : t.inside)}</Tag>
        <Link to={bundle ? '/cursos' : `/cursos/${item.id}`} className={link}>
          {t.enter}
        </Link>
      </div>
    );
  if ('with_key' in item && item.with_key != null)
    return <Free course={item} withKey={item.with_key} />;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="grid">
        <span className="text-2xl font-bold">
          {plan ? moduleTexts.from(money(plan.start)) : money(item.price)}
        </span>
        {plan && (
          <>
            <span>{moduleTexts.toStart}</span>
            <span className="text-muted">
              {moduleTexts.whole(money(plan.total), item.parts - 1)}
            </span>
          </>
        )}
        {!plan && item.parts > 1 && (
          <span>{t.upTo(item.parts, money(eachPart(item.price, item.parts)[0]))}</span>
        )}
      </span>
      {item.order === null && 'full' in item && item.full ? (
        <Wait course={item} says={closed ?? null} />
      ) : item.order === null && closed ? (
        <span className="basis-full font-semibold">{closed}</span>
      ) : item.order === null ? (
        <Button
          aria-label={`${t.buy}: ${item.title}`}
          onClick={() =>
            onBuy({
              id: item.id,
              title: item.title,
              price: item.price,
              parts: item.parts,
              bundle,
              modules: plan,
            })
          }
        >
          {t.buy}
        </Button>
      ) : (
        <Link to="/catalogo/compras" className={link}>
          {item.order.status === 'REVIEW' ? t.review : t.pay}
        </Link>
      )}
    </div>
  );
}

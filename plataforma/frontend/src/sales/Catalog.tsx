import { useState } from 'react';

import { Cover } from '../courses/Cover';
import { Tag } from '../participation/common';
import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type CatalogCourse, money, shop } from './api';
import { texts } from './texts';

const t = texts.catalog;
const link = 'text-brand-ink inline-flex min-h-11 items-center font-semibold';

/** Lo que el alumno puede comprar. */
export function Catalog() {
  const say = useSay();
  const [list, error] = useLoad(shop.catalog, 'catalog');
  const [buying, setBuying] = useState<CatalogCourse | null>(null);
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid min-w-0 flex-1 basis-72 gap-2">
          <h1 className="text-4xl font-bold">{say(t.title)}</h1>
          <p className="text-muted max-w-prose text-lg">{say(t.about)}</p>
        </div>
        <Link to="/catalogo/compras" className={link}>
          {t.purchases}
        </Link>
      </header>
      <Loaded value={list} error={error}>
        {(courses) =>
          courses.length === 0 ? (
            <p className="text-lg">{say(t.empty)}</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {courses.map((course) => (
                <li
                  key={course.id}
                  className="border-line bg-surface grid content-start gap-3 rounded-2xl border-2 p-5"
                >
                  <Cover id={course.id} title={course.title} cover={course.cover} />
                  {course.summary && <p className="text-muted break-words">{course.summary}</p>}
                  {course.sections.length > 0 && (
                    <details>
                      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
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
                  <Offer course={course} onBuy={() => setBuying(course)} />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {buying && (
        <Confirm
          title={t.buyTitle(buying.title)}
          detail={t.buyDetail(money(buying.price))}
          action={t.buyYes}
          onConfirm={async () => {
            await shop.buy(buying.id);
            navigate('/catalogo/compras');
          }}
          onClose={() => setBuying(null)}
        />
      )}
    </section>
  );
}

function Offer({ course, onBuy }: { course: CatalogCourse; onBuy: () => void }) {
  const say = useSay();
  if (course.enrolled)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tag>{say(t.inside)}</Tag>
        <Link to={`/cursos/${course.id}`} className={link}>
          {t.enter}
        </Link>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-2xl font-bold">{money(course.price)}</span>
      {course.order === null ? (
        <Button aria-label={`${t.buy}: ${course.title}`} onClick={onBuy}>
          {t.buy}
        </Button>
      ) : (
        <Link to="/catalogo/compras" className={link}>
          {course.order.status === 'REVIEW' ? t.review : t.pay}
        </Link>
      )}
    </div>
  );
}

import { Mail, Phone } from 'lucide-react';
import { useRef } from 'react';

import { askNexoSkill } from '../leads/api';
import { AskForm } from '../leads/AskForm';
import { texts as leads } from '../leads/texts';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { Ring } from '../ui/Pen';
import type { Landing } from './api';
import { PostCards } from './BlogPage';
import { Finder } from './Finder';
import { BOOK_PATH } from '../support/texts';
import { texts } from './texts';
import { TryIt } from './TryIt';

const LINK = 'flex min-h-11 items-center px-3 no-underline hover:underline';
/** Título a la izquierda y lo que se usa a la derecha. */
const SPLIT = 'mx-auto grid max-w-6xl gap-x-14 gap-y-8 px-5 @3xl:px-8 @4xl:grid-cols-[4fr_7fr]';

/** El tamaño depende del sitio que tenga y no de la pantalla: así también sirve de vista previa. */
export function LandingView({ landing }: { landing: Landing }) {
  const { plans, questions, quotes, form } = landing;
  const { title, subtitle, notice, features, contact_email: email, contact_phone: phone } = landing;
  const field = useRef<HTMLInputElement>(null);
  const signIn = () => {
    field.current?.scrollIntoView({ block: 'center' });
    field.current?.focus({ preventScroll: true });
  };
  const contact = email ?? phone;
  return (
    <div className="bg-surface text-ink @container min-h-full">
      {notice && (
        <p className="bg-warn-soft text-warn px-4 py-3 text-center font-semibold text-balance">
          {notice}
        </p>
      )}
      <header className="bg-surface sticky top-0 z-10">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-5 py-3 @3xl:px-8">
          <p className="font-display mr-auto text-2xl font-black">{texts.brand}</p>
          <nav aria-label={texts.menu} className="hidden gap-2 @2xl:flex">
            {features.length > 0 && (
              <a href="#conoce" className={LINK}>
                {texts.more}
              </a>
            )}
            {plans.length > 0 && (
              <a href="#planes" className={LINK}>
                {texts.plans}
              </a>
            )}
            {landing.posts.length > 0 && (
              <a href="/blog" className={LINK}>
                {texts.blog.title}
              </a>
            )}
            {(contact !== null || form) && (
              <a href={form ? '#escribe' : '#contacto'} className={LINK}>
                {texts.contact}
              </a>
            )}
          </nav>
          <Button onClick={signIn}>{texts.signIn}</Button>
        </div>
      </header>

      <div className={`${SPLIT} items-center pt-8 pb-16 @4xl:pt-12`}>
        <div className="grid gap-5">
          <h1 className="text-5xl leading-none font-black text-balance break-words @5xl:text-6xl">
            {title}
          </h1>
          {subtitle && <p className="max-w-[40ch] text-xl">{subtitle}</p>}
        </div>
        <TryIt />
      </div>

      <section className="bg-soft">
        <div className={`${SPLIT} py-12`}>
          <h2 className="text-4xl font-bold text-balance">{texts.enter}</h2>
          <Finder doors={landing.institutions} field={field} />
        </div>
      </section>

      <section className={`${SPLIT} items-center py-16`}>
        <div className="grid gap-4">
          <h2 className="text-4xl font-bold text-balance">{texts.teachers.title}</h2>
          <p className="max-w-[42ch]">{texts.teachers.text}</p>
        </div>
        <Marks />
      </section>

      {landing.image !== null && (
        <img src={hrefOf(landing.image)} alt="" className="max-h-[30rem] w-full object-cover" />
      )}

      <div className="mx-auto grid max-w-6xl gap-14 px-5 pt-12 pb-6 @3xl:px-8">
        {features.length > 0 && (
          <section
            id="conoce"
            className="grid scroll-mt-24 gap-x-14 gap-y-6 @4xl:grid-cols-[4fr_7fr]"
          >
            <h2 className="text-4xl font-bold text-balance">{landing.features_title}</h2>
            <dl className="divide-line border-line divide-y border-y">
              {features.map((feature, i) => (
                <div key={i} className="grid gap-x-8 gap-y-1 py-4 @2xl:grid-cols-[2fr_3fr]">
                  <dt className="font-display text-xl font-bold break-words">{feature.title}</dt>
                  {feature.text && <dd className="break-words">{feature.text}</dd>}
                </div>
              ))}
            </dl>
          </section>
        )}

        {plans.length > 0 && (
          <section id="planes" className="grid scroll-mt-24 gap-6">
            <h2 className="text-4xl font-bold">{texts.plans}</h2>
            <ul className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
              {plans.map((plan, i) => (
                <li
                  key={i}
                  className="border-line bg-surface grid content-start gap-3 rounded-2xl border p-6"
                >
                  <h3 className="text-xl font-bold break-words">{plan.title}</h3>
                  <p className="text-2xl font-bold break-words">{plan.price}</p>
                  {plan.text && <p className="break-words whitespace-pre-line">{plan.text}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {quotes.length > 0 && (
          <section className="grid gap-6">
            <h2 className="text-4xl font-bold text-balance">{texts.quotes}</h2>
            <ul className="grid gap-6 @2xl:grid-cols-2">
              {quotes.map((quote, i) => (
                <li key={i}>
                  <figure className="grid gap-2">
                    <blockquote className="text-lg break-words">«{quote.text}»</blockquote>
                    <figcaption className="text-muted break-words">{quote.title}</figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </section>
        )}

        {questions.length > 0 && (
          <section className="grid gap-4">
            <h2 className="text-4xl font-bold">{texts.questions}</h2>
            <div className="border-line divide-line max-w-3xl divide-y border-y">
              {questions.map((question, i) => (
                <details key={i}>
                  <summary className="min-h-14 cursor-pointer py-4 text-lg font-semibold break-words">
                    {question.title}
                  </summary>
                  <p className="max-w-prose pb-5 break-words whitespace-pre-line">
                    {question.text}
                  </p>
                </details>
              ))}
            </div>
          </section>
        )}

        {landing.posts.length > 0 && (
          <section className="grid gap-6">
            <h2 className="text-4xl font-bold">{texts.latest}</h2>
            <PostCards posts={landing.posts} under="h3" />
            <a
              href="/blog"
              className="flex min-h-11 items-center justify-self-start font-semibold underline"
            >
              {texts.blog.all}
            </a>
          </section>
        )}

        {form && (
          <section id="escribe" className="grid max-w-xl scroll-mt-24 gap-5">
            <div className="grid gap-2">
              <h2 className="text-4xl font-bold">{texts.form}</h2>
              <p className="text-muted">{texts.formDetail}</p>
            </div>
            <AskForm
              labels={{
                interest: leads.words.platform.interest,
                size: leads.words.platform.size,
              }}
              send={askNexoSkill}
            />
          </section>
        )}

        <footer
          id="contacto"
          className="border-line flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-t py-6"
        >
          {contact && (
            <address className="flex flex-wrap gap-x-8 gap-y-2 not-italic">
              <span className="sr-only">{texts.contact}</span>
              {email && (
                <a
                  href={`mailto:${email}`}
                  className="flex min-h-11 items-center gap-2 break-all underline"
                >
                  <Mail aria-hidden="true" className="size-5 shrink-0" />
                  {email}
                </a>
              )}
              {phone && (
                <a
                  href={`tel:${phone.replace(/[^0-9+]/g, '')}`}
                  className="flex min-h-11 items-center gap-2 underline"
                >
                  <Phone aria-hidden="true" className="size-5 shrink-0" />
                  {phone}
                </a>
              )}
            </address>
          )}
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            <a href={BOOK_PATH} className="text-muted flex min-h-11 items-center underline">
              {texts.book}
            </a>
            <a href="/admin" className="text-muted flex min-h-11 items-center underline">
              {texts.team}
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}

/** Un cuadro de notas de muestra, con la baja encerrada como lo haría el docente. */
function Marks() {
  const t = texts.teachers;
  return (
    <table className="w-full text-[15px] @2xl:text-base">
      <thead className="text-muted">
        <tr>
          <th className="py-2 pr-2 text-left font-normal">{t.example}</th>
          {t.columns.map((c) => (
            <th key={c} className="px-0.5 py-2 font-normal @2xl:px-1">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-line border-line divide-y border-y">
        {t.rows.map((row) => (
          <tr key={row.name}>
            <th className="py-3.5 pr-2 text-left font-normal">{row.name}</th>
            {row.marks.map((mark, i) => (
              <td key={i} className="px-1 text-center text-lg tabular-nums">
                {i === row.low ? (
                  <Ring>
                    {mark}
                    <span className="sr-only">, {t.low}</span>
                  </Ring>
                ) : (
                  mark
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

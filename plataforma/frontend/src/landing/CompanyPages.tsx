import { hrefOf } from '../router';
import { CARD, TITLE } from './Ask';
import { allQuestions, Band, Closing, H3, Ideas, PageHead, Questions, TWO } from './blocks';
import { Finder } from './Finder';
import { whatsappNumber } from './Frame';
import logo from './images/nexoskill-logo.svg?no-inline';
import { opens, pages } from './pages';
import { pageTexts } from './pageTexts';
import { GoButton, H2, Label, Logo, More, Photo, WIDE } from './parts';
import type { PageProps } from './ProductPages';
import { SiteForm } from './SiteForm';
import { texts } from './texts';

const PLAIN_BUTTON =
  'border-site-edge hover:border-brand rounded-button inline-flex min-h-12 items-center justify-center justify-self-start border px-5.5 py-2.5 font-semibold no-underline';

export function AboutPage({ landing, ...head }: PageProps) {
  const t = pageTexts.about;
  return (
    <>
      <PageHead label={texts.nav.about} {...head} />
      <Band>
        <div className={TWO}>
          <Photo landing={landing} box="about" className="max-h-105 w-full rounded-2xl" />
          <div className="grid gap-4">
            <h2 className={H2}>{t.why}</h2>
            {t.text.map((line) => (
              <p key={line} className="text-muted">
                {line}
              </p>
            ))}
          </div>
        </div>
      </Band>
      <Band tone="tint">
        <h2 className={`${H2} mb-6.5`}>{t.how}</h2>
        <Ideas list={t.list as [string, string][]} />
      </Band>
      <Closing landing={landing} />
    </>
  );
}

export function BrandPage({ title, description }: PageProps) {
  const t = pageTexts.brand;
  return (
    <>
      <PageHead label={texts.nav.brand} title={title} description={description} />
      <Band>
        <div className="grid gap-9 @[820px]:grid-cols-3">
          {['border-line border', 'bg-site-plum text-white'].map((look) => (
            <div key={look} className={`grid min-h-42.5 place-items-center rounded-xl ${look}`}>
              <Logo className="text-3xl" />
            </div>
          ))}
          <div className="grid content-start gap-2">
            <h2 className={H3}>{t.write}</h2>
            <p className="text-muted">{t.writeText}</p>
            <a href={logo} download="nexoskill-logo.svg" className={PLAIN_BUTTON}>
              {t.download}
            </a>
          </div>
        </div>
        <h2 className={`${H2} mt-10 mb-6.5`}>{t.colors}</h2>
        <ul className="grid grid-cols-2 gap-3.5 @[560px]:grid-cols-3 @[820px]:grid-cols-5">
          {t.list.map(([name, code, look]) => (
            <li key={name}>
              <span
                aria-hidden="true"
                className={`border-line mb-2 block h-22.5 rounded-lg border ${look ?? ''}`}
              />
              <b className="block font-semibold">{name}</b>
              <span className="text-muted">{code}</span>
            </li>
          ))}
        </ul>
      </Band>
    </>
  );
}

export function ContactPage({ landing, title, description }: PageProps) {
  const t = pageTexts.contact;
  const { contact_email: email, contact_phone: phone, whatsapp } = landing;
  return (
    <>
      <PageHead label={texts.contact} title={title} description={description} />
      <Band>
        <div className={TWO}>
          <div className="grid justify-items-start gap-4">
            <h2 className={H2}>{t.write}</h2>
            {email && (
              <p>
                {t.email}{' '}
                <a href={`mailto:${email}`} className="font-semibold break-all underline">
                  {email}
                </a>
              </p>
            )}
            {phone && (
              <p>
                {t.phone}{' '}
                <a
                  href={`tel:${phone.replace(/[^0-9+]/g, '')}`}
                  className="font-semibold underline"
                >
                  {phone}
                </a>
              </p>
            )}
            {whatsapp && (
              <a
                href={`https://wa.me/${whatsappNumber(whatsapp)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={PLAIN_BUTTON}
              >
                {t.whatsapp}
              </a>
            )}
            <h3 className={`${H3} mt-2`}>{t.student}</h3>
            <p className="text-muted max-w-[60ch]">{t.studentText}</p>
          </div>
          {landing.form && (
            <div className={CARD}>
              <SiteForm landing={landing} origin="CONTACT" />
            </div>
          )}
        </div>
      </Band>
    </>
  );
}

export function HelpPage({ landing, title, description }: PageProps) {
  const t = pageTexts.help;
  return (
    <>
      <PageHead label={texts.nav.help} title={title} description={description} />
      <Band>
        <div className="grid items-start gap-9 @[820px]:grid-cols-2">
          <div className={`${CARD} grid justify-items-start gap-3`}>
            <h2 className={H3}>{t.admin}</h2>
            <p className="text-muted">{t.adminText}</p>
            <div className="flex flex-wrap gap-2.5">
              <GoButton to={pages.signIn} look="brand">
                {t.signIn}
              </GoButton>
              {opens(landing, 'contact') && (
                <a href={hrefOf(pages.contact)} className={PLAIN_BUTTON}>
                  {t.contact}
                </a>
              )}
            </div>
          </div>
          <div className={`${CARD} grid gap-3`}>
            <h2 className={H3}>{t.student}</h2>
            <p className="text-muted">{t.studentText}</p>
            <Finder doors={landing.institutions} />
          </div>
        </div>
      </Band>
      <Questions list={[...allQuestions(landing), t.forgot]} tone="tint" />
    </>
  );
}

/** La contraseña se cambia en cada institución: aquí se encuentra la suya. */
export function RecoverPage({ landing, title, description }: PageProps) {
  const t = pageTexts.recover;
  return (
    <section className={`${WIDE} grid gap-x-15 gap-y-10 pt-17.5 pb-22 @[820px]:grid-cols-2`}>
      <div className="grid content-start gap-4">
        <Label>{t.label}</Label>
        <h1 className={TITLE}>{title}</h1>
        <p className="text-muted max-w-[60ch]">{description}</p>
        <ol className="text-muted grid list-decimal gap-2 pl-5.5">
          {t.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="text-muted">{t.noEmail}</p>
        <More to={pages.signIn} className="text-brand-ink justify-self-start">
          {t.back}
        </More>
      </div>
      <div className={CARD}>
        <Finder doors={landing.institutions} />
      </div>
    </section>
  );
}

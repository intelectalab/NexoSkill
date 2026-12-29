import { ArrowLeft, BookOpen, GraduationCap, ShoppingBag, UsersRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { request } from '../http';
import { hrefOf, navigate } from '../router';
import { PLAIN, say, uses } from '../template';
import { useLogoColors } from '../theme/fromLogo';
import { levelNames } from '../theme/levelNames';
import type { Level, SiteStyle } from '../theme/palette';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { LogoField } from './LogoField';
import { ColorPicker, LevelPicker, StylePicker } from './pickers';
import { SitePreview } from './SitePreview';
import { texts } from './texts';
import { welcomeFor } from './welcome';

const t = texts.setup;
const steps = ['level', 'logo', 'color', 'style', 'welcome'] as const;

/**
 * Crea tu sitio: una pregunta por pantalla, con el resultado siempre a la vista. Va con los colores
 * neutros de NexoSkill para que los de la institución se vean solo en la muestra.
 */
export function Setup({
  institution,
  onSaved,
  onClose,
}: {
  institution: Institution;
  /** El logo se guarda al subirlo; lo demás, al final. */
  onSaved: (changes: Partial<Institution>) => void;
  onClose: () => void;
}) {
  const [at, setAt] = useState(0);
  const [level, setLevel] = useState<Level>(institution.level);
  const [picked, setPicked] = useState<string | null>(
    institution.needs_setup && !institution.logo ? null : institution.brand_color,
  );
  const [style, setStyle] = useState<SiteStyle>(institution.style ?? 'COVER');
  const [title, setTitle] = useState(institution.login_title ?? '');
  const [ready, setReady] = useState(false);
  const logo = institution.logo ?? null;
  const fromLogo = useLogoColors(logo);
  // Mientras no se elija otro, manda el color principal del logo
  const color = picked ?? fromLogo[0] ?? institution.brand_color;
  const step = steps[at] ?? 'level';
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (at > 0 || ready) heading.current?.focus();
  }, [at, ready]);

  const finish = useSubmit(async () => {
    const look = { brand_color: color, level, style };
    const { data: saved } = await request<{ data: Pick<Institution, 'template'> }>(
      'PUT',
      '/institution/appearance',
      { body: look },
    );
    const { data } = await request<{ data: Pick<Institution, 'login_title' | 'login_text'> }>(
      'PUT',
      '/institution/entrance',
      { body: { login_title: title, login_text: institution.login_text ?? null } },
    );
    await request('POST', '/institution/setup');
    onSaved({ ...look, ...data, ...(saved.template && { template: saved.template }) });
    setReady(true);
  });
  const later = useSubmit(async () => {
    await request('POST', '/institution/setup');
    onClose();
  });

  const preview = (
    <SitePreview
      large
      name={institution.name}
      logo={logo}
      color={color}
      level={level}
      style={style}
      classic={institution.classic_look}
    />
  );
  const h1 = (text: string) => (
    <h1
      ref={heading}
      tabIndex={-1}
      className="text-3xl font-bold text-balance break-words outline-none"
    >
      {text}
    </h1>
  );

  // Las que viven de vender empiezan por sus cursos y sus precios
  const template = institution.template ?? PLAIN;
  const sells = uses(template, 'sales');

  if (ready)
    return (
      <main className="mx-auto grid min-h-dvh max-w-3xl content-center gap-8 px-4 py-10">
        <div className="grid gap-2">
          {h1(t.readyTitle)}
          <p className="text-muted text-lg">{sells ? t.readyToSell : t.readyDetail}</p>
        </div>
        {preview}
        <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
          {(
            [
              ...(sells
                ? ([
                    [BookOpen, t.addCourses, '/cursos'],
                    [ShoppingBag, t.setPrices, '/ventas/precios'],
                  ] as const)
                : []),
              [UsersRound, t.addTeachers, '/docentes'],
              [GraduationCap, t.addStudents, '/alumnos'],
            ] as const
          ).map(([Icon, label, path]) => (
            <li key={path}>
              <a
                href={hrefOf(path)}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(path);
                  onClose();
                }}
                className="hover:bg-soft flex min-h-14 items-center gap-4 px-5 py-3 font-semibold no-underline"
              >
                <Icon aria-hidden="true" className="size-6 shrink-0" />
                {say(template, label)}
              </a>
            </li>
          ))}
        </ul>
        <Button className="justify-self-start" onClick={onClose}>
          {t.enter}
        </Button>
      </main>
    );

  const last = at === steps.length - 1;
  const skipping = step === 'logo' && logo === null;

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr]">
      <header className="bg-surface border-line border-b">
        <div className="mx-auto grid max-w-6xl gap-3 px-4 py-4 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <p className="font-semibold">{t.title}</p>
            <button
              type="button"
              onClick={later.run}
              disabled={later.busy}
              className="min-h-11 underline"
            >
              {t.later}
            </button>
          </div>
          <div
            role="progressbar"
            aria-label={t.stepOf(at + 1, steps.length)}
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={at + 1}
            className="grid grid-cols-5 gap-1.5"
          >
            {steps.map((name, i) => (
              <span
                key={name}
                className={`h-1.5 rounded-full ${i <= at ? 'bg-brand' : 'bg-soft'}`}
              />
            ))}
          </div>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-6xl content-start gap-10 px-4 py-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <form
          noValidate
          className="grid content-start gap-6"
          onSubmit={(e) => {
            if (last) return finish.onSubmit(e);
            e.preventDefault();
            setAt(at + 1);
            window.scrollTo(0, 0);
          }}
        >
          <div className="grid gap-1">
            <p className="text-muted">{t.stepOf(at + 1, steps.length)}</p>
            {h1(t.steps[step][0])}
            <p className="text-muted text-lg">{t.steps[step][1]}</p>
          </div>
          {(finish.message ?? later.message) && <Notice>{finish.message ?? later.message}</Notice>}
          {step === 'level' && <LevelPicker bare value={level} onChange={setLevel} />}
          {step === 'logo' && (
            <LogoField
              logo={logo}
              onLogo={(next) => {
                if (next) setPicked(null);
                onSaved({ logo: next });
              }}
            />
          )}
          {step === 'color' && (
            <>
              {logo !== null && fromLogo.length === 0 && <p>{t.noLogoColors}</p>}
              <ColorPicker value={color} onChange={setPicked} fromLogo={fromLogo} />
            </>
          )}
          {step === 'style' && (
            <StylePicker
              bare
              value={style}
              onChange={setStyle}
              color={color}
              level={level}
              name={institution.name}
            />
          )}
          {step === 'welcome' && (
            <>
              <Field
                label={texts.entrance.title}
                hint={texts.entrance.usual(
                  welcomeFor({ ...institution, level, login_title: null }).title,
                )}
                value={title}
                maxLength={90}
                onChange={(e) => setTitle(e.target.value)}
                error={finish.fields.login_title}
              />
              <dl className="border-line bg-surface divide-line divide-y rounded-2xl border">
                {(
                  [
                    [t.steps.level[2], levelNames[level]],
                    [t.steps.logo[2], logo ? t.withLogo : t.withoutLogo],
                    [t.steps.style[2], texts.appearance.styles[style][0]],
                  ] as const
                ).map(([term, value]) => (
                  <div key={term} className="flex flex-wrap justify-between gap-x-6 px-5 py-3">
                    <dt className="text-muted">{term}</dt>
                    <dd className="font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            {at > 0 && (
              <Button
                look="plain"
                onClick={() => setAt(at - 1)}
                className="flex items-center gap-2"
              >
                <ArrowLeft aria-hidden="true" className="size-5" />
                {t.back}
              </Button>
            )}
            <Button type="submit" disabled={finish.busy}>
              {last ? t.finish : skipping ? t.withoutLogoNext : t.next}
            </Button>
          </div>
        </form>
        <figure className="grid content-start gap-2 lg:sticky lg:top-6 lg:self-start">
          <figcaption className="font-semibold">{t.preview}</figcaption>
          {preview}
        </figure>
      </main>
    </div>
  );
}

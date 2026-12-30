import { ArrowDown, ArrowUp, ClipboardCheck, ShoppingCart, UserPlus } from 'lucide-react';
import { PageActions, PageNote, PageTitle } from '../ui/PageTitle';
import { type ReactNode, useState } from 'react';

import { request } from '../http';
import {
  type Block,
  BLOCKS,
  FEATURES,
  type Feature,
  PLAIN,
  say,
  type Template,
  uses,
  WORDS,
} from '../template';
import { looksHere } from '../theme/level';
import { levelNames } from '../theme/levelNames';
import { usual } from '../theme/look';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { EntranceForm } from './EntranceForm';
import { EntrancePreview } from './EntrancePreview';
import { menuOf } from './menus';
import { SitePreview } from './SitePreview';
import { texts as t } from './templateTexts';
import { texts } from './texts';
import { WelcomeForm } from './WelcomeForm';

const box = 'border-box-line bg-box grid content-start gap-4 rounded-2xl border p-5';
const card =
  'bg-surface grid content-start justify-items-start gap-1 rounded-2xl border-2 p-4 text-left';

interface Row {
  block: Block;
  on: boolean;
}

/** La parte del inicio que solo se ve con esa opción encendida. */
const needed: Partial<Record<Block, Feature>> = {
  practice: 'practice',
  today: 'timetable',
  shop: 'sales',
  training: 'training',
};

/** Cómo llega la gente a los cursos, además de la matrícula. */
const ARRIVE = [
  { feature: 'sales', name: t.sells, icon: ShoppingCart },
  { feature: 'training', name: t.assigns, icon: ClipboardCheck },
] as const;

/** Lo que se ve primero, en su orden; lo que no, al final. */
const rowsOf = ({ home }: Template): Row[] => [
  ...home.map((block) => ({ block, on: true })),
  ...BLOCKS.filter((block) => !home.includes(block)).map((block) => ({ block, on: false })),
];

/** Una muestra, con qué enseña. */
const Seen = ({ note, children }: { note: string; children: ReactNode }) => (
  <div className="grid gap-4">
    <p className="text-muted">{note}</p>
    {children}
  </div>
);

/** El administrador ajusta lo que trae su tipo de institución: palabras, opciones e inicio del alumno. */
export function TemplatePage({
  institution,
  onSaved,
}: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  const current = institution.template ?? PLAIN;
  const [draft, setDraft] = useState(current);
  const [rows, setRows] = useState(() => rowsOf(current));
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState(false);
  const [seeing, setSeeing] = useState<'entrance' | 'student' | null>(null);
  /** Los tipos de otras edades, que casi nunca hacen falta. */
  const [every, setEvery] = useState(false);
  const [next, setNext] = useState<Level | null>(null);
  const inOwnWords = (text: string) => say(draft, text);
  const typeName = levelNames[institution.level];
  const children = institution.level === 'KINDER';

  const menu = menuOf(
    { role: 'STUDENT', permissions: null },
    { ...draft, level: institution.level },
  );

  const apply = (template: Template) => {
    setDraft(template);
    setRows(rowsOf(template));
    onSaved({ template });
    setSaved(true);
  };
  const home = rows.filter((row) => row.on).map((row) => row.block);
  const form = useSubmit(async () => {
    const { data } = await request<{ data: Template }>('PUT', '/institution/template', {
      body: { words: draft.words, off: draft.off, home },
    });
    apply(data);
  });
  const change = (next: Partial<Template>) => {
    setDraft((now) => ({ ...now, ...next }));
    setSaved(false);
  };
  const changeRows = (next: Row[]) => {
    setRows(next);
    setSaved(false);
  };
  const move = (from: number, by: number) => {
    const next = [...rows];
    next.splice(from + by, 0, ...next.splice(from, 1));
    changeRows(next);
  };

  return (
    <section className="grid gap-6">
      <header className="grid gap-1">
        <PageTitle>{t.type(typeName)}</PageTitle>
        <PageNote>
          {t.about[institution.level]} {t.detail}
        </PageNote>
        <PageActions>
          <Button look="plain" onClick={() => setSeeing('entrance')}>
            {t.seeEntrance}
          </Button>
          {!children && (
            <Button look="plain" onClick={() => setSeeing('student')}>
              {inOwnWords(t.seeStudent)}
            </Button>
          )}
        </PageActions>
      </header>

      <form onSubmit={form.onSubmit} noValidate className="grid items-start gap-5 lg:grid-cols-2">
        {!children && (
          <fieldset className="grid gap-3 lg:col-span-2">
            <legend className="mb-3 text-2xl font-bold">{inOwnWords(t.arrive)}</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className={`${card} border-brand-ink`}>
                <UserPlus aria-hidden="true" className="text-brand-ink size-6" strokeWidth={1.8} />
                <b>{t.enrolls[0]}</b>
                <span className="text-muted">{t.enrolls[1]}</span>
              </div>
              {ARRIVE.map(({ feature, name: [title, detail], icon: Icon }) => {
                const on = uses(draft, feature);
                return (
                  <button
                    key={feature}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      change({
                        off: on ? [...draft.off, feature] : draft.off.filter((f) => f !== feature),
                      });
                      // Lo asignado se ve en su inicio: sin ese bloque, nadie se enteraría
                      if (feature === 'training')
                        setRows([
                          { block: feature, on: !on },
                          ...rows.filter((row) => row.block !== feature),
                        ]);
                    }}
                    className={`${card} ${on ? 'border-brand-ink' : 'border-line hover:border-muted'}`}
                  >
                    <Icon aria-hidden="true" className="text-brand-ink size-6" strokeWidth={1.8} />
                    <b>{title}</b>
                    <span className="text-muted">{detail}</span>
                    <span className="text-brand-ink font-semibold">{on ? t.on : t.off}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <section className={box}>
          <h2 className="text-2xl font-bold">{t.words}</h2>
          <p className="text-muted">{t.wordsHint}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {WORDS.map((word, i) => (
              <Field
                key={word}
                label={t.word[word] ?? t.plural(t.word[WORDS[i - 1] ?? word] ?? '')}
                value={draft.words[word]}
                maxLength={20}
                error={form.fields[`words.${word}`]}
                onChange={(e) => change({ words: { ...draft.words, [word]: e.target.value } })}
              />
            ))}
          </div>
        </section>
        <section className={box}>
          <h2 className="text-2xl font-bold">{inOwnWords(t.home)}</h2>
          {children ? (
            <p className="text-muted">{t.children}</p>
          ) : (
            <>
              <p className="text-muted">{t.homeHint}</p>
              <ul className="sheet divide-line divide-y">
                {rows.map(({ block, on }, i) => {
                  const name = t.block[block];
                  const needs = needed[block];
                  return (
                    <li key={block} className="flex items-start gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <Check
                          checked={on}
                          onChange={(e) =>
                            changeRows(
                              rows.map((row) =>
                                row.block === block ? { ...row, on: e.target.checked } : row,
                              ),
                            )
                          }
                        >
                          <span className="block font-semibold">{say(draft, name)}</span>
                          {on && needs && !uses(draft, needs) && (
                            <span className="text-muted block">
                              {t.needsOption(t.feature[needs][0])}
                            </span>
                          )}
                        </Check>
                      </div>
                      {([-1, 1] as const).map((by) => {
                        const Icon = by < 0 ? ArrowUp : ArrowDown;
                        return (
                          <button
                            key={by}
                            type="button"
                            aria-label={by < 0 ? t.up(name) : t.down(name)}
                            disabled={rows[i + by] === undefined}
                            onClick={() => move(i, by)}
                            className="hover:bg-soft -mt-2 grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30"
                          >
                            <Icon aria-hidden="true" className="size-5" />
                          </button>
                        );
                      })}
                    </li>
                  );
                })}
              </ul>
              {form.fields.home && (
                <p role="alert" className="text-bad font-semibold">
                  {form.fields.home}
                </p>
              )}
            </>
          )}
        </section>

        <section className={`${box} lg:col-span-2 lg:grid-cols-[1fr_14rem]`}>
          <div className="grid content-start gap-3">
            <h2 className="text-2xl font-bold">{t.features}</h2>
            <p className="text-muted">{t.featuresHint}</p>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {FEATURES.filter((one) => ARRIVE.every(({ feature }) => feature !== one)).map(
                (feature) => (
                  <Check
                    key={feature}
                    checked={uses(draft, feature)}
                    onChange={(e) =>
                      change({
                        off: e.target.checked
                          ? draft.off.filter((other) => other !== feature)
                          : [...draft.off, feature],
                      })
                    }
                  >
                    <span className="block font-semibold">{t.feature[feature][0]}</span>
                    <span className="text-muted block">{t.feature[feature][1]}</span>
                  </Check>
                ),
              )}
            </div>
          </div>
          {!children && (
            <section className="bg-chip grid content-start self-start gap-3 rounded-xl p-4">
              <h3 className="font-bold">{t.menu}</h3>
              <ul className="grid gap-2">
                {menu.map(({ path, label, icon: Icon }) => (
                  <li key={path} className="flex items-center gap-3">
                    <Icon aria-hidden="true" className="text-muted size-5 shrink-0" />
                    <span className="min-w-0 break-words">{label}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>

        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap items-center gap-4 lg:col-span-2">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          {current.custom && (
            <Button look="plain" onClick={() => setAsking(true)}>
              {t.reset}
            </Button>
          )}
          <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
            {saved && t.saved}
          </p>
        </div>
      </form>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 lg:col-span-2">
          <EntranceForm institution={institution} onSaved={onSaved} />
        </div>
        {!children && <WelcomeForm />}
      </div>

      <section className={box}>
        <h2 className="text-2xl font-bold">{t.changeType}</h2>
        <p className="text-muted">{t.changeHint}</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(every ? levelNames : looksHere(institution.level)) as Level[]).map(
            (level) => {
              const mine = level === institution.level;
              return (
                <li key={level} className="grid">
                  <button
                    type="button"
                    aria-pressed={mine}
                    onClick={() => !mine && setNext(level)}
                    className={`${card} border-t-6 ${mine ? 'border-brand-ink' : 'border-line hover:border-muted'}`}
                    style={{ borderTopColor: usual[level].color }}
                  >
                    <b className="text-lg leading-tight">{levelNames[level]}</b>
                    <span className="text-muted">{texts.appearance.levels[level]}</span>
                    {mine && <span className="text-brand-ink font-semibold">{t.current}</span>}
                  </button>
                </li>
              );
            },
          )}
        </ul>
        {Object.keys(looksHere()).length < Object.keys(levelNames).length && !every && (
          <Button look="plain" className="justify-self-start" onClick={() => setEvery(true)}>
            {t.otherType}
          </Button>
        )}
      </section>
      {seeing === 'entrance' && (
        <Dialog wide title={t.seeEntrance} onClose={() => setSeeing(null)}>
          <Seen note={t.sampleEntrance}>
            <EntrancePreview institution={institution} />
          </Seen>
        </Dialog>
      )}
      {seeing === 'student' && (
        <Dialog wide title={inOwnWords(t.seeStudent)} onClose={() => setSeeing(null)}>
          <Seen note={t.sample}>
            <SitePreview
              large
              name={institution.name}
              logo={institution.logo ?? null}
              color={institution.brand_color}
              level={institution.level}
              style={institution.style ?? 'COVER'}
              look={institution.look}
              classic={institution.classic_look}
              menu={menu.map(({ label }) => label)}
              blocks={home
                .filter((block) => {
                  const needs = needed[block];
                  return !needs || uses(draft, needs);
                })
                .map((block) => ({ key: block, title: inOwnWords(t.block[block]) }))}
            />
          </Seen>
        </Dialog>
      )}
      {next && (
        <Confirm
          title={t.changeTitle(levelNames[next])}
          detail={t.typeChanged}
          action={t.changeYes}
          onConfirm={async () => {
            const { data } = await request<{ data: { template: Template } }>(
              'PUT',
              '/institution/appearance',
              { body: { brand_color: institution.brand_color, level: next } },
            );
            onSaved({ level: next });
            apply(data.template);
          }}
          onClose={() => setNext(null)}
        />
      )}
      {asking && (
        <Confirm
          title={t.resetTitle}
          detail={t.resetDetail(typeName)}
          action={t.resetYes}
          onConfirm={async () => {
            const { data } = await request<{ data: Template }>('DELETE', '/institution/template');
            apply(data);
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
}

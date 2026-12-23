import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';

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
import { levelNames } from '../theme/levelNames';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { menuOf } from './menus';
import { texts as t } from './templateTexts';

interface Row {
  block: Block;
  on: boolean;
}

/** La parte del inicio que solo se ve con esa opción encendida. */
const needed: Partial<Record<Block, Feature>> = {
  practice: 'practice',
  today: 'timetable',
  shop: 'sales',
};

/** Lo que se ve primero, en su orden; lo que no, al final. */
const rowsOf = ({ home }: Template): Row[] => [
  ...home.map((block) => ({ block, on: true })),
  ...BLOCKS.filter((block) => !home.includes(block)).map((block) => ({ block, on: false })),
];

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
  const typeName = levelNames[institution.level];
  const children = institution.level === 'KINDER';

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
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <p className="text-lg">
          <span className="font-semibold">{t.type(typeName)}.</span>{' '}
          <Link to="/apariencia" className="text-brand-ink font-semibold">
            {t.changeType}
          </Link>
        </p>
        <p className="text-muted max-w-prose text-lg">{t.detail}</p>
      </header>

      <form onSubmit={form.onSubmit} noValidate className="grid gap-10">
        <fieldset className="grid gap-3">
          <legend className="text-2xl font-bold">{t.words}</legend>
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
        </fieldset>

        <div className="grid items-start gap-8 lg:grid-cols-[1fr_16rem]">
          <fieldset className="grid gap-3">
            <legend className="text-2xl font-bold">{t.features}</legend>
            <p className="text-muted">{t.featuresHint}</p>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {FEATURES.filter((feature) => !children || feature !== 'sales').map((feature) => (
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
              ))}
            </div>
          </fieldset>
          {!children && (
            <section className="border-line bg-surface grid gap-3 rounded-2xl border p-5">
              <h2 className="font-bold">{t.menu}</h2>
              <ul className="grid gap-2">
                {menuOf({ role: 'STUDENT', permissions: null }, draft).map(
                  ({ path, label, icon: Icon }) => (
                    <li key={path} className="flex items-center gap-3">
                      <Icon aria-hidden="true" className="text-muted size-5 shrink-0" />
                      <span className="min-w-0 break-words">{label}</span>
                    </li>
                  ),
                )}
              </ul>
            </section>
          )}
        </div>

        <fieldset className="grid gap-3">
          <legend className="text-2xl font-bold">{say(current, t.home)}</legend>
          {children ? (
            <p className="text-muted">{t.children}</p>
          ) : (
            <>
              <p className="text-muted">{t.homeHint}</p>
              <ul className="border-line bg-surface divide-line max-w-2xl divide-y rounded-2xl border">
                {rows.map(({ block, on }, i) => {
                  const name = t.block[block];
                  const needs = needed[block];
                  return (
                    <li key={block} className="flex items-start gap-2 py-2 pr-2 pl-4">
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
                            className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30"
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
        </fieldset>

        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap items-center gap-4">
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

import { useSay } from '../template';
import { ClipboardCheck, Download, Gamepad2, Lock } from 'lucide-react';
import { useId, useState } from 'react';

import { asApiError } from '../http';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { type Board, type Prompt, type QuestionInput, questions } from './api';
import { groups } from './kinds';
import type { AnyKind } from './kinds/define';
import { hasTemplate, takeTemplate } from './import/template';
import { newSeed, Preview } from './Preview';
import { texts } from './texts';
import { useKinds } from './useKinds';

const t = texts.types;
const FILE = '/api/v1/questions/import/template';
/** Dentro de una frase. */
const within = 'text-brand-ink font-semibold underline underline-offset-4';
const link =
  'text-brand-ink inline-flex min-h-11 items-center gap-2 text-[0.9375rem] font-semibold underline underline-offset-4';

/** Todas las maneras de preguntar, por grupo: cada una se prueba antes de elegirla. */
export function KindCards({
  heading: Heading,
  games = true,
  onCreate,
}: {
  /** Dentro de una ventana, un título más chico. */
  heading: 'h2' | 'h3';
  /** En falso, los que dicen al momento si acertó se ven y se prueban, pero no se crean: se abrió desde algo con nota. */
  games?: boolean;
  onCreate: (kind: string) => void;
}) {
  const say = useSay();
  const [open, setOpen] = useState<{
    input: QuestionInput;
    prompt: Prompt;
    board: Board | undefined;
    seed: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ids = useId();
  const [only, setOnly] = useState<keyof typeof t.filters>('ALL');
  const { sheet, locked } = useKinds();
  /** Por qué no se puede crear, o null. Primero el plan: es lo que no se resuelve eligiendo otra actividad. */
  const whyNot = (code: string, kind: AnyKind) =>
    locked[code] ?? (!games && kind.Play !== undefined ? t.noGrade : null);

  const tryOut = async (code: string, kind: AnyKind) => {
    setError(null);
    const input = { kind: code, ...kind.sample };
    const seed = newSeed();
    try {
      const { prompt, board } = await questions.preview(input, seed);
      setOpen({ input, prompt, board, seed });
    } catch (e) {
      setError(asApiError(e).message);
    }
  };

  const take = async (code: string, kind: AnyKind) => {
    setError(null);
    try {
      await takeTemplate(code, kind);
    } catch (e) {
      setError(asApiError(e).message);
    }
  };

  return (
    <div className="grid gap-7">
      <div className="grid gap-2">
        <p>
          {t.mixed.ask}{' '}
          <a href={hrefOf(FILE)} download className={within}>
            {t.mixed.excel}
          </a>
          {t.mixed.then}{' '}
          <a href={hrefOf(`${FILE}?format=docx`)} download className={within}>
            {t.mixed.word}
          </a>
          {t.mixed.end}
        </p>
        <p className="text-muted">{t.templateHint}</p>
      </div>
      <div role="group" aria-label={t.filter} className="flex flex-wrap gap-2">
        {(Object.keys(t.filters) as (keyof typeof t.filters)[]).map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={only === name}
            onClick={() => setOnly(name)}
            className="border-line aria-pressed:border-brand aria-pressed:bg-brand-tint rounded-button min-h-11 border-2 px-4 font-semibold"
          >
            {t.filters[name]}
          </button>
        ))}
      </div>
      {error && <Notice>{error}</Notice>}
      {groups
        .map(({ name, kinds }) => ({
          name,
          kinds: Object.entries(kinds).filter(
            ([, kind]) => only === 'ALL' || kind.Play === undefined,
          ),
        }))
        .filter((group) => group.kinds.length > 0)
        .map((group) => (
          <section key={group.name} className="grid gap-3">
            <Heading className="text-xl font-bold">{group.name}</Heading>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16.5rem),1fr))] gap-3">
              {group.kinds.map(([code, kind]) => {
                const why = whyNot(code, kind);
                const Goes = kind.Play ? Gamepad2 : ClipboardCheck;
                const about = `${ids}-${code}`;
                return (
                  <li
                    key={code}
                    className={`grid content-between gap-3 rounded-xl border-2 px-4 py-3.5 ${why === null ? 'bg-soft border-transparent' : 'border-line bg-surface border-dashed'}`}
                  >
                    <div className="grid gap-1.5">
                      <div>
                        <p
                          className={`flex items-start gap-2 font-bold ${why === null ? '' : 'text-muted'}`}
                        >
                          <kind.icon
                            aria-hidden="true"
                            className={`mt-0.5 size-5 shrink-0 ${why === null ? 'text-brand-ink' : ''}`}
                          />
                          {kind.name}
                        </p>
                        <p className="text-muted text-[0.9375rem]">{say(kind.detail)}</p>
                      </div>
                      {why === null ? (
                        <p
                          id={about}
                          className="text-muted flex items-start gap-1.5 text-[0.9375rem]"
                        >
                          <Goes aria-hidden="true" className="mt-0.5 size-4.5 shrink-0" />
                          {kind.Play ? t.goes.play : t.goes.any}
                        </p>
                      ) : (
                        <p
                          id={about}
                          className="flex items-start gap-1.5 text-[0.9375rem] font-semibold"
                        >
                          <Lock aria-hidden="true" className="mt-0.5 size-4.5 shrink-0" />
                          {why}
                        </p>
                      )}
                    </div>
                    <div className="grid gap-1">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          look={why === null ? 'main' : 'plain'}
                          className="min-h-11 px-4"
                          aria-label={`${t.try}: ${kind.name}`}
                          aria-describedby={about}
                          onClick={() => void tryOut(code, kind)}
                        >
                          {t.try}
                        </Button>
                        {why === null && (
                          <Button
                            look="plain"
                            className="bg-surface min-h-11 px-4"
                            aria-label={`${t.use}: ${kind.name}`}
                            onClick={() => onCreate(code)}
                          >
                            {t.use}
                          </Button>
                        )}
                      </div>
                      {why === null && sheet?.includes(code) && (
                        <a
                          href={hrefOf(`${FILE}?kind=${code}`)}
                          download
                          className={`${link} justify-self-start`}
                          aria-label={`${t.sheet}: ${kind.name}`}
                        >
                          <Download aria-hidden="true" className="size-4 shrink-0" />
                          {t.sheet}
                        </a>
                      )}
                      {why === null && hasTemplate(kind) && (
                        <button
                          type="button"
                          className={`${link} justify-self-start`}
                          aria-label={`${t.template}: ${kind.name}`}
                          onClick={() => void take(code, kind)}
                        >
                          <Download aria-hidden="true" className="size-4 shrink-0" />
                          {t.template}
                        </button>
                      )}
                      {why === null && sheet !== null && !sheet.includes(code) && (
                        <p className="text-muted text-[0.9375rem]">
                          {hasTemplate(kind) ? t.aiOnly : t.hereOnly}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      {open && <Preview {...open} onClose={() => setOpen(null)} />}
    </div>
  );
}

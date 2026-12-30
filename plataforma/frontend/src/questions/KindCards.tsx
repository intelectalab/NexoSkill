import { Download } from 'lucide-react';
import { useState } from 'react';

import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { type Board, type Prompt, type QuestionInput, questions } from './api';
import { groups } from './kinds';
import type { AnyKind } from './kinds/define';
import { hasTemplate, takeTemplate } from './import/template';
import { newSeed, Preview } from './Preview';
import { texts } from './texts';

const t = texts.types;

/** Todas las maneras de preguntar, por grupo: cada una se prueba antes de elegirla. */
export function KindCards({
  heading: Heading,
  games = true,
  onCreate,
}: {
  /** Dentro de una ventana, un título más chico. */
  heading: 'h2' | 'h3';
  /** Sin los que dicen al momento si acertó. */
  games?: boolean;
  onCreate: (kind: string) => void;
}) {
  const [open, setOpen] = useState<{
    input: QuestionInput;
    prompt: Prompt;
    board: Board | undefined;
    seed: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      <p className="text-muted">{t.templateHint}</p>
      {error && <Notice>{error}</Notice>}
      {groups
        .map(({ name, kinds }) => ({
          name,
          kinds: Object.entries(kinds).filter(([, kind]) => games || kind.Play === undefined),
        }))
        .filter((group) => group.kinds.length > 0)
        .map((group) => (
          <section key={group.name} className="grid gap-3">
            <Heading className="text-xl font-bold">{group.name}</Heading>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16.5rem),1fr))] gap-3">
              {group.kinds.map(([code, kind]) => (
                <li
                  key={code}
                  className="bg-soft grid content-between gap-3 rounded-xl px-4 py-3.5"
                >
                  <div>
                    <p className="flex items-start gap-2 font-bold">
                      <kind.icon
                        aria-hidden="true"
                        className="text-brand-ink mt-0.5 size-5 shrink-0"
                      />
                      {kind.name}
                    </p>
                    <p className="text-muted text-[0.9375rem]">{kind.detail}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      className="min-h-11 px-4"
                      aria-label={`${t.try}: ${kind.name}`}
                      onClick={() => void tryOut(code, kind)}
                    >
                      {t.try}
                    </Button>
                    <Button
                      look="plain"
                      className="bg-surface min-h-11 px-4"
                      aria-label={`${t.use}: ${kind.name}`}
                      onClick={() => onCreate(code)}
                    >
                      {t.use}
                    </Button>
                    {hasTemplate(kind) && (
                      <button
                        type="button"
                        className="text-brand-ink inline-flex min-h-11 items-center gap-2 text-[0.9375rem] font-semibold underline underline-offset-4"
                        aria-label={`${t.template}: ${kind.name}`}
                        onClick={() => void take(code, kind)}
                      >
                        <Download aria-hidden="true" className="size-4 shrink-0" />
                        {t.template}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      {open && <Preview {...open} onClose={() => setOpen(null)} />}
    </div>
  );
}

import { useState } from 'react';

import { asApiError } from '../http';
import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { type Board, type Prompt, type QuestionInput, questions } from './api';
import { groups } from './kinds';
import type { AnyKind } from './kinds/define';
import { newSeed, Preview } from './Preview';
import { texts } from './texts';

const t = texts.types;

/** Todos los tipos de actividad: se prueban con un ejemplo y se crean desde aquí. */
export function TypesPage() {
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

  return (
    <section className="grid gap-8">
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <p className="text-muted text-lg">{t.detail}</p>
      </header>
      {error && <Notice>{error}</Notice>}
      {groups.map((group) => (
        <section key={group.name} className="grid gap-3">
          <h2 className="text-2xl font-bold">{group.name}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(group.kinds).map(([code, kind]) => (
              <li
                key={code}
                className="border-line bg-surface grid content-between gap-4 rounded-2xl border p-5"
              >
                <div className="grid gap-1">
                  <kind.icon aria-hidden="true" className="text-brand-ink size-8" />
                  <h3 className="text-xl font-bold">{kind.name}</h3>
                  <p className="text-muted">{kind.detail}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    aria-label={`${t.try}: ${kind.name}`}
                    onClick={() => void tryOut(code, kind)}
                  >
                    {t.try}
                  </Button>
                  <Button
                    look="plain"
                    aria-label={`${t.use}: ${kind.name}`}
                    onClick={() => navigate(`/banco/nueva/${code}`)}
                  >
                    {t.use}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {group.pending.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {group.pending.map((name) => (
                <li key={name} className="border-line text-muted rounded-full border px-4 py-1.5">
                  {name}
                </li>
              ))}
              <li className="text-muted px-2 py-1.5 font-semibold">{t.pending}</li>
            </ul>
          )}
        </section>
      ))}
      {open && <Preview {...open} onClose={() => setOpen(null)} />}
    </section>
  );
}

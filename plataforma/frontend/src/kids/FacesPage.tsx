import { useState } from 'react';

import { asApiError } from '../http';
import type { Me } from '../institution/api';
import { drawing } from '../questions/board/catalog';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import type { Faces } from './api';
import { kids } from './api';
import { Picture, SayButton } from './parts';
import { say, useSay } from './say';
import { texts } from './texts';

const t = texts.faces;

/** El equipo del aula: cada niño toca su dibujo. */
export function FacesPage({
  faces,
  onEnter,
  onAdult,
}: {
  faces: Faces;
  onEnter: (me: Me) => void;
  onAdult: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const words = `${t.title} ${t.ask}`;
  useSay(words);

  const touch = async (child: Faces['children'][number]) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      onEnter(await kids.touch(child.drawing));
    } catch (e) {
      setProblem(asApiError(e).message);
      say(asApiError(e).message);
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-5xl content-start gap-6 px-4 py-6 sm:px-8">
      <header className="flex items-center gap-4">
        <SayButton text={words} />
        <div>
          <p className="text-muted font-semibold break-words">{faces.name}</p>
          <h1 className="text-3xl leading-tight sm:text-4xl font-bold">{t.title}</h1>
          <p className="text-xl">{t.ask}</p>
        </div>
      </header>
      {problem && <Notice>{problem}</Notice>}
      {faces.children.length === 0 ? (
        <p className="text-lg">{t.empty}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-4">
          {faces.children.map((child) => (
            <li key={child.drawing}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void touch(child)}
                className="border-line bg-surface hover:border-brand-ink grid h-full w-full content-start justify-items-center gap-2 rounded-2xl border-4 p-2 disabled:opacity-60"
              >
                <Picture code={child.drawing} className="aspect-square w-full max-w-36" />
                <span className="text-lg leading-tight font-bold break-words">{child.name}</span>
                <span className="sr-only">{drawing(child.drawing).name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button look="plain" className="mt-6 justify-self-center" onClick={onAdult}>
        {t.adult}
      </Button>
    </main>
  );
}

import { useState } from 'react';

import { asApiError, request } from '../http';
import type { questions } from '../questions/api';
import { groups } from '../questions/kinds';
import type { AnyKind } from '../questions/kinds/define';
import { newSeed, Preview } from '../questions/Preview';
import { Notice } from '../ui/Notice';
import { Band, Closing, H3, PageHead } from './blocks';
import type { PageProps } from './ProductPages';
import { texts } from './texts';

type Ask = typeof questions.preview;

/** Corrige el mismo motor que a los alumnos, pero solo el ejemplo de cada tipo. */
const askSample: Ask = ({ kind }, seed, answer) =>
  request<{ data: Awaited<ReturnType<Ask>> }>('POST', `/landing/activities/${kind}`, {
    body: { seed, ...answer },
  }).then(({ data }) => data);

/** Todos los tipos de actividad: cada uno se abre y se resuelve sin cuenta. */
export function ActivitiesPage({ landing, ...head }: PageProps) {
  const [open, setOpen] = useState<
    (Awaited<ReturnType<Ask>> & { sample: AnyKind; seed: number }) | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const start = async (code: string, sample: AnyKind) => {
    setError(null);
    const seed = newSeed();
    try {
      const shown = await askSample({ kind: code, ...sample.sample }, seed);
      setOpen({ ...shown, sample, seed });
    } catch (e) {
      setError(asApiError(e).message);
    }
  };
  return (
    <>
      <PageHead label={texts.nav.activities} {...head} />
      <Band>
        {error && <Notice>{error}</Notice>}
        {groups.map((group) => (
          <section
            key={group.name}
            className="border-line grid gap-x-7.5 gap-y-5 border-t py-7.5 @[820px]:grid-cols-[14.4rem_minmax(0,1fr)]"
          >
            <h2 className={H3}>{group.name}</h2>
            <ul className="grid gap-2.25 @[560px]:grid-cols-2">
              {Object.entries(group.kinds).map(([code, kind]) => (
                <li key={code} className="grid">
                  <button
                    type="button"
                    onClick={() => void start(code, kind)}
                    className="border-line hover:border-brand hover:bg-site-mist grid content-start gap-0.75 rounded-lg border px-4 py-3.25 text-left leading-snug"
                  >
                    <b className="font-semibold">{kind.name}</b>
                    <span className="text-site-faint text-[0.94rem]">{kind.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Band>
      <Closing landing={landing} />
      {open && (
        <Preview
          input={{ kind: open.kind, ...open.sample.sample }}
          prompt={open.prompt}
          board={open.board}
          seed={open.seed}
          title={open.sample.name}
          ask={askSample}
          visitor
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

import { useState } from 'react';

import { kinds } from '../questions/kinds';
import type { AnyKind } from '../questions/kinds/define';
import { StageContext } from '../questions/stage';
import { Stem } from '../questions/Stem';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type Mock, mocks, type SampleQuestion } from './api';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.manage;

/** Lo que podría recibir un alumno. Se puede tocar, pero no corrige ni guarda nada. */
export function Sample({ mock, onClose }: { mock: Mock; onClose: () => void }) {
  const say = useSay();
  const [list, error] = useLoad((signal) => mocks.sample(mock.id, signal), mock.id);
  return (
    <Dialog wide title={mock.title} onClose={onClose}>
      <div className="grid gap-5">
        <p className="text-muted">{say(t.sampleAbout)}</p>
        <Loaded value={list} error={error}>
          {(all) =>
            all.length === 0 ? (
              <p>{t.sampleShort}</p>
            ) : (
              <ol className="grid gap-5">
                {all.map((q, i) => (
                  <li key={q.id} className="border-line grid gap-4 rounded-2xl border p-4">
                    <p className="text-muted">
                      {i + 1}. {q.area}
                    </p>
                    <Question question={q} />
                  </li>
                ))}
              </ol>
            )
          }
        </Loaded>
      </div>
    </Dialog>
  );
}

function Question({ question: q }: { question: SampleQuestion }) {
  const view = kinds[q.kind] as AnyKind;
  const [value, setValue] = useState<unknown>(() => view.start?.(q.prompt) ?? null);
  return (
    <StageContext
      value={{
        record: () => Promise.reject(new Error('Sin grabación')),
        renewAudio: null,
        voice: '',
      }}
    >
      <div className="text-lg">
        <Stem prompt={q.prompt} />
      </div>
      <view.Answer
        prompt={q.prompt}
        value={value}
        onChange={setValue}
        disabled={false}
        discarded={[]}
      />
    </StageContext>
  );
}

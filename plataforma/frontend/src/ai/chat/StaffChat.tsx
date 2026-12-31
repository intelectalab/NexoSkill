import { Sparkles } from 'lucide-react';
import { useState } from 'react';

import { asApiError } from '../../http';
import { useMay } from '../../permissions';
import { type Bank, questions } from '../../questions/api';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Loaded } from '../../ui/Loaded';
import { Notice } from '../../ui/Notice';
import { useLoad } from '../../ui/useLoad';
import { type Problem, problemOf, Short } from '../Short';
import { WriteQuestions } from '../WriteQuestions';
import { staffChat, type Turn } from './api';
import { texts } from './texts';
import { Thread } from './Thread';

const t = texts.staff;

/** El chat de quien enseña, sobre su curso. */
export function StaffChat({ course }: { course: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="plain" onClick={() => setOpen(true)}>
        <Sparkles aria-hidden="true" className="-ml-1 inline size-5" /> {t.open}
      </Button>
      {open && <Opened course={course} onClose={() => setOpen(false)} />}
    </>
  );
}

function Opened({ course, onClose }: { course: string; onClose: () => void }) {
  const [state, error] = useLoad((signal) => staffChat.open(course, signal), course);
  const [short, setShort] = useState<Problem | null>(null);
  const [writing, setWriting] = useState<{
    bank: Bank;
    order: NonNullable<Turn['questions']>;
  } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const writes = useMay('bank.edit');
  const prepare = async (order: NonNullable<Turn['questions']>) => {
    setProblem(null);
    setSaid(null);
    try {
      setWriting({ bank: await questions.bank(course), order });
    } catch (e) {
      setProblem(asApiError(e).message);
    }
  };
  if (!state?.open)
    return (
      <Dialog title={t.title} size="side" onClose={onClose}>
        <Loaded value={state} error={error}>
          {() => <p>{t.closed}</p>}
        </Loaded>
      </Dialog>
    );
  return (
    <>
      <Thread
        course={course}
        api={staffChat}
        first={state.turns}
        title={t.title}
        about={t.about}
        placeholder={t.placeholder}
        note={
          <>
            <span className="text-muted text-[0.9375rem]">{t.cost(state.cost)}</span>
            {problem && <Notice>{problem}</Notice>}
            {short && <Short problem={short} onClose={() => setShort(null)} />}
            <span role="status" className="text-ok font-semibold">
              {said}
            </span>
          </>
        }
        onState={() => undefined}
        onProblem={(e) => {
          const why = problemOf(e);
          setShort(why);
          return why !== null;
        }}
        after={({ questions: order }) =>
          order &&
          writes && (
            <Button
              look="plain"
              className="max-w-full justify-self-start py-2 break-words"
              onClick={() => void prepare(order)}
            >
              {t.prepare(order.count, order.topic)}
            </Button>
          )
        }
        onClose={onClose}
      />
      {writing && (
        <WriteQuestions
          bank={writing.bank}
          first={writing.order}
          onClose={() => setWriting(null)}
          onSaved={(saved) => {
            setWriting(null);
            setSaid(t.saved(saved.length));
          }}
        />
      )}
    </>
  );
}

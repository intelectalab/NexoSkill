import { useEffect, useState } from 'react';

import { ApiError, asApiError } from '../http';
import type { Bank } from '../questions/api';
import { categoryPath } from '../questions/categories';
import { ReadyCard } from '../questions/import/Card';
import { kinds as allKinds } from '../questions/kinds';
import { texts as words } from '../questions/texts';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { WithFormulas } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { ai, type Credits, type Job, type QuestionOrder, type SavedQuestion } from './api';
import { memory } from './memory';
import { type Problem, problemOf, Short } from './Short';
import { texts } from './texts';

const t = texts.write;
const COUNTS = [3, 4, 6, 8];
const KINDS = ['single', 'tf', 'multi', 'match', 'drag_words', 'order', 'quantity'];
/** Van aparte y cerradas: a quien no enseña números no le dicen nada. */
const MATH = [
  'numeric',
  'symbolic',
  'letter_formula',
  'interval',
  'value_set',
  'matrix',
  'integral',
  'multi_stage',
  'split_quantity',
  'time_function',
  'satisfies',
  'tangent',
];
const GAMES = ['memory_pairs', 'recall_cards', 'crossword', 'timeline', 'build_chart'];
const MATERIAL = 12000;
const EVERY = 2500;
const OTHER = '';

const placeOf = (bank: string) => `ai-questions:${bank}`;

/** Pide preguntas, espera, y agrega al banco las que la persona marque después de leerlas. */
export function WriteQuestions({
  bank,
  topicId = null,
  without = [],
  first,
  onSaved,
  onClose,
}: {
  bank: Bank;
  topicId?: string | null;
  /** Tipos que no sirven donde se van a usar. */
  without?: readonly string[];
  /** Lo que ya se eligió en otra parte: el tema, el nivel y cuántas. */
  first?: { topic: string; level: number; count: number };
  onSaved: (saved: SavedQuestion[]) => void;
  onClose: () => void;
}) {
  const [turn, setTurn] = useState(0);
  const [credits, error] = useLoad(ai.credits, String(turn));
  const [jobId, setJobId] = useState(() => memory.get(placeOf(bank.id)));
  const [order, setOrder] = useState<QuestionOrder>({
    bank_id: bank.id,
    topic_id: topicId ?? bank.topics[0]?.id ?? null,
    topic: '',
    level: 2,
    count: 4,
    kinds: ['single', 'tf'].filter((k) => !without.includes(k)),
    material: '',
    ...(first && {
      ...first,
      topic_id:
        bank.topics.find((x) => x.title.toLowerCase() === first.topic.toLowerCase())?.id ?? null,
    }),
  });
  const [failed, setFailed] = useState<string | null>(null);
  const start = (id: string) => {
    memory.set(placeOf(bank.id), id);
    setFailed(null);
    setJobId(id);
  };
  const back = (why: string | null = null) => {
    memory.set(placeOf(bank.id), null);
    setFailed(why);
    setJobId(null);
    setTurn((n) => n + 1);
  };
  return (
    <Dialog title={t.title} size="wide" onClose={onClose}>
      {jobId !== null ? (
        <Result
          id={jobId}
          onBack={back}
          onSaved={(saved) => {
            memory.set(placeOf(bank.id), null);
            onSaved(saved);
          }}
        />
      ) : (
        <Loaded value={credits} error={error}>
          {(now) =>
            now.open ? (
              <Order
                bank={bank}
                credits={now}
                kinds={KINDS.filter((k) => !without.includes(k))}
                math={MATH.filter((k) => !without.includes(k))}
                games={GAMES.filter((k) => !without.includes(k))}
                order={order}
                failed={failed}
                onOrder={setOrder}
                onStart={start}
              />
            ) : (
              <p>{texts.closed}</p>
            )
          }
        </Loaded>
      )}
    </Dialog>
  );
}

// Sin <form>: esta ventana también se abre dentro del formulario de un cuestionario
function Order({
  bank,
  credits,
  kinds,
  math,
  games,
  order,
  failed,
  onOrder,
  onStart,
}: {
  bank: Bank;
  credits: Credits;
  kinds: string[];
  math: string[];
  games: string[];
  order: QuestionOrder;
  failed: string | null;
  onOrder: (next: QuestionOrder) => void;
  onStart: (id: string) => void;
}) {
  // Si la respuesta se pierde en el camino, volver a tocar es el mismo pedido
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [short, setShort] = useState<Problem | null>(null);
  const set = (changes: Partial<QuestionOrder>) => {
    setKey(crypto.randomUUID());
    setShort(null);
    setError(null);
    onOrder({ ...order, ...changes });
  };
  const cost = order.count * credits.tariff.QUESTION;
  const fields = error?.fields ?? {};
  const wrongKinds = Object.entries(fields).find(([name]) => name.startsWith('kinds'))?.[1];
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      onStart((await ai.write(key, order)).id);
    } catch (e) {
      const problem = asApiError(e);
      const lack = problemOf(problem);
      if (lack) setShort(lack);
      else setError(problem);
      setBusy(false);
    }
  };
  const choice = (kind: string) => (
    <Check
      key={kind}
      checked={order.kinds.includes(kind)}
      onChange={(e) =>
        set({
          kinds: e.target.checked ? [...order.kinds, kind] : order.kinds.filter((k) => k !== kind),
        })
      }
    >
      {allKinds[kind]?.name}
    </Check>
  );
  return (
    <div className="grid gap-5">
      {failed && <Notice>{failed}</Notice>}
      {error && Object.keys(fields).length === 0 && <Notice>{error.message}</Notice>}
      <Select
        label={t.topic}
        value={order.topic_id ?? OTHER}
        onChange={(e) => set({ topic_id: e.target.value === OTHER ? null : e.target.value })}
        error={fields.topic_id}
        options={{
          ...Object.fromEntries(bank.topics.map((x) => [x.id, categoryPath(x)])),
          [OTHER]: t.other,
        }}
      />
      {order.topic_id === null && (
        <Field
          label={t.which}
          value={order.topic}
          maxLength={140}
          placeholder={t.example}
          error={fields.topic}
          onChange={(e) => set({ topic: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t.level}
          value={String(order.level)}
          onChange={(e) => set({ level: Number(e.target.value) })}
          error={fields.level}
          options={words.levels}
        />
        <Select
          label={t.count}
          value={String(order.count)}
          onChange={(e) => set({ count: Number(e.target.value) })}
          error={fields.count}
          options={Object.fromEntries(COUNTS.map((n) => [n, t.amount(n)]))}
        />
      </div>
      <fieldset className="grid gap-x-6 sm:grid-cols-2">
        <legend className="mb-1 font-semibold">{t.kinds}</legend>
        {kinds.map(choice)}
        {math.length > 0 && (
          <details
            className="sm:col-span-2"
            open={order.kinds.some((k) => math.includes(k)) || undefined}
          >
            <summary className="min-h-11 cursor-pointer content-center font-semibold">
              {t.math}
            </summary>
            <p className="text-muted">{t.mathHint}</p>
            <div className="grid gap-x-6 sm:grid-cols-2">{math.map(choice)}</div>
          </details>
        )}
        {games.length > 0 && (
          <details
            className="sm:col-span-2"
            open={order.kinds.some((k) => games.includes(k)) || undefined}
          >
            <summary className="min-h-11 cursor-pointer content-center font-semibold">
              {t.games}
            </summary>
            <div className="grid gap-x-6 sm:grid-cols-2">{games.map(choice)}</div>
          </details>
        )}
        {(order.kinds.length === 0 || wrongKinds) && (
          <p className="text-bad font-semibold sm:col-span-2">{wrongKinds ?? t.oneKind}</p>
        )}
      </fieldset>
      <TextArea
        label={t.material}
        hint={t.materialHint}
        value={order.material}
        rows={4}
        maxLength={MATERIAL}
        error={fields.material}
        onChange={(e) => set({ material: e.target.value })}
      />
      <div className="text-muted -mt-3 flex flex-wrap justify-between gap-x-4">
        <p>{t.privacy}</p>
        {order.material !== '' && (
          <p className="tabular-nums">{t.letters(order.material.length, MATERIAL)}</p>
        )}
      </div>
      {short ? (
        <Short problem={short} onClose={() => setShort(null)} />
      ) : (
        <>
          <p
            className={`rounded-xl px-4 py-3 ${credits.balance < cost ? 'bg-warn-soft' : 'bg-soft'}`}
          >
            {texts.cost(cost, credits.balance)}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy || order.kinds.length === 0} onClick={() => void go()}>
              {t.go}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function Result({
  id,
  onBack,
  onSaved,
}: {
  id: string;
  onBack: (why?: string | null) => void;
  onSaved: (saved: SavedQuestion[]) => void;
}) {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const look = () =>
      ai.job(id, controller.signal).then(
        (next) => {
          if (controller.signal.aborted) return;
          setError(null);
          if (!next.done) timer = setTimeout(() => void look(), EVERY);
          else if (next.questions.length === 0) onBack(next.problem);
          else setJob(next);
        },
        (e: unknown) => {
          if (controller.signal.aborted) return;
          const problem = asApiError(e);
          // Un corte de internet no pierde el pedido: se vuelve a mirar
          if (problem.status === 404) onBack();
          else {
            setError(problem.message);
            timer = setTimeout(() => void look(), EVERY * 2);
          }
        },
      );
    void look();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
    // `onBack` cambia en cada render; el pedido es el mismo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (job) return <Choose job={job} onBack={() => onBack()} onSaved={onSaved} />;
  return (
    <div className="grid gap-4">
      {error && <Notice>{error}</Notice>}
      <div role="status" className="bg-soft grid gap-3 rounded-xl p-5">
        <span
          aria-hidden="true"
          className="border-line border-t-brand size-8 animate-spin rounded-full border-4 motion-reduce:animate-none"
        />
        <p className="text-lg font-semibold">{t.working}</p>
        <p>{t.canClose}</p>
      </div>
    </div>
  );
}

function Choose({
  job,
  onBack,
  onSaved,
}: {
  job: Job;
  onBack: () => void;
  onSaved: (saved: SavedQuestion[]) => void;
}) {
  // Lo dudoso empieza sin marcar: usarlo tiene que ser una decisión
  const [marked, setMarked] = useState<ReadonlySet<number>>(
    () => new Set(job.questions.filter((q) => q.doubt === null).map((q) => q.number)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keep = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await ai.keep(job.id, [...marked]));
    } catch (e) {
      const problem = asApiError(e);
      setError(Object.values(problem.fields)[0] ?? problem.message);
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4">
      <p>
        {t.choose} {t.charged(job.charged ?? 0)}
      </p>
      {!job.checked && <p className="bg-warn-soft rounded-xl px-4 py-3">{t.unchecked}</p>}
      {job.questions.map((q) => (
        <ReadyCard key={q.number} question={{ ...q, topic: '' }}>
          {q.doubt && (
            <p className="bg-warn-soft rounded-lg px-3 py-2">
              <strong>{t.doubt}.</strong> <WithFormulas text={q.doubt} />
            </p>
          )}
          <Check
            checked={marked.has(q.number)}
            onChange={(e) => {
              const next = new Set(marked);
              if (e.target.checked) next.add(q.number);
              else next.delete(q.number);
              setMarked(next);
            }}
          >
            {t.use(q.number)}
          </Check>
        </ReadyCard>
      ))}
      {job.discarded.map((d) => (
        <p key={d.number} className="border-line rounded-xl border px-4 py-3">
          <strong>{t.discarded}.</strong> {d.name && <WithFormulas text={`${d.name}: `} />}
          {d.message}
        </p>
      ))}
      {error && <Notice>{error}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy || marked.size === 0} onClick={() => void keep()}>
          {t.keep}
        </Button>
        <Button look="plain" onClick={onBack}>
          {t.again}
        </Button>
      </div>
    </div>
  );
}

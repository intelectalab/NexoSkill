import { ArrowLeft } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';

import { ai } from '../../ai/api';
import { memory } from '../../ai/memory';
import { ReadExams } from '../../ai/ReadExams';
import { type Problem, problemOf } from '../../ai/Short';
import { texts as allAi } from '../../ai/texts';
import { waitFor } from '../../ai/waitFor';
import { asApiError } from '../../http';
import { TemplateContext } from '../../template';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { tabLook, tabRow } from '../../ui/tab';
import { type Bank, questions } from '../api';
import { texts } from '../texts';
import { examples } from './examples';
import { Guide } from './Guide';
import { noChoices, Review } from './Review';
import {
  ACCEPT,
  endsIn,
  fitsAi,
  gather,
  MAX_BYTES,
  MAX_FILES,
  numbersOf,
  type Settings,
  type Source,
  WITH_AI,
} from './sources';
import { Upload } from './Upload';
import { Write } from './Write';

const t = texts.import;
const aiTexts = allAi.read;
type Tab = keyof typeof t.tabs;

const SEEN = 'traer-preguntas-guia';
/** La primera vez se abre la guía; después, donde se trabaja. */
function firstTab(): Tab {
  try {
    if (localStorage.getItem(SEEN) !== null) return 'write';
    localStorage.setItem(SEEN, '1');
  } catch {
    // Sin memoria en el navegador se abre siempre la guía
  }
  return 'guide';
}

const unreadable = (file: File) =>
  !endsIn(file, ACCEPT)
    ? file.name.toLowerCase().endsWith('.doc')
      ? t.upload.oldWord
      : t.upload.kind
    : file.size > MAX_BYTES
      ? t.upload.size
      : null;

interface Pending {
  id: string;
  name: string;
}
/** Lo que se pagó y todavía no se guarda en el banco: volver a la pantalla no lo pierde. */
const pendingAt = (place: string): Pending[] => {
  try {
    return JSON.parse(memory.get(place) ?? '[]') as Pending[];
  } catch {
    return [];
  }
};

/** Traer preguntas de otro lado: escritas, pegadas o en archivos. Todas entran como borrador. */
export function TakeQuestions({
  bank,
  onSaved,
  onBack,
  onDrafts,
}: {
  bank: Bank;
  onSaved: () => void;
  onBack: () => void;
  onDrafts: () => void;
}) {
  const [tab, setTab] = useState<Tab>(firstTab);
  const [text, setText] = useState(examples[0] ?? '');
  const [settings, setSettings] = useState<Settings>({ topic: '', level: '', repeated: 'ask' });
  const [sources, setSources] = useState<Source[]>([]);
  const [choices, setChoices] = useState(noChoices);
  const [fixed, setFixed] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState(0);
  /** Cuántos archivos se terminaron de leer, para avisar a quien siguió en otra pestaña. */
  const [finished, setFinished] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const nextId = useRef(1);
  const keys = useRef<Record<number, string>>({});
  const alive = useRef<AbortController | null>(null);
  const { ai: offersAi = false } = useContext(TemplateContext);
  const place = `ai-read:${bank.id}`;
  const [short, setShort] = useState<Problem | null>(null);

  const put = (id: number, change: Partial<Source>) =>
    setSources((all) => all.map((s) => (s.id === id ? { ...s, ...change } : s)));
  const keep = (next: Pending[]) =>
    memory.set(place, next.length > 0 ? JSON.stringify(next) : null);

  /** Lo que leyó la IA pasa por el mismo importador que un archivo del docente. */
  const receive = async (source: number, job: Pending, signal: AbortSignal) => {
    const { exam, charged } = await waitFor(
      job.id,
      (done) => (done.exam ? { exam: done.exam, charged: done.charged ?? 0 } : null),
      aiTexts.failed,
      signal,
    );
    const file = new File([exam.text], `${job.name.replace(/\.\w+$/, '')}.txt`, {
      type: 'text/plain',
    });
    const result = await questions.import(bank.id, file, {}, signal);
    put(source, {
      state: 'read',
      file,
      result,
      problem: null,
      notes: [
        aiTexts.pay(charged),
        ...(exam.more ? [aiTexts.more] : []),
        ...(exam.figures > 0 ? [aiTexts.figures(exam.figures)] : []),
        ...(exam.images ? [aiTexts.images] : []),
        ...(exam.people ? [aiTexts.people] : []),
      ],
    });
  };

  useEffect(() => {
    const controller = new AbortController();
    alive.current = controller;
    const resume = async () => {
      const waiting = pendingAt(place);
      // Fuera del montaje: si se desmonta enseguida, no alcanza a empezar
      await Promise.resolve();
      if (waiting.length === 0 || controller.signal.aborted) return;
      setTab('review');
      setBusy(aiTexts.again);
      for (const job of waiting) {
        const id = nextId.current++;
        const file = new File([], job.name);
        setSources((all) => [...all, { id, file, state: 'waiting', result: null, problem: null }]);
        try {
          await receive(id, job, controller.signal);
        } catch (e) {
          if (controller.signal.aborted) return;
          put(id, { state: 'failed', problem: asApiError(e).message });
          keep(pendingAt(place).filter((p) => p.id !== job.id));
        }
      }
      setBusy(null);
    };
    void resume();
    return () => controller.abort();
    // Solo al abrir la pantalla
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canAsk = (file: File) => offersAi && endsIn(file, '.docx') && fitsAi(file);
  const asking = sources.filter((s) => s.state === 'asks');
  const readWithAi = async (most: number) => {
    const signal = alive.current?.signal;
    if (busy !== null || !signal) return;
    setShort(null);
    for (const [i, source] of asking.entries()) {
      setBusy(aiTexts.reading(i + 1, asking.length));
      let job: Pending | null = null;
      try {
        // La misma clave si se reintenta: no se pide ni se cobra dos veces
        keys.current[source.id] ??= crypto.randomUUID();
        const { id } = await ai.read(
          keys.current[source.id] ?? '',
          bank.id,
          source.file,
          most,
          signal,
        );
        job = { id, name: source.file.name };
        keep([...pendingAt(place), job]);
        await receive(source.id, job, signal);
      } catch (e) {
        if (signal.aborted) return;
        const error = asApiError(e);
        const lacks = problemOf(error);
        if (lacks) {
          setShort(lacks);
          break;
        }
        if (job) keep(pendingAt(place).filter((p) => p.id !== job?.id));
        put(source.id, { state: 'failed', problem: error.fields.file ?? error.message });
      }
    }
    setBusy(null);
  };

  /** Uno tras otro: el que falla queda dicho y siguen los demás. */
  const read = async (files: File[]) => {
    if (busy !== null) return;
    setProblem(files.length > MAX_FILES ? t.upload.tooMany : null);
    setSaved(0);
    setFinished(0);
    setTab('review');
    const added = files.slice(0, MAX_FILES).map((file): Source => {
      const seen = offersAi && endsIn(file, WITH_AI);
      const reason = seen ? (fitsAi(file) ? null : t.upload.sizeAi) : unreadable(file);
      return {
        id: nextId.current++,
        file,
        state: reason !== null ? 'failed' : seen ? 'asks' : 'waiting',
        result: null,
        problem: reason,
      };
    });
    setSources((all) => [...all.filter((s) => s.state !== 'saved'), ...added]);
    const good = added.filter((s) => s.state === 'waiting');
    for (const [i, source] of good.entries()) {
      setBusy(t.review.reading(i + 1, good.length));
      try {
        const result = await questions.import(bank.id, source.file, {}, alive.current?.signal);
        // Un Word escrito a su manera: ninguna se entendió
        const loose = result.ready.length + result.repeats.length === 0 && canAsk(source.file);
        put(source.id, { state: loose ? 'asks' : 'read', result });
      } catch (e) {
        if (alive.current?.signal.aborted) return;
        const error = asApiError(e);
        put(
          source.id,
          error.status === 422 && canAsk(source.file)
            ? { state: 'asks' }
            : { state: 'failed', problem: error.fields.file ?? error.message },
        );
      }
    }
    setBusy(null);
    setFinished(good.length);
  };

  const save = async () => {
    const again = settings.repeated === 'replace' || settings.repeated === 'keep';
    const { ready } = gather(sources, settings.repeated === 'keep');
    const list = sources.filter(
      (s) =>
        s.state === 'read' &&
        (ready.some((x) => x.source.id === s.id) || (again && (s.result?.repeats.length ?? 0) > 0)),
    );
    let count = 0;
    setProblem(null);
    for (const [i, source] of list.entries()) {
      setBusy(t.review.savingFiles(i + 1, list.length));
      try {
        const result = await questions.import(bank.id, source.file, {
          save: true,
          level: settings.level,
          topic: settings.topic,
          repeated: settings.repeated === 'ask' ? 'skip' : settings.repeated,
          image_author: choices.author,
          image_license: choices.license,
          case: choices.story,
          case_for: choices.story.trim() === '' ? [] : numbersOf(source, choices.storyFor),
          openings: numbersOf(source, choices.openings),
        });
        count += result.ready.length;
        put(source.id, { state: 'saved', result });
      } catch (e) {
        const error = asApiError(e);
        setProblem(`${source.file.name}: ${Object.values(error.fields)[0] ?? error.message}`);
      }
    }
    setBusy(null);
    setSaved(count);
    if (count > 0) {
      keep([]);
      onSaved();
    }
  };

  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-4xl font-bold">{t.title}</h1>
          <p className="text-muted">{t.subtitle}</p>
        </div>
        <Button look="plain" onClick={onBack}>
          <ArrowLeft aria-hidden="true" className="-ml-1 inline size-5" /> {t.back}
        </Button>
      </header>
      <div role="tablist" aria-label={t.title} className={tabRow}>
        {(Object.keys(t.tabs) as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              if (key === 'review' && busy === null) setFinished(0);
              setTab(key);
            }}
            className={tabLook(tab === key)}
          >
            {t.tabs[key]}
          </button>
        ))}
      </div>
      {problem && <Notice>{problem}</Notice>}
      {tab !== 'review' && (busy !== null || finished > 0) && (
        <div
          role="status"
          className="bg-soft flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
        >
          <p className="font-semibold">{busy ?? t.review.finished(finished)}</p>
          {busy === null && (
            <Button
              look="plain"
              onClick={() => {
                setFinished(0);
                setTab('review');
              }}
            >
              {t.review.goSee}
            </Button>
          )}
        </div>
      )}
      {tab === 'guide' && (
        <Guide bank={bank.id} onWrite={() => setTab('write')} onUpload={() => setTab('upload')} />
      )}
      {tab === 'write' && (
        <Write bank={bank.id} text={text} onText={setText} onSaved={onSaved} onDrafts={onDrafts} />
      )}
      {tab === 'upload' && (
        <Upload
          bank={bank}
          settings={settings}
          onSettings={setSettings}
          ai={offersAi}
          onFiles={(files) => void read(files)}
        />
      )}
      {tab === 'review' && (
        <Review
          sources={sources}
          busy={busy}
          saved={saved}
          settings={settings}
          onSettings={setSettings}
          choices={choices}
          onChoices={setChoices}
          exams={
            asking.length > 0 && busy === null ? (
              <ReadExams
                names={asking.map((s) => s.file.name)}
                busy={busy !== null}
                problem={short}
                onRead={(most) => void readWithAi(most)}
                onLeave={() => {
                  setShort(null);
                  asking.forEach((s) =>
                    put(
                      s.id,
                      s.result ? { state: 'read' } : { state: 'failed', problem: aiTexts.left },
                    ),
                  );
                }}
              />
            ) : null
          }
          fixed={fixed}
          onFix={(key, question) => {
            setFixed(new Set([...fixed, key]));
            setText(
              examples.includes(text) || text.trim() === ''
                ? question.before
                : `${text.trimEnd()}\n\n${question.before}`,
            );
            setTab('write');
          }}
          onSave={() => void save()}
          onDrafts={onDrafts}
          onClear={() => {
            setSources([]);
            setShort(null);
            keep([]);
            setChoices(noChoices);
            setFixed(new Set());
            setSaved(0);
            setProblem(null);
            setTab('upload');
          }}
        />
      )}
    </section>
  );
}

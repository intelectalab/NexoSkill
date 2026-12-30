import { ArrowLeft } from 'lucide-react';
import { PageNote, PageTitle } from '../../ui/PageTitle';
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
import { type Bank, type Imported, questions } from '../api';
import { texts } from '../texts';
import { examples } from './examples';
import { Guide } from './Guide';
import { noChoices, Review } from './Review';
import { type Taken, takenFrom } from './Saved';
import {
  ACCEPT,
  endsIn,
  fitsAi,
  gather,
  keyOf,
  MAX_BYTES,
  MAX_FILES,
  numbersOf,
  placesOf,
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

const EVERY = 1500;
const pause = () => new Promise((resolve) => setTimeout(resolve, EVERY));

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

/** Traer preguntas de otro lado: escritas, pegadas o en archivos. Quedan listas para usarse, salvo que se pida revisarlas antes. */
export function TakeQuestions({
  bank,
  onSaved,
  onTaken,
  onBack,
  onDrafts,
}: {
  bank: Bank;
  /** Cambió el banco. */
  onSaved: () => void;
  /** Se traen para usarlas en otra parte: qué se guardó, o que se deshizo. */
  onTaken?: (taken: Taken) => void;
  /** Sin esto está en una ventana, que ya tiene su título y su salida. */
  onBack?: () => void;
  onDrafts?: (published: boolean) => void;
}) {
  /** Lo que subió antes de irse a otra página. */
  const left = (bank.readings ?? 0) > 0;
  const [tab, setTab] = useState<Tab>(() => (left ? 'review' : onTaken ? 'upload' : firstTab()));
  const [text, setText] = useState(examples[0] ?? '');
  const [settings, setSettings] = useState<Settings>({
    topic: '',
    level: '',
    publish: true,
    places: {},
    repeated: 'ask',
  });
  const [sources, setSources] = useState<Source[]>([]);
  const [choices, setChoices] = useState(noChoices);
  const [fixed, setFixed] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(left ? t.review.back : null);
  const [saved, setSaved] = useState<Taken | null>(null);
  /** Cuántos archivos se terminaron de leer, para avisar a quien siguió en otra pestaña. */
  const [finished, setFinished] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const nextId = useRef(1);
  /** Ya están en el servidor: puede irse. */
  const [away, setAway] = useState(false);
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
      reading: undefined,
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

  /** Espera a que el servidor los lea y toma cada uno apenas está. */
  const follow = async (list: Source[], signal: AbortSignal) => {
    const pending = new Map(list.map((s) => [s.reading, s]));
    let cuts = 0;
    try {
      while (pending.size > 0) {
        try {
          const all = await questions.readings(bank.id, signal);
          setAway(all.some((r) => r.state === 'WAITING'));
          for (const r of all) {
            const source = pending.get(r.id);
            if (!source || r.state === 'WAITING') continue;
            const result =
              r.state === 'READ' ? await questions.reading(bank.id, r.id, signal) : null;
            pending.delete(r.id);
            // Un Word escrito a su manera: ninguna se entendió
            const loose =
              (result?.ready.length ?? 0) + (result?.repeats.length ?? 0) === 0 &&
              canAsk(source.file);
            put(source.id, {
              state: loose ? 'asks' : result ? 'read' : 'failed',
              result,
              problem: loose ? null : r.problem,
              ...(result?.people ? { notes: [aiTexts.people] } : {}),
            });
          }
          cuts = 0;
        } catch (e) {
          // Un corte de internet no pierde nada: siguen en el servidor
          if (signal.aborted || ++cuts > 5) throw e;
        }
        if (pending.size > 0) {
          setBusy(t.review.reading(list.length - pending.size + 1, list.length));
          await pause();
          if (signal.aborted) return;
        }
      }
    } finally {
      setAway(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    alive.current = controller;
    const resume = async () => {
      const waiting = pendingAt(place);
      // Fuera del montaje: si se desmonta enseguida, no alcanza a empezar
      await Promise.resolve();
      if (controller.signal.aborted) return;
      const before = await questions.readings(bank.id, controller.signal).catch((e: unknown) => {
        if (left && !controller.signal.aborted) setProblem(asApiError(e).message);
        return [];
      });
      if (controller.signal.aborted) return;
      setBusy(null);
      if (before.length > 0) {
        const again = before.map((r): Source => ({
          id: nextId.current++,
          file: new File([], r.name),
          reading: r.id,
          state: 'waiting',
          result: null,
          problem: null,
        }));
        setSources((all) => [...all, ...again]);
        setTab('review');
        setBusy(t.review.back);
        try {
          await follow(again, controller.signal);
        } catch (e) {
          if (controller.signal.aborted) return;
          setProblem(asApiError(e).message);
        }
        setBusy(null);
      }
      if (waiting.length === 0) return;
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
  /** Se borran del servidor. Si no se pudo, se borran solos a los siete días. */
  const drop = (ids: string[]) =>
    ids.length === 0
      ? Promise.resolve()
      : questions.forgetReadings(bank.id, ids).catch(() => undefined);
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
        const file =
          source.reading !== undefined && source.file.size === 0
            ? await questions.readingFile(bank.id, source.reading, source.file.name)
            : source.file;
        const { id } = await ai.read(keys.current[source.id] ?? '', bank.id, file, most, signal);
        job = { id, name: source.file.name };
        keep([...pendingAt(place), job]);
        await receive(source.id, job, signal);
        // De ahí en adelante vale lo que leyó la IA
        if (source.reading !== undefined) await drop([source.reading]);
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

  /** Se suben uno tras otro y el servidor los lee: el que falla queda dicho y siguen los demás. */
  const read = async (files: File[]) => {
    const signal = alive.current?.signal;
    if (busy !== null || !signal) return;
    setProblem(files.length > MAX_FILES ? t.upload.tooMany : null);
    setSaved(null);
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
    const batch = crypto.randomUUID();
    const sent: Source[] = [];
    for (const [i, source] of good.entries()) {
      setBusy(t.review.sending(i + 1, good.length));
      try {
        const { id } = await questions.upload(bank.id, source.file, batch, good.length, signal);
        const reading = { ...source, reading: id };
        put(source.id, reading);
        sent.push(reading);
      } catch (e) {
        if (signal.aborted) return;
        const error = asApiError(e);
        put(source.id, { state: 'failed', problem: error.fields.file ?? error.message });
      }
    }
    try {
      await follow(sent, signal);
    } catch (e) {
      if (signal.aborted) return;
      setProblem(asApiError(e).message);
    }
    if (signal.aborted) return;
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
    const done: Imported[] = [];
    let failed = false;
    setProblem(null);
    for (const [i, source] of list.entries()) {
      setBusy(t.review.savingFiles(i + 1, list.length));
      try {
        const from = source.reading === undefined ? source.file : { reading: source.reading };
        const result = await questions.import(bank.id, from, {
          save: true,
          level: settings.level,
          topic: settings.topic,
          publish: settings.publish,
          places: placesOf(settings),
          repeated: settings.repeated === 'ask' ? 'skip' : settings.repeated,
          image_author: choices.author,
          image_license: choices.license,
          case: choices.story,
          case_for: choices.story.trim() === '' ? [] : numbersOf(source, choices.storyFor),
          openings: numbersOf(source, choices.openings),
        });
        done.push(result);
        put(source.id, { state: 'saved', result });
      } catch (e) {
        failed = true;
        const error = asApiError(e);
        setProblem(`${source.file.name}: ${Object.values(error.fields)[0] ?? error.message}`);
      }
    }
    setBusy(null);
    const wrong = sources.some(
      (s) =>
        s.state === 'asks' ||
        s.problem !== null ||
        (s.result?.errors ?? []).some((q) => !fixed.has(keyOf(s, q.number))),
    );
    const taken = takenFrom(bank.id, done, failed || wrong);
    if (taken.questions.length > 0) {
      setSaved(taken);
      // Los que no traían nada que guardar ya se vieron
      void drop(
        sources.flatMap((s) =>
          s.reading !== undefined && s.state !== 'asks' && !list.includes(s) ? [s.reading] : [],
        ),
      );
      keep([]);
      onSaved();
      onTaken?.(taken);
    }
  };
  const undone = (next: Taken) => {
    onSaved();
    onTaken?.(next);
  };

  return (
    <section className="grid gap-6">
      {onBack && (
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="grid gap-1">
            <PageTitle>{t.title}</PageTitle>
            <PageNote>{t.subtitle}</PageNote>
          </div>
          <Button look="plain" onClick={onBack}>
            <ArrowLeft aria-hidden="true" className="-ml-1 inline size-5" /> {t.back}
          </Button>
        </header>
      )}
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
          <p className="font-semibold">
            {busy ?? t.review.finished(finished)}
            {away && ` ${t.review.away}`}
          </p>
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
        <Guide bank={bank} onWrite={() => setTab('write')} onUpload={() => setTab('upload')} />
      )}
      {tab === 'write' && (
        <Write
          bank={bank}
          text={text}
          onText={setText}
          settings={settings}
          onSettings={setSettings}
          onSaved={(taken) => {
            onSaved();
            onTaken?.(taken);
          }}
          onUndone={undone}
          onDrafts={onDrafts}
        />
      )}
      {tab === 'upload' && (
        <Upload
          bank={bank}
          settings={settings}
          onSettings={setSettings}
          onBank={onSaved}
          ai={offersAi}
          onFiles={(files) => void read(files)}
        />
      )}
      {tab === 'review' && (
        <Review
          sources={sources}
          busy={busy !== null && away ? `${busy} ${t.review.away}` : busy}
          saved={saved}
          bank={bank}
          onUndone={(next) => {
            setSaved(next);
            undone(next);
          }}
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
            void drop(sources.flatMap((s) => (s.reading === undefined ? [] : [s.reading])));
            setSources([]);
            setShort(null);
            keep([]);
            setChoices(noChoices);
            setFixed(new Set());
            setSaved(null);
            setProblem(null);
            setTab('upload');
          }}
        />
      )}
    </section>
  );
}

import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { asApiError } from '../../http';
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
  gather,
  MAX_BYTES,
  MAX_FILES,
  numbersOf,
  type Settings,
  type Source,
} from './sources';
import { Upload } from './Upload';
import { Write } from './Write';

const t = texts.import;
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
  !ACCEPT.split(',').some((end) => file.name.toLowerCase().endsWith(end))
    ? file.name.toLowerCase().endsWith('.doc')
      ? t.upload.oldWord
      : t.upload.kind
    : file.size > MAX_BYTES
      ? t.upload.size
      : null;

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
  const alive = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = new AbortController();
    return () => alive.current?.abort();
  }, []);

  const put = (id: number, change: Partial<Source>) =>
    setSources((all) => all.map((s) => (s.id === id ? { ...s, ...change } : s)));

  /** Uno tras otro: el que falla queda dicho y siguen los demás. */
  const read = async (files: File[]) => {
    if (busy !== null) return;
    setProblem(files.length > MAX_FILES ? t.upload.tooMany : null);
    setSaved(0);
    setFinished(0);
    setTab('review');
    const added = files.slice(0, MAX_FILES).map((file): Source => {
      const reason = unreadable(file);
      return {
        id: nextId.current++,
        file,
        state: reason === null ? 'waiting' : 'failed',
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
        put(source.id, { state: 'read', result });
      } catch (e) {
        if (alive.current?.signal.aborted) return;
        const error = asApiError(e);
        put(source.id, { state: 'failed', problem: error.fields.file ?? error.message });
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
    if (count > 0) onSaved();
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

import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { Download, FolderPlus, Pencil, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { PageActions, PageNote, PageTitle } from '../ui/PageTitle';
import { useContext, useEffect, useState } from 'react';

import { texts as aiTexts } from '../ai/texts';
import { WriteQuestions } from '../ai/WriteQuestions';
import { when } from '../dates';
import { asApiError } from '../http';
import { useMay } from '../permissions';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { WithFormulas } from '../ui/RichText';
import { useOpening } from '../router';
import { TemplateContext } from '../template';
import { Select } from '../ui/Select';
import { tabLook, tabRow } from '../ui/tab';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  type Bank,
  type BankImport,
  type Filter,
  type QuestionPage,
  type QuestionRow,
  questions,
  type Stayed,
  type Topic,
} from './api';
import { branchOf, categoryOptions } from './categories';
import { Export } from './Export';
import { TakeQuestions } from './import/TakeQuestions';
import { KindCards } from './KindCards';
import { kinds } from './kinds';
import { LookQuestion } from './LookQuestion';
import { QuestionEditor } from './QuestionEditor';
import { Thumb } from './Picture';
import { type Picked, QuestionPicker } from './QuestionPicker';
import { Several } from './Several';
import { StayedList } from './StayedList';
import { texts } from './texts';
import { TopicForm } from './TopicForm';

const t = texts.bank;

/** Cuántas manda el servidor por página. */
const PAGE = 30;

type Editing = { id: string; kind: null } | { id: null; kind: string };

/** El banco general o el de un curso: preguntas, temas y el formulario para escribirlas. */
export function BankView({
  courseId = null,
  startWith = null,
  onStarted,
}: {
  courseId?: string | null;
  /** Abre directo el formulario de este tipo. */
  startWith?: string | null;
  onStarted?: () => void;
}) {
  const [bank, error, setBank] = useLoad((signal) => questions.bank(courseId, signal), 'banco');
  const [tab, setTab] = useState<keyof typeof t.tabs>('questions');
  const [editing, setEditing] = useState<Editing | null>(
    startWith !== null && kinds[startWith] ? { id: null, kind: startWith } : null,
  );
  const [taking, setTaking] = useState(false);
  const [version, setVersion] = useState(0);
  /** Volvió de una pregunta nueva a elegir otro tipo. */
  const [choosing, setChoosing] = useState(false);
  // Aquí y no en la lista: al volver de una pregunta se sigue donde estaba
  const [filter, setFilter] = useState<Filter>({});
  const [lastTopic, setLastTopic] = useState<string>();
  // Quien acaba de abrir su cuenta llega directo a traer sus preguntas
  useOpening(bank !== null, (what) => {
    if (what === 'import') setTaking(true);
  });

  if (bank === null) return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  if (editing) {
    return (
      <QuestionEditor
        key={editing.id ?? editing.kind}
        bank={bank}
        id={editing.id}
        kind={editing.kind}
        topic={filter.topic || lastTopic}
        onBank={setBank}
        onOther={() => {
          setEditing(null);
          setChoosing(true);
          onStarted?.();
        }}
        onDone={(topic) => {
          if (topic) setLastTopic(topic);
          setEditing(null);
          setVersion(version + 1);
          onStarted?.();
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  if (taking) {
    const back = (next?: Filter) => {
      if (next) {
        setFilter(next);
        setTab('questions');
      }
      setTaking(false);
      void questions.bank(courseId).then(setBank, () => undefined);
      setVersion(version + 1);
      window.scrollTo(0, 0);
    };
    return (
      <TakeQuestions
        bank={bank}
        // Pueden traer temas nuevos
        onSaved={() => void questions.bank(courseId).then(setBank, () => undefined)}
        onBack={() => back()}
        onDrafts={(published) => back(published ? {} : { status: 'DRAFT' })}
      />
    );
  }

  const waiting = bank.readings ?? 0;
  const imports = bank.imports ?? [];
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        {courseId === null && <PageTitle>{t.title}</PageTitle>}
        {courseId === null ? (
          <PageNote>{t.general}</PageNote>
        ) : (
          <p className="text-muted">{t.course}</p>
        )}
      </header>
      {waiting > 0 && (
        <div className="bg-soft flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
          <p className="font-semibold">{texts.import.review.waiting(waiting)}</p>
          <Button look="plain" onClick={() => setTaking(true)}>
            {texts.import.review.open}
          </Button>
        </div>
      )}
      {imports.length > 0 && (
        <Imports
          bank={bank.id}
          list={imports}
          onUndone={() => {
            void questions.bank(courseId).then(setBank, () => undefined);
            setVersion(version + 1);
          }}
        />
      )}
      <div role="tablist" aria-label={t.title} className={tabRow}>
        {(Object.keys(t.tabs) as (keyof typeof t.tabs)[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={tabLook(tab === key)}
          >
            {t.tabs[key]}
          </button>
        ))}
      </div>
      {tab === 'questions' ? (
        <Questions
          key={version}
          bank={bank}
          courseId={courseId}
          filter={filter}
          onFilter={setFilter}
          choosing={choosing}
          onOpen={(next) => {
            setChoosing(false);
            setEditing(next);
          }}
          onTake={() => {
            setTaking(true);
            window.scrollTo(0, 0);
          }}
          // Puede traer un tema nuevo
          onWritten={() => void questions.bank(courseId).then(setBank, () => undefined)}
        />
      ) : (
        <Topics bank={bank} onBank={setBank} />
      )}
    </section>
  );
}

/** Traer mil preguntas es un clic: quitarlas también. */
function Imports({
  bank,
  list,
  onUndone,
}: {
  bank: string;
  list: BankImport[];
  onUndone: () => void;
}) {
  const u = texts.undo;
  const [asking, setAsking] = useState<BankImport | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [stayed, setStayed] = useState<{ list: Stayed[]; count: number }>({ list: [], count: 0 });
  return (
    <details>
      <summary className="min-h-11 cursor-pointer content-center font-semibold">
        {u.title(list.length)}
      </summary>
      <ul className="divide-line divide-y">
        {list.map((one) => (
          <li key={one.id} className="flex flex-wrap items-center justify-between gap-x-5 py-1">
            <span className="min-w-0 break-words">
              {u.line(one.name, one.questions)} <span className="text-muted">· {when(one.at)}</span>
            </span>
            <button
              type="button"
              aria-label={u.of(one.name)}
              onClick={() => setAsking(one)}
              className="text-brand-ink min-h-11 font-semibold underline"
            >
              {u.action}
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className={said ? 'text-ok font-semibold' : 'sr-only'}>
        {said}
      </p>
      <StayedList {...stayed} />
      {asking && (
        <Confirm
          title={u.ask}
          detail={u.detail(asking.questions)}
          action={u.yes}
          onConfirm={async () => {
            const { gone, kept, stayed: list = [] } = await questions.undo(bank, asking.id);
            setStayed({ list, count: kept });
            setSaid(u.done(gone, kept));
            onUndone();
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </details>
  );
}

type Asking =
  | { kind: 'remove' | 'take-out' | 'general'; question: QuestionRow }
  | { kind: 'gallery' | 'bring' | 'write' };

function Questions({
  bank,
  courseId,
  filter,
  onFilter,
  choosing,
  onOpen,
  onTake,
  onWritten,
}: {
  bank: Bank;
  courseId: string | null;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  /** Empieza eligiendo el tipo de una nueva. */
  choosing: boolean;
  onOpen: (editing: Editing) => void;
  onTake: () => void;
  onWritten: () => void;
}) {
  const { ai = false } = useContext(TemplateContext);
  const [written, setWritten] = useState<{ all: number; drafts: number } | null>(null);
  const [page, setPage] = useState<QuestionPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(choosing ? { kind: 'gallery' } : null);
  const [attempt, setAttempt] = useState(0);
  const reload = () => setAttempt((n) => n + 1);
  const change = (next: Filter) => onFilter({ ...filter, page: 1, ...next });
  const [chosen, setChosen] = useState<string[]>([]);
  /** Todas las del filtro, también las que no están en esta página. */
  const [whole, setWhole] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [stayed, setStayed] = useState<{ list: Stayed[]; count: number }>({ list: [], count: 0 });
  const [exporting, setExporting] = useState(false);
  /** Cuál se está leyendo, contando desde la primera de la lista completa. */
  const [looking, setLooking] = useState<number | null>(null);
  const after = (what: string, list: Stayed[] = [], count = 0) => {
    setSaid(what);
    setStayed({ list, count });
    setChosen([]);
    setWhole(false);
    // La última página puede quedar vacía
    change({});
    reload();
    // Cambia cuántas tiene cada categoría
    onWritten();
  };
  const publish = useSubmit(async () => {
    const done = await questions.several(bank.id, 'publish', { ids: null, filter });
    after(texts.several.done(done.done));
  });

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        questions.list(bank.id, filter, controller.signal).then(
          (next) => {
            setPage(next);
            setError(null);
            setChosen([]);
            setWhole(false);
          },
          (e: unknown) => {
            if (!controller.signal.aborted) setError(asApiError(e).message);
          },
        );
      },
      filter.q ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [bank.id, filter, attempt]);

  const edits = useMay('bank.edit');
  /** Las de esta página que se pueden elegir. */
  const able = edits
    ? (page?.data ?? [])
        .filter((q) => q.status !== 'ARCHIVED' && q.can_change && !q.brought)
        .map((q) => q.id)
    : [];
  const drafts = edits ? (page?.meta.drafts ?? 0) : 0;
  const filtering = Object.entries(filter).some(([key, value]) => key !== 'page' && value);

  return (
    <div className="grid gap-5">
      {edits && (
        <PageActions>
          <Button onClick={() => setAsking({ kind: 'gallery' })}>
            <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
          </Button>
          {courseId !== null && (
            <Button look="plain" onClick={() => setAsking({ kind: 'bring' })}>
              {t.bring}
            </Button>
          )}
          <Button look="plain" onClick={onTake}>
            <Upload aria-hidden="true" className="-ml-1 inline size-5" /> {texts.import.open}
          </Button>
          {(page?.meta.total ?? 0) > 0 && (
            <Button
              look="plain"
              disabled={bank.can_export === false}
              reason={bank.can_export === false && texts.export.notInPlan}
              onClick={() => setExporting(true)}
            >
              <Download aria-hidden="true" className="-ml-1 inline size-5" /> {texts.export.open}
            </Button>
          )}
          {ai && (
            <Button look="plain" onClick={() => setAsking({ kind: 'write' })}>
              <Sparkles aria-hidden="true" className="-ml-1 inline size-5" /> {aiTexts.write.open}
            </Button>
          )}
        </PageActions>
      )}
      {written && (
        <p role="status" className="bg-ok-soft rounded-xl p-4">
          {aiTexts.write.done(written.all, written.drafts)}
        </p>
      )}
      <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr] max-lg:[&>:first-child]:col-span-2">
        <Field
          label={t.search}
          type="search"
          value={filter.q ?? ''}
          onChange={(e) => change({ q: e.target.value })}
        />
        <Select
          label={t.topic}
          options={{
            '': t.allTopics,
            ...categoryOptions(bank.topics),
          }}
          value={filter.topic ?? ''}
          onChange={(e) => change({ topic: e.target.value })}
        />
        <Select
          label={t.kind}
          options={{
            '': t.all,
            ...Object.fromEntries(Object.entries(kinds).map(([code, k]) => [code, k.name])),
          }}
          value={filter.kind ?? ''}
          onChange={(e) => change({ kind: e.target.value })}
        />
        <Select
          label={t.status}
          options={{ '': t.active, ...texts.status }}
          value={filter.status ?? ''}
          onChange={(e) => change({ status: e.target.value })}
        />
      </div>
      <details open={Boolean(filter.level) || filter.subs === '0' || undefined}>
        <summary className="min-h-11 cursor-pointer content-center font-semibold">{t.more}</summary>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 py-2">
          <Select
            label={t.levelFilter}
            options={{ '': t.all, '0': t.withoutLevel, ...texts.levels }}
            value={filter.level ?? ''}
            onChange={(e) => change({ level: e.target.value })}
          />
          {filter.topic && (
            <Check
              checked={filter.subs !== '0'}
              onChange={(e) => change({ subs: e.target.checked ? '' : '0' })}
            >
              {t.subs}
            </Check>
          )}
        </div>
      </details>
      {error && (
        <div className="grid justify-items-start gap-3">
          <Notice>{error}</Notice>
          <Button look="plain" onClick={reload}>
            {texts.retry}
          </Button>
        </div>
      )}
      <div role="status" className="text-muted">
        {page === null ? (
          !error && texts.loading
        ) : page.meta.total === 0 ? (
          <Empty>{filtering ? t.noResults : t.empty}</Empty>
        ) : (
          t.count(page.meta.total)
        )}
      </div>
      {said && (
        <div className="bg-ok-soft rounded-xl p-4">
          <p role="status">{said}</p>
          <StayedList {...stayed} />
        </div>
      )}
      {drafts > 0 && chosen.length === 0 && (
        <div className="border-brand-ink bg-surface flex flex-wrap items-center gap-x-5 gap-y-3 border-l-6 p-4 sm:px-5">
          <p>{texts.drafts.waiting(drafts)}</p>
          <Button onClick={publish.run} disabled={publish.busy}>
            {texts.drafts.publish(drafts)}
          </Button>
          {publish.message && <Notice>{publish.message}</Notice>}
        </div>
      )}
      {able.length > 0 && (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-x-5">
            <Check
              checked={chosen.length === able.length}
              onChange={() => {
                setSaid(null);
                setWhole(false);
                setChosen(chosen.length === able.length ? [] : able);
              }}
            >
              {texts.several.page}
            </Check>
            {chosen.length === able.length && (page?.meta.pages ?? 1) > 1 && !whole && (
              <button
                type="button"
                className="text-brand-ink min-h-11 font-semibold underline"
                onClick={() => setWhole(true)}
              >
                {texts.several.all(page?.meta.total ?? 0)}
              </button>
            )}
          </div>
          {chosen.length > 0 && (
            <div className="bg-soft rounded-xl p-4">
              <Several
                bank={bank}
                filter={filter}
                ids={whole ? null : chosen}
                count={whole ? (page?.meta.total ?? 0) : chosen.length}
                drafts={
                  whole
                    ? drafts
                    : (page?.data ?? []).filter(
                        (q) => q.status === 'DRAFT' && chosen.includes(q.id),
                      ).length
                }
                onDone={after}
              />
            </div>
          )}
        </div>
      )}
      {page !== null && page.data.length > 0 && (
        <ul className="sheet divide-line divide-y">
          {page.data.map((q, i) => (
            <Row
              key={q.id}
              question={q}
              ofCourse={courseId !== null}
              chosen={able.includes(q.id) ? chosen.includes(q.id) : null}
              onChoose={() => {
                setWhole(false);
                setSaid(null);
                setChosen(
                  chosen.includes(q.id) ? chosen.filter((id) => id !== q.id) : [...chosen, q.id],
                );
              }}
              onOpen={onOpen}
              onLook={() => setLooking((page.meta.page - 1) * PAGE + i)}
              onAsk={setAsking}
              onChanged={reload}
            />
          ))}
        </ul>
      )}
      {page !== null && page.meta.pages > 1 && (
        <nav className="flex flex-wrap items-center gap-3" aria-label={t.title}>
          <Button
            look="plain"
            disabled={page.meta.page <= 1}
            onClick={() => change({ page: page.meta.page - 1 })}
          >
            {t.previous}
          </Button>
          <span className="tabular-nums">{t.page(page.meta.page, page.meta.pages)}</span>
          <Button
            look="plain"
            disabled={page.meta.page >= page.meta.pages}
            onClick={() => change({ page: page.meta.page + 1 })}
          >
            {t.next}
          </Button>
        </nav>
      )}

      {looking !== null && page !== null && (
        <LookQuestion
          id={
            page.meta.page === Math.floor(looking / PAGE) + 1
              ? (page.data[looking % PAGE]?.id ?? null)
              : null
          }
          at={looking}
          total={page.meta.total}
          onGo={(at) => {
            setLooking(at);
            const next = Math.floor(at / PAGE) + 1;
            // Sigue en la página de al lado sin cerrar
            if (next !== page.meta.page) change({ page: next });
          }}
          onEdit={
            edits
              ? (question) => {
                  setLooking(null);
                  onOpen({ id: question.id, kind: null });
                }
              : undefined
          }
          onClose={() => setLooking(null)}
        />
      )}
      {exporting && (
        <Export
          bank={bank.id}
          filter={filter}
          count={page?.meta.total ?? 0}
          onClose={() => setExporting(false)}
        />
      )}
      {asking?.kind === 'write' && (
        <WriteQuestions
          bank={bank}
          topicId={filter.topic ?? null}
          onClose={() => setAsking(null)}
          onSaved={(saved) => {
            setAsking(null);
            setWritten({
              all: saved.length,
              drafts: saved.filter((q) => q.published === false).length,
            });
            onWritten();
            change({});
            reload();
          }}
        />
      )}
      {asking?.kind === 'gallery' && (
        <Dialog title={texts.gallery.title} onClose={() => setAsking(null)} wide>
          <KindCards heading="h3" onCreate={(kind) => onOpen({ id: null, kind })} />
          <Button look="plain" className="mt-5" onClick={() => setAsking(null)}>
            {texts.cancel}
          </Button>
        </Dialog>
      )}
      {asking?.kind === 'bring' && courseId !== null && (
        <Bring
          courseId={courseId}
          onDone={() => {
            setAsking(null);
            reload();
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {asking?.kind === 'remove' && (
        <Remove
          question={asking.question}
          onDone={() => {
            setAsking(null);
            reload();
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {asking?.kind === 'take-out' && courseId !== null && (
        <Confirm
          title={t.takeOut}
          detail={t.takeOutDetail}
          action={t.takeOut}
          onConfirm={async () => {
            await questions.takeOut(courseId, asking.question.id);
            reload();
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {asking?.kind === 'general' && (
        <ToGeneral
          question={asking.question}
          onDone={() => {
            setAsking(null);
            reload();
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}

function Row({
  question: q,
  ofCourse,
  chosen,
  onChoose,
  onOpen,
  onLook,
  onAsk,
  onChanged,
}: {
  question: QuestionRow;
  ofCourse: boolean;
  /** Null si no se puede elegir para publicarla. */
  chosen: boolean | null;
  onChoose: () => void;
  onOpen: (editing: Editing) => void;
  onLook: () => void;
  onAsk: (asking: Asking) => void;
  onChanged: () => void;
}) {
  const edits = useMay('bank.edit');
  const kind = kinds[q.kind];
  const restore = useSubmit(async () => {
    await questions.restore(q.id);
    onChanged();
  });
  const small = 'text-brand-ink min-h-11 px-2 font-semibold hover:underline';
  return (
    <li className="hover:bg-soft flex flex-wrap items-center gap-x-4 px-2">
      {chosen !== null && (
        <Check checked={chosen} onChange={onChoose}>
          <span className="sr-only">{texts.drafts.choose(plain(q.stem))}</span>
        </Check>
      )}
      <button
        type="button"
        aria-label={t.open(plain(q.stem))}
        onClick={() => onOpen({ id: q.id, kind: null })}
        className="group flex min-h-16 min-w-0 flex-1 basis-60 items-center gap-4 py-3 text-left"
      >
        {kind && <kind.icon aria-hidden="true" className="text-brand-ink size-6 shrink-0" />}
        {q.figure && <Thumb url={q.figure} />}
        <span className="grid min-w-0 flex-1 gap-x-8 gap-y-1 sm:grid-cols-[1fr_9rem] sm:items-center">
          <span className="grid gap-0.5">
            <span className="line-clamp-2 text-lg leading-snug font-semibold break-words group-hover:underline">
              <WithFormulas text={q.stem} />
            </span>
            <span className="text-muted flex flex-wrap gap-x-4 text-[0.9375rem]">
              <span>{kind?.name}</span>
              <span>{q.path ?? q.topic}</span>
              {ofCourse && <span>{q.brought ? t.brought : t.ofCourse}</span>}
            </span>
          </span>
          <span className="flex flex-wrap gap-x-4 text-[0.9375rem] sm:grid">
            <span>{t.level(q.level)}</span>
            <span
              className={
                q.has_changes || q.status === 'DRAFT' ? 'text-warn font-semibold' : 'text-muted'
              }
            >
              {q.has_changes ? t.changes : texts.status[q.status]}
            </span>
          </span>
        </span>
      </button>
      <span className="flex flex-wrap">
        <button
          type="button"
          className={small}
          aria-label={texts.look.openOne(plain(q.stem))}
          onClick={onLook}
        >
          {texts.look.open}
        </button>
        {edits &&
          (q.brought ? (
            <button
              type="button"
              className={small}
              onClick={() => onAsk({ kind: 'take-out', question: q })}
            >
              {t.takeOut}
            </button>
          ) : (
            q.can_change &&
            (q.status === 'ARCHIVED' ? (
              <button type="button" className={small} onClick={restore.run} disabled={restore.busy}>
                {t.restore}
              </button>
            ) : (
              <>
                {ofCourse && (
                  <button
                    type="button"
                    className={small}
                    onClick={() => onAsk({ kind: 'general', question: q })}
                  >
                    {t.toGeneral}
                  </button>
                )}
                <button
                  type="button"
                  className={small}
                  aria-label={`${t.archive}: ${plain(q.stem)}`}
                  onClick={() => onAsk({ kind: 'remove', question: q })}
                >
                  {t.archive}
                </button>
              </>
            ))
          ))}
      </span>
      {restore.message && <Notice>{restore.message}</Notice>}
    </li>
  );
}

function Remove({
  question,
  onDone,
  onClose,
}: {
  question: QuestionRow;
  onDone: () => void;
  onClose: () => void;
}) {
  const form = useSubmit(async () => {
    await questions.remove(question.id);
    onDone();
  });
  const problem = form.fields.question ?? form.message;
  return (
    <Dialog title={t.archiveTitle} onClose={onClose}>
      <div className="grid gap-5">
        <p className="line-clamp-3 font-semibold break-words">
          <WithFormulas text={question.stem} />
        </p>
        <p>{t.archiveDetail}</p>
        {problem && <Notice>{problem}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button onClick={form.run} disabled={form.busy}>
            {t.archiveAction}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </div>
    </Dialog>
  );
}

function Bring({
  courseId,
  onDone,
  onClose,
}: {
  courseId: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Picked[]>([]);
  const form = useSubmit(async () => {
    await questions.bring(
      courseId,
      picked.map((q) => q.id),
    );
    onDone();
  });
  return (
    <Dialog title={t.bringTitle} onClose={onClose} wide>
      <div className="grid gap-5">
        <p className="text-muted">{t.bringDetail}</p>
        <QuestionPicker
          courseId={null}
          picked={picked}
          onChange={setPicked}
          max={50}
          writes={false}
        />
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button onClick={form.run} disabled={form.busy || picked.length === 0}>
            {texts.picker.add}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </div>
    </Dialog>
  );
}

function ToGeneral({
  question,
  onDone,
  onClose,
}: {
  question: QuestionRow;
  onDone: () => void;
  onClose: () => void;
}) {
  const [general, error] = useLoad((signal) => questions.bank(null, signal), 'general');
  const [topic, setTopic] = useState('');
  const form = useSubmit(async () => {
    await questions.makeGeneral(question.id, topic);
    onDone();
  });
  const problem = error ?? form.message;
  return (
    <Dialog title={t.toGeneral} onClose={onClose}>
      <div className="grid gap-5">
        <p>{t.toGeneralDetail}</p>
        {general?.topics.length === 0 ? (
          <p className="text-warn font-semibold">{t.noGeneralTopics}</p>
        ) : (
          <Select
            label={t.topic}
            options={{
              '': texts.editor.chooseTopic,
              ...categoryOptions(general?.topics ?? []),
            }}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            error={form.fields.topic_id}
          />
        )}
        {problem && <Notice>{problem}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button onClick={form.run} disabled={form.busy || topic === ''}>
            {t.toGeneralAction}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </div>
    </Dialog>
  );
}

function Topics({ bank, onBank }: { bank: Bank; onBank: (bank: Bank) => void }) {
  const [open, setOpen] = useState<{ topic: Topic | null; inside?: string } | null>(null);
  const [removing, setRemoving] = useState<Topic | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = async (topic: Topic, on: boolean) => {
    setProblem(null);
    try {
      onBank(await questions.openTopic(topic.id, on));
    } catch (e) {
      setProblem(asApiError(e).message);
    }
  };
  const names = Object.fromEntries(bank.topics.map((x) => [x.id, x.title]));
  const icon =
    'text-muted hover:text-ink hover:bg-soft grid size-11 place-items-center rounded-full disabled:opacity-30';
  return (
    <div className="grid gap-5">
      <p className="text-muted">{texts.topics.detail}</p>
      <Button className="justify-self-start" onClick={() => setOpen({ topic: null })}>
        <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {texts.topics.create}
      </Button>
      {bank.topics.length === 0 ? (
        <Empty>{texts.topics.empty}</Empty>
      ) : (
        <>
          {bank.can_open && <p className="bg-soft rounded-xl p-4">{texts.topics.openHint}</p>}
          {problem && <Notice>{problem}</Notice>}
          <ul className="sheet divide-line divide-y">
            {bank.topics.map((topic) => (
              <li
                key={topic.id}
                className="flex items-center gap-2 py-1.5 pr-2"
                style={{ paddingLeft: `${String(1 + (topic.depth ?? 0) * 1.5)}rem` }}
              >
                <div className="min-w-0 flex-1">
                  <p className={`break-words ${topic.depth ? '' : 'text-lg font-bold'}`}>
                    {topic.title}
                  </p>
                  <p className="text-muted flex flex-wrap gap-x-4 text-[0.9375rem]">
                    <span>{t.count(topic.all ?? topic.questions)}</span>
                    {topic.before.length > 0 && (
                      <span>
                        {texts.topics.beforeList(topic.before.map((id) => names[id]).join(', '))}
                      </span>
                    )}
                  </p>
                  {bank.can_open &&
                    (topic.can_change ? (
                      <Check
                        checked={topic.practice_open ?? false}
                        aria-label={texts.topics.openOf(topic.title)}
                        onChange={(e) => void toggle(topic, e.target.checked)}
                      >
                        {texts.topics.open}
                      </Check>
                    ) : (
                      topic.practice_open && <p className="font-semibold">{texts.topics.open}</p>
                    ))}
                  {topic.practice_open && (topic.tested ?? 0) > 0 && (
                    <p role="status" className="text-warn font-semibold">
                      {texts.topics.tested(topic.tested ?? 0)}
                    </p>
                  )}
                  {topic.practice_open && (topic.no_level ?? 0) > 0 && (
                    <p role="status" className="text-warn font-semibold">
                      {texts.topics.noLevel(topic.no_level ?? 0)}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0">
                  <button
                    type="button"
                    className={icon}
                    aria-label={texts.topics.inside(topic.title)}
                    title={texts.topics.inside(topic.title)}
                    onClick={() => setOpen({ topic: null, inside: topic.id })}
                  >
                    <FolderPlus aria-hidden="true" className="size-5" />
                  </button>
                  {topic.can_change && (
                    <>
                      <button
                        type="button"
                        className={icon}
                        aria-label={`${texts.topics.edit}: ${topic.title}`}
                        onClick={() => setOpen({ topic })}
                      >
                        <Pencil aria-hidden="true" className="size-5" />
                      </button>
                      <button
                        type="button"
                        className={icon}
                        aria-label={`${texts.topics.remove}: ${topic.title}`}
                        onClick={() => setRemoving(topic)}
                      >
                        <Trash2 aria-hidden="true" className="size-5" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {open && (
        <TopicForm
          bank={bank}
          topic={open.topic}
          inside={open.inside ?? null}
          onSaved={(next) => {
            onBank(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {removing && (
        <RemoveTopic
          bank={bank}
          topic={removing}
          onDone={(next) => {
            onBank(next);
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

/** Lo que tiene no se borra: se dice a dónde pasa. */
function RemoveTopic({
  bank,
  topic,
  onDone,
  onClose,
}: {
  bank: Bank;
  topic: Topic;
  onDone: (bank: Bank) => void;
  onClose: () => void;
}) {
  const own = branchOf(bank.topics, topic.id);
  const others = bank.topics.filter((x) => !own.includes(x.id));
  const [to, setTo] = useState(topic.parent ?? '');
  const form = useSubmit(async () => onDone(await questions.deleteTopic(topic.id, to || null)));
  // Puede tener solo preguntas archivadas, que aquí no se cuentan: entonces el servidor pide a dónde
  const full = (topic.all ?? topic.questions) > 0 || own.length > 1 || 'to' in form.fields;
  return (
    <Dialog title={`${texts.topics.remove}: ${topic.title}`} onClose={onClose}>
      <div className="grid gap-5">
        <p>
          {full ? texts.topics.removeFull(topic.all ?? topic.questions) : texts.topics.removeDetail}
        </p>
        {full && (
          <Select
            label={texts.topics.to}
            options={{ '': texts.editor.chooseTopic, ...categoryOptions(others) }}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            error={form.fields.to}
          />
        )}
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button onClick={form.run} disabled={form.busy}>
            {texts.topics.confirm}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </div>
    </Dialog>
  );
}

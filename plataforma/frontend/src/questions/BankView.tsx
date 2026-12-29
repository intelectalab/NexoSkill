import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { Pencil, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { PageActions, PageNote, PageTitle } from '../ui/PageTitle';
import { useContext, useEffect, useState } from 'react';

import { texts as aiTexts } from '../ai/texts';
import { WriteQuestions } from '../ai/WriteQuestions';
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
  type Filter,
  type QuestionPage,
  type QuestionRow,
  questions,
  type Topic,
} from './api';
import { TakeQuestions } from './import/TakeQuestions';
import { KindCards } from './KindCards';
import { kinds } from './kinds';
import { QuestionEditor } from './QuestionEditor';
import { Thumb } from './Picture';
import { type Picked, QuestionPicker } from './QuestionPicker';
import { texts } from './texts';
import { TopicForm } from './TopicForm';

const t = texts.bank;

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
        onDrafts={() => back({ status: 'DRAFT' })}
      />
    );
  }

  const waiting = bank.readings ?? 0;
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
  const [written, setWritten] = useState(0);
  const [page, setPage] = useState<QuestionPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(choosing ? { kind: 'gallery' } : null);
  const [attempt, setAttempt] = useState(0);
  const reload = () => setAttempt((n) => n + 1);
  const change = (next: Filter) => onFilter({ ...filter, page: 1, ...next });
  const [chosen, setChosen] = useState<string[]>([]);
  const publish = useSubmit(async () => {
    await questions.publishMany(chosen);
    setChosen([]);
    // La última página puede quedar vacía
    change({});
    reload();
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
  const drafts =
    edits && filter.status === 'DRAFT'
      ? (page?.data ?? [])
          .filter((q) => q.status === 'DRAFT' && q.can_change && !q.brought)
          .map((q) => q.id)
      : [];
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
          {ai && (
            <Button look="plain" onClick={() => setAsking({ kind: 'write' })}>
              <Sparkles aria-hidden="true" className="-ml-1 inline size-5" /> {aiTexts.write.open}
            </Button>
          )}
        </PageActions>
      )}
      {written > 0 && (
        <p role="status" className="bg-ok-soft rounded-xl p-4">
          {aiTexts.write.done(written)}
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
            '': t.all,
            ...Object.fromEntries(bank.topics.map((x) => [x.id, `${x.unit} · ${x.title}`])),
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
      {drafts.length > 0 && (
        <div className="border-brand-ink bg-surface grid gap-3 border-l-6 p-4 sm:px-5">
          <p>{texts.drafts.detail}</p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={publish.run} disabled={publish.busy || chosen.length === 0}>
              {texts.drafts.publish(chosen.length)}
            </Button>
            <Button
              look="plain"
              onClick={() => setChosen(chosen.length === drafts.length ? [] : drafts)}
            >
              {chosen.length === drafts.length ? texts.drafts.none : texts.drafts.all}
            </Button>
          </div>
          {publish.message && <Notice>{publish.message}</Notice>}
        </div>
      )}
      {page !== null && page.data.length > 0 && (
        <ul className="sheet divide-line divide-y">
          {page.data.map((q) => (
            <Row
              key={q.id}
              question={q}
              ofCourse={courseId !== null}
              chosen={drafts.includes(q.id) ? chosen.includes(q.id) : null}
              onChoose={() =>
                setChosen(
                  chosen.includes(q.id) ? chosen.filter((id) => id !== q.id) : [...chosen, q.id],
                )
              }
              onOpen={onOpen}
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

      {asking?.kind === 'write' && (
        <WriteQuestions
          bank={bank}
          topicId={filter.topic ?? null}
          onClose={() => setAsking(null)}
          onSaved={(saved) => {
            setAsking(null);
            setWritten(saved.length);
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
  onAsk,
  onChanged,
}: {
  question: QuestionRow;
  ofCourse: boolean;
  /** Null si no se puede elegir para publicarla. */
  chosen: boolean | null;
  onChoose: () => void;
  onOpen: (editing: Editing) => void;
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
              <span>{q.topic}</span>
              {q.brought && <span>{t.brought}</span>}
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
      {edits && (
        <span className="flex flex-wrap">
          {q.brought ? (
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
          )}
        </span>
      )}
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
              ...Object.fromEntries(
                (general?.topics ?? []).map((x) => [x.id, `${x.unit} · ${x.title}`]),
              ),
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
  const [open, setOpen] = useState<{ topic: Topic | null } | null>(null);
  const [removing, setRemoving] = useState<Topic | null>(null);
  const units = [...new Set(bank.topics.map((x) => x.unit))];
  const names = Object.fromEntries(bank.topics.map((x) => [x.id, x.title]));
  const icon =
    'text-muted hover:text-ink hover:bg-soft grid size-11 place-items-center rounded-full disabled:opacity-30';
  return (
    <div className="grid gap-5">
      <p className="text-muted">{texts.topics.detail}</p>
      <Button className="justify-self-start" onClick={() => setOpen({ topic: null })}>
        <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {texts.topics.create}
      </Button>
      {units.length === 0 && <Empty>{texts.topics.empty}</Empty>}
      {units.map((unit) => (
        <section
          key={unit}
          className="border-line grid gap-x-10 gap-y-2 border-t pt-4 lg:grid-cols-[14rem_1fr]"
        >
          <h2 className="text-2xl font-bold break-words">{unit}</h2>
          <ul className="divide-line divide-y">
            {bank.topics
              .filter((x) => x.unit === unit)
              .map((topic) => (
                <li key={topic.id} className="flex items-center gap-2 py-2 lg:first:pt-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{topic.title}</p>
                    <p className="text-muted flex flex-wrap gap-x-4 text-[0.9375rem]">
                      <span>{t.count(topic.questions)}</span>
                      {topic.before.length > 0 && (
                        <span>
                          {texts.topics.beforeList(topic.before.map((id) => names[id]).join(', '))}
                        </span>
                      )}
                    </p>
                  </div>
                  {topic.can_change && (
                    <div className="flex shrink-0">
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
                        disabled={topic.questions > 0}
                        onClick={() => setRemoving(topic)}
                      >
                        <Trash2 aria-hidden="true" className="size-5" />
                      </button>
                    </div>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
      {open && (
        <TopicForm
          bank={bank}
          topic={open.topic}
          onSaved={(next) => {
            onBank(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {removing && (
        <RemoveTopic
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

function RemoveTopic({
  topic,
  onDone,
  onClose,
}: {
  topic: Topic;
  onDone: (bank: Bank) => void;
  onClose: () => void;
}) {
  const form = useSubmit(async () => onDone(await questions.deleteTopic(topic.id)));
  const problem = form.fields.topic ?? form.message;
  return (
    <Dialog title={`${texts.topics.remove}: ${topic.title}`} onClose={onClose}>
      <div className="grid gap-5">
        <p>{texts.topics.removeDetail}</p>
        {problem && <Notice>{problem}</Notice>}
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

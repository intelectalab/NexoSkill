import { useState } from 'react';

import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Empty } from '../ui/Empty';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { plain } from '../ui/plain';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { Tag } from '../participation/common';
import { useSay } from '../template';
import { type AskedQuestion, type QuestionsReport, reports, type Scope } from './api';
import { Level, Names } from './parts';
import { texts } from './texts';

const t = texts.failed;
const FIRST = 15;
type Order = keyof typeof t.orders;

const sorted = (list: AskedQuestion[], order: Order) =>
  order === 'COURSE'
    ? list
    : [...list].sort((a, b) => (order === 'WORST' ? a.right - b.right : b.wrong - a.wrong));

const sheet = (data: QuestionsReport, list: AskedQuestion[]) =>
  csv([
    t.head,
    ...list.map((q) => [
      plain(q.stem),
      q.topic,
      data.items
        .filter((i) => q.items.includes(i.id))
        .map((i) => i.title)
        .join(', '),
      String(q.answers),
      String(q.wrong),
      String(q.right),
      q.tells === null ? '' : String(q.tells),
      q.chosen ? `${plain(q.chosen.text)} (${String(q.chosen.percent)} %)` : '',
    ]),
  ]);

/** Qué preguntas falló el grupo, y quiénes: lo que toca volver a explicar. */
export function Failed({ courseId }: { courseId: string }) {
  const [scope, setScope] = useState<Scope>({ group: '', from: '', to: '' });
  const key = JSON.stringify(scope);
  const [data, error] = useLoad((signal) => reports.questions(courseId, scope, signal), key);
  const [item, setItem] = useState('');
  const [order, setOrder] = useState<Order>('WORST');
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<AskedQuestion | null>(null);
  const say = useSay();
  const set = (change: Partial<Scope>) => setScope({ ...scope, ...change });
  return (
    <Loaded value={data} error={error}>
      {(report) => {
        if (report.items.length === 0) return <Empty>{t.noQuizzes}</Empty>;
        const list = sorted(
          report.questions.filter((q) => item === '' || q.items.includes(item)),
          order,
        );
        const taken = report.items.filter((i) => i.people > 0);
        return (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
            <div className="tools">
              {report.groups.length > 0 && (
                <Select
                  label={texts.group}
                  options={{
                    '': texts.everyone,
                    ...Object.fromEntries(report.groups.map((g) => [g.id, g.name])),
                  }}
                  value={scope.group}
                  onChange={(e) => set({ group: e.target.value })}
                />
              )}
              <Field
                label={texts.from}
                type="date"
                value={scope.from}
                max={scope.to || undefined}
                onChange={(e) => set({ from: e.target.value })}
              />
              <Field
                label={texts.to}
                type="date"
                value={scope.to}
                min={scope.from || undefined}
                onChange={(e) => set({ to: e.target.value })}
              />
              {report.items.length > 1 && (
                <Select
                  label={t.where}
                  options={{
                    '': t.everywhere,
                    ...Object.fromEntries(report.items.map((i) => [i.id, i.title])),
                  }}
                  value={item}
                  onChange={(e) => setItem(e.target.value)}
                />
              )}
              <Select
                label={t.order}
                options={t.orders}
                value={order}
                onChange={(e) => setOrder(e.target.value as Order)}
              />
            </div>
            {report.questions.length === 0 ? (
              <Empty>{say(t.none)}</Empty>
            ) : (
              <>
                <section className="grid gap-4">
                  <header className="flex flex-wrap items-end justify-between gap-3">
                    <div className="grid gap-1">
                      <h2 className="text-2xl font-bold">{t.title}</h2>
                      <p className="text-muted">{say(t.detail)}</p>
                    </div>
                    <Button look="plain" onClick={() => download(t.file, sheet(report, list))}>
                      {texts.report.download}
                    </Button>
                  </header>
                  {list.length === 0 ? (
                    <p className="text-muted">{say(t.none)}</p>
                  ) : (
                    <ol className="sheet divide-line divide-y">
                      {(all ? list : list.slice(0, FIRST)).map((q) => (
                        <li key={q.id}>
                          <Question q={q} onOpen={() => setOpen(q)} />
                        </li>
                      ))}
                    </ol>
                  )}
                  {!all && list.length > FIRST && (
                    <div>
                      <Button look="plain" onClick={() => setAll(true)}>
                        {t.more(list.length)}
                      </Button>
                    </div>
                  )}
                </section>
                <div className="grid items-start gap-8 lg:grid-cols-2">
                  <section className="grid gap-4">
                    <div className="grid gap-1">
                      <h2 className="text-2xl font-bold">{t.byTopic}</h2>
                      <p className="text-muted">{t.byTopicDetail}</p>
                    </div>
                    <ul className="sheet divide-line divide-y">
                      {report.topics.map((x) => (
                        <li key={x.topic} className="grid gap-2 px-2 py-3">
                          <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                            <span className="min-w-0 break-words">{x.topic}</span>
                            <b className="tabular-nums">{t.right(x.right)}</b>
                          </span>
                          <Level percent={x.right} />
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section className="grid gap-4">
                    <div className="grid gap-1">
                      <h2 className="text-2xl font-bold">{t.byQuiz}</h2>
                      <p className="text-muted">{t.byQuizDetail}</p>
                    </div>
                    <ul className="sheet divide-line divide-y">
                      {taken.map((i) => (
                        <li key={i.id} className="grid gap-1 px-2 py-3">
                          <span className="font-semibold break-words">{i.title}</span>
                          <span className="text-muted">
                            {say(t.took(i.people, report.students))} · {t.attempts(i.attempts)}
                            {i.minutes !== null && ` · ${t.minutes(i.minutes)}`}
                            {i.average !== null && ` · ${t.average(i.average)}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>
              </>
            )}
            {open && <Who course={courseId} q={open} scope={scope} onClose={() => setOpen(null)} />}
          </div>
        );
      }}
    </Loaded>
  );
}

function Question({ q, onOpen }: { q: AskedQuestion; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="hover:bg-soft grid w-full gap-2 px-2 py-3 text-left"
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="line-clamp-2 min-w-0 flex-1 basis-60 font-semibold break-words">
          {plain(q.stem)}
        </span>
        <span className="tabular-nums">
          <b>{q.wrong === 0 ? t.nobody : t.wrong(q.wrong, q.answers)}</b>
          <span className="text-muted"> · {t.right(q.right)}</span>
        </span>
      </span>
      <Level percent={q.right} />
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-muted text-[0.9375rem] break-words">{q.topic}</span>
        {q.tells !== null && q.tells < 10 && q.right < 95 && <Tag warn>{t.review}</Tag>}
      </span>
    </button>
  );
}

function Who({
  course,
  q,
  scope,
  onClose,
}: {
  course: string;
  q: AskedQuestion;
  scope: Scope;
  onClose: () => void;
}) {
  const [who, error] = useLoad((signal) => reports.answered(course, q.id, scope, signal), q.id);
  return (
    <Dialog title={plain(q.stem)} onClose={onClose}>
      <div className="grid gap-6">
        {q.chosen && (
          <p>
            {t.chosen}: <b>{plain(q.chosen.text)}</b> ({q.chosen.percent} %)
          </p>
        )}
        {q.tells !== null && q.tells < 10 && q.right < 95 && (
          <p className="text-warn">{t.reviewWhy}</p>
        )}
        <Loaded value={who} error={error}>
          {({ wrong, right }) => (
            <div className="grid gap-6 sm:grid-cols-2">
              <Names label={t.failed} list={wrong.map((p) => p.name)} />
              <Names label={t.passed} list={right.map((p) => p.name)} />
            </div>
          )}
        </Loaded>
      </div>
    </Dialog>
  );
}

import { Empty } from '../ui/Empty';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { when } from '../dates';
import { asApiError } from '../http';
import { HowToButton } from '../institution/HowTo';
import { toolGuides } from '../institution/itemGuides';
import { card, Quiet, Tag } from '../participation/common';
import { useMay } from '../permissions';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { type Managed, type Mock, type MockDraft, mocks } from './api';
import { MockForm } from './MockForm';
import { Sample } from './Sample';
import { blankArea, draftFrom, type Template } from './templates';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.manage;

/** El que nació en el calendario todavía no tiene áreas: se empieza con una. */
const filled = (mock: Mock): MockDraft =>
  mock.areas.length > 0 ? mock : { ...mock, areas: [blankArea()] };

/** Los simulacros de un curso, para quien los arma. */
export function Manage({
  course,
  begin = false,
}: {
  course: string;
  /** Llega desde «Crear»: empieza por elegir la plantilla, o por completar ese. */
  begin?: boolean | string;
}) {
  const [data, error, setData] = useLoad((signal) => mocks.manage(course, signal), course);
  const [editing, setEditing] = useState<{ mock: Mock | null; draft: MockDraft } | null>(null);
  const may = useMay('exams.manage');
  const [choosing, setChoosing] = useState(begin === true);
  const started = typeof begin === 'string' ? data?.mocks.find((m) => m.id === begin) : undefined;
  const [seen, setSeen] = useState(false);
  if (started && !seen) {
    setSeen(true);
    setEditing({ mock: started, draft: filled(started) });
  }
  const open = (next: typeof editing) => {
    setChoosing(false);
    setEditing(next);
    window.scrollTo(0, 0);
  };
  return (
    <section className="grid gap-6">
      <Loaded value={data} error={error}>
        {(now) =>
          editing ? (
            <MockForm
              data={now}
              mock={editing.mock}
              start={editing.draft}
              onSaved={(next) => {
                setData(next);
                open(null);
              }}
              onClose={() => open(null)}
            />
          ) : (
            <List
              data={now}
              onChange={setData}
              onCreate={() => setChoosing(true)}
              onEdit={(mock) => open({ mock, draft: filled(mock) })}
            />
          )
        }
      </Loaded>
      {choosing && may && data && data.topics.length > 0 && (
        <Dialog wide title={texts.start_with} onClose={() => setChoosing(false)}>
          <ul className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(texts.templates) as Template[]).map((key) => (
              <li key={key} className="grid">
                <button
                  type="button"
                  onClick={() => open({ mock: null, draft: draftFrom(key, data, course) })}
                  className="border-line hover:bg-soft grid content-start gap-1 rounded-2xl border-2 p-4 text-left"
                >
                  <b className="text-lg">{texts.templates[key][0]}</b>
                  <span className="text-muted">{texts.templates[key][1]}</span>
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </section>
  );
}

function List({
  data,
  onChange,
  onCreate,
  onEdit,
}: {
  data: Managed;
  onChange: (next: Managed) => void;
  onCreate: () => void;
  onEdit: (mock: Mock) => void;
}) {
  const [removing, setRemoving] = useState<Mock | null>(null);
  const [seeing, setSeeing] = useState<Mock | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const act = async (work: () => Promise<Managed>) => {
    setProblem(null);
    try {
      onChange(await work());
    } catch (e) {
      const { fields, message } = asApiError(e);
      setProblem(fields.publish ?? message);
    }
  };
  const edits = useMay('exams.manage');
  const canCreate = data.topics.length > 0;
  const add = canCreate && edits && (
    <Button onClick={onCreate}>
      <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
    </Button>
  );
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid flex-1 basis-72 gap-1">
          <div className="flex flex-wrap items-center gap-x-3">
            <h2 className="text-2xl font-bold">{t.title}</h2>
            <HowToButton guide={toolGuides.mocks} name={texts.title} />
          </div>
          <p className="text-muted max-w-[60ch]">{canCreate ? t.about : t.noTopics}</p>
        </div>
        {add}
      </header>
      {problem && <Notice>{problem}</Notice>}
      {data.mocks.length === 0 ? (
        canCreate && <Empty action={add}>{t.empty}</Empty>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {data.mocks.map((m) => {
            const name = <span className="sr-only">{t.of(m.title)}</span>;
            return (
              <li key={m.id} className={`${card} content-between`}>
                <Facts mock={m} />
                {m.mine && (
                  <div className="-mx-3 flex flex-wrap">
                    {m.taken > 0 && (
                      <Link
                        to={`/cursos/${m.course_id}/evaluaciones/simulacros/${m.id}`}
                        className="text-brand-ink hover:bg-soft inline-flex min-h-11 items-center rounded-full px-3 font-semibold no-underline"
                      >
                        {t.results}
                        {name}
                      </Link>
                    )}
                    {edits && (
                      <>
                        <Quiet
                          onClick={() => void act(() => mocks.publish(m.id, m.status === 'DRAFT'))}
                        >
                          {m.status === 'DRAFT' ? t.publish : t.hide}
                          {name}
                        </Quiet>
                        <Quiet onClick={() => onEdit(m)}>
                          {t.edit}
                          {name}
                        </Quiet>
                      </>
                    )}
                    <Quiet onClick={() => setSeeing(m)}>
                      {t.sample}
                      {name}
                    </Quiet>
                    {edits && (
                      <>
                        <Quiet onClick={() => void act(() => mocks.duplicate(m.id))}>
                          {t.duplicate}
                          {name}
                        </Quiet>
                        <Quiet onClick={() => setRemoving(m)}>
                          {t.remove}
                          {name}
                        </Quiet>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {seeing && <Sample mock={seeing} onClose={() => setSeeing(null)} />}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.title)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => onChange(await mocks.remove(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}

function Facts({ mock: m }: { mock: Mock }) {
  const say = useSay();
  const now = new Date();
  const total = m.areas.reduce((sum, a) => sum + Number(a.count), 0);
  const max = m.areas.reduce((sum, a) => sum + Number(a.count) * Number(a.points), 0);
  return (
    <div className="grid gap-2">
      <h3 className="text-xl font-bold break-words">{m.title}</h3>
      <p className="flex flex-wrap gap-2 empty:hidden">
        {m.status === 'DRAFT' ? (
          <Tag warn>{t.draft}</Tag>
        ) : m.closes_at && new Date(m.closes_at) <= now ? (
          <Tag>{t.closed}</Tag>
        ) : (
          m.opens_at && new Date(m.opens_at) > now && <Tag>{t.soon}</Tag>
        )}
      </p>
      <p className="font-semibold">{texts.facts(total, Number(m.minutes), max)}</p>
      <p className="text-muted">
        {m.areas.map((a) => texts.area(a.name, Number(a.count))).join(' · ')}
      </p>
      {(m.opens_at || m.closes_at) && (
        <p>
          {m.opens_at && `${texts.opens(when(m.opens_at))} `}
          {m.closes_at && texts.closes(when(m.closes_at))}
        </p>
      )}
      {m.status === 'PUBLISHED' && <p className="text-muted">{say(t.taken(m.taken))}</p>}
    </div>
  );
}

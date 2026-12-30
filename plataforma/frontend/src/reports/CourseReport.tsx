import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { courses } from '../courses/api';
import { api } from '../institution/api';
import { Tag } from '../participation/common';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Select } from '../ui/Select';
import { Tabs } from '../ui/Tabs';
import { useLoad } from '../ui/useLoad';
import { type CourseReport as Data, EVERYONE, reports, type Whose } from './api';
import { FollowUp } from './FollowUp';
import { Failed } from './Failed';
import { Grid } from './Grid';
import { Marks } from './Marks';
import { Level, Names } from './parts';
import { Rhythm } from './Rhythm';
import { texts } from './texts';
import { WhoseTools } from './Whose';

const t = texts.report;

/** La pestaña «Informes» de un curso. */
export function CourseReport({ courseId }: { courseId: string }) {
  const [whose, setWhose] = useState(EVERYONE);
  const [data, error] = useLoad(
    (signal) => reports.course(courseId, whose, signal),
    courseId + JSON.stringify(whose),
  );
  // Si no se pueden leer, el informe se ve igual
  const [asks] = useLoad((signal) => api.ownFields('people', signal), 'datos');
  const [view, setView] = useState<keyof typeof texts.views>('reach');
  const say = useSay();
  return (
    <Loaded value={data} error={error}>
      {(report) =>
        !report.published ? (
          <p className="text-muted text-lg">{t.unpublished}</p>
        ) : report.enrolled === 0 ? (
          <p className="text-muted text-lg">{t.noStudents}</p>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
            <Tabs label={t.views} names={texts.views} now={view} onPick={setView} />
            {/* Se elige una vez y vale para todo el informe */}
            <div className="tools empty:hidden">
              <WhoseTools
                groups={report.groups}
                fields={asks?.data ?? []}
                value={whose}
                onChange={setWhose}
              />
            </div>
            {report.students === 0 ? (
              <Empty>{say(t.noneLikeThat)}</Empty>
            ) : view === 'failed' ? (
              <Failed courseId={courseId} whose={whose} />
            ) : view === 'marks' ? (
              <Marks courseId={courseId} whose={whose} />
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-10">
                <Reach courseId={courseId} report={report} whose={whose} />
                {report.items.length > 0 && <Grid courseId={courseId} whose={whose} />}
                <section className="grid gap-4">
                  <h2 className="text-2xl font-bold">{t.people}</h2>
                  <FollowUp courseId={courseId} only={whose} />
                </section>
                {report.items.length > 0 && <Rhythm courseId={courseId} whose={whose} />}
              </div>
            )}
          </div>
        )
      }
    </Loaded>
  );
}

/** «Avance del curso»: el informe de cada curso que dicta, sin entrar a buscarlo. */
export function CoursesReport() {
  const [list, error] = useLoad((signal) => courses.list('', signal), 'cursos');
  const [chosen, setChosen] = useState('');
  return (
    <section className="grid gap-6">
      <PageTitle>{useSay()(texts.reports.title)}</PageTitle>
      <Loaded value={list} error={error}>
        {(all) => {
          const id = chosen || (all.find((c) => c.published) ?? all[0])?.id;
          if (id === undefined) return <Empty>{texts.reports.empty}</Empty>;
          return (
            <>
              <div className="max-w-md">
                <Select
                  label={texts.followUp.course}
                  options={Object.fromEntries(all.map((c) => [c.id, c.title]))}
                  value={id}
                  onChange={(e) => setChosen(e.target.value)}
                />
              </div>
              <CourseReport key={id} courseId={id} />
            </>
          );
        }}
      </Loaded>
    </section>
  );
}

const sheet = (report: Data) =>
  csv([
    t.head,
    ...report.items.map((i) => [
      i.section,
      i.title,
      i.required ? t.yes : t.no,
      String(i.done),
      String(i.some ?? report.students),
      String(i.percent),
    ]),
  ]);

function Reach({ courseId, report, whose }: { courseId: string; report: Data; whose: Whose }) {
  const [open, setOpen] = useState<{ id: string; title: string } | null>(null);
  return (
    <section className="grid gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-2xl font-bold">{t.title}</h2>
          <p className="text-muted">{t.detail}</p>
        </div>
        {report.items.length > 0 && (
          <Button look="plain" onClick={() => download(t.file, sheet(report))}>
            {t.download}
          </Button>
        )}
      </header>
      {report.items.length === 0 ? (
        <p className="text-muted">{t.noItems}</p>
      ) : (
        <ol className="sheet divide-line divide-y">
          {report.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setOpen({ id: item.id, title: item.title })}
                className="hover:bg-soft grid w-full gap-2 px-2 py-3 text-left"
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-semibold break-words">{item.title}</span>
                  <span className="text-muted tabular-nums">
                    {t.done(item.done, item.some ?? report.students)} · {item.percent} %
                  </span>
                </span>
                <Level percent={item.percent} />
                {(report.drop?.id === item.id || !item.required) && (
                  <span className="flex flex-wrap gap-2">
                    {report.drop?.id === item.id && <Tag warn>{t.drop(report.drop.lost)}</Tag>}
                    {!item.required && <Tag>{t.optional}</Tag>}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ol>
      )}
      {open && <Who courseId={courseId} whose={whose} {...open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Who({
  courseId,
  whose,
  id,
  title,
  onClose,
}: {
  courseId: string;
  whose: Whose;
  id: string;
  title: string;
  onClose: () => void;
}) {
  const [who, error] = useLoad((signal) => reports.item(courseId, id, whose, signal), id);
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="grid gap-6">
        <Loaded value={who} error={error}>
          {({ done, missing }) => (
            <div className="grid gap-6 sm:grid-cols-2">
              <Names label={t.missing} list={missing} />
              <Names label={t.finished} list={done} />
            </div>
          )}
        </Loaded>
      </div>
    </Dialog>
  );
}

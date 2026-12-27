import {
  BookOpen,
  Database,
  MessageSquareText,
  MessagesSquare,
  TriangleAlert,
  Upload,
  Video,
} from 'lucide-react';
import { type ReactNode, useContext, useState } from 'react';

import { agenda } from '../agenda/api';
import { courses } from '../courses/api';
import { grading } from '../grades/api';
import type { Me } from '../institution/api';
import { Classrooms } from '../kids/Classrooms';
import { useMay } from '../permissions';
import { FirstSteps } from '../teachers/FirstSteps';
import { TemplateContext } from '../template';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type BlockId, panel } from './api';
import { useGarden } from './garden';
import { Heat } from './Heat';
import {
  Courses,
  DAY,
  Help,
  News,
  PanelPage,
  Pending,
  type PendingLine,
  Shortcuts,
  Soon,
} from './parts';
import { texts } from './texts';

const t = texts;
const ORDER: BlockId[] = ['pending', 'courses', 'soon', 'help', 'visits', 'news', 'shortcuts'];

/** El panel del docente: lo que espera por él, sus cursos y a quién acompañar. */
export function TeacherPanel({ me }: { me: Me }) {
  const [now] = useState(() => new Date());
  const [days, setDays] = useState<number>(30);
  const grades = useMay('grades.change');
  const sees = useMay('reports.view');
  const writes = useMay('bank.edit');
  const attends = useMay('attendance.take');
  const { level, personal } = useContext(TemplateContext);
  const garden = useGarden(level === 'KINDER', true);

  const [queue, queueError] = useLoad(
    (signal) => (grades ? grading.queue(signal) : Promise.resolve([])),
    'queue',
  );
  const [data, dataError, setData] = useLoad(
    (signal) => (sees ? panel.get(signal) : Promise.resolve(null)),
    'panel',
  );
  const [mine, mineError] = useLoad((signal) => courses.list('', signal), 'courses');
  const [entries, entriesError] = useLoad(
    (signal) => agenda.between(now, new Date(now.getTime() + 30 * DAY), signal),
    'soon',
  );
  const known = (!grades || queue !== null) && (!sees || data !== null);

  const lines: PendingLine[] = [
    {
      n: queue?.filter((p) => p.kind === 'ANSWERS').length ?? 0,
      text: t.pending.answers,
      to: '/por-calificar',
      icon: MessageSquareText,
    },
    {
      n: queue?.filter((p) => p.kind === 'TASK').length ?? 0,
      text: t.pending.tasks,
      to: '/por-calificar',
      icon: Upload,
    },
    {
      n: queue?.filter((p) => p.kind === 'FORUM').length ?? 0,
      text: t.pending.forums,
      to: '/por-calificar',
      icon: MessagesSquare,
    },
    { n: data?.risk ?? 0, text: t.pending.risk, to: '/alumnos', icon: TriangleAlert },
  ];

  const body: Partial<Record<BlockId, () => ReactNode>> = {
    pending: () =>
      garden ? (
        garden.pending(lines.slice(0, 2))
      ) : (
        <Loaded value={known ? lines : null} error={queueError ?? dataError}>
          {(shown) => <Pending lines={shown} />}
        </Loaded>
      ),
    courses: () => (
      <Loaded
        value={mine && (!sees || data) ? mine : null}
        error={mineError ?? (sees ? dataError : null)}
      >
        {(list) => <Courses list={list} data={data} empty={t.courses.empty} />}
      </Loaded>
    ),
    soon: () => (
      <Loaded value={entries} error={entriesError}>
        {(list) => <Soon list={list} now={now} />}
      </Loaded>
    ),
    help: () => (
      <Loaded value={data} error={dataError}>
        {(shown) => <Help data={shown} at="/alumnos" onChange={setData} />}
      </Loaded>
    ),
    visits: () => <Heat days={days} />,
    news: () => <News />,
    shortcuts: () => <Shortcuts me={me} />,
  };

  return (
    <PanelPage
      me={me}
      waiting={known ? (queue?.length ?? 0) + (data?.risk ?? 0) : null}
      days={days}
      onDays={sees ? setDays : null}
      order={ORDER}
      allowed={(id) =>
        id === 'pending' ? grades || sees : id === 'help' || id === 'visits' ? sees : true
      }
      figures={[
        grades && {
          to: '/por-calificar',
          icon: Upload,
          text: t.figures.queue,
          value: queue?.length,
        },
        {
          to: '/cursos',
          icon: BookOpen,
          text: [
            t.figures.courses[0],
            data ? t.figures.students(data.students) : t.figures.courses[1],
          ] as const,
          value: mine?.filter((c) => c.published).length,
        },
        sees && {
          to: '/alumnos',
          icon: TriangleAlert,
          text: t.figures.risk,
          value: data?.risk,
        },
        {
          to: '/calendario',
          icon: Video,
          text: t.figures.classes,
          value: entries?.filter((e) => e.kind === 'CLASS' && !e.cancelled).length,
        },
        sees &&
          writes && {
            to: '/banco',
            icon: Database,
            text: t.figures.questions,
            value: data?.questions,
          },
      ].filter((f) => f !== false)}
      body={body}
      garden={garden}
    >
      {personal ? <FirstSteps /> : attends && <Classrooms />}
    </PanelPage>
  );
}

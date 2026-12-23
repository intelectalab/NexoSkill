import { ClipboardCheck, Users } from 'lucide-react';

import { ComingUp } from '../agenda/Soon';
import { TodayBlocks } from '../agenda/Timetable';
import { grading } from '../grades/api';
import { Classrooms } from '../kids/Classrooms';
import { LatestAnnouncements } from '../notices/Announcements';
import { useMay } from '../permissions';
import { reports } from '../reports/api';
import { useSay } from '../template';
import { useLoad } from '../ui/useLoad';
import { texts } from './texts';
import { Tile, Tiles } from './Tile';

const t = texts.teacherHome;

export function TeacherHome({ name, about }: { name: string; about: string }) {
  const word = useSay();
  const grades = useMay('grades.change');
  const seesReports = useMay('reports.view');
  const [queue, queueError] = useLoad((signal) => grading.queue(signal), 'queue');
  const [follow, followError] = useLoad(
    (signal) => (seesReports ? reports.followUp('', 'CALL', 1, signal) : Promise.resolve(null)),
    'call',
  );
  const say = (n: number | undefined, error: string | null, text: (n: number) => string) =>
    n === undefined ? (error ?? texts.loading) : text(n);
  return (
    <div className="grid gap-10">
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold break-words">{texts.home.hello(name)}</h1>
        <p className="text-muted text-lg">{about}</p>
      </header>
      {(grades || seesReports) && (
        <Tiles>
          {grades && (
            <Tile
              icon={ClipboardCheck}
              title={t.queue}
              detail={say(queue?.length, queueError, t.queueCount)}
              path="/por-calificar"
            />
          )}
          {seesReports && (
            <Tile
              icon={Users}
              title={t.call}
              detail={word(say(follow?.total, followError, t.callCount))}
              path="/alumnos"
            />
          )}
        </Tiles>
      )}
      {useMay('attendance.take') && <Classrooms />}
      <TodayBlocks />
      <div className="grid gap-10 lg:grid-cols-2">
        <ComingUp />
        <LatestAnnouncements />
      </div>
    </div>
  );
}

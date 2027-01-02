import { useLoad } from '../ui/useLoad';
import { attendanceReports } from './attendanceApi';
import { texts } from './attendanceTexts';

const t = texts.standing;

/** Cómo va cada alumno del curso hasta hoy, para verlo al pasar lista. Si no carga, se pasa lista igual. */
export function useStanding(courseId: string): (studentId: string) => string {
  const [data] = useLoad(
    (signal) => attendanceReports.course(courseId, '', signal),
    `va:${courseId}`,
  );
  const people = new Map((data?.people ?? []).map((p) => [p.id, p]));
  return (id) => {
    const one = people.get(id);
    return [
      one?.percent != null && t.share(one.percent),
      data?.graded && one?.grade != null && t.grade(one.grade),
    ]
      .filter(Boolean)
      .join(' · ');
  };
}

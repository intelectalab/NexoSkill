import {
  BookText,
  CalendarDays,
  Clock,
  GraduationCap,
  History,
  KeyRound,
  LifeBuoy,
  MapPin,
  Megaphone,
  LayoutTemplate,
  MessageCircle,
  Palette,
  Scale,
  ShoppingBag,
  TrendingUp,
  UsersRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { useMay } from '../permissions';
import { reports } from '../reports/api';
import { sales } from '../sales/api';
import { texts as salesTexts } from '../sales/texts';
import { institutionBook, institutionDesk } from '../support/api';
import { texts as support } from '../support/texts';
import { useFeature, useSay } from '../template';
import { useLoad } from '../ui/useLoad';
import { api, type Role } from './api';
import { texts as templateTexts } from './templateTexts';
import { texts } from './texts';
import { Tile, Tiles } from './Tile';

const t = texts.adminHome;

export function AdminHome() {
  const say = useSay();
  const families = useFeature('families');
  const timetable = useFeature('timetable');
  const campuses = useFeature('campuses');
  const selling = useFeature('sales');
  const people = useMay('people.manage');
  const institution = useMay('institution.manage');
  const seesReports = useMay('reports.view');
  const seesRoles = useMay('roles.manage');
  const attends = useMay('support.manage');
  const sells = useMay('sales.manage') && selling;
  const seesAudit = useMay('audit.view');
  const [follow, followError] = useLoad(
    (signal) => (seesReports ? reports.followUp('', 'CALL', 1, signal) : Promise.resolve(null)),
    'call',
  );
  const [waiting] = useLoad(async (signal) => {
    if (!attends) return null;
    const [desk, book] = await Promise.all([
      institutionDesk.list('OPEN', 1, signal),
      institutionBook.list(false, 1, signal),
    ]);
    return { support: desk.waiting, complaints: book.waiting };
  }, 'waiting');
  const [payments] = useLoad(
    (signal) => (sells ? sales.list('REVIEW', '', 1, signal) : Promise.resolve(null)),
    'sales',
  );
  const [counts, setCounts] = useState<Partial<Record<Role, number>>>({});

  useEffect(() => {
    if (!people) return;
    const controller = new AbortController();
    for (const role of ['STUDENT', 'TEACHER'] as const) {
      api.people(role, '', 1, controller.signal).then(
        ({ meta }) => setCounts((current) => ({ ...current, [role]: meta.total })),
        () => undefined,
      );
    }
    return () => controller.abort();
  }, [people]);

  const count = (role: Role, [one, many]: readonly [string, string]) => {
    const n = counts[role];
    return n === undefined ? texts.loading : `${String(n)} ${say(n === 1 ? one : many)}`;
  };

  return (
    <section className="grid gap-6">
      <h1 className="text-4xl font-bold">{t.title}</h1>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {(people || seesReports || attends || sells) && (
          <Tiles>
            {people && (
              <>
                <Tile
                  icon={GraduationCap}
                  title={say(t.students)}
                  detail={count('STUDENT', t.studentCount)}
                  path="/alumnos"
                />
                <Tile
                  icon={UsersRound}
                  title={say(t.teachers)}
                  detail={count('TEACHER', t.teacherCount)}
                  path="/docentes"
                />
              </>
            )}
            {seesReports && (
              <Tile
                icon={TrendingUp}
                title={t.followUp}
                detail={
                  follow === null ? (followError ?? texts.loading) : say(t.calling(follow.total))
                }
                path="/avance"
              />
            )}
            {sells && (
              <Tile
                icon={ShoppingBag}
                title={salesTexts.title}
                detail={payments ? salesTexts.waiting(payments.waiting) : texts.loading}
                path="/ventas"
              />
            )}
            {attends && (
              <>
                <Tile
                  icon={LifeBuoy}
                  title={support.desk.title}
                  detail={waiting ? t.waiting(waiting.support) : texts.loading}
                  path="/soporte"
                />
                <Tile
                  icon={BookText}
                  title={support.complaints.title}
                  detail={waiting ? t.unanswered(waiting.complaints) : texts.loading}
                  path="/reclamaciones"
                />
              </>
            )}
          </Tiles>
        )}
        <Tiles>
          <Tile
            icon={Megaphone}
            title={t.announcements}
            detail={say(t.announcementsDetail)}
            path="/anuncios"
          />
          {families && (
            <Tile
              icon={MessageCircle}
              title={t.messages}
              detail={t.messagesDetail}
              path="/mensajes"
            />
          )}
          <Tile
            icon={CalendarDays}
            title={t.calendar}
            detail={t.calendarDetail}
            path="/calendario"
          />
          {timetable && (
            <Tile
              icon={Clock}
              title={t.timetable}
              detail={say(t.timetableDetail)}
              path="/horario"
            />
          )}
          {institution && (
            <>
              {campuses && (
                <Tile icon={MapPin} title={t.campuses} detail={t.campusesDetail} path="/sedes" />
              )}
              <Tile
                icon={LayoutTemplate}
                title={templateTexts.title}
                detail={say(templateTexts.tile)}
                path="/plantilla"
              />
              <Tile
                icon={Palette}
                title={t.appearance}
                detail={t.appearanceDetail}
                path="/apariencia"
              />
              <Tile icon={Scale} title={t.scale} detail={t.scaleDetail} path="/cursos/escala" />
            </>
          )}
          {seesRoles && (
            <Tile icon={KeyRound} title={t.roles} detail={say(t.rolesDetail)} path="/roles" />
          )}
          {seesAudit && (
            <Tile icon={History} title={t.audit} detail={t.auditDetail} path="/auditoria" />
          )}
        </Tiles>
      </div>
    </section>
  );
}

import { useEffect, useState } from 'react';

import { Calendar } from '../agenda/Calendar';
import { Campuses } from '../agenda/Campuses';
import { MyTimetable, Timetables } from '../agenda/Timetable';
import { MyCertificates } from '../certificates/MyCertificates';
import { CourseEditor } from '../courses/CourseEditor';
import { CourseList } from '../courses/CourseList';
import { Groups } from '../courses/Groups';
import { CourseView, ItemView, MyCourses } from '../courses/Learn';
import { FamilyPages } from '../family/FamilyPages';
import { CourseGrades, MyGradesList } from '../grades/MyGrades';
import { ScalesPage } from '../grades/ScalesPage';
import { OpenAnswers, TaskWork, ToGrade } from '../grades/ToGrade';
import { Messages } from '../messages/Messages';
import { Announcements } from '../notices/Announcements';
import { StaffItem } from '../participation/SharedView';
import { ErrorReview, Errors } from '../practice/Errors';
import { History } from '../practice/History';
import { MyPath } from '../practice/MyPath';
import { Practice } from '../practice/Practice';
import { Session } from '../practice/Session';
import { BankView } from '../questions/BankView';
import { TypesPage } from '../questions/TypesPage';
import { CoursesReport } from '../reports/CourseReport';
import { FollowUp, OnePerson } from '../reports/FollowUp';
import { TeacherPanel } from '../panel/TeacherPanel';
import { texts as reportTexts } from '../reports/texts';
import { ChallengeRun } from '../rewards/ChallengeRun';
import { Manage } from '../rewards/Manage';
import { MyPaths } from '../courses/MyPaths';
import { Paths } from '../courses/Paths';
import { Manage as ManageMocks } from '../mocks/Manage';
import { MockRun } from '../mocks/MockRun';
import { MyMocks } from '../mocks/MyMocks';
import { Results as MockResults } from '../mocks/Results';
import { MyRewards } from '../rewards/MyRewards';
import { Catalog } from '../sales/Catalog';
import { Pay, TestPay } from '../sales/Pay';
import { Purchases } from '../sales/Purchases';
import { Sales } from '../sales/Sales';
import { TEST_PAY_PATH } from '../sales/texts';
import { allows, Permissions } from '../permissions';
import { hrefOf, navigate, usePath } from '../router';
import { institutionBook, institutionDesk } from '../support/api';
import { Complaints } from '../support/Complaints';
import { Desk } from '../support/Desk';
import { Help } from '../support/Help';
import { BOOK_PATH, texts as support } from '../support/texts';
import { PLAIN, say, TemplateContext } from '../template';
import { Account } from './Account';
import { AdminHome } from './AdminHome';
import { type Institution, type Me, api } from './api';
import { Appearance } from './Appearance';
import { ChangePassword } from './ChangePassword';
import { itemFor } from './menus';
import { Audit } from './people/Audit';
import { People } from './people/People';
import { Roles } from './people/Roles';
import { Shell } from './Shell';
import { StudentHome } from './StudentHome';
import { TemplatePage } from './TemplatePage';
import { texts } from './texts';

export function Home({
  institution,
  me,
  onLeave,
  onLook,
}: {
  institution: Institution;
  me: Me;
  onLeave: () => void;
  onLook: (changes: Partial<Institution>) => void;
}) {
  const path = usePath();
  const template = institution.template ?? PLAIN;
  const item = itemFor(me, path, template);
  const [dialog, setDialog] = useState<'account' | 'password' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const signOut = () => void api.signOut().then(onLeave, onLeave);

  // Una dirección de otro rol o inexistente se corrige sin dejar rastro en el historial.
  // Lo que no cabe en un menú se abre desde el inicio: «Anuncios», y para el administrador
  // «Calendario», «Mensajes», «Horarios», «Sedes», «Plantilla», «Roles y permisos», «Ventas», «Soporte», «Reclamaciones» y «Auditoría».
  // «Ayuda» está arriba, junto a los avisos.
  const may = (permission: Parameters<typeof allows>[1]) =>
    me.role === 'COORDINATOR' && allows(me.permissions, permission);
  const inside =
    path === '/anuncios' ||
    /^\/ayuda(\/|$)/.test(path) ||
    (/^\/(soporte(\/|$)|reclamaciones$)/.test(path) && may('support.manage')) ||
    (/^\/ventas(\/|$)/.test(path) && may('sales.manage')) ||
    (me.role === 'COORDINATOR' && /^\/mensajes(\/|$)/.test(path)) ||
    (me.role === 'PARENT' && path === '/agenda') ||
    (path === '/calendario' && me.role !== 'PARENT') ||
    path === '/horario' ||
    (path === '/sedes' && may('institution.manage')) ||
    (path === '/plantilla' && may('institution.manage')) ||
    (path === '/roles' && may('roles.manage')) ||
    (path === '/auditoria' && may('audit.view')) ||
    path.startsWith('/banco/nueva/') ||
    (path.startsWith(`${item.path}/`) &&
      [
        '/cursos',
        '/notas',
        '/avances',
        '/por-calificar',
        '/practicar',
        '/retos',
        '/simulacros',
        '/mensajes',
        '/catalogo',
        me.role === 'TEACHER' ? '/alumnos' : '/avance',
      ].includes(item.path));
  useEffect(() => {
    if (item.path !== path && !inside) navigate(item.path, { replace: true });
  }, [item.path, path, inside]);
  const [, , courseId, itemId] = path.split('/');

  const page = (() => {
    if (path.startsWith('/ayuda')) return <Help role={me.role} ticketId={courseId} />;
    if (path === '/anuncios') return <Announcements role={me.role} />;
    if (path.startsWith('/mensajes') && me.role !== 'STUDENT')
      return <Messages role={me.role} threadId={courseId} />;
    if (me.role === 'PARENT')
      return (
        <FamilyPages
          name={me.first_name}
          page={path === '/agenda' ? path : item.path}
          courseId={courseId}
        />
      );
    if (path.startsWith('/soporte') && may('support.manage'))
      return <Desk api={institutionDesk} about={support.desk.institution} ticketId={courseId} />;
    if (path === '/reclamaciones' && may('support.manage'))
      return (
        <Complaints
          api={institutionBook}
          about={support.complaints.institution}
          link={`${location.origin}${hrefOf(BOOK_PATH)}`}
        />
      );
    if (path === TEST_PAY_PATH && may('sales.manage')) return <TestPay />;
    if (path.startsWith('/ventas') && may('sales.manage')) return <Sales part={courseId} />;
    if (path === '/horario')
      return me.role === 'COORDINATOR' ? <Timetables /> : <MyTimetable role={me.role} />;
    if (path === '/sedes' && may('institution.manage')) return <Campuses />;
    if (path === '/plantilla' && may('institution.manage'))
      return <TemplatePage institution={institution} onSaved={onLook} />;
    if (path === '/roles' && may('roles.manage')) return <Roles />;
    if (path === '/auditoria' && may('audit.view')) return <Audit />;
    if (path === '/calendario') return <Calendar role={me.role} />;
    if (item.path === '/catalogo') {
      if (courseId === 'pagar' && itemId) return <Pay key={itemId} id={itemId} />;
      return courseId === 'compras' ? <Purchases /> : <Catalog />;
    }
    if (item.path === '/certificados') return <MyCertificates />;
    if (item.path === '/avance' && me.role === 'TEACHER') return <CoursesReport />;
    if (item.path === '/avance' || (item.path === '/alumnos' && me.role === 'TEACHER')) {
      const title =
        me.role === 'TEACHER'
          ? say(template, reportTexts.followUp.mine)
          : reportTexts.followUp.title;
      return courseId ? (
        <OnePerson key={courseId} id={courseId} back={item.path} title={title} />
      ) : (
        <FollowUp title={title} />
      );
    }
    if (item.path === '/cursos') {
      if (me.role === 'STUDENT') {
        if (courseId === 'rutas') return <MyPaths />;
        if (courseId && itemId)
          return <ItemView key={itemId} courseId={courseId} itemId={itemId} />;
        if (courseId) return <CourseView key={courseId} id={courseId} />;
        return <MyCourses />;
      }
      if (courseId === 'rutas' && may('courses.edit')) return <Paths />;
      if (courseId === 'escala' && may('institution.manage')) return <ScalesPage />;
      if (courseId && itemId) return <StaffItem key={itemId} courseId={courseId} itemId={itemId} />;
      return courseId ? (
        <CourseEditor key={courseId} id={courseId} />
      ) : (
        <CourseList admin={me.role === 'COORDINATOR'} />
      );
    }
    if (item.path === '/banco') {
      const kind = path.startsWith('/banco/nueva/') ? (path.split('/')[3] ?? null) : null;
      return <BankView startWith={kind} onStarted={() => navigate('/banco', { replace: true })} />;
    }
    if (item.path === '/notas')
      return courseId ? <CourseGrades key={courseId} id={courseId} /> : <MyGradesList />;
    if (item.path === '/mi-ruta') return <MyPath />;
    if (item.path === '/practicar') {
      if (courseId === 'errores')
        return itemId ? <ErrorReview key={itemId} id={itemId} /> : <Errors />;
      if (courseId === 'historial') return <History />;
      return courseId ? <Session key={courseId} id={courseId} /> : <Practice />;
    }
    if (item.path === '/retos') {
      if (me.role === 'STUDENT' && courseId === 'intento' && itemId)
        return <ChallengeRun key={itemId} id={itemId} />;
      const tab = courseId === 'insignias' ? 'badges' : 'challenges';
      return me.role === 'STUDENT' ? <MyRewards tab={tab} /> : <Manage tab={tab} />;
    }
    if (item.path === '/simulacros') {
      if (me.role === 'STUDENT')
        return courseId === 'intento' && itemId ? (
          <MockRun key={itemId} id={itemId} />
        ) : (
          <MyMocks />
        );
      return courseId === 'resultados' && itemId ? (
        <MockResults key={itemId} id={itemId} />
      ) : (
        <ManageMocks />
      );
    }
    if (item.path === '/por-calificar') {
      if (courseId === 'tarea' && itemId) return <TaskWork key={itemId} id={itemId} />;
      if (courseId === 'respuestas' && itemId) return <OpenAnswers key={itemId} id={itemId} />;
      return <ToGrade />;
    }
    if (item.path === '/tipos') return <TypesPage />;
    if (me.role === 'COORDINATOR' && item.path === '/secciones') return <Groups />;
    if (me.role === 'COORDINATOR') {
      if (item.path === '/') return <AdminHome name={me.first_name} />;
      if (item.path === '/alumnos')
        return <People key="s" me={me} start="STUDENT" onLeave={onLeave} />;
      if (item.path === '/docentes')
        return <People key="t" me={me} start="TEACHER" onLeave={onLeave} />;
      if (item.path === '/apariencia')
        return <Appearance institution={institution} onSaved={onLook} />;
    }
    return me.role === 'TEACHER' ? (
      <TeacherPanel me={me} />
    ) : (
      <StudentHome
        name={me.first_name}
        notebooks={
          (institution.style ?? 'COVER') === 'COVER' &&
          !['HIGHER', 'CENTER', 'COMPANY'].includes(institution.level)
        }
      />
    );
  })();

  return (
    <Permissions value={me.permissions ?? null}>
      <TemplateContext value={template}>
        <Shell
          institution={institution}
          me={me}
          current={item.path}
          onAccount={() => setDialog('account')}
        >
          <p role="status" className={notice ? 'text-ok mb-6 font-semibold' : 'sr-only'}>
            {notice}
          </p>
          {page}
          {dialog === 'account' && (
            <Account
              me={me}
              onChangePassword={() => setDialog('password')}
              onSignOut={signOut}
              onClose={() => setDialog(null)}
            />
          )}
          {dialog === 'password' && (
            <ChangePassword
              me={me}
              onSaved={() => {
                setDialog(null);
                setNotice(texts.change.done);
              }}
              onClose={() => setDialog(null)}
            />
          )}
        </Shell>
      </TemplateContext>
    </Permissions>
  );
}

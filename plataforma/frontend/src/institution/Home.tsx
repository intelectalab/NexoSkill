import { useEffect } from 'react';

import { Calendar } from '../agenda/Calendar';
import { CardsPage as StudentCards } from '../cards/CardsPage';
import { ScanPage } from '../cards/ScanPage';
import { Campuses } from '../agenda/Campuses';
import { MyTimetable, Timetables } from '../agenda/Timetable';
import { Admin as CertificatesAdmin } from '../certificates/Admin';
import { MyCertificates } from '../certificates/MyCertificates';
import { CourseEditor } from '../courses/CourseEditor';
import { CourseList } from '../courses/CourseList';
import { NewCourse } from '../courses/setup/NewCourse';
import { Groups } from '../courses/Groups';
import { CourseView, ItemView, MyCourses } from '../courses/Learn';
import { isTab } from '../courses/tabs';
import { FamilyPages } from '../family/FamilyPages';
import { CardsPage } from '../kids/CardsPage';
import { RoomsPage } from '../kids/Classrooms';
import { CourseGrades, MyGradesList } from '../grades/MyGrades';
import { ScalesPage } from '../grades/ScalesPage';
import { OpenAnswers, TaskWork, ToGrade } from '../grades/ToGrade';
import { Messages } from '../messages/Messages';
import { Announcements } from '../notices/Announcements';
import { PopupsPage } from '../notices/popups/PopupsPage';
import { Mails } from '../notices/Mails';
import { StaffItem } from '../participation/SharedView';
import { inCourse, MY_PATH } from '../practice/place';
import { isWhole, PracticePages } from '../practice/PracticePages';
import { BankView } from '../questions/BankView';
import { StylesPage } from '../questions/StylesPage';
import { TypesPage } from '../questions/TypesPage';
import { CoursesReport } from '../reports/CourseReport';
import { AttendancePage } from '../reports/AttendancePage';
import { FollowUp, OnePerson } from '../reports/FollowUp';
import { Overview } from '../reports/Overview';
import { OfficePanel } from '../panel/OfficePanel';
import { TeacherPanel } from '../panel/TeacherPanel';
import { texts as reportTexts } from '../reports/texts';
import { Manage } from '../rewards/Manage';
import { MyPaths } from '../courses/MyPaths';
import { Paths } from '../courses/Paths';
import { HostGame } from '../live/HostGame';
import { PlayGame } from '../live/PlayGame';
import { MockRun } from '../mocks/MockRun';
import { Catalog } from '../sales/Catalog';
import { LevelTest } from '../sales/LevelTest';
import { Pay, TestPay } from '../sales/Pay';
import { Purchases } from '../sales/Purchases';
import { Sales } from '../sales/Sales';
import { MyMonths, PayMonth } from '../sales/MyMonths';
import { TEST_PAY_PATH } from '../sales/texts';
import { allows, Office, Permissions, PersonId } from '../permissions';
import { hrefOf, leaving, navigate, usePath } from '../router';
import { institutionBook, institutionDesk } from '../support/api';
import { Complaints } from '../support/Complaints';
import { Desk } from '../support/Desk';
import { Help } from '../support/Help';
import { BOOK_PATH, texts as support } from '../support/texts';
import { VisitBand } from '../support/VisitBand';
import { type Feature, PLAIN, say, type Template, TemplateContext } from '../template';
import { Carry, Received } from '../teachers/Carry';
import { GuestContext } from '../teachers/guest';
import { Present } from '../teachers/Present';
import { Areas } from '../training/Areas';
import { Assignments } from '../training/Assignments';
import { RecordPage } from '../training/RecordPage';
import { Account } from './Account';
import { type Institution, type Me, api } from './api';
import { Appearance } from './Appearance';
import { DetailsPage } from './DetailsPage';
import { itemFor } from './menus';
import { movedTo, OldMocks } from './Moved';
import { Audit } from './people/Audit';
import { People } from './people/People';
import { BeyondPlan } from './BeyondPlan';
import { IntegrationsPage } from './IntegrationsPage';
import { ModulesPage } from './ModulesPage';
import { LimitsPage } from '../ai/chat/LimitsPage';
import { CreditsPage } from '../ai/CreditsPage';
import { OwnKey } from '../ai/OwnKey';
import { PlanPage } from '../billing/PlanPage';
import { MoodlePage } from '../moodle/MoodlePage';
import { PickForMoodle } from '../moodle/PickForMoodle';
import { ToolsPage } from '../tools/ToolsPage';
import { Roles } from './people/Roles';
import { Shell } from './Shell';
import { StudentHome } from './StudentHome';
import { isAccount } from './paths';
import { WebEditor } from '../web/WebEditor';
import { TemplatePage } from './TemplatePage';
import { texts } from './texts';
import { OtherCourses, useRightRole } from './TwoRoles';

/** Lo que solo tiene sentido con una institución detrás. */
const NOT_PERSONAL: Feature[] = ['families', 'timetable', 'campuses', 'sales', 'training'];
/** Lo que un invitado no puede usar, o que pediría más que su apodo. */
const NOT_GUEST: Feature[] = [...NOT_PERSONAL, 'certificates', 'rewards', 'path'];

export function Home({
  institution,
  me,
  onLeave,
  onLook,
  onTurn,
}: {
  institution: Institution;
  me: Me;
  onLeave: () => void;
  onLook: (changes: Partial<Institution>) => void;
  /** Mira ahora con otro de sus roles. */
  onTurn: (me: Me) => void;
}) {
  const path = usePath();
  const given = institution.template ?? PLAIN;
  const personal = institution.personal === true;
  const guest = me.guest === true;
  /** Entró sin cuenta propia: por el enlace de un docente o desde Moodle. */
  const outsider = guest || me.moodle === true;
  const visiting = Boolean(me.visit);
  // En primaria compra la familia, no el niño: a él no se le muestran precios
  const hidesPrices = me.role === 'STUDENT' && institution.level === 'PRIMARY';
  const learns = me.role === 'STUDENT' || me.role === 'PARENT';
  const template: Template = {
    ...given,
    off: [
      ...given.off,
      ...(outsider ? NOT_GUEST : personal ? NOT_PERSONAL : []),
      ...(hidesPrices ? (['sales'] as const) : []),
      ...(learns ? (institution.hidden_by_plan ?? []) : []),
    ],
    beyond: learns ? [] : (institution.beyond_plan ?? []),
    personal,
    guest,
    visiting,
    ai: institution.ai === true,
    level: institution.level,
    place: { name: institution.name, logo: institution.logo ?? null },
    me: { id: me.id, email: me.email, role: me.role },
  };
  const item = itemFor(me, path, template);
  const { places, waiting } = useRightRole(me, path, template, onTurn);
  const signOut = () => leaving(() => void api.signOut().then(onLeave, onLeave));

  const may = (permission: Parameters<typeof allows>[1]) =>
    me.role === 'COORDINATOR' && allows(me.permissions, permission);
  /** Lo primero de la dirección: varias entradas del menú pueden ser partes de la misma pantalla. */
  const at = `/${item.path.split('/')[1] ?? ''}`;
  // La abre el formulario de Moodle, no el menú
  const forMoodle =
    path === '/pregunta-para-moodle' &&
    !visiting &&
    (me.role === 'TEACHER' || me.role === 'COORDINATOR');
  // Se abre desde «Mis aulas» y desde «Aulas»: quien administra no tiene la primera en su menú
  const cards =
    visiting || (me.role !== 'TEACHER' && me.role !== 'COORDINATOR')
      ? undefined
      : /^\/aulas\/([^/]+)$/.exec(path)?.[1];
  // Una dirección de otro rol o inexistente se corrige sin dejar rastro en el historial.
  // «Ayuda» y «Mi cuenta» están arriba, no en el menú.
  const outside = isAccount(path) || (!outsider && !visiting && /^\/ayuda(\/|$)/.test(path));
  const inside =
    outside ||
    (!visiting && path.startsWith('/banco/nueva/')) ||
    forMoodle ||
    cards !== undefined ||
    (path.startsWith(`${item.path}/`) &&
      [
        '/cursos',
        '/notas',
        '/avances',
        '/por-calificar',
        '/mi-ruta',
        '/retos',
        '/mensajes',
        '/catalogo',
        '/soporte',
        '/ventas',
        '/pagos',
        '/integraciones',
        '/creditos-ia',
        me.role === 'TEACHER' ? '/alumnos' : '/avance',
      ].includes(at));
  const moved = movedTo(path, me.role);
  const oldMocks = me.role === 'STUDENT' && /^\/simulacros(\/|$)/.test(path);
  useEffect(() => {
    if (waiting) return;
    if (moved !== null) navigate(moved, { replace: true });
    else if (oldMocks) return;
    else if (item.path !== path && !inside) navigate(item.path, { replace: true });
  }, [item.path, path, inside, moved, oldMocks, waiting]);
  const [, , courseId, itemId, ...rest] = path.split('/');

  // Una práctica es una cosa a la vez: sin menú ni encabezado
  const bare =
    (me.role === 'STUDENT' && /^\/(mi-ruta|cursos\/[^/]+\/practicar)\/sesion\/[^/]+$/.test(path)) ||
    // Una partida en vivo ocupa toda la pantalla, también la del docente: se proyecta
    /^\/cursos\/[^/]+\/en-vivo\/[^/]+/.test(path);

  const page = (() => {
    if (moved !== null) return null;
    if (waiting) return <p role="status">{texts.loading}</p>;
    if (isAccount(path)) return <Account me={me} part={courseId} onSignOut={signOut} />;
    if (oldMocks) return <OldMocks attempt={itemId} />;
    if (cards !== undefined)
      return (
        <CardsPage
          key={cards}
          classroom={cards}
          back={me.role === 'TEACHER' ? '/aulas' : '/secciones'}
        />
      );
    if (!outsider && !visiting && path.startsWith('/ayuda'))
      return <Help role={me.role} ticketId={courseId} />;
    if (forMoodle) return <PickForMoodle />;
    if (at === '/anuncios') return <Announcements role={me.role} />;
    if (at === '/avisos-emergentes') return <PopupsPage />;
    if (at === '/mensajes') return <Messages role={me.role} threadId={courseId} />;
    if (at === '/pagos' && courseId === 'pagar' && itemId) return <PayMonth id={itemId} />;
    if (at === '/pagos' && me.role === 'STUDENT') return <MyMonths />;
    if (me.role === 'PARENT')
      return <FamilyPages name={me.first_name} page={item.path} courseId={courseId} />;
    if (at === '/soporte')
      return <Desk api={institutionDesk} about={support.desk.institution} ticketId={courseId} />;
    if (at === '/reclamaciones')
      return (
        <Complaints
          api={institutionBook}
          about={support.complaints.institution}
          link={`${location.origin}${hrefOf(BOOK_PATH)}`}
        />
      );
    if (path === TEST_PAY_PATH && may('sales.manage')) return <TestPay />;
    if (at === '/ventas')
      return (
        <Sales
          part={courseId}
          title={item.label}
          people={me.role === 'TEACHER' ? '/alumnos' : '/avance'}
        />
      );
    if (at === '/horario')
      return me.role === 'COORDINATOR' ? <Timetables /> : <MyTimetable role={me.role} />;
    if (at === '/pagina-publica')
      return <WebEditor institution={institution} onTurn={(web) => onLook({ web })} />;
    if (at === '/institucion') return <DetailsPage onSaved={onLook} />;
    if (at === '/capacitacion' && courseId === 'registro') return <RecordPage />;
    if (at === '/capacitacion') return courseId === 'areas' ? <Areas /> : <Assignments />;
    if (at === '/modulos') return <ModulesPage institution={institution} onSaved={onLook} />;
    if (at === '/integraciones')
      return courseId === 'ia' ? <OwnKey onOpen={onLook} /> : <IntegrationsPage />;
    if (at === '/sedes') return <Campuses />;
    if (at === '/asistencia') return <AttendancePage />;
    if (at === '/carnes') return <StudentCards />;
    if (at === '/escanear') return <ScanPage />;
    if (at === '/plantilla') return <TemplatePage institution={institution} onSaved={onLook} />;
    if (at === '/roles') return <Roles />;
    if (at === '/auditoria') return <Audit />;
    if (at === '/calendario') return <Calendar role={me.role} />;
    if (at === '/catalogo') {
      if (courseId === 'pagar' && itemId) return <Pay key={itemId} id={itemId} />;
      if (courseId === 'compras') return <Purchases key={itemId ?? ''} wanted={itemId ?? null} />;
      if (courseId === 'nivel' && itemId)
        return <LevelTest key={itemId} category={decodeURIComponent(itemId)} />;
      return <Catalog area={courseId === 'area' && itemId ? decodeURIComponent(itemId) : null} />;
    }
    if (at === '/certificados')
      return me.role === 'COORDINATOR' ? (
        <CertificatesAdmin />
      ) : (
        <MyCertificates teaches={me.role === 'TEACHER'} />
      );
    if (at === '/estilos') return <StylesPage />;
    if (at === '/correos') return <Mails />;
    if (at === '/plan-y-consumo') return <PlanPage personal={personal} />;
    if (at === '/creditos-ia')
      return courseId === 'limites' ? (
        <LimitsPage admin={me.role === 'COORDINATOR'} />
      ) : (
        <CreditsPage />
      );
    if (at === '/moodle') return <MoodlePage />;
    if (at === '/herramientas') return <ToolsPage />;
    if (at === '/presentar') return <Present />;
    if (at === '/llevar-cursos') return <Carry />;
    if (at === '/traslados') return <Received />;
    if (at === '/avance' && me.role === 'TEACHER') return <CoursesReport />;
    if (at === '/avance' || (at === '/alumnos' && me.role === 'TEACHER')) {
      const title =
        me.role === 'TEACHER'
          ? say(template, reportTexts.followUp.mine)
          : reportTexts.followUp.title;
      return courseId ? (
        <OnePerson key={courseId} id={courseId} back={item.path} title={title} />
      ) : me.role === 'COORDINATOR' ? (
        <Overview title={title} />
      ) : (
        <FollowUp title={title} />
      );
    }
    if (at === '/cursos') {
      if (me.role === 'STUDENT') {
        if (courseId === 'rutas') return <MyPaths />;
        if (courseId && itemId === 'practicar' && isWhole(rest))
          return <PracticePages place={inCourse(courseId)} />;
        if (courseId && itemId === 'simulacros' && rest[0])
          return <MockRun key={rest[0]} course={courseId} id={rest[0]} />;
        if (courseId && itemId === 'en-vivo' && rest[0])
          return <PlayGame key={rest[0]} course={courseId} id={rest[0]} />;
        if (courseId && itemId && !isTab(itemId))
          return <ItemView key={itemId} courseId={courseId} itemId={itemId} />;
        if (courseId) return <CourseView key={courseId} id={courseId} />;
        return <MyCourses />;
      }
      if (courseId === 'rutas' && may('courses.edit')) return <Paths />;
      if (courseId === 'nuevo' && allows(me.permissions, 'courses.create'))
        return <NewCourse key={itemId ?? 'nuevo'} id={itemId ?? null} />;
      if (courseId === 'crear-con-ia' && allows(me.permissions, 'courses.create') && template.ai)
        return <CourseList admin={me.role === 'COORDINATOR'} creating />;
      if (courseId === 'escala' && may('institution.manage')) return <ScalesPage />;
      if (courseId && itemId === 'en-vivo' && rest[0])
        return (
          <HostGame key={path} course={courseId} id={rest[0]} screen={rest[1] === 'pantalla'} />
        );
      if (courseId && itemId && !isTab(itemId))
        return <StaffItem key={itemId} courseId={courseId} itemId={itemId} />;
      return courseId ? (
        <CourseEditor key={courseId} id={courseId} admin={me.role === 'COORDINATOR'} />
      ) : (
        <CourseList admin={me.role === 'COORDINATOR'} />
      );
    }
    if (at === '/banco') {
      const kind = path.startsWith('/banco/nueva/') ? (path.split('/')[3] ?? null) : null;
      return <BankView startWith={kind} onStarted={() => navigate('/banco', { replace: true })} />;
    }
    if (at === '/notas')
      return courseId ? <CourseGrades key={courseId} id={courseId} /> : <MyGradesList />;
    if (at === '/mi-ruta') return <PracticePages place={MY_PATH} title={item.label} />;
    if (at === '/retos') return <Manage tab={courseId === 'insignias' ? 'badges' : 'challenges'} />;
    if (at === '/aulas') return <RoomsPage />;
    if (at === '/por-calificar') {
      if (courseId === 'tarea' && itemId) return <TaskWork key={itemId} id={itemId} />;
      if (courseId === 'respuestas' && itemId) return <OpenAnswers key={itemId} id={itemId} />;
      return <ToGrade />;
    }
    if (at === '/tipos') return <TypesPage />;
    if (me.role === 'COORDINATOR' && at === '/secciones') return <Groups />;
    if (me.role === 'COORDINATOR') {
      if (item.path === '/') return <OfficePanel me={me} />;
      if (at === '/alumnos') return <People key="s" me={me} start="STUDENT" onLeave={onLeave} />;
      if (at === '/familias') return <People key="f" me={me} start="PARENT" onLeave={onLeave} />;
      if (at === '/usuarios') return <People key="u" me={me} start={null} onLeave={onLeave} />;
      if (at === '/docentes') return <People key="t" me={me} start="TEACHER" onLeave={onLeave} />;
      if (at === '/apariencia') return <Appearance institution={institution} onSaved={onLook} />;
    }
    return me.role === 'TEACHER' ? <TeacherPanel me={me} /> : <StudentHome me={me} />;
  })();

  return (
    <GuestContext value={guest}>
      <Office value={me.role === 'COORDINATOR'}>
        <PersonId value={me.id}>
          <Permissions value={me.permissions ?? null}>
            <TemplateContext value={template}>
              {me.visit?.until && (
                <VisitBand until={me.visit.until} name={institution.name} onLeave={onLeave} />
              )}
              {bare ? (
                page
              ) : (
                <Shell
                  institution={{ ...institution, template }}
                  me={me}
                  current={outside ? path : item.path}
                  onSignOut={signOut}
                  onTurn={(role) =>
                    leaving(() => {
                      // El curso abierto es del otro rol: se empieza por el inicio
                      navigate('/');
                      void api.turn(role).then(onTurn, onLeave);
                    })
                  }
                >
                  {!outside && item.feature && template.beyond?.includes(item.feature) && (
                    <BeyondPlan name={item.label} plan={may('institution.manage')} />
                  )}
                  {page}
                  {(path === '/' || path === '/cursos') && <OtherCourses me={me} places={places} />}
                </Shell>
              )}
            </TemplateContext>
          </Permissions>
        </PersonId>
      </Office>
    </GuestContext>
  );
}

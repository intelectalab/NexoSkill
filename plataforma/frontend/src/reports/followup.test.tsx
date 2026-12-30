import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Attendance } from '../agenda/Attendance';
import { Calendar } from '../agenda/Calendar';
import { weeksOf } from '../agenda/days';
import { codeIn } from '../certificates/CertificatePage';
import { CourseCertificate } from '../certificates/CourseCertificate';
import { MyCertificates } from '../certificates/MyCertificates';
import { plainDay, when } from '../dates';
import { InstitutionPage } from '../institution/InstitutionPage';
import { Announcements } from '../notices/Announcements';
import { Bell } from '../notices/Bell';
import { CourseReport } from './CourseReport';
import { FollowUp } from './FollowUp';

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
let routes: Record<string, (query: URLSearchParams, body: never) => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);

beforeEach(() => {
  calls.length = 0;
  history.replaceState(null, '', '/');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const [path = '', query = ''] = url.replace('/api/v1', '').split('?');
    const key = `${init.method ?? 'GET'} ${path}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ key, body });
    const route = routes[key];
    return route
      ? Promise.resolve(route(new URLSearchParams(query), body as never))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const certificate = {
  code: 'ABCD-EFGH-JKMN',
  student: 'Ana Prueba',
  title: 'Fracciones',
  grade: '17',
  issued_at: '2026-12-01T15:00:00Z',
  expires_at: null,
  revoked_at: null,
  state: 'VALID',
};

describe('certificados', () => {
  const open = async (change: object) => {
    history.replaceState(null, '', '/certificado/abcd-efgh-jkmn');
    routes = {
      'GET /institution': () => json({ name: 'Colegio Uno', brand_color: '#0b6f5a' }),
      'GET /session': () => json(null),
      'GET /certificates/ABCD-EFGH-JKMN': () =>
        json({
          ...certificate,
          institution: 'Colegio Uno',
          hours: 20,
          heading: null,
          body: null,
          color: null,
          signer: { name: 'Rosa Díaz', role: 'Directora' },
          qr: 'data:image/svg+xml;base64,AA==',
          ...change,
        }),
    };
    render(<InstitutionPage />);
    return screen.findByRole('heading', { name: 'Ana Prueba' });
  };

  it('se comprueba sin cuenta, y ningún buscador debe listarlo', async () => {
    await open({});
    expect(screen.getByRole('status')).toHaveTextContent('auténtico y está vigente');
    // En lo que se confirma y en la hoja
    expect(screen.getAllByText('Fracciones')).toHaveLength(2);
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument();
    expect(document.querySelector('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  });

  it('uno anulado dice que está anulado, no que vale', async () => {
    await open({ state: 'REVOKED', revoked_at: '2026-12-10T15:00:00Z' });
    expect(screen.getByRole('status')).toHaveTextContent(/anulado desde el 10 de diciembre/);
    expect(screen.queryByText(/vigente/)).not.toBeInTheDocument();
  });

  it('un código que no existe lo dice', async () => {
    history.replaceState(null, '', '/certificado/AAAA-AAAA-AAAA');
    routes = {
      'GET /institution': () => json({ name: 'Colegio Uno', brand_color: '#0b6f5a' }),
      'GET /session': () => json(null),
      'GET /certificates/AAAA-AAAA-AAAA': () => new Response('{}', { status: 404 }),
    };
    render(<InstitutionPage />);
    expect(await screen.findByText('No encontramos este certificado')).toBeInTheDocument();
    expect(codeIn('/certificado/../x')).toBeNull();
  });

  it('el alumno ve los suyos y qué le falta para los demás', async () => {
    routes = {
      'GET /learn/certificates': () =>
        json({
          issued: [{ ...certificate, reason: null }],
          pending: [
            {
              course_id: 'c2',
              title: 'Células',
              missing: [
                { kind: 'ITEMS', done: 2, total: 5 },
                { kind: 'REVIEW', total: 1 },
                { kind: 'GRADE', grade: '9', needed: '11' },
              ],
            },
          ],
        }),
    };
    render(<MyCertificates />);
    expect(await screen.findByRole('link', { name: /Ver certificado/ })).toHaveAttribute(
      'href',
      '/certificado/ABCD-EFGH-JKMN',
    );
    expect(screen.getByText(/2 de 5/)).toBeInTheDocument();
    expect(screen.getByText(/califique 1 entrega/)).toBeInTheDocument();
    expect(screen.getByText(/Llegar a 11: va en 9/)).toBeInTheDocument();
  });

  it('el docente anula con un motivo y puede dar otro', async () => {
    const design = {
      id: 't1',
      name: 'Certificado del curso',
      title: 'Certificado',
      body: 'por completar satisfactoriamente el curso',
      color: '#0b6f5a',
      hours: null,
      signer_name: null,
      signer_role: null,
      courses: [],
    };
    const course = {
      title: 'Fracciones',
      templates: [design],
      pass: '11',
      scale: { letters: [], max: 20, pass: '11' },
    };
    const setting = {
      id: 'g1',
      name: 'Certificado',
      given: 1,
      is_enabled: true,
      template_id: 't1',
      needs_pass: true,
      pass_grade: null,
      hours: 20,
      valid_months: null,
      signer_name: null,
      signer_role: null,
    };
    const one = { ...certificate, id: 'k1', student_id: 'a1', reason: null };
    const revoked = {
      ...course,
      gives: [setting],
      issued: [{ ...one, state: 'REVOKED', reason: 'Nombre mal escrito' }],
      waiting: [{ student_id: 'a1', name: 'Ana Prueba', missing: [], revoked: true }],
    };
    routes = {
      'GET /courses/c1/certificates': () =>
        json({ ...course, gives: [setting], issued: [one], waiting: [] }),
      'POST /issued-certificates/k1/revoke': () => json(revoked),
      'POST /issued-certificates/k1/reissue': () =>
        json({ message: 'Todavía no cumple.', code: 'NOT_READY' }, 409),
    };
    render(<CourseCertificate courseId="c1" />);
    await userEvent.click(await screen.findByRole('button', { name: /Anular el certificado/ }));
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Motivo'), 'Nombre mal escrito');
    await userEvent.click(dialog.getByRole('button', { name: 'Anular' }));
    expect(await screen.findByText('Anulado')).toBeInTheDocument();
    expect(sent('POST /issued-certificates/k1/revoke')).toEqual([{ reason: 'Nombre mal escrito' }]);
    await userEvent.click(screen.getByRole('button', { name: /Darle otro/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

it('una fecha de la base se lee igual que una con el formato estándar, y un día solo no cambia', () => {
  expect(when('2026-12-22 03:38:42.093307+00')).toBe(when('2026-12-22T03:38:42Z'));
  expect(when('2026-12-22 03:38:42-05')).toBe(when('2026-12-22T03:38:42-05:00'));
  expect(plainDay('2026-12-22')).toMatch(/^22 de diciembre/);
});

describe('calendario', () => {
  it('cada semana empieza en lunes y el mes cabe entero', () => {
    const cells = weeksOf(2026, 1);
    expect(cells).toHaveLength(35);
    expect(cells.every((d, i) => (d.getDay() + 6) % 7 === i % 7)).toBe(true);
    expect(cells.filter((d) => d.getMonth() === 1)).toHaveLength(28);
  });

  it('el alumno ve su mes, elige un día y anota algo solo para sí', async () => {
    const now = new Date();
    const at = new Date(now.getFullYear(), now.getMonth(), 15, 10).toISOString();
    const entry = {
      id: 'x',
      kind: 'DUE',
      group: 'DUE',
      type: 'TASK',
      all_day: false,
      draft: false,
      movable: false,
      tells: false,
      note: null,
      at,
      title: 'Ensayo',
      course: { id: 'c1', title: 'Historia' },
      minutes: null,
      path: '/cursos/c1/i1',
      url: null,
      done: false,
      cancelled: false,
      event: null,
    };
    routes = {
      'GET /calendar': () => json([entry]),
      'POST /calendar/events': () => json({}, 201),
    };
    render(<Calendar role="STUDENT" />);
    expect(await screen.findByRole('link', { name: 'Ensayo' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^15 de .*: 1 cosa$/ }));
    expect(screen.getByRole('link', { name: 'Ensayo' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^16 de / }));
    expect(screen.getByText('No hay nada este día.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Crear en este día' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.queryByLabelText('Para quién')).not.toBeInTheDocument();
    expect(dialog.queryByLabelText('Tarea')).not.toBeInTheDocument();
    await userEvent.type(dialog.getByLabelText('Título'), 'Repasar');
    await userEvent.click(dialog.getByRole('button', { name: 'Crear' }));
    expect(sent('POST /calendar/events')[0]).toMatchObject({
      title: 'Repasar',
      audience: 'PERSONAL',
      course_id: null,
      minutes: 60,
    });
  });
});

it('la asistencia sugerida se revisa, y una falta justificada pide su motivo', async () => {
  const none = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0, percent: null };
  const course = {
    excuses: [
      {
        sheet_id: 's9',
        student_id: 'a',
        student: 'Ana Ríos',
        date: '2026-12-18',
        reason: 'Fiebre',
      },
    ],
    sheets: [],
    students: [
      { id: 'a1', name: 'Ana', counts: none },
      { id: 'a2', name: 'Beto', counts: none },
    ],
    classes: [{ item_id: 'v1', title: 'Clase 1', at: '2026-12-20T15:00:00Z' }],
  };
  routes = {
    'GET /courses/c1/attendance': () => json(course),
    'GET /courses/c1/attendance/new': (query) =>
      json({
        id: null,
        date: '2026-12-20',
        title: 'Clase 1',
        item_id: query.get('class'),
        students: [
          {
            id: 'a1',
            name: 'Ana',
            status: 'PRESENT',
            reason: '',
            joined_at: '2026-12-20T15:01:00Z',
          },
          { id: 'a2', name: 'Beto', status: 'ABSENT', reason: '', joined_at: null },
        ],
      }),
    'PUT /courses/c1/attendance': () => json(course),
  };
  render(<Attendance courseId="c1" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Pasar lista de «Clase 1»' }));
  const beto = within(await screen.findByRole('group', { name: 'Beto' }));
  expect(beto.getByRole('radio', { name: 'Faltó' })).toBeChecked();
  await userEvent.click(beto.getByRole('radio', { name: 'Justificada' }));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar lista' }));
  expect(screen.getByText('Escribe el motivo.')).toBeInTheDocument();
  expect(sent('PUT /courses/c1/attendance')).toEqual([]);
  await userEvent.type(screen.getByLabelText('Motivo de Beto'), 'Cita médica');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar lista' }));
  expect(sent('PUT /courses/c1/attendance')).toEqual([
    {
      id: null,
      date: '2026-12-20',
      title: 'Clase 1',
      item_id: 'v1',
      marks: [
        { student_id: 'a1', status: 'PRESENT', reason: null },
        { student_id: 'a2', status: 'EXCUSED', reason: 'Cita médica' },
      ],
    },
  ]);
});

describe('avisos y anuncios', () => {
  it('la campana dice cuántos hay sin leer; abrir uno lo marca y lleva a su lugar', async () => {
    const item = {
      id: 'n1',
      kind: 'GRADE',
      title: 'Tienes una nota nueva',
      body: 'Ensayo',
      path: '/notas/c1',
      at: '2026-12-20T15:00:00Z',
      read: false,
    };
    routes = {
      'GET /notices': () => json({ unread: 1, items: [item] }),
      'POST /notices/read': () => json({ unread: 0, items: [{ ...item, read: true }] }),
    };
    render(<Bell />);
    await userEvent.click(await screen.findByRole('button', { name: 'Avisos: 1 sin leer' }));
    await userEvent.click(screen.getByRole('button', { name: /Tienes una nota nueva/ }));
    expect(sent('POST /notices/read')).toEqual([{ id: 'n1' }]);
    expect(location.pathname).toBe('/notas/c1');
  });

  it('el alumno solo lee; el docente escribe a su curso', async () => {
    routes = {
      'GET /announcements': () => json([]),
      'GET /courses': () => json([{ id: 'c1', title: 'Historia' }]),
      'POST /announcements': () => json([], 201),
    };
    const { unmount } = render(<Announcements role="STUDENT" />);
    await screen.findByText('No hay anuncios por ahora.');
    expect(screen.queryByRole('button', { name: 'Escribir un anuncio' })).not.toBeInTheDocument();
    unmount();

    render(<Announcements role="TEACHER" />);
    await userEvent.click(screen.getByRole('button', { name: 'Escribir un anuncio' }));
    const dialog = within(screen.getByRole('dialog'));
    const who = await dialog.findByLabelText('Para quién');
    expect(
      within(who)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Historia']);
    await userEvent.type(dialog.getByLabelText('Título'), 'Mañana');
    await userEvent.type(dialog.getByLabelText('Anuncio'), 'Traer regla');
    await userEvent.click(dialog.getByRole('button', { name: 'Publicar anuncio' }));
    expect(sent('POST /announcements')).toEqual([
      {
        title: 'Mañana',
        body: 'Traer regla',
        audience: 'STUDENTS',
        course_id: 'c1',
        category_id: null,
        from: null,
        until: null,
        email: false,
        needs_ack: false,
        popup: false,
        spoken: null,
        goes_to: null,
        goes_text: null,
      },
    ]);
  });
});

describe('avance y riesgo', () => {
  const person = (name: string, reasons: string[]) => ({
    id: name,
    name,
    email: null,
    code: 'A-1',
    last_seen: null,
    days: 20,
    reasons,
    courses: [{ id: 'c1', title: 'Historia', progress: 10, final: null, reasons }],
  });
  const all = [person('Ana', ['AWAY']), person('Beto', ['BEHIND']), person('Caro', [])];

  it('a quien está en riesgo se le recuerda desde aquí, una vez', async () => {
    routes = {
      'GET /follow-up': () =>
        json({
          counts: { ALL: 1, CALL: 1, AWAY: 1, BEHIND: 0, FAILING: 0 },
          limits: { days: 10, progress: 35 },
          titles: { c1: 'Historia' },
          courses: [],
          people: [person('Ana', ['AWAY'])],
          total: 1,
          page: 1,
          pages: 1,
        }),
      'POST /follow-up/Ana/remind': () => new Response(null, { status: 204 }),
    };
    render(<FollowUp />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Recordarle a Ana que siga con «Historia»' }),
    );
    expect(await screen.findByText('Avisado')).toBeInTheDocument();
    expect(sent('POST /follow-up/Ana/remind')).toEqual([{ course_id: 'c1' }]);
  });

  it('la cifra que se toca y la lista que abre coinciden', async () => {
    routes = {
      'GET /follow-up': (query) => {
        const filter = query.get('filter') ?? '';
        const people = all.filter(
          (p) =>
            filter === 'ALL' ||
            (filter === 'CALL' ? p.reasons.length > 0 : p.reasons.includes(filter)),
        );
        return json({
          counts: { ALL: 3, CALL: 2, AWAY: 1, BEHIND: 1, FAILING: 0 },
          limits: { days: 10, progress: 35 },
          titles: { c1: 'Historia' },
          courses: [],
          people,
          total: people.length,
          page: 1,
          pages: 1,
        });
      },
    };
    render(<FollowUp title="Avance y riesgo" />);
    for (const [name, n] of [
      ['A quién llamar', 2],
      ['Todos', 3],
      ['Más de 10 días sin entrar', 1],
      ['Promedio desaprobado', 0],
    ] as const) {
      const button = await screen.findByRole('button', { name: `${String(n)} ${name}` });
      await userEvent.click(button);
      expect(button).toHaveAttribute('aria-pressed', 'true');
      if (n === 0) expect(await screen.findByText(/Nadie en esta situación/)).toBeInTheDocument();
      else {
        await screen.findByText(n === 1 ? '1 alumno' : `${String(n)} alumnos`);
        expect(screen.getAllByText('10 % de avance')).toHaveLength(n);
      }
    }
  });

  it('el informe del curso dice dónde se queda la gente y abre los nombres', async () => {
    routes = {
      'GET /courses/c1/report': () =>
        json({
          published: true,
          enrolled: 2,
          students: 2,
          groups: [],
          items: [
            {
              id: 'i1',
              title: 'Uno',
              type: 'PAGE',
              section: 'S',
              required: true,
              done: 2,
              percent: 100,
            },
            {
              id: 'i2',
              title: 'Dos',
              type: 'PAGE',
              section: 'S',
              required: true,
              done: 1,
              percent: 50,
            },
          ],
          drop: { id: 'i2', lost: 1 },
        }),
      'GET /courses/c1/report/i2': () => json({ done: ['Ana'], missing: ['Beto'] }),
      'GET /courses/c1/report/grades': () =>
        json({
          groups: [],
          grades: null,
          days: 9,
          finished: { now: 0, before: 0, series: [] },
          visits: [],
        }),
      'GET /courses/c1/report/grid': () =>
        json({
          items: [
            { id: 'i1', title: 'Uno', section: 'S', required: true },
            { id: 'i2', title: 'Dos', section: 'S', required: true },
          ],
          people: [
            { id: 'a', name: 'Díaz, Ana', done: ['i1', 'i2'], skips: [], finished: 2, required: 2 },
            { id: 'b', name: 'Paz, Beto', done: ['i1'], skips: ['i2'], finished: 1, required: 1 },
          ],
        }),
    };
    const saved: Blob[] = [];
    vi.stubGlobal('URL', {
      createObjectURL: (b: Blob) => (saved.push(b), 'blob:x'),
      revokeObjectURL: () => undefined,
    });
    HTMLAnchorElement.prototype.click = () => undefined;
    render(<CourseReport courseId="c1" />);
    // La rejilla: una marca por casilla, y los totales de cada lado
    const table = within(await screen.findByRole('table'));
    const cells = (name: RegExp) =>
      within(table.getByRole('row', { name }))
        .getAllByRole('cell')
        .map((c) => c.textContent);
    expect(cells(/^Díaz, Ana/)).toEqual(['Terminado', 'Terminado', '2 de 2']);
    expect(cells(/^Paz, Beto/)).toEqual(['Terminado', 'No le toca', '1 de 1']);
    expect(cells(/^Lo terminaron/)).toEqual(['2 de 2', '1 de 1', '']);
    expect(await screen.findByText(/tardó 9 días o menos/)).toBeInTheDocument();
    // La hoja dice lo mismo que la pantalla
    const [, download] = screen.getAllByRole('button', { name: 'Descargar para Excel' });
    await userEvent.click(download as HTMLElement);
    const text = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.readAsText(saved[0] as Blob);
    });
    const rows = text.split('\r\n');
    expect(rows[2]).toBe('"Paz, Beto";"Terminado";"No le toca";"1 de 1"');
    const item = await screen.findByRole('button', { name: /Dos.*1 de 2.*Aquí se queda 1 alumno/ });
    await userEvent.click(item);
    const dialog = within(screen.getByRole('dialog'));
    expect(await dialog.findByText('Beto')).toBeInTheDocument();
    expect(dialog.getByRole('heading', { name: 'Todavía no (1)' })).toBeInTheDocument();
  });
});

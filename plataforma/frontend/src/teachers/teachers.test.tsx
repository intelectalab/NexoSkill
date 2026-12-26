import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Institution, Me } from '../institution/api';
import { menuOf } from '../institution/menus';
import type { Landing } from '../landing/api';
import { SignUpForm, signsUp } from '../landing/SignUpForm';
import { PLAIN } from '../template';
import { Received } from './Carry';
import { FirstSteps } from './FirstSteps';
import { readOnly } from './guest';
import { GuestDoor } from './GuestDoor';
import { Present } from './Present';
import { Share } from './Share';

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
let answers: Record<string, () => Promise<Response>>;
const fetching = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
beforeEach(() => {
  answers = {};
  fetching.mockReset();
  fetching.mockImplementation((url, init) => {
    const found = answers[`${init?.method ?? 'GET'} ${url.replace('/api/v1', '')}`];
    return found ? found() : json({ data: null });
  });
  vi.stubGlobal('fetch', fetching);
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
});
afterEach(cleanup);
const bodyOf = (path: string) => {
  const call = fetching.mock.calls.find(([url, init]) => url.endsWith(path) && init?.body);
  return JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
};

const aula: Institution = {
  name: 'Aula de Rosa',
  brand_color: '#b0124a',
  level: 'SCHOOL',
  logo: null,
  personal: true,
};
const who = (over: Partial<Me> = {}): Me => ({
  id: '1',
  first_name: 'Rosa',
  last_name: 'Quispe',
  email: 'rosa@ejemplo.test',
  role: 'TEACHER',
  min_password: 10,
  ...over,
});

it('el docente por su cuenta tiene su menú, y un invitado solo su curso', () => {
  const own = menuOf(who(), { ...PLAIN, personal: true }).map((i) => i.path);
  expect(own).toEqual(expect.arrayContaining(['/presentar', '/llevar-cursos', '/plan-y-consumo']));
  expect(menuOf(who(), PLAIN).map((i) => i.path)).not.toContain('/presentar');
  expect(
    menuOf(who({ role: 'STUDENT', guest: true }), { ...PLAIN, personal: true, guest: true }).map(
      (i) => i.path,
    ),
  ).toEqual(['/cursos']);
});

it('un invitado lee lo de los demás sin dónde escribir', () => {
  expect(readOnly({ open: true, can_add: true }, true)).toEqual({ open: false, can_add: false });
  expect(readOnly({ open: true }, false)).toEqual({ open: true });
});

const door = (me: Me | null = null) => {
  const onEnter = vi.fn(() => Promise.resolve());
  render(
    <GuestDoor institution={aula} link="abc" me={me} onEnter={onEnter} onBack={() => undefined} />,
  );
  return onEnter;
};

it('se entra con un apodo, y el servidor dice si no sirve', async () => {
  answers['POST /session/guest/look'] = () =>
    json({ data: { course: 'Seguridad', teacher: 'Rosa Quispe', nickname: null } });
  answers['POST /session/guest'] = () =>
    json({ errors: { nickname: ['Ese apodo ya está en uso.'] } }, 422);
  const entered = door();
  expect(await screen.findByText(/Rosa Quispe te invita a «Seguridad»/)).toBeInTheDocument();
  expect(screen.getByText('No escribas tu nombre completo ni tu correo.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Tu apodo'), 'Tigre');
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  expect(await screen.findByText('Ese apodo ya está en uso.')).toBeInTheDocument();
  answers['POST /session/guest'] = () => json({ data: { course_id: 'c1' } });
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  await vi.waitFor(() => expect(entered).toHaveBeenCalledWith('c1'));
  expect(bodyOf('/session/guest')).toEqual({ link: 'abc', nickname: 'Tigre' });
});

it('en el mismo equipo sigue como antes, y avisa si hay otra cuenta abierta', async () => {
  answers['POST /session/guest/look'] = () =>
    json({ data: { course: 'Seguridad', teacher: 'Rosa', nickname: 'Tigre' } });
  answers['POST /session/guest/back'] = () => json({ data: { course_id: 'c1' } });
  const entered = door(who());
  await userEvent.click(await screen.findByRole('button', { name: 'Seguir como Tigre' }));
  await vi.waitFor(() => expect(entered).toHaveBeenCalledWith('c1'));
  expect(screen.getByText(/está abierta la cuenta de Rosa/)).toBeInTheDocument();
});

it('un enlace cerrado lo dice', async () => {
  answers['POST /session/guest/look'] = () =>
    json({ code: 'GUEST_CLOSED', message: 'Este enlace ya se cerró.' }, 410);
  door();
  expect(await screen.findByText('Este enlace ya se cerró.')).toBeInTheDocument();
});

it('no se comparte un curso sin publicar', async () => {
  answers['GET /guest-links?course=c1'] = () => json({ data: [] });
  render(<Share courseId="c1" published={false} />);
  expect(screen.getByText(/Publica el curso para poder compartirlo/)).toBeInTheDocument();
  expect(screen.getByText(/notas oficiales de escolares/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Crear enlace' })).toBeNull();
});

it('muestra el paso que sigue, y nada cuando ya los dio todos', async () => {
  const start = { questions: true, published: true, shared: false, answers: 0, enough: false };
  answers['GET /teacher/start'] = () => json({ data: { ...start, least: 10, presented: false } });
  const { unmount } = render(<FirstSteps />);
  expect(await screen.findByRole('link', { name: 'Compartir' })).toBeInTheDocument();
  expect(screen.getAllByRole('link')).toHaveLength(1);
  unmount();
  answers['GET /teacher/start'] = () =>
    json({
      data: { ...start, shared: true, enough: true, answers: 12, least: 10, presented: true },
    });
  const { container } = render(<FirstSteps />);
  await vi.waitFor(() => expect(fetching).toHaveBeenCalledTimes(2));
  expect(container).toBeEmptyDOMElement();
});

it('mira la presentación antes de crear su enlace, sin cifras de pocos', async () => {
  answers['GET /presentations'] = () =>
    json({
      data: {
        courses: [{ id: 'c1', title: 'Seguridad', answers: 12 }],
        least: 10,
        days: 60,
        sent: [],
      },
    });
  answers['GET /presentations/preview/c1'] = () =>
    json({
      data: {
        teacher: 'Rosa Quispe',
        course: 'Seguridad',
        activities: 1,
        figures: { people: 4, answers: 12, percent: null, hardest: null },
        samples: [],
      },
    });
  render(<Present />);
  await userEvent.type(await screen.findByLabelText('Nombre de tu institución'), 'Instituto Sur');
  await userEvent.click(screen.getByRole('button', { name: 'Ver cómo queda' }));
  expect(await screen.findByText('Lo que hizo Rosa Quispe con sus alumnos')).toBeInTheDocument();
  expect(screen.getByText(/Con menos de cinco participantes/)).toBeInTheDocument();
  expect(fetching.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
});

it('la administración acepta un traslado y ve qué quedó por completar', async () => {
  const asked = {
    id: 't1',
    from: 'Aula de Rosa',
    to: 'Instituto Sur',
    teacher: 'Rosa Quispe',
    status: 'ASKED',
    items: [{ type: 'COURSE', id: 'c1', title: 'Seguridad' }],
    report: null,
    created_at: '2026-12-26T10:00:00+00:00',
  };
  answers['GET /transfers/received'] = () => json({ data: [asked] });
  answers['POST /transfers/t1/decision'] = () =>
    json({
      data: [
        {
          ...asked,
          status: 'DONE',
          report: [{ title: 'Seguridad', done: true, note: null, left: ['La clave de «Examen».'] }],
        },
      ],
    });
  render(<Received />);
  await userEvent.click(await screen.findByRole('button', { name: /^Aceptar/ }));
  expect(await screen.findByText('La clave de «Examen».')).toBeInTheDocument();
  expect(bodyOf('/decision')).toEqual({ accept: true });
});

it('el registro se ofrece solo con términos y privacidad, y la dirección sigue al nombre', async () => {
  const site = { ready: ['trial'], terms: 'Uno', privacy: null } as unknown as Landing;
  expect(signsUp(site, 'TRIAL')).toBe(false);
  expect(signsUp({ ...site, privacy: 'Dos' }, 'TRIAL')).toBe(true);
  expect(signsUp({ ...site, privacy: 'Dos' }, 'TEACHER')).toBe(false);
  answers['POST /landing/signup'] = () => Promise.resolve(new Response(null, { status: 202 }));
  render(<SignUpForm kind="TRIAL" />);
  await userEvent.type(screen.getByLabelText('Nombre de tu institución'), 'Colegio Ñandú');
  expect(screen.getByLabelText('Dirección de tu aula')).toHaveValue('colegio-nandu');
  await userEvent.type(screen.getByLabelText('Correo'), 'luis@ejemplo.test');
  await userEvent.click(screen.getByRole('button', { name: 'Empezar mi prueba' }));
  expect(await screen.findByText('Revisa tu correo')).toBeInTheDocument();
  expect(bodyOf('/landing/signup')).toMatchObject({ kind: 'INSTITUTION', slug: 'colegio-nandu' });
});

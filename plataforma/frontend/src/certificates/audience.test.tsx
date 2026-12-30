import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PLAIN, TemplateContext } from '../template';
import { Admin } from './Admin';
import { CertificatePage } from './CertificatePage';
import { CourseCertificate } from './CourseCertificate';
import { GiveByHand } from './GiveByHand';
import { paperTemplates } from './layout';
import { MyCertificates } from './MyCertificates';
import { toScene } from '../questions/board/lookOnly';

let routes: Record<string, (body: never) => unknown>;
let sent: { key: string; body: unknown }[];
const body = (key: string) => sent.filter((s) => s.key === key).at(-1)?.body;
const show = (page: React.ReactNode) =>
  render(
    <TemplateContext value={{ ...PLAIN, place: { name: 'Colegio Uno', logo: null } }}>
      {page}
    </TemplateContext>,
  );

beforeEach(() => {
  sent = [];
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    const data = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ key, body: data });
    const route = routes[key];
    return route
      ? Promise.resolve(Response.json(route(data as never)))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const design = {
  id: 't1',
  name: 'Diploma',
  title: 'Diploma',
  body: 'por completar',
  color: '#0b6f5a',
  hours: null,
  signer_name: null,
  signer_role: null,
  courses: [],
};
const setting = {
  id: 'g1',
  name: 'General',
  given: 0,
  is_enabled: true,
  needs_pass: false,
  pass_grade: null,
  hours: null,
  valid_months: null,
  signer_name: null,
  signer_role: null,
  template_id: 't1',
  audience: 'ALL',
  group_id: null,
  delivery: 'FINISH',
  give_on: null,
  problem: null,
};
const course = (gives: object[], more: object = {}) => ({
  data: {
    title: 'Seguridad',
    templates: [design],
    gives,
    pass: null,
    scale: { type: 'NUMERIC', min: 0, max: 20, passing: 11, letters: [] },
    groups: [{ id: 's1', name: 'Sede Lima' }],
    issued: [],
    waiting: [],
    ...more,
  },
});
const row = (id: string, name: string, given: string, missing: object[] = []) => ({
  setting: given,
  student_id: id,
  name,
  missing,
  revoked: false,
});

it('con uno solo para todos, para quién y cuándo quedan plegados; al elegir docentes ya no es al terminar', async () => {
  routes = {
    'GET /courses/c1/certificates': () => course([setting]),
    'PUT /courses/c1/certificates/g1': () => course([setting]),
  };
  const { container } = show(<CourseCertificate courseId="c1" />);
  await screen.findByLabelText('Se entrega al terminar');
  expect(container.querySelector('details')).not.toHaveAttribute('open');
  await userEvent.click(screen.getByText('Más opciones'));

  const who = screen.getByLabelText('Para quién es');
  await userEvent.selectOptions(who, 'Sede Lima');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body('PUT /courses/c1/certificates/g1')).toMatchObject({
      audience: 'GROUP',
      group_id: 's1',
      delivery: 'FINISH',
    }),
  );

  await userEvent.selectOptions(screen.getByLabelText('Para quién es'), 'STAFF');
  const when = screen.getByLabelText('Cuándo se entrega');
  expect(when).toHaveValue('HAND');
  expect(within(when).queryByText('Al terminar el curso')).toBeNull();
  await userEvent.selectOptions(when, 'DATE');
  await userEvent.type(screen.getByLabelText('Fecha de entrega'), '2027-03-01');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body('PUT /courses/c1/certificates/g1')).toMatchObject({
      audience: 'STAFF',
      group_id: '',
      delivery: 'DATE',
      give_on: '2027-03-01',
    }),
  );
});

it('el que se entrega a mano se da a una persona o a todas, y no se mezcla con lo que falta terminar', async () => {
  const hand = { ...setting, id: 'g2', name: 'Ponente', audience: 'STAFF', delivery: 'HAND' };
  let left = [row('p1', 'Rosa Díaz', 'g2'), row('p2', 'Luis Rey', 'g2'), row('p3', 'Eva', 'g2')];
  const page = () =>
    course([setting, hand], {
      waiting: [row('a1', 'Ana', 'g1', [{ kind: 'ITEMS', done: 0, total: 1 }]), ...left],
    });
  routes = {
    'GET /courses/c1/certificates': page,
    'POST /courses/c1/certificates/g2/give': ({ people }: { people: string[] }) => {
      left = left.filter((w) => !people.includes(w.student_id));
      return page();
    },
  };
  show(<CourseCertificate courseId="c1" />);
  expect(await screen.findByText('A 1 alumno le falta')).toBeInTheDocument();
  expect(screen.getByText('Ponente: faltan 3 personas')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Entregar a Rosa Díaz' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Entregar a las 2' }));
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Entregar' }),
  );
  await waitFor(() => expect(screen.queryByText(/^Ponente: falta/)).toBeNull());
  expect(body('POST /courses/c1/certificates/g2/give')).toEqual({ people: ['p2', 'p3'] });
});

it('desde Participantes se entrega a una persona solo lo que le toca', async () => {
  const hand = { ...setting, id: 'g2', name: 'Ponente', delivery: 'HAND' };
  routes = {
    'GET /courses/c1/certificates': () =>
      course([setting, hand], { waiting: [row('p1', 'Rosa', 'g1'), row('p1', 'Rosa', 'g2')] }),
    'POST /courses/c1/certificates/g2/give': () => course([setting, hand]),
  };
  show(<GiveByHand courseId="c1" person={{ id: 'p1', name: 'Rosa' }} onClose={() => undefined} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Entregar: Ponente' }));
  expect(await screen.findByText('Entregado.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Entregar/ })).toBeNull();
});

it('avisa si su sección no está en el curso', async () => {
  const lost = { ...setting, is_enabled: false, audience: 'GROUP', problem: 'GROUP' };
  routes = { 'GET /courses/c1/certificates': () => course([lost]) };
  show(<CourseCertificate courseId="c1" />);
  expect(await screen.findByText(/una sección que no está en este curso/)).toBeInTheDocument();
  expect(screen.getByLabelText('Para quién es')).toHaveDisplayValue('Elige una sección');
});

it('un diseño sin el nombre del curso avisa, y se puede guardar', async () => {
  const [classic] = paperTemplates('#0b6f5a');
  const scene = classic ? toScene(classic.make()) : null;
  const layout = scene && {
    ...scene,
    elements: scene.elements.filter((e) => e.field !== 'course'),
  };
  routes = {
    'GET /certificate-templates': () => ({ data: [{ ...design, layout }] }),
    'GET /issued-certificates': () => ({ data: [], meta: { total: 0, page: 1, pages: 1 } }),
    'PUT /certificate-templates/t1': () => ({ data: [{ ...design, layout }], id: 't1' }),
  };
  show(<Admin />);
  expect(await screen.findByText(/no muestra el nombre del curso/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Guardada.')).toBeInTheDocument();
});

it('la página que comprueba dice quién, qué curso, cuándo y qué institución, con su logo', async () => {
  routes = {
    'GET /certificates/ABCD-EFGH-JKMN': () => ({
      data: {
        code: 'ABCD-EFGH-JKMN',
        heading: 'Diploma',
        body: 'x',
        color: null,
        layout: { background: 'white', image: null, elements: [] },
        institution: 'Colegio Uno',
        student: 'Rosa Díaz',
        title: 'Seguridad',
        grade: null,
        hours: null,
        issued_at: '2026-12-01T15:00:00Z',
        expires_at: null,
        revoked_at: null,
        state: 'VALID',
        signer: null,
        qr: 'data:image/svg+xml;base64,AA==',
      },
    }),
  };
  const { container } = show(<CertificatePage code="ABCD-EFGH-JKMN" logo="/logo.png" signedIn />);
  const said = (name: string) => screen.getByText(name, { selector: 'dt' }).nextElementSibling;
  await screen.findByText('Este certificado es auténtico y está vigente.');
  expect(said('Persona')).toHaveTextContent('Rosa Díaz');
  expect(said('Curso')).toHaveTextContent('Seguridad');
  expect(said('Fecha')).toHaveTextContent('1 de diciembre de 2026');
  expect(said('Institución')).toHaveTextContent('Colegio Uno');
  expect(container.querySelector('img[src="/logo.png"]')).not.toBeNull();
});

it('un docente ve los suyos y el día en que recibirá uno', async () => {
  routes = {
    'GET /learn/certificates': () => ({
      data: {
        issued: [],
        pending: [
          { course_id: 'c1', title: 'Seguridad', missing: [{ kind: 'DATE', on: '2027-03-01' }] },
        ],
      },
    }),
  };
  show(<MyCertificates teaches />);
  expect(await screen.findByText(/te dan uno por tu trabajo/)).toBeInTheDocument();
  expect(screen.getByText('Se entrega el 1 de marzo de 2027.')).toBeInTheDocument();
});

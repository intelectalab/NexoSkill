import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN } from '../template';

let routes: Record<string, unknown>;
let failing: Record<string, unknown>;
let sent: { key: string; body: unknown }[];
const costura = {
  id: 'c1',
  title: 'Costura básica',
  summary: 'Tu primera falda.',
  with_key: false,
  closed: null as string | null,
  full: false,
};

const open = (path: string, role = 'STUDENT', level = 'SCHOOL', off = PLAIN.off) => {
  history.replaceState(null, '', path);
  routes['GET /institution'] = {
    data: {
      name: 'Uno',
      brand_color: '#0b6f5a',
      level,
      logo: null,
      template: { ...PLAIN, off },
    },
  };
  routes['GET /session'] = {
    data: { id: 'yo', first_name: 'Ana', last_name: 'D', email: null, role, permissions: null },
  };
  render(<InstitutionPage />);
};

beforeEach(() => {
  sent = [];
  routes = {};
  failing = {};
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const [path] = url.replace(/^.*\/api\/v1/, '').split('?');
    const key = `${init.method ?? 'GET'} ${path ?? ''}`;
    if (init.method && init.method !== 'GET')
      sent.push({ key, body: init.body ? JSON.parse(init.body as string) : null });
    // El curso en sí ya lo prueban las suyas: aquí basta con llegar
    if (key === 'GET /learn/courses/c1') return new Promise(() => undefined);
    if (failing[key])
      return Promise.resolve(new Response(JSON.stringify(failing[key]), { status: 422 }));
    return Promise.resolve(new Response(JSON.stringify(routes[key] ?? { data: [] })));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('un curso gratuito se toma con un toque', async () => {
  routes['GET /learn/courses'] = { data: [], open: [costura] };
  open('/cursos');
  expect(await screen.findByText('Otros cursos que puedes tomar')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Inscribirme: Costura básica' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c1'));
  expect(sent[0]?.key).toBe('POST /learn/courses/c1/enter');
});

it('si pide clave se escribe, y si está lleno se espera', async () => {
  routes['GET /learn/courses'] = {
    data: [],
    open: [
      { ...costura, with_key: true },
      {
        ...costura,
        id: 'c2',
        title: 'Bordado',
        closed: 'Este curso ya no tiene cupos.',
        full: true,
      },
      { ...costura, id: 'c3', title: 'Tejido', closed: 'Las inscripciones abren el 3 de marzo.' },
    ],
  };
  failing['POST /learn/courses/c1/enter'] = { errors: { key: ['Esa no es la clave.'] } };
  routes['POST /learn/courses/c2/wait'] = {
    data: [{ id: 'c2', title: 'Bordado', place: 2, alone: true }],
  };
  open('/cursos');
  await userEvent.click(await screen.findByRole('button', { name: /^Inscribirme: Costura/ }));
  const dialog = screen.getByRole('dialog', { name: 'Costura básica' });
  await userEvent.type(within(dialog).getByRole('textbox'), 'aguja');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Inscribirme' }));
  expect(await within(dialog).findByText('Esa no es la clave.')).toBeVisible();
  expect(sent[0]?.body).toEqual({ key: 'aguja' });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

  await userEvent.click(screen.getByRole('button', { name: /: Bordado$/ }));
  expect(await screen.findByText('Estás en su lista de espera.')).toBeVisible();
  // Todavía no abre: se dice cuándo, sin un botón que no sirve
  expect(screen.getByText('Las inscripciones abren el 3 de marzo.')).toBeVisible();
  expect(screen.queryByRole('button', { name: /: Tejido$/ })).toBeNull();
});

it('en «Explorar» un curso gratuito dice «Gratis» y no abre una compra', async () => {
  routes['GET /learn/courses'] = { data: [] };
  routes['GET /catalog'] = {
    data: [
      {
        ...costura,
        price: '0.00',
        parts: 1,
        free: 0,
        trial: false,
        enrolled: false,
        order: null,
        cover: null,
        sections: [],
        category: null,
        difficulty: null,
        goals: null,
      },
    ],
    bundles: [],
    plans: [],
    subscription: null,
  };
  open('/catalogo', 'STUDENT', 'CENTER', ['training']);
  expect(await screen.findByText('Gratis')).toBeVisible();
  expect(screen.queryByText(/S\/ 0/)).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /^Inscribirme/ }));
  await waitFor(() => expect(sent[0]?.key).toBe('POST /learn/courses/c1/enter'));
});

it('la familia mira el calendario de su hijo y no cambia nada', async () => {
  routes['GET /family'] = {
    data: { children: [{ id: 's1', first_name: 'Luis', last_name: 'Q' }], waiting: 0 },
  };
  routes['GET /family/s1/calendar'] = {
    data: [
      {
        id: 'DUE:t1',
        kind: 'DUE',
        at: new Date().toISOString(),
        title: 'Traer hilo',
        course: { id: 'c1', title: 'Costura básica' },
        group: 'DUE',
        type: 'TASK',
        minutes: null,
        all_day: false,
        path: null,
        url: null,
        note: null,
        done: false,
        cancelled: false,
        draft: false,
        movable: false,
        tells: false,
        event: null,
      },
    ],
  };
  open('/calendario', 'PARENT');
  expect((await screen.findAllByText(/Traer hilo/)).length).toBeGreaterThan(0);
  expect(screen.getByRole('checkbox', { name: 'Pagos' })).toBeChecked();
  expect(screen.queryByRole('button', { name: 'Conectar calendario' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Crear/ })).toBeNull();
});

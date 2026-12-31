import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { isTab } from '../../courses/tabs';
import type { OfficePopup, Popup } from './api';
import { goesHere, placeOf } from './place';
import { Popups } from './Popups';
import { PopupsPage } from './PopupsPage';
import { isDue, remember, reopen } from './seen';

const popup = (more: Partial<Popup> = {}): Popup => ({
  id: 'a',
  title: 'Ciclo de verano',
  kind: 'IMAGE_TEXT',
  body: 'Empieza en **enero**.',
  image: null,
  image_alt: null,
  image_to: null,
  video: null,
  goes_to: null,
  goes_text: null,
  new_tab: false,
  position: 'BOTTOM_RIGHT',
  size: 'MEDIUM',
  style: 'LIGHT',
  backdrop: false,
  queue: 'TOGETHER',
  trigger: 'LOAD',
  trigger_at: 0,
  frequency: 'ALWAYS',
  every_days: null,
  until: null,
  pages: [],
  course_id: null,
  ...more,
});
const HOME = { page: 'HOME', course: null } as const;

let calls: [string, unknown][] = [];
let answer: unknown;
const serve = (data: Popup[], most = 3) => {
  answer = { data, most };
};
beforeEach(() => {
  calls = [];
  reopen();
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '';
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    calls.push([
      `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`,
      typeof init.body === 'string' ? JSON.parse(init.body) : null,
    ]);
    return Promise.resolve(new Response(JSON.stringify(answer)));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const names = () => screen.queryAllByRole('dialog').map((d) => d.getAttribute('aria-label'));
const closeIt = (title: string) =>
  userEvent.click(screen.getByRole('button', { name: `Cerrar el aviso: ${title}` }));

it('sin fondo oscuro deja seguir usando la página, y se cierra con su botón o con Escape', async () => {
  serve([
    popup({ kind: 'IMAGE', image: 'f1', image_alt: 'La matrícula abre el lunes' }),
    popup({ id: 'b', title: 'Otro', position: 'TOP_LEFT' }),
  ]);
  render(
    <>
      <button>Seguir</button>
      <Popups place={HOME} viewer="STUDENT" />
    </>,
  );
  const first = await screen.findByRole('dialog', { name: 'Ciclo de verano' });
  expect(within(first).getByRole('img', { name: 'La matrícula abre el lunes' })).toHaveAttribute(
    'src',
    '/api/v1/text-files/f1',
  );
  expect(document.querySelector('dialog')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Seguir' }));
  expect(names()).toHaveLength(2);
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(names()).toEqual(['Ciclo de verano']));
  await closeIt('Ciclo de verano');
  expect(names()).toEqual([]);
});

it('con fondo oscuro es una ventana que encierra el foco', async () => {
  serve([popup({ backdrop: true, position: 'CENTER' })]);
  render(<Popups place={HOME} viewer="STUDENT" />);
  const window = await screen.findByRole('dialog', { name: 'Ciclo de verano' });
  expect(window.tagName).toBe('DIALOG');
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  fireEvent(window, new Event('cancel', { cancelable: true }));
  await waitFor(() => expect(names()).toEqual([]));
});

it('en el mismo sitio, el que espera su turno sale al cerrar el primero', async () => {
  serve([popup(), popup({ id: 'b', title: 'Segundo', queue: 'AFTER' })]);
  render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(names()).toEqual(['Ciclo de verano']));
  await closeIt('Ciclo de verano');
  await waitFor(() => expect(names()).toEqual(['Segundo']));
});

it('con el tope en 3, el cuarto no sale; y con 0 no hay tope', async () => {
  const four = ['a', 'b', 'c', 'd'].map((id) => popup({ id, title: id }));
  serve(four);
  render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(names()).toEqual(['a', 'b', 'c']));
  cleanup();
  serve(four, 0);
  render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(names()).toHaveLength(4));
});

it('al bajar 50 % sale, y antes no', async () => {
  serve([popup({ trigger: 'SCROLL', trigger_at: 50 })]);
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(2000);
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(1000);
  render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(calls).toHaveLength(1));
  const down = (to: number) => {
    vi.stubGlobal('scrollY', to);
    fireEvent.scroll(window);
  };
  await act(() => new Promise((done) => setTimeout(done, 50)));
  down(490);
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(names()).toEqual([]);
  down(500);
  await waitFor(() => expect(names()).toEqual(['Ciclo de verano']));
  vi.restoreAllMocks();
});

it('al querer salir por arriba sale', async () => {
  serve([popup({ trigger: 'LEAVE' })]);
  render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(calls).toHaveLength(1));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(names()).toEqual([]);
  fireEvent.mouseOut(document.body, { clientY: -1, relatedTarget: null });
  await waitFor(() => expect(names()).toEqual(['Ciclo de verano']));
});

it('lo ya visto lo recuerda el navegador, según su frecuencia', () => {
  const now = Date.parse('2027-01-10T12:00:00Z');
  const day = 86_400_000;
  const weekly = popup({ frequency: 'DAYS', every_days: 7 });
  expect(isDue(weekly, now)).toBe(true);
  remember(weekly, now);
  expect(isDue(weekly, now + 6 * day)).toBe(false);
  expect(isDue(weekly, now + 7 * day)).toBe(true);
  const once = popup({ id: 'b', frequency: 'ONCE' });
  remember(once, now);
  expect(isDue(once, now + 900 * day)).toBe(false);
  const visit = popup({ id: 'c', frequency: 'SESSION' });
  remember(visit, now);
  expect(isDue(visit, now)).toBe(false);
  sessionStorage.clear();
  expect(isDue(visit, now)).toBe(true);
  remember(popup({ id: 'd' }), now);
  expect(isDue(popup({ id: 'd' }), now)).toBe(true);
});

it('recién mostrado, al recargar no vuelve a salir', async () => {
  serve([popup({ frequency: 'DAYS', every_days: 7 })]);
  const { unmount } = render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(names()).toHaveLength(1));
  unmount();
  reopen();
  render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(calls).toHaveLength(2));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(names()).toEqual([]);
});

it('en un examen no sale ninguno, y el abierto se quita', async () => {
  serve([popup()]);
  const { rerender } = render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(names()).toHaveLength(1));
  rerender(<Popups place={null} viewer="STUDENT" />);
  expect(names()).toEqual([]);
  cleanup();
  calls = [];
  render(<Popups place={null} viewer="STUDENT" />);
  await act(() => new Promise((done) => setTimeout(done, 30)));
  // Ni siquiera se piden
  expect(calls).toEqual([]);
});

it('espera a que se cierre otra ventana', async () => {
  const other = document.createElement('dialog');
  other.open = true;
  document.body.append(other);
  serve([popup()]);
  render(<Popups place={HOME} viewer="STUDENT" />);
  await waitFor(() => expect(calls).toHaveLength(1));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(screen.queryByText('Ciclo de verano')).toBeNull();
  other.remove();
  expect(await screen.findByText('Ciclo de verano')).toBeVisible();
});

it('sin haber ingresado pide solo los de visitantes, y no abre enlaces raros', async () => {
  serve([
    popup({ image: 'f1', image_alt: 'Afiche', goes_to: 'javascript:alert(1)', goes_text: 'Ver' }),
  ]);
  render(<Popups place={{ page: 'LOGIN', course: null }} viewer={null} />);
  const shown = await screen.findByRole('dialog', { name: 'Ciclo de verano' });
  expect(calls.map(([key]) => key)).toEqual(['GET /web/popups']);
  expect(within(shown).getByRole('img')).toHaveAttribute('src', '/api/v1/web/popups/files/f1');
  expect(within(shown).queryByRole('link')).toBeNull();
});

it('una barra corre la página lo que mide, y al cerrarla la devuelve', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80);
  serve([popup({ position: 'BAR_BOTTOM' })]);
  render(
    <>
      <header className="bar" />
      <main id="contenido" />
      <Popups place={HOME} viewer="STUDENT" />
    </>,
  );
  await waitFor(() => expect(names()).toHaveLength(1));
  const main = document.getElementById('contenido');
  expect(main?.style.paddingBottom).toBe('80px');
  await closeIt('Ciclo de verano');
  expect(main?.style.paddingBottom).toBe('');
  vi.restoreAllMocks();
});

it('sale donde se pidió, y nunca donde se está haciendo algo', () => {
  const course = '0f0e0d0c-0b0a-4908-8706-050403020100';
  const at = (path: string, kinder = false) => placeOf(path, { kinder, isTab });
  for (const path of [
    `/cursos/${course}/1f0e0d0c-0b0a-4908-8706-050403020100`,
    `/cursos/${course}/simulacros/1`,
    `/cursos/${course}/practicar/sesion/1`,
    `/cursos/${course}/en-vivo/1`,
    `/cursos/${course}/en-vivo/1/pantalla`,
    '/cursos/nuevo',
    '/mi-ruta/sesion/1',
    '/catalogo/nivel/Ciencias',
    '/catalogo/pagar/1',
    '/aulas',
    '/avisos-emergentes',
  ])
    expect(at(path), path).toBeNull();
  // Ahí juega el niño, con la cuenta de su familia
  expect(at('/tareas', true)).toBeNull();
  expect(at('/tareas')?.page).toBe('OTHER');
  expect(at('/')).toEqual(HOME);
  expect(at(`/cursos/${course}/calificaciones`)).toEqual({ page: 'COURSE', course });
  expect(at('/catalogo/area/Ciencias')?.page).toBe('CATALOG');

  const inside = popup({ course_id: course });
  expect(goesHere(inside, { page: 'COURSE', course })).toBe(true);
  expect(goesHere(inside, { page: 'COURSE', course: 'otro' })).toBe(false);
  expect(goesHere(inside, HOME)).toBe(false);
  expect(goesHere(popup({ pages: ['CATALOG'] }), HOME)).toBe(false);
  expect(goesHere(popup({ pages: ['HOME'] }), HOME)).toBe(true);
  expect(goesHere(popup({ until: '2026-01-01 05:00:00+00' }), HOME)).toBe(false);
});

const options = {
  courses: [{ id: 'c1', title: 'Biología' }],
  categories: [{ id: 'k1', name: 'Naturales' }],
  interest: { name: '¿Qué te interesa?', choices: ['Ciencias', 'Letras'] },
};

it('se crea con lo básico a la vista y se ve cómo queda en computadora y en teléfono', async () => {
  answer = { data: [], most: 3, options };
  render(<PopupsPage />);
  await screen.findByText(/Todavía no hay avisos/);
  await userEvent.click(screen.getAllByRole('button', { name: 'Crear aviso' })[0] as HTMLElement);
  await userEvent.type(screen.getByLabelText('Título'), 'Ciclo de ciencias');
  await userEvent.type(screen.getByLabelText('Qué dice'), 'Empieza en marzo');
  const preview = screen.getByRole('img', { name: 'Vista previa en Computadora' });
  expect(preview).toHaveTextContent('Ciclo de ciencias');
  expect(preview).toHaveTextContent('Empieza en marzo');
  await userEvent.click(screen.getByRole('button', { name: 'Teléfono' }));
  expect(screen.getByRole('img', { name: 'Vista previa en Teléfono' })).toHaveTextContent(
    'Ciclo de ciencias',
  );
  await userEvent.selectOptions(screen.getByLabelText('Para quién'), 'SOME');
  await userEvent.selectOptions(
    screen.getByLabelText('En «¿Qué te interesa?» eligieron'),
    'Ciencias',
  );
  await userEvent.selectOptions(screen.getByLabelText('Según un curso'), 'OUT');
  expect(screen.getByRole('button', { name: 'Publicar' })).toBeDisabled();
  await userEvent.selectOptions(screen.getByLabelText('Curso'), 'c1');
  await userEvent.click(screen.getByRole('button', { name: 'Publicar' }));
  await waitFor(() => expect(screen.queryByLabelText('Título')).toBeNull());
  const [key, body] = calls[1] ?? [];
  expect(key).toBe('POST /popups');
  expect(body).toMatchObject({
    title: 'Ciclo de ciencias',
    body: 'Empieza en marzo',
    audience: 'SIGNED',
    interest: 'Ciencias',
    target_course_id: 'c1',
    target_in: false,
    category_id: null,
    pages: [],
  });
});

it('la lista dice cómo está cada uno, y se apaga o se elimina', async () => {
  const one: OfficePopup = {
    ...popup(),
    state: 'ON',
    from: null,
    priority: 0,
    audience: 'VISITORS',
    category_id: null,
    interest: null,
    target_course_id: null,
    target_in: null,
  };
  answer = { data: [one], most: 3, options };
  render(<PopupsPage />);
  expect(await screen.findByText('Sale ahora')).toBeVisible();
  expect(screen.getByText('Solo quien no ingresó · Abajo a la derecha')).toBeVisible();
  answer = { data: [{ ...one, state: 'OFF' }], most: 3, options };
  await userEvent.click(screen.getByRole('switch', { name: 'Mostrar «Ciclo de verano»' }));
  expect(await screen.findAllByText('Apagado')).toHaveLength(2);
  expect(calls[1]).toEqual(['PUT /popups/a/on', { on: false }]);
  await userEvent.click(screen.getByRole('button', { name: 'Más acciones: Ciclo de verano' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Eliminar' }));
  answer = { data: [], most: 3, options };
  await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
  expect(await screen.findByText(/Todavía no hay avisos/)).toBeVisible();
});

import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { leaving, navigate, usePath } from '../router';
import { PLAIN, TemplateContext } from '../template';
import type { Draft } from './api';
import { SavePage } from '../ui/saving';
import { Setup } from './setup/Setup';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);
let routes: Record<string, (body: unknown) => Response>;
let saved: Record<string, unknown>;

const me = { id: 'yo', email: 'rosa@ejemplo.test', role: 'COORDINATOR' as const };
const offer = {
  ...{ id: 'c1', title: 'Costura', price: null, parts: 1, listed: false, free: 0, sections: 0 },
  ...{ trying: 0, mode: 'WHOLE', sells_to: 'ALL', may_modules: false, modules: null, suggested: 1 },
};

function Settings() {
  const [course, setCourse] = useState(() => saved as unknown as Draft);
  return (
    <TemplateContext value={{ ...PLAIN, off: [], me }}>
      <Setup course={course} onSaved={(next) => setCourse((now) => ({ ...now, ...next }))} />
    </TemplateContext>
  );
}
function App() {
  return usePath() === '/cursos/c1/ajustes' ? (
    <main>
      <Settings />
    </main>
  ) : (
    <h1>Otra pantalla</h1>
  );
}

const button = () => screen.getByRole('button', { name: 'Guardar cambios' });
const save = () => userEvent.click(button());
const title = () => screen.getByLabelText('Nombre del curso');
const asked = () => screen.findByRole('dialog', { name: 'Tienes cambios sin guardar.' });
const press = (name: string) =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
const copies = () => Object.keys(localStorage).filter((key) => key.includes('sin-guardar'));

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal('scrollTo', () => undefined);
  localStorage.clear();
  calls.length = 0;
  saved = {
    ...{ id: 'c1', title: 'Costura', short_name: 'COS', summary: null, sequential: false },
    ...{ level: null, version: null, published_at: null, has_changes: true, mode: 'GUIDED' },
    ...{ after_end: 'DAYS', after_days: 90, teachers: [], can_choose_teachers: false },
    sections: [{ id: 's1', title: 'Módulo 1', items: [] }],
  };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  routes = {
    'GET /session': () => json({ data: me }),
    'GET /courses': () => json({ data: [], categories: [] }),
    'GET /course-categories': () => json({ data: [] }),
    'GET /course-code': () => json({ data: { taken: false, free: null } }),
    'GET /courses/c1': () => json({ data: saved }),
    'GET /sales/offers/c1': () => json({ data: offer }),
    'PUT /sales/offers/c1': () => json({}),
    'PUT /courses/c1': (body) => {
      saved = { ...saved, ...(body as object) };
      return json({ data: saved });
    },
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ key, body });
    const route = routes[key];
    return route
      ? Promise.resolve(route(body))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
  history.replaceState(null, '', '/cursos');
  history.pushState(null, '', '/cursos/c1/ajustes');
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('apagado sin cambios, encendido con una letra; al guardar dice «Guardado» y se desvanece', async () => {
  render(<App />);
  expect(button()).toBeDisabled();
  expect(screen.queryByText(/guardado/i)).toBeNull();
  await userEvent.type(title(), 's');
  expect(button()).toBeEnabled();
  // Se ve al lado mientras se escribe, y no se guardó nada
  expect(screen.getByRole('complementary', { name: 'Así se verá' })).toHaveTextContent('Costuras');
  await new Promise((done) => setTimeout(done, 1000));
  expect(sent('PUT /courses/c1')).toEqual([]);

  await save();
  expect(await screen.findByText('Guardado')).toBeVisible();
  expect(sent('PUT /courses/c1')).toEqual([{ title: 'Costuras' }]);
  expect(button()).toBeDisabled();
  await waitFor(() => expect(screen.queryByText('Guardado')).toBeNull(), { timeout: 5000 });
}, 15_000);

it('un solo botón guarda los datos del curso y su precio', async () => {
  render(<App />);
  await userEvent.type(title(), 's');
  await userEvent.click(await screen.findByRole('button', { name: 'Venta y pagos' }));
  await userEvent.click(await screen.findByRole('button', { name: /Un solo pago/ }));
  await save();
  // Le falta el precio: lo demás se guarda y el foco va a lo que falta
  expect(await screen.findByText('Escribe el precio. Por ejemplo: 120.50.')).toBeVisible();
  expect(sent('PUT /courses/c1')).toEqual([{ title: 'Costuras' }]);
  await waitFor(() => expect(screen.getByLabelText('Precio total, en soles')).toHaveFocus());
  expect(button()).toBeEnabled();
  await userEvent.type(screen.getByLabelText('Precio total, en soles'), '80');
  await userEvent.type(title(), '!');
  await save();
  await waitFor(() => expect(button()).toBeDisabled());
  expect(sent('PUT /courses/c1')).toHaveLength(2);
  expect(sent('PUT /sales/offers/c1')).toEqual([{ price: '80', parts: 1, listed: true, free: 0 }]);
}, 15_000);

it('si falla, dice por qué y el botón sigue encendido para reintentar', async () => {
  const works = routes['PUT /courses/c1'];
  routes['PUT /courses/c1'] = () => json({ code: 'BUSY', message: 'Sin conexión por ahora.' }, 503);
  render(<App />);
  await userEvent.type(title(), 's');
  await save();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No se guardó: Sin conexión por ahora.',
  );
  expect(button()).toBeEnabled();
  if (works) routes['PUT /courses/c1'] = works;
  await save();
  expect(await screen.findByText('Guardado')).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(saved.title).toBe('Costuras');
});

it('lo mal escrito en una parte cerrada la abre y lleva hasta ahí', async () => {
  const why = 'De 1 a 100 000 cupos.';
  routes['PUT /courses/c1'] = () => json({ message: why, errors: { seats: [why] } }, 422);
  render(<App />);
  const entry = screen.getByRole('button', { name: 'Quién entra' });
  await userEvent.click(entry);
  await userEvent.type(screen.getByLabelText('Cupos (opcional)'), '0');
  await userEvent.click(entry);
  await save();
  await waitFor(() => expect(screen.getByLabelText('Cupos (opcional)')).toHaveFocus());
  expect(entry).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Corrige lo marcado en rojo y vuelve a guardar.')).toBeVisible();
});

it('al ir a otra pantalla avisa: cancelar se queda, salir sin guardar no deja nada', async () => {
  render(<App />);
  act(() => navigate('/cursos'));
  expect(await screen.findByText('Otra pantalla')).toBeVisible();
  act(() => navigate('/cursos/c1/ajustes'));

  await userEvent.type(title(), 's');
  act(() => navigate('/cursos'));
  await asked();
  await press('Cancelar');
  expect(location.pathname).toBe('/cursos/c1/ajustes');
  expect(title()).toHaveValue('Costuras');

  act(() => navigate('/cursos'));
  await asked();
  await press('Salir sin guardar');
  expect(await screen.findByText('Otra pantalla')).toBeVisible();
  expect(sent('PUT /courses/c1')).toEqual([]);
  expect(copies()).toEqual([]);
  // Al volver está como antes, sin preguntar nada
  act(() => navigate('/cursos/c1/ajustes'));
  expect(title()).toHaveValue('Costura');
  expect(screen.queryByText('Quedaron cambios sin guardar.')).toBeNull();
});

it('«Atrás» también avisa, y «Guardar y salir» guarda y sale; si no se pudo, se queda', async () => {
  const works = routes['PUT /courses/c1'];
  render(<App />);
  await userEvent.type(title(), 's');
  act(() => history.back());
  await asked();
  expect(location.pathname).toBe('/cursos/c1/ajustes');
  expect(title()).toHaveValue('Costuras');
  routes['PUT /courses/c1'] = () => json({ message: 'x' }, 503);
  await press('Guardar y salir');
  expect(await screen.findByRole('alert')).toHaveTextContent('No se guardó');
  expect(location.pathname).toBe('/cursos/c1/ajustes');

  if (works) routes['PUT /courses/c1'] = works;
  act(() => history.back());
  await asked();
  await press('Guardar y salir');
  expect(await screen.findByText('Otra pantalla')).toBeVisible();
  expect(location.pathname).toBe('/cursos');
  expect(saved.title).toBe('Costuras');
});

it('cerrar la sesión pregunta igual, y al cerrar la pestaña pregunta el navegador', async () => {
  render(<App />);
  const close = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const out = vi.fn();
  expect(close()).toBe(false);
  await userEvent.type(title(), 's');
  expect(close()).toBe(true);
  act(() => leaving(out));
  await asked();
  expect(out).not.toHaveBeenCalled();
  await press('Salir sin guardar');
  expect(out).toHaveBeenCalledTimes(1);
  expect(close()).toBe(false);
});

it('con la sesión vencida pide la clave encima, con el código de quien administra, y guarda lo escrito', async () => {
  const works = routes['PUT /courses/c1'];
  const expired = () => json({ code: 'UNAUTHENTICATED', message: 'Ingresa de nuevo.' }, 401);
  routes['PUT /courses/c1'] = expired;
  render(<App />);
  await userEvent.type(title(), 's');
  await save();
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Ingresa de nuevo para guardar' }),
  );
  expect(dialog.getByText('rosa@ejemplo.test')).toBeVisible();
  // «Ahora no»: nada se pierde
  await userEvent.click(dialog.getByRole('button', { name: 'Ahora no' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Lo que escribiste sigue aquí.');
  expect(title()).toHaveValue('Costuras');

  await save();
  await screen.findByRole('dialog');
  // Otra persona ingresó: no se guarda a su nombre
  routes['POST /session'] = () => json({ data: { ...me, id: 'otra' } });
  routes['DELETE /session'] = () => new Response(null, { status: 204 });
  await userEvent.type(screen.getByLabelText('Contraseña'), 'clave de prueba');
  await press('Ingresar y guardar');
  expect(await screen.findByText(/^Esa es otra cuenta/)).toBeVisible();
  expect(saved.title).toBe('Costura');

  routes['POST /session'] = () => json({ data: { second_step: true, setup: null } });
  routes['POST /session/code'] = () => {
    if (works) routes['PUT /courses/c1'] = works;
    return json({ data: me });
  };
  await userEvent.type(screen.getByLabelText('Contraseña'), 'clave de prueba');
  await press('Ingresar y guardar');
  await userEvent.type(await screen.findByLabelText('Código'), '123456');
  await press('Ingresar y guardar');
  expect(await screen.findByText('Guardado')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(saved.title).toBe('Costuras');
}, 15_000);

it('si se cortó la luz, al volver ofrece lo que quedó, sin la clave de matrícula', async () => {
  const { unmount } = render(<App />);
  await userEvent.type(title(), 's');
  await userEvent.click(await screen.findByRole('button', { name: 'Venta y pagos' }));
  await userEvent.click(await screen.findByRole('button', { name: /En cuotas/ }));
  await userEvent.type(screen.getByLabelText('Precio total, en soles'), '90');
  await userEvent.click(screen.getByRole('button', { name: 'Quién entra' }));
  await userEvent.click(screen.getByLabelText('Con una clave de matrícula'));
  await userEvent.type(screen.getByLabelText('Clave'), 'hilo');
  await waitFor(() => expect(copies()).toHaveLength(1));
  expect(localStorage.getItem(copies()[0] ?? '')).not.toContain('hilo');
  // De golpe: nada avisa ni guarda
  unmount();

  const second = render(<App />);
  expect(await screen.findByText('Quedaron cambios sin guardar.')).toBeVisible();
  expect(title()).toHaveValue('Costura');
  expect(button()).toBeDisabled();
  await screen.findByRole('button', { name: 'Venta y pagos' });
  await userEvent.click(screen.getByRole('button', { name: 'Recuperar' }));
  expect(title()).toHaveValue('Costuras');
  expect(await screen.findByLabelText('Precio total, en soles')).toHaveValue('90');
  await save();
  await waitFor(() => expect(button()).toBeDisabled());
  expect(sent('PUT /courses/c1')).toEqual([{ title: 'Costuras' }]);
  expect(sent('PUT /sales/offers/c1')).toEqual([{ price: '90', parts: 2, listed: true, free: 0 }]);
  expect(copies()).toEqual([]);

  await userEvent.type(title(), '!');
  await waitFor(() => expect(copies()).toHaveLength(1));
  second.unmount();
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Descartar' }));
  expect(screen.queryByText('Quedaron cambios sin guardar.')).toBeNull();
  expect(copies()).toEqual([]);
}, 20_000);

it('pesos, certificado, recordatorios y docentes esperan al mismo botón', async () => {
  const weights = {
    ...{ mode: 'SINGLE', pending: 'EXCLUDE', round: false, scale_id: null, groups: [] },
    ...{ substitute_rule: 'LOWEST', can_set_substitute: false },
    items: [{ id: 'i1', title: 'Tarea', type: 'TASK', weight: 10, group: null, substitute: false }],
  };
  const certificates = {
    ...{ title: 'Costura', templates: [], gives: [], pass: null, scale: null, issued: [] },
    waiting: [],
  };
  routes = {
    ...routes,
    'GET /courses/c1/weights': () => json({ data: weights }),
    'PUT /courses/c1/weights': (body) => json({ data: body }),
    'GET /grade-scales': () => json({ data: { scales: [] } }),
    'GET /courses/c1/certificates': () => json({ data: certificates }),
    'POST /courses/c1/certificates': () => json({ data: certificates }),
    'GET /courses/c1/reminders': () => json({ data: { institution: true, on: true } }),
    'PUT /courses/c1/reminders': (body) =>
      json({ data: { institution: true, ...(body as object) } }),
    'PUT /courses/c1/teachers': () => new Response(null, { status: 204 }),
  };
  saved = {
    ...saved,
    can_choose_teachers: true,
    teachers: [{ id: 't1', first_name: 'Rosa', last_name: 'Quiroz' }],
  };
  render(<App />);
  await userEvent.click(screen.getByRole('button', { name: 'Abrir todo' }));
  await userEvent.type(await screen.findByLabelText('Peso'), '5');
  // Un solo botón de guardar en toda la pantalla
  expect(screen.getAllByRole('button', { name: /^Guardar/ })).toHaveLength(1);
  const [reminds] = await screen.findAllByRole('checkbox', { name: /cerrar|vence/i });
  await userEvent.click(reminds as HTMLElement);
  await userEvent.click(screen.getByRole('button', { name: 'Quitar: Rosa Quiroz' }));
  expect(calls.filter((c) => c.key.startsWith('PUT'))).toEqual([]);
  await save();
  await waitFor(() => expect(button()).toBeDisabled());
  expect(sent('PUT /courses/c1/weights')).toMatchObject([{ items: [{ weight: 105 }] }]);
  expect(sent('PUT /courses/c1/reminders')).toEqual([{ on: false }]);
  expect(sent('PUT /courses/c1/teachers')).toEqual([{ teacher_ids: [] }]);
}, 20_000);

it('si en otra pestaña ingresó otra persona, no guarda a su nombre y nada se pierde', async () => {
  routes['GET /session'] = () => json({ data: { ...me, id: 'otra' } });
  render(<App />);
  await userEvent.type(title(), 's');
  await save();
  expect(await screen.findByRole('alert')).toHaveTextContent('Esa es otra cuenta.');
  expect(calls.filter((c) => c.key.startsWith('PUT'))).toEqual([]);
  expect(button()).toBeEnabled();
  expect(title()).toHaveValue('Costuras');
  // Volvió a ingresar quien escribió
  routes['GET /session'] = () => json({ data: me });
  await save();
  await waitFor(() => expect(sent('PUT /courses/c1')).toEqual([{ title: 'Costuras' }]));
});

it('una pestaña no borra ni pisa la copia de otra con el mismo curso', async () => {
  const first = new SavePage('nexo.sin-guardar:x');
  const idle = new SavePage('nexo.sin-guardar:x');
  first.change('course', { title: 'De la primera' });
  first.keep();
  // Sin cambios: se oculta, se descarta o se cierra
  idle.keep();
  idle.discard();
  expect(copies()).toHaveLength(1);
  // Con cambios propios: cada una guarda la suya y solo borra la suya
  idle.change('course', { title: 'De la segunda' });
  idle.keep();
  expect(copies()).toHaveLength(2);
  idle.discard();
  const back = new SavePage('nexo.sin-guardar:x');
  expect(back.found?.parts.course).toEqual({ title: 'De la primera' });
  // La recuperada pasa a ser de quien la recuperó
  back.recover();
  expect(copies()).toHaveLength(1);
  back.discard();
  expect(copies()).toEqual([]);
});

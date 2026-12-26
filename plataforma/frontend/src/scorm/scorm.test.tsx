import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { emptyScorm, type Launch, type Package, type ScormSettings } from './api';
import { PackageFields } from './PackageFields';
import { PackageItem } from './PackageItem';
import { PackageResults } from './PackageResults';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body: unknown) => Response | Promise<Response>>;
const calls: { key: string; body: unknown }[] = [];
const bodies = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);
const at = '/api/v1/learn/courses/c1/items/i1/scorm';

const launch: Launch = {
  attempt: 'a1',
  src: 'https://contenido.test/contenido/permiso/',
  entry: 'index.html',
  data: { 'cmi.core.lesson_location': '3' },
};
const cover = (over: object = {}) => ({
  data: {
    text: 'Ponte audífonos',
    attempts_max: 2,
    attempts_left: 2,
    policy: 'BEST',
    closed: false,
    state: 'NEW',
    attempts: [],
    percent: null,
    ...over,
  },
});

beforeEach(() => {
  calls.length = 0;
  routes = {
    [`GET ${at}`]: () => json(cover()),
    [`POST ${at}/open`]: () => json({ data: launch }),
    [`PUT ${at}/a1`]: () => json({ data: { status: 'INCOMPLETE', done: false } }),
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ key, body });
    const route = routes[key];
    return route ? Promise.resolve(route(body)) : Promise.reject(new TypeError(`Sin ruta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const frame = () => screen.getByTitle<HTMLIFrameElement>('Altura');
/** Lo que manda el puente; o quien quiera hacerse pasar por él. */
const say = (data: object, over: Partial<MessageEventInit> = {}) =>
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { scorm: 1, ...data },
        origin: 'https://contenido.test',
        source: frame().contentWindow,
        ...over,
      }),
    );
  });
async function openIt() {
  render(<PackageItem courseId="c1" itemId="i1" title="Altura" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Empezar' }));
  await screen.findByTitle('Altura');
  return vi
    .spyOn(frame().contentWindow as Window, 'postMessage')
    .mockImplementation(() => undefined);
}

it('lo abre aislado y solo escucha a su dominio y a su marco', async () => {
  const post = await openIt();
  expect(frame().getAttribute('src')).toBe(launch.src);
  expect(frame().getAttribute('sandbox')).toContain('allow-scripts');
  expect(frame().getAttribute('sandbox')).not.toContain('allow-top-navigation');

  say({ type: 'ready' }, { origin: 'https://malo.test' });
  say({ type: 'ready' }, { source: window });
  expect(post).not.toHaveBeenCalled();
  say({ type: 'ready' });
  expect(post).toHaveBeenCalledWith(
    { scorm: 1, type: 'start', entry: 'index.html', data: launch.data },
    'https://contenido.test',
  );

  say({ type: 'commit', data: { 'cmi.core.score.raw': '100' } }, { origin: 'https://malo.test' });
  say({ type: 'commit', data: { 'cmi.core.score.raw': '100' } }, { source: window });
  expect(bodies(`PUT ${at}/a1`)).toEqual([]);
  say({ type: 'commit', data: { 'cmi.core.lesson_location': '4' }, ended: false });
  await screen.findByText('Guardado');
  expect(bodies(`PUT ${at}/a1`)).toEqual([
    { data: { 'cmi.core.lesson_location': '4' }, ended: false },
  ]);
});

it('sin conexión junta lo que falta, avisa y lo manda al volver', async () => {
  await openIt();
  vi.useFakeTimers();
  let on = false;
  routes[`PUT ${at}/a1`] = () => {
    if (!on) throw new TypeError('sin red');
    return json({ data: { status: 'PASSED', done: true } });
  };
  say({ type: 'commit', data: { a: '1', b: '1' } });
  await act(() => vi.advanceTimersByTimeAsync(10));
  expect(screen.getByText(/Sin guardar/)).toBeTruthy();
  say({ type: 'commit', data: { b: '2' }, ended: true });
  on = true;
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(screen.getByText('Guardado')).toBeTruthy();
  expect(bodies(`PUT ${at}/a1`).at(-1)).toEqual({ data: { a: '1', b: '2' }, ended: true });
});

it('al salir espera lo último que hizo y muestra cómo le fue', async () => {
  const post = await openIt();
  say({ type: 'ready' });
  routes[`GET ${at}`] = () =>
    json(
      cover({
        state: 'OVER',
        attempts_left: 1,
        percent: 80,
        attempts: [
          { number: 1, status: 'PASSED', percent: 80, seconds: 600, at: '2027-03-10T17:00:00Z' },
        ],
      }),
    );
  await userEvent.click(screen.getByRole('button', { name: 'Salir' }));
  expect(post).toHaveBeenLastCalledWith({ scorm: 1, type: 'stop' }, 'https://contenido.test');
  say({ type: 'commit', data: { x: '9' } });
  say({ type: 'stopped' });
  expect(await screen.findByText(/Intento 1: aprobado, 80 %/)).toBeTruthy();
  expect(bodies(`PUT ${at}/a1`)).toEqual([{ data: { x: '9' }, ended: false }]);
  // Le queda otro intento: empezarlo es distinto de volver a mirar
  await userEvent.click(screen.getByRole('button', { name: 'Empezar otro intento' }));
  expect(bodies(`POST ${at}/open`)).toEqual([{ again: false }, { again: true }]);
});

it('si el intento ya no se puede guardar lo dice y deja de mandar', async () => {
  routes[`PUT ${at}/a1`] = () =>
    json({ code: 'ITEM_CLOSED', message: 'Ya cerró: lo que hagas desde ahora no se guarda.' }, 409);
  await openIt();
  say({ type: 'commit', data: { a: '1' } });
  await screen.findByText(/Ya cerró: lo que hagas/);
  say({ type: 'commit', data: { a: '2' } });
  expect(bodies(`PUT ${at}/a1`)).toHaveLength(1);
});

const ready: Package = {
  id: 'p1',
  name: 'altura.zip',
  status: 'READY',
  problem: null,
  version: '1.2',
  title: 'Trabajo en altura',
  lessons: 3,
  mastery: 70,
};
function Form({ onTitle }: { onTitle: (t: string) => void }) {
  const [value, setValue] = useState<ScormSettings>(emptyScorm);
  return (
    <PackageFields courseId="c1" value={value} onChange={setValue} onTitle={onTitle} errors={{}} />
  );
}

it('sube el paquete por partes, espera la revisión y dice qué trae', async () => {
  const big = new File(['x'], 'altura.zip');
  Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 });
  big.slice = () => new Blob(['x']);
  let shown = 0;
  routes = {
    'POST /api/v1/courses/c1/scorm/parts': (body) => {
      const offset = Number((body as FormData).get('offset'));
      return json({ data: { received: Math.min(offset + 8 * 1024 * 1024, 20 * 1024 * 1024) } });
    },
    'POST /api/v1/courses/c1/scorm': () => json({ data: { id: 'p1' } }, 201),
    'GET /api/v1/courses/c1/scorm/p1': () =>
      json({
        data: shown++ === 0 ? { ...ready, status: 'CHECKING', title: null, lessons: null } : ready,
      }),
  };
  const onTitle = vi.fn();
  render(<Form onTitle={onTitle} />);
  fireEvent.change(screen.getByLabelText('Elige el paquete .zip'), { target: { files: [big] } });
  await screen.findByText('Revisando el paquete…');
  expect(bodies('POST /api/v1/courses/c1/scorm/parts')).toHaveLength(3);
  expect(await screen.findByText('Trabajo en altura', {}, { timeout: 4000 })).toBeTruthy();
  expect(screen.getByText('SCORM 1.2. Se aprueba con 70 %')).toBeTruthy();
  expect(screen.getByText(/Trae 3 lecciones/)).toBeTruthy();
  expect(onTitle).toHaveBeenCalledWith('Trabajo en altura');
  expect(screen.getByText(/usa el Cuestionario/)).toBeTruthy();
  // Sin nota, ni peso ni advertencia
  await userEvent.selectOptions(screen.getByLabelText('Qué nota cuenta'), 'NONE');
  expect(screen.queryByLabelText('Peso en la nota')).toBeNull();
  expect(screen.queryByText(/usa el Cuestionario/)).toBeNull();
});

it('dice por qué no se admitió', async () => {
  routes = {
    'POST /api/v1/courses/c1/scorm/parts': () => json({ data: { received: 1 } }),
    'POST /api/v1/courses/c1/scorm': () => json({ data: { id: 'p1' } }, 201),
    'GET /api/v1/courses/c1/scorm/p1': () =>
      json({ data: { ...ready, status: 'REJECTED', problem: 'No trae imsmanifest.xml.' } }),
  };
  render(<Form onTitle={() => undefined} />);
  fireEvent.change(screen.getByLabelText('Elige el paquete .zip'), {
    target: { files: [new File(['x'], 'a.zip')] },
  });
  expect(await screen.findByText('No trae imsmanifest.xml.')).toBeTruthy();
});

it('el docente ve cómo le va a cada uno', async () => {
  const person = { id: '1', attempts: 0, status: null, percent: null, seconds: 0, at: null };
  routes['GET /api/v1/courses/c1/items/i1/scorm/results'] = () =>
    json({
      data: [
        { ...person, name: 'Ramos, Ana', attempts: 2, status: 'PASSED', percent: 85, seconds: 720 },
        { ...person, id: '2', name: 'Soto, Beto' },
      ],
    });
  render(<PackageResults courseId="c1" itemId="i1" packageId="p1" title="Altura" />);
  const row = await screen.findByRole('row', { name: /Ramos, Ana/ });
  expect(row.textContent).toContain('Aprobado85 %12 min2');
  expect(screen.getByRole('row', { name: /Soto, Beto/ }).textContent).toContain('Sin empezar');
});

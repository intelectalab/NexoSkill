import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Plugin } from './Plugin';
import { QuestionFrame } from './QuestionFrame';

const SITE = 'https://aula.test';
let answers: Record<string, () => unknown>;
let said: [unknown, string][];

beforeEach(() => {
  said = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const data = answers[`${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`]?.();
    return Promise.resolve(
      new Response(JSON.stringify(data === undefined ? {} : { data }), {
        status: data === undefined ? 404 : 200,
      }),
    );
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(window.parent, 'postMessage').mockImplementation(((m: unknown, to: string) => {
    said.push([m, to]);
  }) as typeof window.postMessage);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const asked = (over: object = {}) => ({
  site: SITE,
  review: false,
  solution: false,
  kind: 'single',
  prompt: {
    stem: '¿Capital del Perú?',
    options: [
      { id: 'a', text: 'Lima' },
      { id: 'b', text: 'Ica' },
    ],
  },
  ...over,
});
const start = (response: unknown, origin = SITE) =>
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { nexo: 'start', response },
      origin,
      source: window.parent,
    }),
  );
const isReady = () => waitFor(() => expect(said.map(([m]) => m)).toContainEqual({ nexo: 'ready' }));

it('la pregunta le pasa cada cambio a Moodle, y solo a ese Moodle', async () => {
  answers = { 'POST /qtype/frame': () => asked() };
  render(<QuestionFrame />);
  await isReady();
  start(null, 'https://otro.test');
  expect(screen.queryByText('¿Capital del Perú?')).toBeNull();
  start({ selected: 'b' });
  const lima = await screen.findByRole('radio', { name: /Lima/ });
  expect(screen.getByRole<HTMLInputElement>('radio', { name: /Ica/ }).checked).toBe(true);
  fireEvent.click(lima);
  expect(said.at(-1)).toEqual([
    { nexo: 'answer', response: { selected: 'a' }, complete: true },
    SITE,
  ]);
  expect(said.every(([, to]) => to === SITE)).toBe(true);
});

it('en la revisión no se puede cambiar, y la solución se pide solo si Moodle la permite', async () => {
  const review = vi.fn(() => ({
    state: 'WRONG',
    fraction: 0,
    feedback: [],
    solution: { selected: 'a' },
    explanation: 'Es Lima.',
  }));
  answers = {
    'POST /qtype/frame': () => asked({ review: true }),
    'POST /qtype/frame/review': review,
  };
  const { unmount } = render(<QuestionFrame />);
  await isReady();
  start({ selected: 'b' });
  const lima = await screen.findByRole<HTMLInputElement>('radio', { name: /Lima/ });
  expect(lima.matches(':disabled')).toBe(true);
  expect(review).not.toHaveBeenCalled();
  unmount();

  said = [];
  answers['POST /qtype/frame'] = () => asked({ review: true, solution: true });
  render(<QuestionFrame />);
  await isReady();
  start({ selected: 'b' });
  expect(await screen.findByText('Es Lima.')).toBeTruthy();
});

it('la administración ve el plugin solo si el servidor lo ofrece', async () => {
  let offered = false;
  const load = vi.fn(() => ({ offered, address: 'https://x.test', sites: [] }));
  answers = {
    'GET /moodle/plugins': load,
    'POST /moodle/plugins': () => ({ key: 'abc.secreta' }),
  };
  const first = render(<Plugin />);
  await waitFor(() => expect(load).toHaveBeenCalled());
  expect(screen.queryByRole('heading')).toBeNull();
  first.unmount();
  offered = true;
  render(<Plugin />);
  fireEvent.change(await screen.findByLabelText('Dirección de tu Moodle'), {
    target: { value: SITE },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Crear la clave' }));
  expect(await screen.findByDisplayValue('abc.secreta')).toBeTruthy();
});

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { emptyExternal, type ExternalSettings } from './api';
import { ToolFields } from './ToolFields';
import { ToolItem } from './ToolItem';
import { ToolsPage } from './ToolsPage';

const tool = {
  id: 't1',
  name: 'Laboratorio',
  login_url: 'https://lab.test/login',
  launch_url: 'https://lab.test/launch',
  keys_url: '',
  sends_names: false,
  open: true,
  uses: 2,
};
const ours = {
  issuer: 'https://x.test',
  auth_url: 'https://x.test/a',
  token_url: 'https://x.test/t',
  keys_url: 'https://x.test/k',
  deployment_id: '1',
};
let answers: Record<string, () => [number, unknown]>;
const calls: [string, unknown][] = [];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  calls.length = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
    calls.push([key, typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null]);
    const [status, data] = answers[key]?.() ?? [404, {}];
    return Promise.resolve(new Response(JSON.stringify(data), { status }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('la administración registra una, ve qué copiar y la desactiva con aviso', async () => {
  answers = {
    'GET /tools': () => [200, { data: { ours, tools: [tool] } }],
    'POST /tools': () => [422, { errors: { login_url: ['Escribe la dirección completa.'] } }],
    'PUT /tools/t1': () => [200, { data: { ours, tools: [{ ...tool, open: false }] } }],
  };
  render(<ToolsPage />);
  expect(await screen.findByText(/Se usa en 2 contenidos.*No manda notas/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Datos para la herramienta' }));
  expect(screen.getByDisplayValue('t1')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

  fireEvent.click(screen.getByRole('button', { name: 'Registrar una herramienta' }));
  fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Otra' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Escribe la dirección completa.')).toBeTruthy();
  // El nombre de los alumnos no viaja si nadie lo marca
  expect(calls.at(-1)?.[1]).toMatchObject({ name: 'Otra', sends_names: false });
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

  fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));
  expect(await screen.findByText('Desactivada')).toBeTruthy();
});

it('el docente la elige; si no manda notas, no ofrece peso', async () => {
  answers = {
    'GET /tool-choices': () => [
      200,
      {
        data: [
          { id: 't1', name: 'Laboratorio', scores: true, names: false },
          { id: 't2', name: 'Visor', scores: false, names: false },
        ],
      },
    ],
  };
  const seen: ExternalSettings[] = [];
  function Form() {
    const [v, setV] = useState(emptyExternal);
    seen.push(v);
    return <ToolFields value={v} onChange={setV} errors={{}} />;
  }
  render(<Form />);
  await screen.findByRole('option', { name: 'Visor' });
  expect(screen.getByLabelText('Peso en la nota')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Herramienta'), { target: { value: 't2' } });
  expect(screen.getByText('Esta herramienta no puede mandar notas.')).toBeTruthy();
  expect(seen.at(-1)).toMatchObject({ tool_id: 't2', policy: 'NONE' });
});

it('el alumno la abre en otra ventana y, si el navegador no deja, se le dice', async () => {
  const cover = {
    text: '',
    policy: 'LAST',
    closed: false,
    tool: 'Laboratorio',
    open: true,
    names: false,
    state: 'NEW',
    percent: null as number | null,
  };
  answers = {
    'GET /learn/courses/c/items/i/tool': () => [200, { data: cover }],
    'POST /learn/courses/c/items/i/tool': () => [200, { data: { url: 'https://lab.test/x' } }],
  };
  const page = { opener: window as unknown, location: { replace: vi.fn() }, close: vi.fn() };
  const open = vi.spyOn(window, 'open').mockReturnValueOnce(null);
  render(<ToolItem courseId="c" itemId="i" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
  expect(await screen.findByText(/Tu navegador no dejó abrir la ventana/)).toBeTruthy();
  expect(calls.some(([key]) => key.startsWith('POST'))).toBe(false);

  open.mockReturnValueOnce(page as unknown as Window);
  cover.state = 'DONE';
  cover.percent = 80;
  fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
  await waitFor(() => expect(page.location.replace).toHaveBeenCalledWith('https://lab.test/x'));
  expect(page.opener).toBeNull();
  expect(await screen.findByText('Tu nota: 80 %')).toBeTruthy();
});

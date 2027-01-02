import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { codeIn } from './ScanPage';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body: unknown) => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);

const person = (role: string, permissions: string[] | null = null) => ({
  id: 'yo',
  first_name: 'Rosa',
  last_name: 'Díaz',
  email: 'r@uno.test',
  role,
  min_password: 8,
  permissions,
});
const open = (path: string, me: object | null) => {
  history.replaceState(null, '', path);
  routes['GET /institution'] = () =>
    json({ data: { name: 'Academia Uno', brand_color: '#0b6f5a', level: 'SCHOOL' } });
  routes['GET /session'] = () => (me ? json({ data: me }) : json({ data: null }));
  render(<InstitutionPage />);
};
const card = (id: string, name: string, code: string | null, before: object | null = null) => ({
  id,
  name,
  card: code && { id: `c-${id}`, code, qr: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
  before,
});
const arrived = (result: string, more: object = {}) => ({
  result,
  name: 'Ana Pérez',
  message: null,
  courses: [{ title: 'Álgebra', status: 'PRESENT', already: false }],
  ...more,
});

beforeEach(() => {
  calls.length = 0;
  routes = {};
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ key, body });
    return Promise.resolve(routes[key]?.(body) ?? json({ message: 'x' }, 500));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

it('solo acepta la dirección de un carné', () => {
  expect(codeIn('https://x.test/uno/escanear#K7MP3QRT')).toBe('K7MP3QRT');
  expect(codeIn('https://x.test/aula#tarjeta-abc')).toBeNull();
  expect(codeIn('https://x.test/escanear#<script>')).toBeNull();
});

it('hace los carnés de una sección, por partes, y cambia uno perdido', async () => {
  const many = Array.from({ length: 90 }, (_, n) =>
    card(`s${String(n)}`, `Alumno ${String(n)}`, 'AAAA2222'),
  );
  routes['GET /courses'] = () => json({ data: [], total: 0 });
  routes['GET /groups'] = () =>
    json({ data: [{ id: 'g', name: '4.º A', members: 91, courses: [] }] });
  routes['POST /student-cards'] = (body) =>
    json({
      data: (body as { page: number }).page === 1 ? many : [card('ana', 'Ana Pérez', 'K7MP3QRT')],
      total: 91,
    });
  routes['POST /student-cards/c-ana/renew'] = () =>
    json({
      data: card('ana', 'Ana Pérez', 'NUEVA234', {
        id: 'vieja',
        code: 'K7MP3QRT',
        until: '2027-01-09T12:00:00Z',
      }),
    });
  routes['DELETE /student-cards/c-ana'] = () => json({ data: card('ana', 'Ana Pérez', null) });
  const user = userEvent.setup();
  open('/carnes', person('COORDINATOR'));

  await user.selectOptions(await screen.findByLabelText('¿De quiénes?'), '4.º A');
  await user.click(screen.getByRole('button', { name: 'Ver los carnés' }));
  expect(await screen.findByText('91 carnés listos.')).toBeVisible();
  expect(sent('POST /student-cards')).toEqual([
    { group_id: 'g', page: 1 },
    { group_id: 'g', page: 2 },
  ]);
  expect(screen.getByText('K7MP 3QRT')).toBeVisible();
  expect(screen.getByRole('img', { name: 'Código QR de Ana Pérez' })).toBeInTheDocument();

  const print = vi.fn();
  vi.stubGlobal('print', print);
  await user.click(screen.getByRole('button', { name: 'Imprimir' }));
  expect(print).toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Cambiar o anular: Ana Pérez' }));
  await user.click(screen.getByRole('button', { name: 'Está gastado: hacer otro' }));
  expect(await screen.findByText('NUEV A234')).toBeVisible();
  expect(screen.getByText(/El anterior, K7MP 3QRT, sirve hasta el 9 de enero/)).toBeVisible();
  expect(sent('POST /student-cards/c-ana/renew')).toEqual([{ days: 7 }]);

  await user.click(screen.getByRole('button', { name: 'Cambiar o anular: Ana Pérez' }));
  await user.click(screen.getByRole('button', { name: 'Solo anularlo' }));
  expect(await screen.findByText('Anulado')).toBeVisible();
  routes['POST /student-cards'] = () =>
    json({ data: [card('ana', 'Ana Pérez', 'OTRA2345')], total: 1 });
  await user.click(screen.getByRole('button', { name: 'Hacer otro: Ana Pérez' }));
  expect(await screen.findByText('OTRA 2345')).toBeVisible();
  expect(sent('POST /student-cards').at(-1)).toEqual({ student_ids: ['ana'], again: true });
}, 20_000);

it('con el código escrito dice quién llegó, y queda listo para el siguiente', async () => {
  let n = 0;
  routes['POST /attendance/scan'] = () =>
    json({
      data: [
        arrived('PRESENT'),
        arrived('ALREADY', { courses: [{ title: 'Álgebra', status: 'PRESENT', already: true }] }),
        arrived('NO', { message: 'Este carné ya no sirve.', courses: [] }),
      ][n++],
    });
  const user = userEvent.setup();
  open('/escanear', person('TEACHER', ['attendance.take']));
  const field = await screen.findByLabelText('Código del carné');
  await user.type(field, 'k7mp 3qrt{Enter}');
  expect(await screen.findByText('Llegó')).toBeVisible();
  expect(screen.getByText('Ana Pérez')).toBeVisible();
  expect(field).toHaveValue('');
  expect(field).toHaveFocus();
  await user.type(field, 'K7MP3QRT{Enter}');
  expect(await screen.findByText('Ya estaba marcado')).toBeVisible();
  await user.type(field, 'K7MP3QRT{Enter}');
  const said = await screen.findByText('Este carné ya no sirve.');
  expect(within(said.parentElement as HTMLElement).getByText('Ana Pérez')).toBeVisible();
  expect(sent('POST /attendance/scan')[0]).toEqual({ code: 'k7mp 3qrt' });
});

it('el QR leído con la cámara del teléfono marca solo, una vez, y no deja el código en la dirección', async () => {
  routes['POST /attendance/scan'] = () => json({ data: arrived('LATE') });
  open('/escanear#K7MP3QRT', person('TEACHER'));
  expect(await screen.findByText('Tarde')).toBeVisible();
  expect(sent('POST /attendance/scan')).toEqual([{ code: 'K7MP3QRT' }]);
  expect(location.pathname + location.hash).toBe('/escanear');
});

it.each([
  ['sin sesión', null],
  ['un alumno', person('STUDENT')],
  ['quien no pasa lista', person('TEACHER', ['bank.edit'])],
])('esa dirección no dice nada a %s', async (_who, me) => {
  open('/escanear#K7MP3QRT', me);
  if (me === null) expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeVisible();
  else await waitFor(() => expect(location.pathname + location.hash).toBe('/'));
  expect(sent('POST /attendance/scan')).toEqual([]);
  expect(screen.queryByLabelText('Código del carné')).toBeNull();
});

it('la cámara lee uno tras otro, y el mismo carné quieto no se repite', async () => {
  const seen = [
    'https://x.test/escanear#AAAA2222',
    'https://x.test/escanear#AAAA2222',
    '',
    'https://x.test/escanear#AAAA2222',
    'https://x.test/otra',
    'https://x.test/escanear#BBBB3333',
  ];
  const stop = vi.fn();
  const getUserMedia = vi.fn(() => Promise.resolve({ getTracks: () => [{ stop }] }));
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      detect = () => {
        const rawValue = seen.shift() ?? '';
        return Promise.resolve(rawValue === '' ? [] : [{ rawValue }]);
      };
    },
  );
  routes['POST /attendance/scan'] = (body) =>
    json({ data: arrived('PRESENT', { name: (body as { code: string }).code }) });
  open('/escanear', person('COORDINATOR', ['attendance.take']));
  expect(
    await screen.findByText('Ese código no es de un carné.', {}, { timeout: 4000 }),
  ).toBeVisible();
  expect(await screen.findByText('BBBB3333', {}, { timeout: 4000 })).toBeVisible();
  expect(sent('POST /attendance/scan')).toEqual([{ code: 'AAAA2222' }, { code: 'BBBB3333' }]);
  expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' }, audio: false });
  cleanup();
  expect(stop).toHaveBeenCalled();
});

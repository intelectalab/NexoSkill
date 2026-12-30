import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { files, scanned } from './files';
import { Transfers } from './ui/Transfers';

/** El navegador, con la mano en el cable: cada prueba decide cuánto se envió y si llegó. */
class Wire {
  static all: Wire[] = [];
  upload: { onprogress: ((e: object) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  status = 0;
  responseText = '';
  aborted = false;
  sent: FormData | null = null;
  open() {
    Wire.all.push(this);
  }
  setRequestHeader() {}
  send(body: FormData) {
    this.sent = body;
  }
  abort() {
    this.aborted = true;
  }
}
const before = globalThis.XMLHttpRequest;
beforeEach(() => {
  Wire.all = [];
  vi.stubGlobal('XMLHttpRequest', Wire);
});
afterEach(() => {
  cleanup();
  vi.stubGlobal('XMLHttpRequest', before);
});

const video = () => new File(['x'.repeat(100)], 'clase.mp4', { type: 'video/mp4' });

it('muestra cuánto va, y al llegar dice que se está revisando', async () => {
  render(<Transfers />);
  const sent = files.upload(video(), 'video');
  const [wire] = Wire.all;
  wire?.upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 });
  expect(await screen.findByText('Subiendo: 40 %')).toBeVisible();
  expect(screen.getByRole('progressbar', { name: 'clase.mp4' })).toHaveAttribute(
    'aria-valuenow',
    '40',
  );
  wire?.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
  expect(await screen.findByText('Ya subió. Un momento…')).toBeVisible();
  if (wire) {
    wire.status = 201;
    wire.responseText = JSON.stringify({ data: { id: 'f1', name: 'clase.mp4' } });
    wire.onload?.();
  }
  expect((await sent).id).toBe('f1');

  let clean = false;
  let asked = 0;
  // La primera vez se corta la conexión: el archivo ya llegó, así que solo se vuelve a preguntar
  vi.stubGlobal('fetch', () =>
    ++asked === 1
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve(Response.json({ data: { status: clean ? 'CLEAN' : 'PENDING' } })),
  );
  const done = scanned('f1');
  expect(await screen.findByText(/Lo estamos revisando/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
  clean = true;
  expect(await done).toBe('CLEAN');
  await waitFor(() => expect(screen.queryByText('clase.mp4')).toBeNull());
});

it('cancelar corta la subida y no deja nada', async () => {
  render(<Transfers />);
  const sent = files.upload(video(), 'video');
  const failed = expect(sent).rejects.toThrow('Cancelaste la subida.');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
  await failed;
  expect(Wire.all).toHaveLength(1);
  expect(Wire.all[0]?.aborted).toBe(true);
  expect(screen.queryByText('clase.mp4')).toBeNull();
});

it('si se corta la conexión se reintenta sin volver a elegir el archivo', async () => {
  render(<Transfers />);
  const sent = files.upload(video(), 'video');
  Wire.all[0]?.onerror?.();
  await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
  const again = Wire.all[1];
  expect((again?.sent?.get('file') as File).name).toBe('clase.mp4');
  if (again) {
    again.status = 201;
    again.responseText = JSON.stringify({ data: { id: 'f2' } });
    again.onload?.();
  }
  expect((await sent).id).toBe('f2');
});

const answers = (wire: Wire | undefined, status: number, body: string) => {
  if (!wire) return;
  wire.status = status;
  wire.responseText = body;
  wire.onload?.();
};

it.each([408, 429, 500, 502, 503, 504])(
  'si el servidor responde %i se reintenta sin volver a elegir el archivo',
  async (status) => {
    render(<Transfers />);
    const sent = files.upload(video(), 'video');
    answers(Wire.all[0], status, '<html>Bad gateway</html>');
    expect(await screen.findByText(/No tienes que volver a elegirlo/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    answers(Wire.all[1], 201, JSON.stringify({ data: { id: 'f3' } }));
    expect((await sent).id).toBe('f3');
  },
);

it.each([
  [413, '<html>Too large</html>', /pesa más de lo que se puede subir/],
  [422, JSON.stringify({ errors: { file: ['Ese video no se puede leer.'] } }), /no se puede leer/],
])('con un %i dice el motivo y no se reintenta', async (status, body, reason) => {
  render(<Transfers />);
  const sent = files.upload(video(), 'video');
  answers(Wire.all[0], status, body);
  await expect(sent).rejects.toThrow(reason);
  expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
});

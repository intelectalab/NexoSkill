import { afterEach, expect, it, vi } from 'vitest';

import { request } from './http';

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ['/password/link', '/api/v1/session'],
  ['/platform/institutions', '/api/v1/platform/session'],
])(
  'si la protección venció al enviar a %s, la renueva y reintenta una vez',
  async (path, renew) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 419 }))
      .mockResolvedValueOnce(new Response('{"data":null}'))
      .mockResolvedValueOnce(new Response('{"data":1}'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(request('POST', path, { body: { a: 1 } })).resolves.toEqual({ data: 1 });
    expect(fetchMock.mock.calls.map(([url]) => url as string)).toEqual([
      `/api/v1${path}`,
      renew,
      `/api/v1${path}`,
    ]);
  },
);

it('no reintenta sin fin', async () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { status: 419 })));
  vi.stubGlobal('fetch', fetchMock);

  await expect(request('POST', '/session', { body: {} })).rejects.toThrow('No se pudo completar');
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

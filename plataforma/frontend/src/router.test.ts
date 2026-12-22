import { afterEach, expect, it, vi } from 'vitest';

import { request } from './http';
import { currentPath, hrefOf, navigate, setBase } from './router';

afterEach(() => {
  setBase('');
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('por ruta, las pantallas no se enteran de lo que va delante', () => {
  vi.stubGlobal('scrollTo', () => undefined);
  history.replaceState(null, '', '/san-martin');
  setBase('/san-martin');
  expect(currentPath()).toBe('/');
  navigate('/cursos');
  expect(location.pathname).toBe('/san-martin/cursos');
  expect(currentPath()).toBe('/cursos');
  expect(hrefOf('/notas')).toBe('/san-martin/notas');
});

it('por ruta, la API y los archivos van a su institución; un enlace de fuera no cambia', async () => {
  setBase('/san-martin');
  const fetch = vi.fn(() =>
    Promise.resolve(
      Response.json({ logo: '/api/v1/institution/logo', url: 'https://a.test', text: '/api/v1/x' }),
    ),
  );
  vi.stubGlobal('fetch', fetch);
  expect(await request('GET', '/institution')).toEqual({
    logo: '/san-martin/api/v1/institution/logo',
    url: 'https://a.test',
    text: '/api/v1/x',
  });
  expect(fetch).toHaveBeenCalledWith('/san-martin/api/v1/institution', expect.anything());
});

import { expect, it } from 'vitest';

import { placeFor } from './place';

it.each([
  ['admin.nexoskill.test', '/', 'platform', ''],
  ['san-martin.nexoskill.test', '/cursos', 'institution', ''],
  ['nexoskill.test', '/', 'landing', ''],
  ['nexoskill.test', '/estado', 'landing', ''],
  ['nexoskill.test', '/libro-de-reclamaciones', 'landing', ''],
  ['nexoskill.test', '/nosotros', 'landing', ''],
  ['nexoskill.test', '/crear-cuenta', 'landing', ''],
  ['nexoskill.test', '/blog', 'landing', ''],
  ['nexoskill.test', '/blog/como-empezar', 'landing', ''],
  ['nexoskill.test', '/soluciones/colegios', 'landing', ''],
  ['nexoskill.test', '/ingresar', 'landing', ''],
  ['nexoskill.test', '/admin', 'platform', '/admin'],
  ['nexoskill.test', '/san-martin', 'institution', '/san-martin'],
  ['nexoskill.test', '/san-martin/pregunta-de-moodle', 'question', '/san-martin'],
  ['san-martin.nexoskill.test', '/pregunta-de-moodle', 'question', ''],
  ['nexoskill.test', '/san-martin/cursos/1', 'institution', '/san-martin'],
  ['localhost', '/san-martin', 'status', ''],
  ['admin.nexoskill.test.otro.com', '/', 'status', ''],
])('%s%s abre %s', (host, path, place, base) => {
  expect(placeFor(host, path, 'nexoskill.test')).toEqual({ place, base });
});

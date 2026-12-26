import { expect, it } from 'vitest';

import { movedTo } from './Moved';

it.each([
  ['/practicar', '/mi-ruta/temas'],
  ['/practicar/errores', '/mi-ruta/errores'],
  ['/practicar/errores/e1', '/mi-ruta/errores/e1'],
  ['/practicar/historial', '/mi-ruta/historial'],
  ['/practicar/p1', '/mi-ruta/sesion/p1'],
  ['/retos', '/mi-ruta/retos'],
  ['/retos/insignias', '/mi-ruta/retos/insignias'],
  ['/retos/intento/a1', '/mi-ruta/retos/intento/a1'],
  ['/cursos/c1/practicar', null],
  ['/mi-ruta', null],
])('la dirección anterior %s sigue sirviendo al alumno', (from, to) => {
  expect(movedTo(from, 'STUDENT')).toBe(to);
});

it('el personal conserva sus retos, y sus simulacros están en cada curso', () => {
  expect(movedTo('/ventas/pagina', 'COORDINATOR')).toBe('/pagina-publica');
  expect(movedTo('/retos/insignias', 'TEACHER')).toBeNull();
  expect(movedTo('/simulacros/resultados/m1', 'COORDINATOR')).toBe('/cursos');
});

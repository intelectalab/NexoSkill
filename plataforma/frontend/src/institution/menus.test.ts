import { expect, it } from 'vitest';

import type { Permission } from '../permissions';
import { PLAIN } from '../template';
import type { Level } from '../theme/level';
import type { Role } from './api';
import { groupName, itemFor, menuOf, screensOf } from './menus';

const LEVELS: Level[] = ['KINDER', 'PRIMARY', 'SCHOOL', 'HIGHER', 'ACADEMY', 'CENTER', 'COMPANY'];
const MONTHLY = ['/pagos', '/ventas/mensualidades'];
const all = (level: Level) => ({ ...PLAIN, off: [], level });
const labels = (role: Role, level: Level, off: typeof PLAIN.off = []) =>
  menuOf({ role, permissions: null }, { ...all(level), off }).map((i) => i.label);

// Lo aprobado para cada tipo de institución. Si un menú cambia, se cambia aquí a propósito.
it.each([
  ['STUDENT', 'KINDER', 'Inicio · Mis cursos · Calendario · Anuncios'],
  [
    'STUDENT',
    'SCHOOL',
    'Inicio · Mis cursos · Calendario · Mis notas · Mis certificados · Anuncios',
  ],
  [
    'STUDENT',
    'ACADEMY',
    'Mi ruta · Mis cursos · Explorar cursos · Calendario · Mis avances · Mis certificados · Mi plan',
  ],
  [
    'STUDENT',
    'CENTER',
    'Mi ruta · Mis cursos · Explorar cursos · Calendario · Mis avances · Mis certificados · Mis compras · Mis pagos',
  ],
  [
    'STUDENT',
    'HIGHER',
    'Inicio · Mis cursos · Calendario · Mis notas · Mis certificados · Anuncios · Mis pagos · Mis compras',
  ],
  ['STUDENT', 'COMPANY', 'Mi capacitación · Mis cursos · Calendario · Mis certificados · Anuncios'],
  [
    'TEACHER',
    'KINDER',
    'Hoy en el aula · Mis cursos · Mis aulas · Por calificar · Banco de preguntas · Calendario · Anuncios · Mensajes',
  ],
  [
    'TEACHER',
    'SCHOOL',
    'Inicio · Mis cursos · Por calificar · Banco de preguntas · Mis alumnos · Calendario · Anuncios · Mensajes · Avance del curso',
  ],
  [
    'TEACHER',
    'ACADEMY',
    'Inicio · Mis cursos · Por calificar · Banco de preguntas · Calendario · Anuncios · Avance del curso',
  ],
  [
    'PARENT',
    'KINDER',
    'Inicio · Cómo avanza · Agenda del día · Asistencia · Jugar en casa · Calendario · Horario · Pagos · Anuncios · Mensajes',
  ],
  [
    'PARENT',
    'SCHOOL',
    'Inicio · Notas y avances · Tareas · Asistencia · Calendario · Horario · Pagos · Anuncios · Mensajes',
  ],
] as const)('el menú de %s en %s es el aprobado', (role, level, approved) => {
  expect(labels(role, level)).toEqual(approved.split(' · '));
});

it('la administración ve sus pantallas por grupos, según lo que es la institución', () => {
  const groups = (level: Level, off: typeof PLAIN.off = []) => {
    const shown = menuOf({ role: 'COORDINATOR', permissions: null }, { ...all(level), off });
    return [...new Set(shown.map((i) => (i.group ? groupName(i.group, level) : i.label)))];
  };
  const same = [
    'Inicio',
    'Calendario',
    'Anuncios',
    'Ventas y cobros',
    'Académico',
    'Personas',
    'Atención',
    'Configuración',
  ];
  expect(groups('SCHOOL')).toEqual(same);
  expect(groups('SCHOOL', ['sales'])).toEqual(same);
  expect(groups('ACADEMY')).toEqual(same);
  // Lo que ahí no se usa o se abre desde otra pantalla no alarga el menú
  expect(labels('COORDINATOR', 'SCHOOL')).not.toContain('Suscripciones');
  expect(labels('COORDINATOR', 'SCHOOL')).not.toContain('Conexión con Moodle');
  expect(groups('COMPANY')[4]).toBe('Capacitación');
  expect(groups('KINDER')[4]).toBe('Jardín');
  expect(labels('COORDINATOR', 'KINDER', ['sales'])).toContain('Niños y matrícula');
});

it.each(LEVELS)('en %s ninguna pantalla se pierde ni se repite', (level) => {
  for (const role of ['STUDENT', 'TEACHER', 'PARENT', 'COORDINATOR'] as const) {
    const who = { role, permissions: null };
    const paths = screensOf(who, all(level)).map((i) => i.path);
    expect(new Set(paths).size).toBe(paths.length);
    // Lo que se cobra cada mes solo está donde se cobra así: lo revisa sales/monthly.test.tsx
    const same = (list: string[]) => list.filter((p) => !MONTHLY.includes(p)).sort();
    expect(same(paths)).toEqual(same(screensOf(who, all('SCHOOL')).map((i) => i.path)));
    // Lo que no está en el menú se sigue abriendo
    for (const path of paths) expect(itemFor(who, path, all(level)).path).toBe(path);
  }
});

it('una dirección cae en la pantalla más precisa, y sin permiso lleva al inicio', () => {
  const admin = { role: 'COORDINATOR', permissions: null } as const;
  expect(itemFor(admin, '/ventas/cupones').path).toBe('/ventas/cupones');
  expect(itemFor(admin, '/cursos/c1/ajustes').path).toBe('/cursos');
  expect(itemFor(admin, '/retos/insignias').label).toBe('Retos e insignias');
  expect(itemFor({ role: 'COORDINATOR', permissions: [] }, '/ventas/cupones').path).toBe('/');
});

it('la asistencia de la institución sale en el menú solo a quien puede ver los informes', () => {
  const seen = (permissions: Permission[]) =>
    screensOf({ role: 'COORDINATOR', permissions }, all('SCHOOL')).some(
      (i) => i.path === '/asistencia',
    );
  expect(seen(['sales.manage'])).toBe(false);
  expect(seen(['attendance.take'])).toBe(false);
  expect(seen(['reports.view'])).toBe(true);
});

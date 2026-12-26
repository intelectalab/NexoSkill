import { expect, it } from 'vitest';

import { itemFor, menuOf, menus } from './menus';

// Lo aprobado para cada rol. Si un menú cambia, se cambia aquí a propósito.
it.each([
  [
    'STUDENT',
    'Inicio · Mis cursos · Mi ruta · Practicar · Retos e insignias · Simulacros · Mis notas · Calendario · Mis certificados · Comprar cursos',
  ],
  [
    'TEACHER',
    'Panel · Mis cursos · Por calificar · Banco general · Mis alumnos · Calendario · Anuncios · Mensajes · Avance del curso',
  ],
  [
    'COORDINATOR',
    'Inicio · Cursos · Banco de preguntas · Retos e insignias · Simulacros · Alumnos · Docentes · Secciones · Avance y riesgo · Apariencia',
  ],
  ['PARENT', 'Inicio · Notas y avances · Asistencia · Horario · Tareas · Mensajes · Anuncios'],
] as const)('el menú de %s es el aprobado', (role, approved) => {
  const shown = menus[role].filter((item) => !item.aside);
  expect(shown.map((item) => item.label)).toEqual(approved.split(' · '));
  expect(shown.length).toBeLessThanOrEqual(10);
});

it('lo que salió del menú del docente se sigue abriendo', () => {
  const teacher = { role: 'TEACHER', permissions: null } as const;
  for (const path of ['/simulacros', '/retos', '/tipos']) {
    expect(menuOf(teacher).some((item) => item.path === path)).toBe(false);
    expect(itemFor(teacher, path).path).toBe(path);
  }
});

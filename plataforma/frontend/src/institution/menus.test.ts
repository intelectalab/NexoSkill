import { expect, it } from 'vitest';

import { menus } from './menus';

// Lo aprobado para cada rol. Si un menú cambia, se cambia aquí a propósito.
it.each([
  [
    'STUDENT',
    'Inicio · Mis cursos · Mi ruta · Practicar · Retos e insignias · Simulacros · Mis notas · Calendario · Mis certificados · Comprar cursos',
  ],
  [
    'TEACHER',
    'Inicio · Mis cursos · Por calificar · Banco de preguntas · Tipos de actividad · Retos e insignias · Simulacros · Mis alumnos · Mensajes · Calendario',
  ],
  [
    'COORDINATOR',
    'Inicio · Cursos · Banco de preguntas · Retos e insignias · Simulacros · Alumnos · Docentes · Secciones · Avance y riesgo · Apariencia',
  ],
  ['PARENT', 'Inicio · Notas y avances · Asistencia · Horario · Tareas · Mensajes · Anuncios'],
] as const)('el menú de %s es el aprobado', (role, approved) => {
  expect(menus[role].map((item) => item.label)).toEqual(approved.split(' · '));
  expect(menus[role].length).toBeLessThanOrEqual(10);
});

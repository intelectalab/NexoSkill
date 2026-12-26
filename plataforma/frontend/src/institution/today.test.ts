import { expect, it } from 'vitest';

import type { Block } from '../agenda/schedule';
import { partsOf } from './StudentHome';
import { type HomeCourse, todays, toFollow } from './Today';

const course = (id: string, open = true): HomeCourse => ({
  id,
  title: id,
  progress: 10,
  next: open ? { id: 'i', title: 'Tema', type: 'TEXT' } : null,
});
const block = (course_id: string, starts: string, ends: string, weekday = 3): Block => ({
  id: starts,
  weekday,
  starts,
  ends,
  course_id,
  name: course_id,
  title: null,
  course: course_id,
  teacher: 'L',
  campus_id: null,
  campus: null,
  room: null,
});
// Un miércoles
const at = (hour: number, minute = 0) => new Date(2026, 9, 14, hour, minute);

it('sigue con la clase de ahora y, fuera de clase, con lo primero que falta', () => {
  const courses = [course('a', false), course('b'), course('c')];
  const blocks = [block('c', '09:30', '11:00'), block('a', '11:00', '12:00')];
  expect(toFollow(courses, blocks, at(9, 30))?.id).toBe('c');
  expect(toFollow(courses, blocks, at(8))?.id).toBe('b');
  // En la clase de «a» no hay nada abierto
  expect(toFollow(courses, blocks, at(11))?.id).toBe('b');
  expect(toFollow([course('a', false)], blocks, at(9))).toBeNull();
});

it('el horario es el de hoy, en orden', () => {
  const blocks = [
    block('b', '10:00', '11:00'),
    block('a', '08:00', '09:00'),
    block('c', '08:00', '09:00', 4),
  ];
  expect(todays(blocks, at(7)).map((b) => b.course_id)).toEqual(['a', 'b']);
});

it('respeta el orden de la institución y pone los cursos junto a la primera parte angosta', () => {
  expect(partsOf(['next', 'practice', 'today', 'soon', 'news'])).toEqual([
    'next',
    'practice',
    'today',
    'shelf',
    'soon',
    'news',
  ]);
  expect(partsOf(['news', 'today', 'next'])).toEqual(['news', 'today', 'next', 'shelf']);
  expect(partsOf(['today', 'soon'])).toEqual(['today', 'soon']);
});

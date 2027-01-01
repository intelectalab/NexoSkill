import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { guideForItem } from '../../institution/itemGuides';
import { PLAIN, type Template, TemplateContext } from '../../template';
import type { Draft, ItemType } from '../api';
import { ItemForm } from '../ItemForm';
import { texts } from '../texts';

const types = Object.keys(texts.types) as ItemType[];
const course = {
  id: 'c1',
  title: 'Seguridad',
  level: 'HIGHER',
  version: null,
  groups: [{ id: 'g1', name: 'Sección A' }],
  sections: [{ id: 's1', title: 'Módulo 1', items: [] }],
} as unknown as Draft;
const center: Template = {
  ...PLAIN,
  words: {
    ...PLAIN.words,
    student: 'participante',
    students: 'participantes',
    teacher: 'instructor',
    teachers: 'instructores',
  },
};

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => undefined)),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(types)('%s: el formulario y su ayuda usan la palabra de la institución', async (type) => {
  render(
    <TemplateContext value={center}>
      <ItemForm
        course={course}
        sectionId="s1"
        type={type}
        item={null}
        onSaved={() => undefined}
        onClose={() => undefined}
      />
    </TemplateContext>,
  );
  await userEvent.click(screen.getByRole('button', { name: '¿Cómo funciona?' }));
  // Lo plegado también está escrito en la página
  document.querySelectorAll('details').forEach((d) => (d.open = true));
  const mixed = [...document.querySelectorAll('body *')]
    .flatMap((el) => [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE))
    .map((node) => node.textContent ?? '')
    .filter((said) => /\b(alumno|estudiante|docente|profesor)s?\b/i.test(said));
  expect(mixed).toEqual([]);
});

it('los subtítulos dicen si ponen nota, y solo el cuestionario y la tarea la ponen siempre', () => {
  for (const type of types) expect(texts.types[type][1], type).toMatch(/pone nota/i);
  const always = types.filter((type) => texts.types[type][1].endsWith('Pone nota.'));
  expect(always).toEqual(['QUIZ', 'TASK']);
});

it.each([
  ['FORUM', 'Muro'],
  ['WALL', 'Foro'],
  ['TEXT', 'Libro'],
  ['BOOK', 'Página'],
  ['SLIDES', 'Lámina interactiva'],
  ['CHOICE', 'Encuesta'],
  ['LIVE', 'Partida en vivo'],
  ['ACTIVITY', 'Cuestionario'],
  ['LINK', 'Herramienta externa'],
])('la ayuda de %s la distingue de «%s»', (type, other) => {
  expect(guideForItem('TEACHER', type)?.notes?.join(' ')).toContain(`«${other}»`);
});

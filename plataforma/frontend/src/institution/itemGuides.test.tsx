import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it } from 'vitest';

import type { Draft, ItemType } from '../courses/api';
import { ItemForm } from '../courses/ItemForm';
import { texts } from '../courses/texts';
import { drawing } from '../questions/board/catalog';
import { slideTemplates, slideTemplatesFor } from '../questions/board/lookOnly';
import { guideForItem, toolGuides } from './itemGuides';

const types = Object.keys(texts.types) as ItemType[];
const course = {
  id: 'c1',
  title: 'Seguridad',
  level: 'COMPANY',
  version: null,
  sections: [{ id: 's1', title: 'Módulo 1', items: [] }],
} as unknown as Draft;

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  localStorage.clear();
});
afterEach(cleanup);

const form = (type: ItemType) =>
  render(
    <ItemForm
      course={course}
      sectionId="s1"
      type={type}
      item={null}
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );

it('cada actividad y recurso tiene su autoayuda: tres pasos, un ejemplo y si pone nota', () => {
  expect(types.filter((type) => guideForItem('TEACHER', type) === null)).toEqual([]);
  for (const type of types) {
    const guide = guideForItem('COORDINATOR', type);
    expect(guide?.steps, type).toHaveLength(3);
    expect(guide?.example, type).toBeTruthy();
    expect(guide?.notes?.join(' '), type).toMatch(/nota/);
    expect(texts.types[type][1], type).toMatch(/nota/);
  }
  for (const guide of Object.values(toolGuides)) expect(guide.steps).toHaveLength(3);
});

it('la ayuda es de quien arma el curso, y lo que no la tiene no la inventa', () => {
  expect(guideForItem('STUDENT', 'SLIDES')).toBeNull();
  expect(guideForItem('TEACHER', 'OTRO')).toBeNull();
});

it('al crear una Láminas, el botón está junto al título y dice cuándo conviene otra cosa', async () => {
  const user = userEvent.setup();
  form('SLIDES');
  expect(screen.getByText(/No pone nota/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: '¿Cómo funciona?' }));
  const help = within(screen.getByRole('dialog', { name: 'Cómo funciona: Láminas' }));
  expect(help.getByRole('heading', { name: 'Ten en cuenta' })).toBeVisible();
  expect(help.getByText(/Súbelo como «Archivo»/)).toBeVisible();
});

it('«Foto para rotular» pide la foto, y a los adultos se les ofrece primero', async () => {
  const user = userEvent.setup();
  form('SLIDES');
  const tools = within(screen.getByRole('group', { name: 'Agregar a la lámina' }));
  const tabs = tools.getAllByRole('button').slice(0, 3);
  expect(tabs.map((b) => b.textContent)).toEqual(['Plantillas', 'Fotos', 'Formas']);
  await user.click(tools.getByRole('button', { name: 'Foto para rotular' }));
  expect(tools.getByRole('group', { name: 'Ahora elige tu foto' })).toBeVisible();
  // Lo que ya estaba en la lista sigue: solo cambia el orden
  expect(slideTemplatesFor('KINDER').slice(0, slideTemplates.length)).toEqual(slideTemplates);
  const [first, second] = slideTemplatesFor('HIGHER');
  expect([first?.name, second?.name]).toEqual(['Foto para rotular', 'Esquema de tres pasos']);
  for (const piece of [first, second].flatMap((one) => one?.make().elements ?? []))
    if (piece.type === 'drawing') expect(drawing(piece.drawing ?? '').url).toBeUndefined();
});

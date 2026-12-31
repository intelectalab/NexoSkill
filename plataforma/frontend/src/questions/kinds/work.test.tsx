import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import type { Prompt, Result } from '../api';
import * as pictures from '../images';
import { Player } from '../Player';
import type { AnyKind } from './define';
import { kinds } from './index';

afterEach(cleanup);
const kindOf = (code: string) => kinds[code] as AnyKind;
const chip = (id: string) => ({ id, text: id.toUpperCase() });

/** El formulario con su propio estado, como en el editor. */
function form(code: string, start: unknown, onStem = vi.fn()) {
  const seen: { value: unknown } = { value: start };
  const { Form } = kindOf(code);
  function Live() {
    const [value, setValue] = useState(start);
    seen.value = value;
    return <Form value={value} onChange={setValue} errors={{}} onStem={onStem} />;
  }
  render(<Live />);
  return { seen, onStem };
}

it('un ejemplo de otro rubro llena todo, y no aparece cuando el docente ya escribió lo suyo', async () => {
  const user = userEvent.setup();
  for (const code of [
    'unit_calc',
    'compare_docs',
    'critical_order',
    'priority_order',
    'range_check',
  ]) {
    const { seen, onStem } = form(code, kindOf(code).empty);
    const examples = screen.getByRole('group', { name: 'Empieza con un ejemplo de tu rubro' });
    expect(examples.querySelectorAll('button').length).toBeGreaterThan(2);
    await user.click(screen.getByRole('button', { name: /^(Salud|Laboratorio)$/ }));
    expect(seen.value).not.toEqual(kindOf(code).empty);
    expect(onStem).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      expect.objectContaining({ hint: expect.any(String), explanation: expect.any(String) }),
    );
    const field = screen.getAllByRole('textbox').find((el) => el.tagName === 'INPUT');
    if (field) await user.type(field, 'x');
    if (field) expect(screen.queryByRole('group', { name: /ejemplo de tu rubro/ })).toBeNull();
    cleanup();
  }
});

it('al cerrar, cada paso o caso muestra su explicación en su sitio, también el que sacó', () => {
  const result = {
    state: 'WRONG',
    fraction: 0,
    feedback: [],
    notes: { b: 'Sin esto hay peligro.' },
    solution: { sequence: ['a', 'b'], critical: ['b'] },
    explanation: 'Porque sí.',
  } as unknown as Result;
  render(
    <Player
      kind="critical_order"
      prompt={{ stem: 'Ordena', items: [chip('a'), chip('b')], spare: true } as unknown as Prompt}
      response={{ sequence: ['a'] }}
      result={result}
      onCheck={() => Promise.reject(new Error('No se envía'))}
    />,
  );
  expect(screen.getByText('Sin esto hay peligro.')).toBeInTheDocument();
  expect(screen.getByText('Crítico')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Subir/ })).toBeNull();
});

it('rotular también se hace arrastrando hasta el punto de la imagen', () => {
  const { Answer } = kindOf('label_image');
  const onChange = vi.fn();
  const image = { id: 'i', ratio: 1.5, url: '/i.webp', alt: 'Máquina' };
  const points = [{ id: 'p1', x: 20, y: 30 }];
  const { container } = render(
    <Answer
      prompt={{ image, points, labels: [chip('m')] }}
      value={null}
      onChange={onChange}
      disabled={false}
      discarded={[]}
    />,
  );
  const point = container.querySelector('button[data-slot="p1"]');
  document.elementFromPoint = () => point;
  fireEvent.pointerDown(screen.getByRole('button', { name: 'M' }), {
    button: 0,
    clientX: 0,
    clientY: 0,
  });
  fireEvent.pointerMove(window, { clientX: 40, clientY: 40 });
  fireEvent.pointerUp(window, { clientX: 40, clientY: 40 });
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ labels: { p1: 'm' } });
});

it('en el cotejo, solo donde los valores son distintos se pregunta si es lo mismo', async () => {
  const user = userEvent.setup();
  const row = (field: string, left: string, right: string) => ({
    field,
    left,
    right,
    same: false,
    why: '',
  });
  const { seen } = form('compare_docs', {
    left: 'Factura',
    right: 'Guía',
    rows: [row('Peso', '1', '1'), row('Cliente', 'Andina', 'ANDINA')],
  });
  const box = screen.getByRole('checkbox', { name: 'Es lo mismo, escrito de otra forma' });
  await user.click(box);
  expect(seen.value).toMatchObject({ rows: [{ same: false }, { same: true }] });
});

it('una escena con peligros entra a la biblioteca con sus puntos y propone la pregunta', async () => {
  const user = userEvent.setup();
  const image = { id: 'nueva', ratio: 1.6, url: '/n.webp', alt: 'Un taller con varios descuidos' };
  const add = vi
    .spyOn(pictures, 'addDrawing')
    .mockResolvedValue(image as Awaited<ReturnType<typeof pictures.addDrawing>>);
  const { seen, onStem } = form('find_image', kindOf('find_image').empty);
  for (const name of ['Taller', 'Almacén', 'Obra', 'Oficina', 'Cocina'])
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Taller' }));
  expect(add).toHaveBeenCalledWith('peligros-taller', image.alt, expect.any(String));
  expect(seen.value).toMatchObject({ image, spots: [{ name: 'Cable pelado en el piso' }, {}, {}] });
  expect(onStem).toHaveBeenCalledExactlyOnceWith(
    'Encuentra los 3 peligros de este lugar: taller.',
    expect.objectContaining({ hint: expect.any(String) }),
  );
  // En cuanto cambia un nombre es suya, y ya no se ofrece reemplazarla
  await user.type(screen.getByLabelText('Nombre del punto 1'), ' roto');
  expect(screen.queryByRole('button', { name: 'Almacén' })).toBeNull();
});

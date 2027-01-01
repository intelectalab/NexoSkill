import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';

import type { Result } from '../api';
import { Player } from '../Player';
import { kinds } from '.';
import type { AnyKind } from './define';

afterEach(cleanup);

const FOLD = 'Errores típicos (opcional)';
const kind = (code: string) => kinds[code] as AnyKind;

function form(code: string, over: object = {}, errors: Record<string, string> = {}) {
  const now: { value: Record<string, unknown> } = { value: {} };
  const { Form, empty } = kind(code);
  function Live() {
    const [value, setValue] = useState<object>({ ...(empty as object), ...over });
    now.value = value as Record<string, unknown>;
    return <Form value={value} onChange={(next) => setValue(next as object)} errors={errors} />;
  }
  render(<Live />);
  return now;
}
const fold = () => screen.getByText(FOLD).closest('details') as HTMLDetailsElement;

it.each([
  'quantity',
  'split_quantity',
  'symbolic',
  'matrix',
  'value_set',
  'interval',
  'time_function',
  'satisfies',
  'tangent',
  'balance',
])('%s: los errores típicos van cerrados y se escriben ahí mismo', async (code) => {
  const now = form(code);
  expect(fold()).not.toHaveAttribute('open');
  expect(now.value.wrong).toBeUndefined();
  await userEvent.click(screen.getByText(FOLD));
  await userEvent.click(within(fold()).getByRole('button', { name: 'Agregar error' }));
  await userEvent.type(within(fold()).getByLabelText('Error 1'), '36');
  await userEvent.type(
    within(fold()).getByLabelText('Retroalimentación de este error'),
    'Falta la raíz',
  );
  expect(now.value.wrong).toEqual([{ formula: '36', message: 'Falta la raíz' }]);
});

it('si algo de ahí está mal o ya había uno, se abre solo; si solo se dibuja, no se ofrece', () => {
  form('quantity', {}, { 'wrong.0.formula': 'Vale lo mismo' });
  expect(fold()).toHaveAttribute('open');
  cleanup();
  form('quantity', { wrong: [{ formula: '36', message: 'Falta la raíz' }] });
  expect(fold()).toHaveAttribute('open');
  cleanup();
  form('time_function', { ask: 'graph' });
  expect(screen.queryByText(FOLD)).toBeNull();
});

it('cada etapa y cada inciso llevan los suyos', async () => {
  const stages = form('multi_stage');
  const [, second] = screen.getAllByText(FOLD);
  await userEvent.click(second as HTMLElement);
  const box = within((second as HTMLElement).closest('details') as HTMLElement);
  await userEvent.click(box.getByRole('button', { name: 'Agregar error' }));
  await userEvent.type(box.getByLabelText('Error 1'), 'r1*2');
  const [one, two] = stages.value.stages as { wrong?: unknown }[];
  expect(one?.wrong).toBeUndefined();
  expect(two?.wrong).toEqual([{ formula: 'r1*2', message: '' }]);
  cleanup();
  form('multi_part');
  expect(screen.getAllByText(FOLD)).toHaveLength(1);
});

it('al cerrar, el mensaje de una etapa sale en esa etapa', () => {
  const result: Result = {
    state: 'PARTIAL',
    fraction: 0.5,
    feedback: ['Revisa la etapa 2.'],
    notes: { s2: 'Elevar no es duplicar.' },
    solution: { stages: ['6', '36'] },
    explanation: 'La general',
  };
  const stage = (id: string, text: string) => ({ id, text, unit: 'none', units: [] });
  render(
    <Player
      kind="multi_stage"
      prompt={{ stem: 'Dos pasos', stages: [stage('s1', 'El doble'), stage('s2', 'Al cuadrado')] }}
      response={{ stages: { s1: { value: '6', unit: '' }, s2: { value: '12', unit: '' } } }}
      result={result}
      onCheck={() => Promise.resolve(result)}
    />,
  );
  const note = screen.getByText('Elevar no es duplicar.');
  expect(note.closest('li')).toHaveTextContent('Al cuadrado');
  expect(screen.getByText('La general')).toBeVisible();
});

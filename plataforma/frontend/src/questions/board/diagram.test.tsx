import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { sounds } from '../../ui/sound';
import type { PieceTold, Result } from '../api';
import { kinds } from '../kinds';
import { Player } from '../Player';
import { setMuted } from '../sounding';
import { StageContext } from '../stage';
import { type Draft, draw, templates, write } from './draft';
import { Editor } from './Editor';

const played: string[] = [];
beforeEach(() => {
  played.length = 0;
  Element.prototype.scrollIntoView = () => undefined;
  setMuted(false);
  for (const name of ['right', 'almost', 'won', 'pop'] as const)
    vi.spyOn(sounds, name).mockImplementation(() => void played.push(name));
});

afterEach(cleanup);

const thing = (id: string, text: string, x: number) => ({
  id,
  type: 'text' as const,
  text,
  x,
  y: 50,
  size: 7,
  turn: 0,
});
const prompt = {
  stem: 'Lleva cada nombre.',
  background: 'white',
  image: null,
  elements: [
    thing('t1', '1', 20),
    thing('t2', '2', 80),
    thing('a', 'Aorta', 40),
    thing('v', 'Vena', 60),
  ],
  items: ['a', 'v'],
  targets: ['t1', 't2'],
  many: false,
};
const correct: Result = {
  state: 'CORRECT',
  fraction: 1,
  feedback: [],
  solution: { places: { a: 't1', v: 't2' } },
  explanation: '',
};

function play(tell: ((piece: string, to: string) => Promise<PieceTold>) | null, over = {}) {
  render(
    <StageContext
      value={{
        record: () => Promise.resolve(''),
        renewAudio: null,
        voice: '',
        ...(tell && { piece: tell }),
      }}
    >
      <Player
        kind="board"
        prompt={{ ...prompt, ...over }}
        response={null}
        result={null}
        onCheck={() => Promise.resolve(correct)}
      />
    </StageContext>,
  );
  const user = userEvent.setup();
  return async (piece: string, to: string) => {
    await user.click(screen.getByRole('button', { name: piece }));
    await user.click(screen.getByRole('button', { name: new RegExp(`^Dejar en: ${to}`) }));
  };
}

it('donde se corrige al momento suena cada pieza, la mala trae su retroalimentación y al terminar suena el logro', async () => {
  const user = userEvent.setup();
  const put = play((piece, to) =>
    Promise.resolve(
      piece === 'a' && to === 't1'
        ? { right: true, feedback: '', hint: '' }
        : {
            right: false,
            feedback: 'Lleva sangre de vuelta.\n\n[[audio:https://x.pe/a.mp3|voz]]',
            hint: 'Mira el color.',
          },
    ),
  );
  await put('Aorta', '1');
  await waitFor(() => expect(played).toEqual(['right']));
  await put('Vena', '1');
  expect(await screen.findByText('«Vena» no va ahí. Puedes cambiarla.')).toBeVisible();
  expect(screen.getByText('Lleva sangre de vuelta.')).toBeVisible();
  expect(screen.getByText('Mira el color.')).toBeVisible();
  expect(document.querySelector('audio')).toHaveAttribute('src', 'https://x.pe/a.mp3');
  expect(played).toEqual(['right', 'almost']);
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  await waitFor(() => expect(played.at(-1)).toBe('won'));
});

it('donde se corrige al final, todas suenan igual y no se dice cuál va', async () => {
  const put = play(null);
  await put('Aorta', '2');
  await put('Vena', '1');
  expect(played).toEqual(['pop', 'pop']);
  expect(screen.queryByText(/no va ahí/)).toBeNull();
});

it('el docente lo apaga en la actividad y el alumno en su pantalla: la pregunta sigue igual', async () => {
  const tell = vi.fn(() => Promise.resolve({ right: false, feedback: 'Por esto.', hint: '' }));
  const put = play(tell, { silent: true });
  expect(screen.queryByRole('switch')).toBeNull();
  await put('Aorta', '2');
  expect(await screen.findByText('Por esto.')).toBeVisible();
  expect(played).toEqual([]);
});

it('el alumno lo apaga y se recuerda', async () => {
  const user = userEvent.setup();
  const put = play(null);
  await user.click(screen.getByRole('switch', { name: 'Con sonido' }));
  expect(screen.getByRole('switch', { name: 'Sin sonido' })).not.toBeChecked();
  await put('Aorta', '2');
  expect(played).toEqual([]);
  expect(localStorage.getItem('sonido-de-actividades')).toBe('no');
});

it('un equipo sin sonido no se cae', () => {
  vi.restoreAllMocks();
  vi.stubGlobal('AudioContext', undefined);
  expect(() => sounds.right()).not.toThrow();
  vi.unstubAllGlobals();
});

function Build({ start, tell }: { start: Draft; tell: (next: Draft) => void }) {
  const [value, setValue] = useState(start);
  return (
    <Editor
      value={value}
      errors={{}}
      onChange={(next) => {
        tell(next);
        setValue(next);
      }}
    />
  );
}
const roles = () =>
  within(screen.getByRole('combobox', { name: '¿Qué hace?' }))
    .getAllByRole('option')
    .map((o) => o.textContent);
const label = (name: string) => screen.getByRole('button', { name });

it('primero se dice qué hará el alumno, y después salen solo los papeles de esa actividad', async () => {
  const user = userEvent.setup();
  const seen = vi.fn<(next: Draft) => void>();
  render(
    <Build
      start={{
        background: 'white',
        image: null,
        elements: [write('Uno', 30, 30, 7), write('Dos', 70, 30, 7)],
      }}
      tell={seen}
    />,
  );
  label('Uno').focus();
  expect(
    await screen.findByText('Primero elige arriba qué tiene que hacer el alumno.'),
  ).toBeVisible();
  await user.click(screen.getByRole('radio', { name: 'Tocar lo correcto' }));
  expect(roles()).toEqual(['Se toca y es correcta', 'Se toca y no es correcta', 'Solo adorna']);
  await user.click(screen.getByRole('radio', { name: 'Arrastrar cada cosa a su lugar' }));
  expect(roles()).toEqual([
    'Se arrastra a su lugar',
    'Es el lugar donde va algo',
    'Se arrastra, pero sobra',
    'Solo adorna',
  ]);
  await user.selectOptions(screen.getByRole('combobox', { name: '¿Qué hace?' }), 'move');
  await user.type(
    screen.getByRole('textbox', { name: 'Retroalimentación de esta pieza' }),
    'Va al otro lado.',
  );
  expect(seen.mock.lastCall?.[0].elements[0]).toMatchObject({
    role: 'move',
    feedback: 'Va al otro lado.',
  });
});

it('cambiar de actividad acomoda los papeles, y una lámina mezclada los muestra todos sin perder ninguno', async () => {
  const user = userEvent.setup();
  const seen = vi.fn<(next: Draft) => void>();
  const mixed = [
    draw('dog', 20, 50, 20, { role: 'correct' }),
    draw('basket', 50, 50, 20, { role: 'target' }),
    draw('cat', 80, 50, 20, { role: 'wrong' }),
  ];
  render(<Build start={{ background: 'white', image: null, elements: mixed }} tell={seen} />);
  expect(screen.getByText(/Esta lámina mezcla/)).toBeVisible();
  label('Perro').focus();
  await waitFor(() => expect(roles()).toHaveLength(5));
  await user.click(screen.getByRole('radio', { name: 'Arrastrar cada cosa a su lugar' }));
  expect(seen.mock.lastCall?.[0].elements.map((e) => e.role)).toEqual(['move', 'target', 'wrong']);
  await user.click(screen.getByRole('radio', { name: 'Tocar lo correcto' }));
  expect(seen.mock.lastCall?.[0].elements.map((e) => e.role)).toEqual([
    'correct',
    'decor',
    'wrong',
  ]);
});

it('la plantilla «Rotular un diagrama» trae cuatro sitios y cuatro nombres, y pide la foto', async () => {
  const user = userEvent.setup();
  expect(templates).toHaveLength(6);
  const seen = vi.fn<(next: Draft) => void>();
  render(<Build start={{ background: 'white', image: null, elements: [] }} tell={seen} />);
  await user.click(screen.getByRole('button', { name: 'Rotular un diagrama' }));
  const { elements } = seen.mock.lastCall?.[0] as Draft;
  expect(elements.filter((e) => e.role === 'target')).toHaveLength(4);
  expect(
    elements.filter((e) => e.role === 'move').every((e) => elements.some((x) => x.key === e.to)),
  ).toBe(true);
  expect(screen.getByRole('group', { name: 'Ahora elige tu foto' })).toBeVisible();
  expect(screen.getByText('8 de 40 cosas en la lámina.')).toBeVisible();
});

it('el límite de 40 se avisa antes de llegar', () => {
  const many = Array.from({ length: 36 }, (_, i) => draw('dog', i, i, 12));
  render(<Build start={{ background: 'white', image: null, elements: many }} tell={vi.fn()} />);
  expect(screen.getByText(/Solo caben 4 más. Si necesitas más, divídela/)).toBeVisible();
});

it('los dos tipos que rotulan dicen en qué se diferencian', () => {
  const { Form, empty } = kinds.label_image as NonNullable<(typeof kinds)[string]>;
  render(<Form value={empty} onChange={vi.fn()} errors={{}} />);
  expect(screen.getByText(/usa «Lámina interactiva»/)).toBeVisible();
});

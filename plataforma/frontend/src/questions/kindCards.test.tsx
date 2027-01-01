import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { AddDialog } from '../courses/AddDialog';
import { KindCards } from './KindCards';
import { groups, kinds } from './kinds';
import { hasTemplate } from './import/template';

/** Lo que contesta el servidor. */
let answer: { sheet: string[]; locked: Record<string, string> };
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  answer = { sheet: ['single', 'tf'], locked: {} };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith('/questions/kinds')
          ? new Response(JSON.stringify({ data: answer }), {
              headers: { 'Content-Type': 'application/json' },
            })
          : new Response('{}', { status: 404 }),
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const all = Object.keys(kinds);
const played = all.filter((code) => kinds[code]?.Play !== undefined);
const nameOf = (code: string) => kinds[code]?.name ?? '';
const card = (code: string) =>
  within(
    screen.getByRole('button', { name: `Probar: ${nameOf(code)}` }).closest('li') as HTMLElement,
  );
const creatable = () => screen.queryAllByRole('button', { name: /^Crear: / });

it('desde una actividad salen todos, sin ninguno apagado, y cada uno dice dónde va', () => {
  render(<KindCards heading="h2" onCreate={vi.fn()} />);
  expect(creatable()).toHaveLength(all.length);
  expect(screen.getAllByText(/^Va en Actividad interactiva/)).toHaveLength(played.length);
  expect(screen.getAllByText(/^Va en cualquiera/)).toHaveLength(all.length - played.length);
});

it('desde un cuestionario con nota, los que no ponen nota se ven con el motivo; al corregir al momento se crean', () => {
  const view = render(<KindCards heading="h2" games={false} onCreate={vi.fn()} />);
  const why = 'Este tipo no pone nota. Va en una Actividad interactiva.';
  expect(screen.getAllByText(why)).toHaveLength(played.length);
  expect(creatable()).toHaveLength(all.length - played.length);
  // El motivo se oye al llegar a la tarjeta con el teclado
  expect(
    screen.getByRole('button', { name: `Probar: ${nameOf('memory_pairs')}` }),
  ).toHaveAccessibleDescription(why);
  view.rerender(<KindCards heading="h2" games onCreate={vi.fn()} />);
  expect(screen.queryByText(why)).toBeNull();
  expect(creatable()).toHaveLength(all.length);
});

it('el filtro deja solo los que van en cuestionario', async () => {
  const user = userEvent.setup();
  render(<KindCards heading="h2" onCreate={vi.fn()} />);
  const only = screen.getByRole('button', { name: 'Solo los que van en cuestionario' });
  await user.click(only);
  expect(only).toHaveAttribute('aria-pressed', 'true');
  expect(creatable()).toHaveLength(all.length - played.length);
  for (const code of played)
    expect(screen.queryByRole('button', { name: `Probar: ${nameOf(code)}` })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Todos' }));
  expect(creatable()).toHaveLength(all.length);
});

it('lo que el plan no trae sale con candado y su motivo, y no se puede crear', async () => {
  const why = 'Tu plan no incluye «Juegos». Lo que ya tienes sigue igual.';
  answer.locked = { crossword: why, wordsearch: why };
  render(<KindCards heading="h2" onCreate={vi.fn()} />);
  expect(await screen.findAllByText(why)).toHaveLength(2);
  expect(card('crossword').queryByRole('button', { name: /^Crear/ })).toBeNull();
  expect(card('crossword').getByRole('button', { name: /^Probar/ })).toBeEnabled();
  expect(card('single').getByRole('button', { name: /^Crear/ })).toBeEnabled();
});

it('cada tarjeta ofrece las vías de su tipo, con el formato en el nombre', async () => {
  render(<KindCards heading="h2" onCreate={vi.fn()} />);
  expect(
    await screen.findByRole('link', {
      name: `Plantilla de Excel (.xlsx): ${nameOf('single')}`,
    }),
  ).toHaveAttribute('href', expect.stringContaining('/questions/import/template?kind=single'));
  expect(
    card('single').getByRole('button', { name: /^Plantilla para IA \(\.json\)/ }),
  ).toBeVisible();
  const other = 'Este tipo solo se trae por IA o se crea aquí.';
  expect(card('matrix').getByText(other)).toBeVisible();
  expect(card('matrix').queryByRole('link')).toBeNull();
  // Uno con audio no tiene plantilla para IA: no se promete
  expect(card('dictation').getByText('Este tipo solo se crea aquí.')).toBeVisible();
  expect(screen.getAllByText(other)).toHaveLength(
    all.filter((code) => hasTemplate(kinds[code] as never) && !answer.sheet.includes(code)).length,
  );
});

it('la cabecera ofrece la plantilla mixta de Excel y la de Word, y nada se bloquea si el servidor no contesta', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('{}', { status: 500 }))),
  );
  render(<KindCards heading="h2" onCreate={vi.fn()} />);
  expect(screen.getByRole('link', { name: 'plantilla de Excel' })).toHaveAttribute(
    'href',
    expect.stringMatching(/\/questions\/import\/template$/),
  );
  expect(screen.getByRole('link', { name: 'plantilla de Word' })).toHaveAttribute(
    'href',
    expect.stringContaining('format=docx'),
  );
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(creatable()).toHaveLength(all.length);
});

it('al agregar un juego al curso, el que no trae el plan tampoco abre el formulario', async () => {
  const user = userEvent.setup();
  answer.locked = { crossword: 'Tu plan no incluye «Juegos».' };
  const onGame = vi.fn();
  render(
    <AddDialog
      section="Hoy"
      level="SCHOOL"
      taken={[]}
      onPick={vi.fn()}
      onGame={onGame}
      onClose={vi.fn()}
    />,
  );
  const locked = await screen.findByRole('button', { name: /Tu plan no incluye «Juegos»/ });
  expect(locked).toHaveAttribute('aria-disabled', 'true');
  await user.click(locked);
  expect(onGame).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: new RegExp(`^${nameOf('wordsearch')}`) }));
  expect(onGame).toHaveBeenCalledWith('wordsearch');
});

it('los grupos con candado del servidor siguen siendo los del catálogo', () => {
  // El servidor tiene su lista (KindCatalog); una prueba de allá la compara con esta foto
  const of = (name: string) => Object.keys(groups.find((g) => g.name === name)?.kinds ?? {});
  expect([...of('Juegos que enseñan'), ...of('Explorar y decidir')].sort()).toEqual(
    [
      'drag_classify',
      'mark_words',
      'crossword',
      'wordsearch',
      'memory_pairs',
      'recall_cards',
      'time_attack',
      'word_wheel',
      'puzzle',
      'branched_story',
      'paused_scene',
      'find_image',
      'compare_slider',
      'timeline',
      'build_chart',
      'board',
    ].sort(),
  );
  expect(of('Salud y trabajo').sort()).toEqual(
    [
      'hotspot',
      'trace_mark',
      'heart_sound',
      'trace_measure',
      'branched_clinical',
      'slider_lab',
    ].sort(),
  );
});

it('«video quiz», «rosco» y «puzzle» se encuentran al añadir una actividad', async () => {
  const user = userEvent.setup();
  render(
    <AddDialog
      section="Uno"
      level="SCHOOL"
      taken={[]}
      onPick={vi.fn()}
      onGame={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const search = screen.getByRole('searchbox');
  for (const [words, name] of [
    ['Video Quiz', /^Video/],
    ['rosco', /^Ruleta de palabras/],
    ['puzzle', /^Rompecabezas/],
  ] as const) {
    await user.clear(search);
    await user.type(search, words);
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  }
});

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KidsHome } from '../KidsHome';
import type { Progress } from './api';
import { traces } from './traces';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let progress: Progress;
let finish: () => Response;
let spoken: string[];
const sent: unknown[] = [];

beforeEach(() => {
  sent.length = 0;
  spoken = [];
  progress = {
    age_group: 0,
    room: 'Sala Amarilla',
    results: [{ world: 'let', stop: 2, stars: 2 }],
    stickers: ['cat'],
    today: [
      { world: 'num', stop: 1, due_on: '2026-12-29', done: false },
      { world: 'let', stop: 2, due_on: '2026-12-29', done: true },
    ],
  };
  finish = () =>
    json({
      data: {
        stars: 2,
        sticker: 'fish',
        progress: {
          ...progress,
          results: [...progress.results, { world: 'num', stop: 1, stars: 2 }],
          stickers: ['cat', 'fish'],
        },
      },
    });
  history.replaceState(null, '', '/');
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      constructor(readonly text: string) {}
    },
  );
  vi.stubGlobal('speechSynthesis', {
    cancel: () => undefined,
    speak: ({ text }: { text: string }) => spoken.push(text),
  });
  vi.stubGlobal('scrollTo', () => undefined);
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      if (url.endsWith('/time'))
        return Promise.resolve(json({ data: { limit: 20, minutes: 1, over: false } }));
      sent.push(JSON.parse(init.body as string));
      return Promise.resolve(finish());
    }
    const body = {
      '/api/v1/learn/games': progress,
      '/api/v1/learn/courses': [
        { id: 'c1', title: 'Matemática', world: 3, stars: { got: 3, of: 3 } },
      ],
      '/api/v1/learn/courses/spoken': [{ id: 'n', text: 'Mañana trae una hoja seca' }],
    }[url];
    return body
      ? Promise.resolve(json({ data: body }))
      : Promise.reject(new Error(`Sin respuesta: ${url}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const me = {
  id: 'k',
  first_name: 'Killa',
  last_name: 'Q',
  email: null,
  role: 'STUDENT' as const,
  min_password: 8,
  child: true,
  drawing: 'llama',
};
const open = (path = '/') => {
  history.replaceState(null, '', path);
  return render(
    <KidsHome
      me={me as unknown as Parameters<typeof KidsHome>[0]['me']}
      institution={{ name: 'Jardín Los Colibríes', logo: null }}
      onLeave={() => undefined}
    />,
  );
};
const button = (name: string | RegExp) => screen.findByRole('button', { name });

it('el inicio muestra su sala, sus clases, los juegos de hoy y las cuatro puertas', async () => {
  open();
  expect(await screen.findByRole('heading', { name: '¡Hola, Killa!' })).toBeInTheDocument();
  expect(screen.getByText('Sala Amarilla')).toBeInTheDocument();
  // Las de sus clases y las de los juegos
  expect(await screen.findByText('5 estrellas')).toBeInTheDocument();
  expect(await button(/Matemática/)).toHaveTextContent('terminado');
  expect(await button(/^Letras/)).toHaveTextContent('terminado');
  expect(await button(/^Números/)).not.toHaveTextContent('terminado');
  for (const door of [/^Jugar/, /^Avisos\s*1/, /^Mi camino/, /^Mi álbum\s*1/])
    expect(await button(door)).toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();

  await userEvent.click(await button(/^Avisos/));
  await userEvent.click(await button(/hoja seca/));
  expect(spoken.at(-1)).toBe('Mañana trae una hoja seca');
});

it('sin juegos asignados puede jugar lo que quiera', async () => {
  progress.today = [];
  open();
  expect(await screen.findByText('Hoy puedes jugar lo que quieras.')).toBeInTheDocument();
});

it('cuenta, se equivoca, prueba otra vez y gana su figurita', async () => {
  open('/jugar/num/1');
  for (let round = 1; round <= 4; round++) {
    const asked = await screen.findByRole('heading', { name: /^¿Cuánt/ });
    // La voz arranca justo después de pintar la pregunta
    await vi.waitFor(() => expect(spoken.at(-1)).toBe(asked.textContent));
    const main = within(screen.getByRole('main'));
    const count = screen.getByRole('main').querySelectorAll('img').length;
    if (round === 1) {
      const wrong = main
        .getAllByRole('button')
        .filter((b) => /^\d$/.test(b.textContent) && b.textContent !== String(count));
      await userEvent.click(wrong[0] as HTMLElement);
      expect(screen.getByRole('status')).toHaveTextContent('Casi. Prueba otra vez.');
      expect(wrong[0]).toBeDisabled();
    }
    await userEvent.click(main.getByRole('button', { name: String(count) }));
    expect(screen.getByRole('status')).toHaveTextContent('¡Muy bien!');
    await userEvent.click(await button('Seguir'));
  }
  expect(await screen.findByRole('heading', { name: '¡Lo lograste!' })).toBeInTheDocument();
  // El navegador solo cuenta los tropiezos; las estrellas las pone el servidor
  expect(sent).toEqual([{ world: 'num', stop: 1, slips: 1 }]);
  expect(screen.getByRole('img', { name: '2 de 3 estrellas' })).toBeInTheDocument();
  expect(screen.getByText('pez')).toBeInTheDocument();

  await userEvent.click(await button('Siguiente juego'));
  expect(location.pathname).toBe('/jugar/num/2');
  expect(await screen.findByRole('heading', { name: /^Toca donde hay/ })).toBeInTheDocument();
});

it('escribe con el dedo, o tocando «Ayúdame»', async () => {
  open('/jugar/num/3');
  const sheet = await screen.findByRole('img', { name: /con tu dedo/ });
  const glyph = (/Escribe (\S)/.exec(sheet.getAttribute('aria-label') ?? '')?.[1] ??
    '1') as keyof typeof traces;
  sheet.setPointerCapture = () => undefined;
  sheet.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
  // Pasar por encima sin tocar no escribe
  const [first] = traces[glyph][0] ?? [];
  fireEvent.pointerMove(sheet, { clientX: first?.[0], clientY: first?.[1] });
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  for (const stroke of traces[glyph]) {
    stroke.forEach(([clientX, clientY], i) =>
      fireEvent(
        sheet,
        new MouseEvent(i === 0 ? 'pointerdown' : 'pointermove', {
          clientX,
          clientY,
          bubbles: true,
        }),
      ),
    );
    fireEvent.pointerUp(sheet);
  }
  expect(screen.getByRole('status')).toHaveTextContent('¡Muy bien!');
  await userEvent.click(await button('Seguir'));
  while (screen.queryByRole('button', { name: 'Ayúdame' }))
    await userEvent.click(screen.getByRole('button', { name: 'Ayúdame' }));
  expect(screen.getByRole('status')).toHaveTextContent('¡Muy bien!');
});

it('si no se guardó, lo dice y deja probar otra vez sin jugar de nuevo', async () => {
  const good = finish;
  finish = () => json({ code: 'ERROR', message: 'x' }, 500);
  open('/jugar/let/2');
  for (let round = 0; round < 3; round++) {
    await button('Ayúdame');
    while (screen.queryByRole('button', { name: 'Ayúdame' }))
      await userEvent.click(screen.getByRole('button', { name: 'Ayúdame' }));
    await userEvent.click(await button('Seguir'));
  }
  expect(await screen.findByRole('alert')).toHaveTextContent('No se guardó');
  finish = good;
  await userEvent.click(await button('Otra vez'));
  expect(await screen.findByRole('heading', { name: '¡Lo lograste!' })).toBeInTheDocument();
});

it('una parada se abre al terminar la anterior', async () => {
  open('/jugar/num');
  const second = await button('Juego 2, cerrado');
  await userEvent.click(second);
  expect(spoken.at(-1)).toBe('Primero termina el juego anterior.');
  expect(location.pathname).toBe('/jugar/num');
  await userEvent.click(await button('Juego 1'));
  expect(location.pathname).toBe('/jugar/num/1');
});

it('el álbum enseña las ganadas y deja en sombra las que faltan', async () => {
  open('/album');
  expect(await screen.findByText('1 de 18')).toBeInTheDocument();
  await userEvent.click(await button('gato'));
  expect(spoken.at(-1)).toBe('gato');
  expect(screen.getAllByRole('button', { name: 'Figurita por ganar' })).toHaveLength(17);
});

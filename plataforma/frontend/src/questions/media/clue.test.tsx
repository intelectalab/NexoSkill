import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ComponentType, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Image } from '../images';
import { kinds } from '../kinds';
import { bare, readClip, tells } from './clue';
import { ClipButtons } from './ClueView';

type Props = Record<string, unknown>;
const image = (alt: string, more: Partial<Image> = {}): Image => ({
  id: alt,
  ratio: 1.5,
  url: `/fotos/${alt}`,
  alt,
  author: 'Rosa',
  license: 'CC_BY',
  source: 'https://ejemplo.test/foto',
  ...more,
});

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          url.includes('/free/open')
            ? { data: { open: false } }
            : { data: [image('Un puma')], meta: { total: 1, page: 1, pages: 1 } },
        ),
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function form(code: string, start: unknown = kinds[code]?.empty) {
  const seen: { value: unknown } = { value: start };
  const Form = kinds[code]?.Form as unknown as ComponentType<Props>;
  function Live() {
    const [value, setValue] = useState(start);
    seen.value = value;
    return <Form value={value} onChange={setValue} errors={{}} />;
  }
  render(<Live />);
  return seen;
}
function answer(code: string, prompt: unknown) {
  const Answer = kinds[code]?.Answer as unknown as ComponentType<Props>;
  const seen: { value: unknown } = { value: null };
  function Live() {
    const [value, setValue] = useState<unknown>(kinds[code]?.start?.(prompt) ?? null);
    seen.value = value;
    return (
      <Answer prompt={prompt} value={value} onChange={setValue} disabled={false} discarded={[]} />
    );
  }
  render(<Live />);
  return seen;
}

it('reconoce un audio y un video por su dirección, y nada más', () => {
  expect(readClip('https://a.test/x.MP3?v=1')).toEqual({
    audio: { url: 'https://a.test/x.MP3?v=1' },
  });
  expect(readClip(' https://youtu.be/abcdefghijk ')).toEqual({
    video: { url: 'https://youtu.be/abcdefghijk' },
  });
  for (const bad of ['http://a.test/x.mp3', 'https://a.test/pagina', 'x.mp3', '<iframe>'])
    expect(readClip(bad)).toBeNull();
});

it('sabe si un texto dice la respuesta, sin confundir la eñe', () => {
  expect(bare('ÁRBOL Ñandú')).toBe('arbol ñandu');
  expect(tells('Dos Púmas al sol', 'puma')).toBe(true);
  expect(tells('foto-puma.mp3', 'puma')).toBe(true);
  expect(tells('Un año nuevo', 'ano')).toBe(false);
  expect(tells('Una rosa', 'Ros')).toBe(false);
  expect(tells('Algo', '')).toBe(false);
});

describe('en el formulario', () => {
  it('una pista lleva imagen; si su descripción dice la palabra, avisa y deja escribir otra', async () => {
    const user = userEvent.setup();
    const seen = form('wordsearch', {
      words: [
        { word: 'puma', clue: '' },
        { word: 'llama', clue: '' },
      ],
    });
    await user.click(
      screen.getByRole('button', { name: 'Agregar imagen, audio o video: Pista 1 (opcional)' }),
    );
    const tools = screen.getByRole('group', { name: /^Imagen, audio o video/ });
    await user.click(within(tools).getByRole('button', { name: 'Imagen' }));
    await user.click(await screen.findByRole('tab', { name: 'Mis imágenes' }));
    await user.click(await screen.findByRole('button', { name: 'Usar: Un puma' }));
    const say = screen.getByLabelText('Qué se ve, sin decir la respuesta');
    expect(say).toHaveAccessibleDescription(/dice la respuesta/);
    await user.type(say, 'Un felino');
    expect((seen.value as { words: Props[] }).words).toEqual([
      { word: 'puma', clue: '', media: { image: expect.objectContaining({ say: 'Un felino' }) } },
      { word: 'llama', clue: '' },
    ]);
    await user.click(screen.getByRole('button', { name: /^Quitar imagen/ }));
    expect((seen.value as { words: Props[] }).words[0]).toEqual({ word: 'puma', clue: '' });
  });

  it('un enlace se agrega con Enter, y avisa si su dirección dice la respuesta', async () => {
    const user = userEvent.setup();
    const seen = form('crossword', {
      words: [
        { answer: 'puma', clue: 'x' },
        { answer: 'llama', clue: 'y' },
        { answer: 'pluma', clue: 'z' },
      ],
    });
    await user.click(
      screen.getByRole('button', { name: 'Agregar imagen, audio o video: Pista 1' }),
    );
    await user.click(screen.getByRole('button', { name: 'Pegar un enlace' }));
    await user.type(
      screen.getByLabelText('Enlace del audio o del video'),
      'https://a.test/x{Enter}',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('no se puede oír ni ver');
    await user.clear(screen.getByLabelText('Enlace del audio o del video'));
    await user.type(
      screen.getByLabelText('Enlace del audio o del video'),
      'https://a.test/puma.mp3{Enter}',
    );
    expect((seen.value as { words: Props[] }).words[0]).toEqual({
      answer: 'puma',
      clue: 'x',
      media: { audio: { url: 'https://a.test/puma.mp3' } },
    });
    expect(screen.getByText(/La dirección de este enlace dice la respuesta/)).toBeInTheDocument();
  });

  it('clasificar: los de texto se escriben juntos, y uno con imagen va aparte', async () => {
    const user = userEvent.setup();
    const seen = form('drag_classify', {
      groups: [
        { name: 'A', items: ['uno'] },
        { name: 'B', items: ['dos'] },
      ],
    });
    await user.click(
      screen.getAllByRole('button', { name: 'Agregar uno con imagen, audio o video' })[0] as never,
    );
    await user.type(screen.getByLabelText('Elemento con imagen, audio o video 1'), 'foto');
    await user.type(screen.getByLabelText(/uno por línea \(grupo 1\)/), '{Enter}más');
    expect((seen.value as { groups: Props[] }).groups[0]?.items).toEqual([
      'uno',
      'más',
      { text: 'foto' },
    ]);
  });
});

describe('al responder', () => {
  const media = {
    image: image('Un felino'),
    audio: { id: 'a', url: '/sonido' },
    video: { url: 'https://youtu.be/abcdefghijk' },
  };

  it('en la sopa, la pista se ve con su crédito, se oye y se abre su video', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    answer('wordsearch', {
      grid: ['PUMA', 'XXXX', 'XXXX', 'XXXX'],
      clues: [{ id: 'c1', text: '', length: 4, shown: false, media }],
    });
    expect(screen.getByRole('img', { name: 'Un felino' })).toBeInTheDocument();
    expect(screen.getByText(/Rosa/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Escuchar: Un felino' }));
    expect(play).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Ver video: Un felino' }));
    expect(screen.getByRole('dialog', { name: 'Un felino' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ver el video/ })).toBeInTheDocument();
  });

  it('una ficha con imagen o sonido se mueve igual, y oírla no la mueve', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const seen = answer('match', {
      left: [{ id: 'l1', text: 'Uno' }],
      right: [
        { id: 'r1', text: '', media: { audio: media.audio } },
        { id: 'r2', text: '', media: { image: media.image } },
      ],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Escuchar: Audio 1' }));
    expect(seen.value).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Audio 1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Uno: vacío' }));
    expect(seen.value).toEqual({ pairs: { l1: 'r1' } });
    expect(screen.getByRole('button', { name: 'Uno: Audio 1' })).toBeInTheDocument();
    expect(screen.getByText('De quién son las imágenes:')).toBeInTheDocument();
  });

  it('ordenar nombra cada imagen por lo que se ve', async () => {
    const seen = answer('order', {
      items: [
        { id: 'a', text: '', media: { image: image('La nube') } },
        { id: 'b', text: 'Lluvia' },
        { id: 'c', text: 'Río' },
      ],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Bajar: La nube' }));
    expect(seen.value).toEqual({ sequence: ['b', 'a', 'c'] });
  });

  it('lo que todavía no se guardó no se puede oír', () => {
    render(<ClipButtons media={{ audio: { id: 'x' } }} label="Pista" />);
    expect(screen.getByRole('button', { name: 'Escuchar: Pista' })).toBeDisabled();
  });
});

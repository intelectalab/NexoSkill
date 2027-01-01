import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { plain } from '../../ui/plain';
import { RichText } from '../../ui/RichText';
import { readLinked } from '../../ui/text/linked';
import { readBlocks } from '../../ui/text/read';
import { allSites } from '../../ui/text/sites';
import { learnerTools, TextToolsContext } from '../../ui/text/upload';
import { writeBlock } from '../../ui/text/write';
import { hasMedia, joined, split } from './said';
import { SaidField } from './SaidField';
import { SaidText } from './SaidText';

const ID = '01234567-89ab-7def-8123-456789abcdef';
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(cleanup);

it('separa lo escrito de lo que lleva, y lo vuelve a juntar letra por letra', () => {
  for (const said of [
    '',
    'Faltó dividir entre 2.',
    'Con renglones\n\nsueltos\n',
    '2 * 3 = 6 y - no es una lista',
    `Oye.\n\n[[audio:${ID}|voz.mp3]]`,
    `[[video:https://youtu.be/abcdefghijk]]\n\n![Un mapa](imagen:${ID} mediana centro)`,
    `Un espacio al final \n\n[[audio:https://x.pe/a.mp3|a]]`,
  ]) {
    const { text, media } = split(said);
    expect(joined(text, media)).toBe(said);
  }
  expect(split(`Oye.\n\n[[audio:${ID}|voz.mp3]]`).text).toBe('Oye.');
  expect(hasMedia('Solo texto')).toBe(false);
});

it('un video subido y un audio enlazado se guardan con las marcas de siempre y se leen igual', () => {
  for (const text of [`[[video:${ID}|clase.mp4]]`, '[[audio:https://x.pe/a.mp3|a]]']) {
    const block = readBlocks(text)[0]?.block;
    expect(block && writeBlock(block)).toBe(text);
  }
  expect(plain(`Oye.\n\n[[video:${ID}|clase]]`)).toBe('Oye.\nclase');
});

it('un enlace se reconoce por lo que es, y uno que no se puede mostrar se rechaza', () => {
  const read = (url: string) => readLinked(url, allSites);
  expect(read('https://cdn.pe/voz%20de%20ana.mp3?x=1')).toEqual({
    type: 'audio',
    id: 'https://cdn.pe/voz%20de%20ana.mp3?x=1',
    name: 'voz de ana',
  });
  expect(read('https://youtu.be/abcdefghijk')?.type).toBe('video');
  expect(read('https://drive.google.com/file/d/abc123/view')?.type).toBe('site');
  expect(read('http://cdn.pe/voz.mp3')).toBeNull();
  expect(read('https://cdn.pe/pagina')).toBeNull();
  expect(read('https://ana@cdn.pe/voz.mp3')).toBeNull();
});

it('se muestra como texto de siempre y, si lleva un audio, con su reproductor y su nombre', () => {
  const { container } = render(
    <SaidText text={`Usa \\(x\\) y **esto**.\n\n[[audio:${ID}|voz.mp3]]`} />,
  );
  expect(screen.getByText('esto').tagName).toBe('STRONG');
  const audio = container.querySelector('audio');
  expect(audio).toHaveAttribute('src', expect.stringContaining(`/text-files/${ID}`));
  expect(audio).toHaveAccessibleName('voz.mp3');
});

it('la general también acepta los dos', () => {
  const { container } = render(
    <RichText text={`[[video:${ID}|clase]]\n\n[[audio:https://x.pe/a.mp3|a]]`} />,
  );
  expect(container.querySelector('video')).toHaveAccessibleName('clase');
  expect(container.querySelector('audio')).toHaveAttribute('src', 'https://x.pe/a.mp3');
});

it('el docente escribe, enlaza un audio, sube otro y quita el primero', async () => {
  const user = userEvent.setup();
  const upload = vi.fn(() =>
    Promise.resolve({ id: ID, name: 'voz.mp3', status: 'CLEAN' as const }),
  );
  const seen = vi.fn();
  function Field() {
    const [value, setValue] = useState('');
    return (
      <SaidField
        label="Retroalimentación"
        hint="Opcional."
        value={value}
        onChange={(next) => {
          seen(next);
          setValue(next);
        }}
      />
    );
  }
  render(
    <TextToolsContext value={{ ...learnerTools, upload }}>
      <Field />
    </TextToolsContext>,
  );
  await user.type(screen.getByRole('textbox', { name: 'Retroalimentación' }), 'Oye esto.');
  await user.click(screen.getByRole('button', { name: 'Agregar audio, video o imagen' }));
  expect(screen.getByText('¿Mucho audio? Enlázalo y no ocupa tu espacio.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Enlazar' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Enlazar un audio o un video' }));
  await user.type(dialog.getByRole('textbox', { name: 'Enlace' }), 'https://x.pe/a.mp3');
  await user.click(dialog.getByRole('button', { name: 'Guardar' }));
  expect(seen).toHaveBeenLastCalledWith('Oye esto.\n\n[[audio:https://x.pe/a.mp3|a]]');

  await user.click(screen.getByRole('button', { name: 'Agregar audio, video o imagen' }));
  await user.upload(
    screen.getByLabelText('Subir audio', { selector: 'input' }),
    new File(['x'], 'voz.mp3', { type: 'audio/mpeg' }),
  );
  expect(seen).toHaveBeenLastCalledWith(
    `Oye esto.\n\n[[audio:https://x.pe/a.mp3|a]]\n\n[[audio:${ID}|voz.mp3]]`,
  );
  await user.click(screen.getByRole('button', { name: 'Quitar: a' }));
  expect(seen).toHaveBeenLastCalledWith(`Oye esto.\n\n[[audio:${ID}|voz.mp3]]`);
});

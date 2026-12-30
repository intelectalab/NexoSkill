import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ImageDialog } from './ImageDialog';
import { type TextTools, TextToolsContext } from './upload';

const revoked = vi.fn<(url: string) => void>();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  URL.createObjectURL = (file) => `blob:${(file as File).name}`;
  URL.revokeObjectURL = revoked;
});
afterEach(() => {
  cleanup();
  revoked.mockClear();
});

it('se ve el archivo recién elegido, y al subirlo se dice cuál es', async () => {
  const user = userEvent.setup();
  const tools: TextTools = {
    upload: () => new Promise(() => undefined),
    library: null,
    bring: null,
    copy: () => Promise.reject(new Error('x')),
  };
  const view = render(
    <TextToolsContext value={tools}>
      <ImageDialog editing={null} dropped={null} onDone={vi.fn()} onClose={vi.fn()} />
    </TextToolsContext>,
  );
  const thumb = () => view.baseElement.querySelector('img[src^="blob:"]')?.getAttribute('src');
  const pick = (name: string) =>
    user.upload(
      view.baseElement.querySelector('input[type=file]') as HTMLInputElement,
      new File(['x'], name, { type: 'image/png' }),
    );
  await pick('a.png');
  expect(thumb()).toBe('blob:a.png');
  await pick('b.png');
  expect(thumb()).toBe('blob:b.png');
  expect(revoked.mock.calls).toEqual([['blob:a.png']]);

  await user.type(screen.getByRole('textbox', { name: /Qué se ve/ }), 'La fachada');
  await user.click(screen.getByRole('button', { name: 'Insertar' }));
  expect(await screen.findByRole('button', { name: 'Subiendo b.png…' })).toBeDisabled();
  view.unmount();
  expect(revoked).toHaveBeenLastCalledWith('blob:b.png');
});

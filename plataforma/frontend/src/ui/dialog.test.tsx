import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Button } from './Button';
import { Cancel } from './Cancel';
import { Dialog } from './Dialog';
import { Head, PageActions, PageNote, PageTitle } from './PageTitle';

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

const open = (onClose: () => void) =>
  render(
    <Dialog title="Nuevo alumno" onClose={onClose}>
      <label>
        Nombre <input />
      </label>
      <label>
        Buscar <input type="search" />
      </label>
      <Cancel onClose={onClose} />
    </Dialog>,
  );

it('sin nada escrito se cierra con su botón, con Escape, tocando fuera y con Cancelar', async () => {
  const onClose = vi.fn();
  open(onClose);
  const dialog = screen.getByRole('dialog');
  expect(screen.getByLabelText('Nombre')).toHaveFocus();
  await userEvent.type(screen.getByLabelText('Buscar'), 'ana');
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  fireEvent.pointerDown(dialog);
  fireEvent.click(dialog);
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(onClose).toHaveBeenCalledTimes(4);
  // Soltar fuera lo que se empezó dentro no la cierra
  fireEvent.pointerDown(screen.getByLabelText('Nombre'));
  fireEvent.click(dialog);
  expect(onClose).toHaveBeenCalledTimes(4);
});

it('con algo escrito pregunta antes de descartar', async () => {
  const onClose = vi.fn();
  open(onClose);
  await userEvent.type(screen.getByLabelText('Nombre'), 'Ana');
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(onClose).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
  expect(screen.getByLabelText('Nombre')).toHaveValue('Ana');
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
  expect(onClose).toHaveBeenCalledOnce();
});

it('un botón apagado dice por qué, y al tocar el motivo se llega al campo que falta', async () => {
  const page = (level: string) => (
    <form>
      <label>
        Nivel <input />
      </label>
      <Button
        disabled={level === ''}
        reason={level === '' && 'Falta elegir el nivel.'}
        needs="Nivel"
      >
        Guardar
      </Button>
    </form>
  );
  const view = render(page(''));
  const save = screen.getByRole('button', { name: 'Guardar' });
  expect(save).toHaveAccessibleDescription('Falta elegir el nivel.');
  HTMLElement.prototype.scrollIntoView = vi.fn();
  await userEvent.click(screen.getByRole('button', { name: 'Falta elegir el nivel.' }));
  await waitFor(() => expect(screen.getByLabelText('Nivel')).toHaveFocus());
  view.rerender(page('2'));
  expect(screen.queryByText('Falta elegir el nivel.')).toBeNull();
  expect(screen.getByRole('button', { name: 'Guardar' })).toBe(save);
});

it('la nota y los botones de una pantalla van en la fila de su título, y sin ella en su lugar', () => {
  const inside = (
    <section>
      <PageNote>Descuentos con un código.</PageNote>
      <PageActions>
        <Button>Crear un cupón</Button>
      </PageActions>
    </section>
  );
  const view = render(
    <Head>
      <PageTitle>Cupones</PageTitle>
      {inside}
    </Head>,
  );
  const row = screen.getByRole('heading', { level: 1, name: 'Cupones' }).closest('.flex-wrap');
  expect(row).toContainElement(screen.getByRole('button', { name: 'Crear un cupón' }));
  expect(row).toHaveTextContent('Descuentos con un código.');
  view.unmount();
  render(inside);
  expect(screen.getByRole('button', { name: 'Crear un cupón' })).toBeInTheDocument();
});

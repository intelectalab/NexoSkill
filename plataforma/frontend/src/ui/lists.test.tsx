import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PersonPicker } from '../courses/PersonPicker';
import { Bell } from '../notices/Bell';
import { Messages } from '../messages/Messages';
import { Cut } from './Cut';

const answers: Record<string, unknown> = {};
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(new Response(JSON.stringify(answers[url.replace('/api/v1', '')]))),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('una lista cortada lo dice con el total de verdad, y una entera no dice nada', () => {
  const { container, rerender } = render(<Cut shown={200} total={437} narrows />);
  expect(container).toHaveTextContent('Se muestran los primeros 200 de 437. Acota la búsqueda.');
  rerender(<Cut shown={50} total={1200} last />);
  expect(container).toHaveTextContent(/^Se muestran los últimos 50 de 1,?200\.$/);
  rerender(<Cut shown={3} total={3} narrows />);
  expect(container).toBeEmptyDOMElement();
  rerender(<Cut shown={3} total={undefined} />);
  expect(container).toBeEmptyDOMElement();
});

it('al buscar a alguien dice si hay más de los que se ven', async () => {
  answers['/course-people?role=STUDENT&q=quispe'] = {
    data: [{ id: 's', first_name: 'Ana', last_name: 'Quispe', email: 'a@a.test', code: null }],
    total: 230,
  };
  render(
    <PersonPicker role="STUDENT" label="Buscar" exclude={[]} action="Elegir" onPick={() => {}} />,
  );
  await userEvent.type(screen.getByLabelText('Buscar'), 'quispe');
  expect(
    await screen.findByText('Se muestran los primeros 1 de 230. Acota la búsqueda.'),
  ).toBeVisible();
});

it('la campana trae los avisos más antiguos sin perder los primeros', async () => {
  const notices = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `a${String(from + i)}`,
      kind: 'SALE',
      path: '/ventas',
      at: '2027-01-10T15:00:00Z',
      read: true,
      severity: 'INFO',
      title: `Aviso ${String(from + i)}`,
      body: '',
    }));
  answers['/notices'] = { data: { unread: 0, total: 52, items: notices(1, 50) } };
  answers['/notices?page=2'] = { data: { unread: 0, total: 52, items: notices(51, 2) } };
  render(<Bell />);
  await userEvent.click(await screen.findByRole('button', { name: 'Avisos' }));
  expect(await screen.findByText('Se muestran los últimos 50 de 52.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Ver más antiguos' }));
  expect(await screen.findByText('Aviso 52')).toBeInTheDocument();
  expect(screen.getByText('Aviso 1')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ver más antiguos' })).toBeNull();
});

it('una conversación larga deja ver los mensajes anteriores', async () => {
  const thread = {
    id: 't',
    student_id: 's',
    student: 'Ana',
    with: 'Rosa',
    at: '2027-01-10T15:00:00Z',
    unread: 0,
    can_write: false,
    total: 2,
  };
  const said = (id: string) => ({
    id,
    mine: false,
    author: 'Rosa',
    body: `Mensaje ${id}`,
    at: thread.at,
  });
  answers['/messages/t'] = { data: { ...thread, messages: [said('2')] } };
  answers['/messages/t?times=2'] = { data: { ...thread, messages: [said('1'), said('2')] } };
  Element.prototype.scrollIntoView = () => {};
  render(<Messages role="PARENT" threadId="t" />);
  expect(await screen.findByText('Se muestran los últimos 1 de 2.')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Ver mensajes anteriores' }));
  expect(await screen.findByText('Mensaje 1')).toBeVisible();
});

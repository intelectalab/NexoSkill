import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { guideFor } from './guides';
import { FirstTime, HowToButton } from './HowTo';
import { screensOf } from './menus';
import { PLAIN } from '../template';

const guide = guideFor('TEACHER', '/banco');

beforeEach(() => {
  localStorage.clear();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

it('la primera vez salen los tres pasos y un ejemplo; después, solo si los piden', async () => {
  const user = userEvent.setup();
  if (!guide) throw new Error('Falta la guía del banco');
  const page = (person: string) => (
    <>
      <HowToButton guide={guide} name="Banco general" />
      <FirstTime key={person} guide={guide} name="Banco general" person={person} path="/banco" />
    </>
  );
  const view = render(page('ana'));
  const first = within(screen.getByRole('region', { name: 'Cómo funciona: Banco general' }));
  expect(first.getAllByRole('listitem')).toHaveLength(3);
  expect(first.getByText(/Por ejemplo/)).toBeInTheDocument();
  await user.click(first.getByRole('button', { name: 'Entendido' }));
  expect(screen.queryByRole('region')).toBeNull();

  // En la misma computadora, otra persona empieza de cero
  view.rerender(page('luis'));
  expect(screen.getByRole('region')).toBeInTheDocument();
  view.rerender(page('ana'));
  expect(screen.queryByRole('region')).toBeNull();

  await user.click(screen.getByRole('button', { name: '¿Cómo funciona?' }));
  expect(within(screen.getByRole('dialog')).getAllByRole('listitem')).toHaveLength(3);
});

it('cada herramienta de quien enseña o administra tiene su guía', () => {
  // Estas muestran datos, tienen su propia ayuda al entrar o son un formulario que se explica solo
  const none = {
    TEACHER: [
      '/',
      '/mensajes',
      '/presentar',
      '/llevar-cursos',
      '/creditos-ia',
      '/plan-y-consumo',
      '/horario',
    ],
    COORDINATOR: [
      '/',
      '/mensajes',
      '/traslados',
      '/auditoria',
      '/soporte',
      '/reclamaciones',
      '/plantilla',
      '/modulos',
      '/integraciones',
      '/institucion',
      '/apariencia',
      '/creditos-ia',
      '/plan-y-consumo',
    ],
  };
  for (const role of ['TEACHER', 'COORDINATOR'] as const) {
    const all = new Set(
      (['KINDER', 'SCHOOL', 'HIGHER', 'CENTER', 'COMPANY'] as const).flatMap((level) =>
        screensOf({ role }, { ...PLAIN, level }).map((s) => s.path),
      ),
    );
    expect([...all].filter((path) => !guideFor(role, path) && !none[role].includes(path))).toEqual(
      [],
    );
  }
});

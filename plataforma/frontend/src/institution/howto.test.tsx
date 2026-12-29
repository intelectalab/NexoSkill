import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { guideFor } from './guides';
import { HowToButton } from './HowTo';
import { screensOf } from './menus';
import { PLAIN } from '../template';

const guide = guideFor('TEACHER', '/banco');

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

it('la ayuda está en su botón y se abre solo cuando la piden', async () => {
  const user = userEvent.setup();
  if (!guide) throw new Error('Falta la guía del banco');
  render(<HowToButton guide={guide} name="Banco general" />);
  expect(screen.queryByRole('listitem')).toBeNull();
  await user.click(screen.getByRole('button', { name: '¿Cómo funciona?' }));
  const steps = within(screen.getByRole('dialog', { name: 'Cómo funciona: Banco general' }));
  expect(steps.getAllByRole('listitem')).toHaveLength(3);
  expect(steps.getByText(/Por ejemplo/)).toBeInTheDocument();
  await user.click(steps.getByRole('button', { name: 'Entendido' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('toda entrada del menú tiene su guía, para cada persona y en cada tipo de institución', () => {
  const levels = ['KINDER', 'PRIMARY', 'SCHOOL', 'ACADEMY', 'HIGHER', 'CENTER', 'COMPANY'] as const;
  const missing = (['STUDENT', 'PARENT', 'TEACHER', 'COORDINATOR'] as const).flatMap((role) =>
    [false, true].flatMap((personal) =>
      levels.flatMap((level) =>
        screensOf({ role }, { ...PLAIN, level, personal, ai: true })
          .filter(({ path }) => path !== '/' && !guideFor(role, path))
          .map(({ path }) => `${role} ${path}`),
      ),
    ),
  );
  expect([...new Set(missing)]).toEqual([]);
});

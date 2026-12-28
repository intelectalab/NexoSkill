import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import type { DeskApi, DeskSetup } from './api';
import { Holidays } from './Holidays';
import { peruHolidays } from './peruHolidays';

it('Semana Santa cae donde toca cada año', () => {
  const days = (year: number) =>
    peruHolidays(year)
      .filter((h) => h.name.endsWith('Santo'))
      .map((h) => h.day);
  expect(days(2026)).toEqual(['2026-04-02', '2026-04-03']);
  expect(days(2027)).toEqual(['2027-03-25', '2027-03-26']);
  expect(days(2028)).toEqual(['2028-04-13', '2028-04-14']);
  expect(peruHolidays(2027)).toHaveLength(16);
});

it('agrega los nacionales de un toque sin repetir los que ya están, y quita uno', async () => {
  const year = new Date().getFullYear();
  const list = [{ day: `${String(year)}-12-25`, name: 'Navidad' }];
  const saveHolidays = vi.fn<DeskApi['saveHolidays']>(() => Promise.resolve({} as DeskSetup));
  render(<Holidays api={{ saveHolidays } as unknown as DeskApi} list={list} onChange={vi.fn()} />);
  await userEvent.click(
    screen.getByRole('button', { name: `Agregar los nacionales de ${String(year)}` }),
  );
  const sent = saveHolidays.mock.calls[0]?.[0] ?? [];
  expect(sent).toHaveLength(16);
  expect(new Set(sent.map((h) => h.day)).size).toBe(16);
  await userEvent.click(screen.getByRole('button', { name: 'Quitar Navidad' }));
  expect(saveHolidays).toHaveBeenLastCalledWith([]);
});

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';

import { countryOf, phoneCountry, setCountry } from '../countries';
import { byHandHere, methods, remoteHere } from '../sales/texts';
import { PhoneField } from './PhoneField';

afterEach(() => {
  cleanup();
  setCountry('PE');
});

function Try({ phone, full }: { phone: string; full: string | null }) {
  const [now, setNow] = useState({ phone, country: phoneCountry(phone, full) });
  return <PhoneField label="Teléfono" value={now.phone} country={now.country} onChange={setNow} />;
}

it('un teléfono guardado abre con su país, y al de antes no se le inventa', async () => {
  expect([countryOf('541123456789'), countryOf('18095551234'), countryOf('13055551234')]).toEqual([
    'AR',
    'DO',
    'US',
  ]);
  render(<Try phone="11 2345 6789" full="541123456789" />);
  expect(screen.getByRole('combobox')).toHaveValue('AR');
  cleanup();
  render(<Try phone="987654321" full={null} />);
  expect(screen.getByRole('combobox')).toHaveValue('');
  // Escrito de nuevo, es del país de la institución
  await userEvent.type(screen.getByLabelText('Teléfono'), '0');
  expect(screen.getByRole('combobox')).toHaveValue('PE');
});

it('Yape y Plin solo se ofrecen en el Perú, y un pago hecho con ellos los sigue diciendo', () => {
  expect(Object.keys(remoteHere())).toEqual(['YAPE', 'PLIN', 'TRANSFER', 'DEPOSIT']);
  setCountry('CO');
  expect(Object.keys(byHandHere())).toEqual(['TRANSFER', 'DEPOSIT', 'CASH', 'CARD']);
  expect(methods.YAPE).toBe('Yape');
});

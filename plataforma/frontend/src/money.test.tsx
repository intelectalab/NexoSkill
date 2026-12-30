import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { soles as brief } from './leads/look';
import { inMoney, money, setCurrency, soles } from './money';
import { Field } from './ui/Field';
import { rememberUtm, utm } from './utm';

afterEach(() => {
  cleanup();
  setCurrency(undefined);
});

it('cada institución ve sus importes en su moneda, y lo que cobra NexoSkill sigue en soles', () => {
  expect(money('1250.5')).toBe('S/\u00a01,250.50');
  expect(brief('590.00')).toBe('S/\u00a0590');
  setCurrency('ARS');
  expect(money('1250.5')).toBe('$\u00a01.250,50');
  expect(brief('590.00')).toBe('$\u00a0590');
  expect(soles('590.00')).toBe('S/\u00a0590');
  // En pesos chilenos no se usan centavos
  setCurrency('CLP');
  expect(money('50000.00')).toBe('$\u00a050.000');
  // Una que no se conoce no deja importes sin moneda
  setCurrency('XXX');
  expect(money('1')).toBe('S/\u00a01.00');
});

it('los campos dicen en qué moneda se escribe', () => {
  setCurrency('COP');
  render(
    <>
      <Field label="Precio, en soles" />
      <Field label="Monto (S/)" />
      <Field label="Precio" aria-label="Precio de «Álgebra», en soles" />
    </>,
  );
  expect(screen.getByLabelText('Precio, en pesos colombianos')).toBeVisible();
  expect(screen.getByLabelText('Monto ($)')).toBeVisible();
  expect(screen.getByLabelText('Precio de «Álgebra», en pesos colombianos')).toBeVisible();
  expect(inMoney('Los precios van en soles.')).toBe('Los precios van en pesos colombianos.');
});

it('recuerda de qué anuncio llegó, aunque después navegue', () => {
  rememberUtm('?utm_source=google&utm_campaign=AutoCAD%20enero&otra=1');
  rememberUtm('?curso=c1');
  expect(utm()).toEqual({ source: 'google', campaign: 'AutoCAD enero' });
});

import type { Currency } from './money';

/** Los mismos de `Country.php`, con el prefijo de sus teléfonos y la moneda con la que se empieza. */
export const countries: Record<string, [name: string, prefix: string, money: Currency]> = {
  PE: ['Perú', '51', 'PEN'],
  AR: ['Argentina', '54', 'ARS'],
  BO: ['Bolivia', '591', 'BOB'],
  BR: ['Brasil', '55', 'USD'],
  CL: ['Chile', '56', 'CLP'],
  CO: ['Colombia', '57', 'COP'],
  CR: ['Costa Rica', '506', 'CRC'],
  DO: ['República Dominicana', '1', 'DOP'],
  EC: ['Ecuador', '593', 'USD'],
  ES: ['España', '34', 'EUR'],
  GT: ['Guatemala', '502', 'GTQ'],
  HN: ['Honduras', '504', 'HNL'],
  MX: ['México', '52', 'MXN'],
  NI: ['Nicaragua', '505', 'NIO'],
  PA: ['Panamá', '507', 'USD'],
  PY: ['Paraguay', '595', 'PYG'],
  SV: ['El Salvador', '503', 'USD'],
  US: ['Estados Unidos', '1', 'USD'],
  UY: ['Uruguay', '598', 'UYU'],
  VE: ['Venezuela', '58', 'VES'],
};

export const countryNames = Object.fromEntries(
  Object.entries(countries).map(([code, [name]]) => [code, name]),
);

/** El de esta institución: con él se entiende un teléfono escrito sin prefijo. */
let now = 'PE';
export const setCountry = (next: string | undefined) => {
  now = next !== undefined && next in countries ? next : 'PE';
};
export const country = () => now;

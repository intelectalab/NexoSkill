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

/** De qué país es un teléfono ya guardado, por su número completo. Vacío: no se sabe. */
export function countryOf(full: string | null | undefined): string {
  if (!full) return '';
  // Estados Unidos y República Dominicana comparten el «1»
  if (full.startsWith('1')) return /^1(809|829|849)/.test(full) ? 'DO' : 'US';
  return Object.entries(countries).find(([, [, prefix]]) => full.startsWith(prefix))?.[0] ?? '';
}
/** Con qué país empieza un teléfono que se va a editar: el suyo, y si todavía no hay ninguno, el de siempre. */
export const phoneCountry = (phone?: string | null, full?: string | null) =>
  phone ? countryOf(full) : country();

/** El de esta institución: con él se entiende un teléfono escrito sin prefijo. */
let now = 'PE';
export const setCountry = (next: string | undefined) => {
  now = next !== undefined && next in countries ? next : 'PE';
};
export const country = () => now;

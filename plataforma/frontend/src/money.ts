/** Las monedas con las que puede trabajar una institución. Son las mismas de `Currency.php`. */
interface Look {
  symbol: string;
  name: string;
  locale: string;
  decimals: number;
}
export const currencies = {
  PEN: { symbol: 'S/', name: 'soles', locale: 'es-PE', decimals: 2 },
  USD: { symbol: 'US$', name: 'dólares', locale: 'en-US', decimals: 2 },
  ARS: { symbol: '$', name: 'pesos argentinos', locale: 'es-AR', decimals: 2 },
  BOB: { symbol: 'Bs', name: 'bolivianos', locale: 'es-AR', decimals: 2 },
  CLP: { symbol: '$', name: 'pesos chilenos', locale: 'es-AR', decimals: 0 },
  COP: { symbol: '$', name: 'pesos colombianos', locale: 'es-AR', decimals: 0 },
  CRC: { symbol: '₡', name: 'colones', locale: 'es-AR', decimals: 2 },
  DOP: { symbol: 'RD$', name: 'pesos dominicanos', locale: 'en-US', decimals: 2 },
  EUR: { symbol: '€', name: 'euros', locale: 'es-AR', decimals: 2 },
  GTQ: { symbol: 'Q', name: 'quetzales', locale: 'en-US', decimals: 2 },
  HNL: { symbol: 'L', name: 'lempiras', locale: 'en-US', decimals: 2 },
  MXN: { symbol: '$', name: 'pesos mexicanos', locale: 'en-US', decimals: 2 },
  NIO: { symbol: 'C$', name: 'córdobas', locale: 'en-US', decimals: 2 },
  PYG: { symbol: '₲', name: 'guaraníes', locale: 'es-AR', decimals: 0 },
  UYU: { symbol: '$U', name: 'pesos uruguayos', locale: 'es-AR', decimals: 2 },
  VES: { symbol: 'Bs.', name: 'bolívares', locale: 'es-AR', decimals: 2 },
} as const satisfies Record<string, Look>;
export type Currency = keyof typeof currencies;

/** La de esta institución. Fuera de una, y en lo que cobra NexoSkill, el sol. */
let now: Currency = 'PEN';
export const setCurrency = (next: string | undefined) => {
  now = next !== undefined && next in currencies ? (next as Currency) : 'PEN';
};
export const currency = () => now;

const formats = new Map<string, Intl.NumberFormat>();
function write(amount: string | number, { symbol, locale, decimals }: Look): string {
  const key = `${locale}${String(decimals)}`;
  const format =
    formats.get(key) ??
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  formats.set(key, format);
  // Sin que se parta en dos líneas
  return `${symbol}\u00a0${format.format(Number(amount))}`;
}

/** «S/ 1,250.00» en el Perú, «$ 1.250,00» en la Argentina. */
export const money = (amount: string | number) => write(amount, currencies[now]);
/** Sin céntimos cuando no los hay, como se lee en una lista. */
export const brief = (amount: string | number) => money(amount).replace(/[.,]00$/, '');
/** Lo que NexoSkill le cobra a la institución: siempre en soles, use la moneda que use. */
export const soles = (amount: string | number) =>
  write(amount, currencies.PEN).replace(/\.00$/, '');

/** «Precio, en soles» pasa a decir la moneda de la institución. */
export const inMoney = (text: string) =>
  now === 'PEN'
    ? text
    : text
        .replace(/\ben soles\b/, `en ${currencies[now].name}`)
        .replace('(S/)', `(${currencies[now].symbol})`);

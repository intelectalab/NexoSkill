import type { Holiday } from './api';

/** Los que caen siempre el mismo día, por ley. */
const FIXED: [string, string][] = [
  ['01-01', 'Año Nuevo'],
  ['05-01', 'Día del Trabajo'],
  ['06-07', 'Batalla de Arica y Día de la Bandera'],
  ['06-29', 'San Pedro y San Pablo'],
  ['07-23', 'Día de la Fuerza Aérea'],
  ['07-28', 'Fiestas Patrias'],
  ['07-29', 'Fiestas Patrias'],
  ['08-06', 'Batalla de Junín'],
  ['08-30', 'Santa Rosa de Lima'],
  ['10-08', 'Combate de Angamos'],
  ['11-01', 'Todos los Santos'],
  ['12-08', 'Inmaculada Concepción'],
  ['12-09', 'Batalla de Ayacucho'],
  ['12-25', 'Navidad'],
];

/** El domingo de Pascua de un año (algoritmo gregoriano de Meeus). */
function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h =
    (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const at = h + l - 7 * m + 114;
  return new Date(Date.UTC(year, Math.floor(at / 31) - 1, (at % 31) + 1));
}

/** Los feriados nacionales del Perú de un año. */
export function peruHolidays(year: number): Holiday[] {
  const before = (days: number) =>
    new Date(easter(year).getTime() - days * 86_400_000).toISOString().slice(0, 10);
  return [
    ...FIXED.map(([day, name]) => ({ day: `${String(year)}-${day}`, name })),
    { day: before(3), name: 'Jueves Santo' },
    { day: before(2), name: 'Viernes Santo' },
  ].sort((a, b) => a.day.localeCompare(b.day));
}

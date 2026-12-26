/** La base escribe «2026-12-21 10:00:00+00», que Safari no siempre entiende. */
const at = (iso: string) =>
  new Date(
    iso
      .replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T')
      .replace(/([+-]\d{2})$/, (zone, _z, i: number) => (i > 10 ? `${zone}:00` : zone)),
  );

export const when = (iso: string) =>
  new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeStyle: 'short' }).format(at(iso));

/** Cierra la frase sin repetir el punto de «p. m.». */
export const ended = (text: string) => (text.endsWith('.') ? text : `${text}.`);

/** «2027-03-12T08:00:00-05:00» ↔ lo que muestra un campo de fecha y hora del navegador. */
export const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = at(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocal = (value: string) => (value === '' ? null : new Date(value).toISOString());
/** «21 de diciembre de 2026» */
export const day = (iso: string) =>
  new Intl.DateTimeFormat('es-PE', { dateStyle: 'long' }).format(at(iso));
/** Un día sin hora, como «2026-12-21»: al mediodía, para que ninguna zona lo mueva al anterior. */
export const plainDay = (date: string) => day(`${date}T12:00:00`);
/** «12 ene», para una tabla; con el año si no es este. */
export const briefDay = (date: string, now = new Date()) => {
  const d = at(`${date}T12:00:00`);
  const of = (style: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-PE', style).format(d).replace('.', '').toLowerCase();
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${String(d.getFullYear())}`;
  return `${String(d.getDate())} ${of({ month: 'short' })}${year}`;
};
/** Hoy, como «2026-12-21», en el reloj de quien mira. */
export const dayOf = (now = new Date()) => toLocal(now.toISOString()).slice(0, 10);
export const hour = (iso: string) =>
  new Intl.DateTimeFormat('es-PE', { timeStyle: 'short' }).format(at(iso));
/** «miércoles 14 de octubre» */
export const today = (now: Date) =>
  new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
    .format(now)
    .replace(',', '');
/** «Hoy», «Mañana» o «Vie 16», para «2026-10-16». */
export const shortDay = (date: string, now: Date) => {
  const d = new Date(`${date}T12:00:00`);
  const days = Math.round((d.getTime() - new Date(now).setHours(12, 0, 0, 0)) / 86_400_000);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  const name = new Intl.DateTimeFormat('es-PE', { weekday: 'short' }).format(d).replace('.', '');
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${String(d.getDate())}`;
};
/** «vie 25 dic, 6:29 a. m.», para lo que pasa en estos días. */
export const soon = (iso: string) => {
  const parts = new Intl.DateTimeFormat('es-PE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).formatToParts(at(iso));
  const of = (type: string) =>
    (parts.find((p) => p.type === type)?.value ?? '').replace('.', '').toLowerCase();
  return `${of('weekday')} ${of('day')} ${of('month')}, ${hour(iso)}`;
};
/** «hace 2 días» */
export const ago = (iso: string, now = new Date()) => {
  const minutes = Math.max(0, Math.round((now.getTime() - at(iso).getTime()) / 60_000));
  const [n, unit] =
    minutes < 60
      ? ([minutes, 'minute'] as const)
      : minutes < 60 * 24
        ? ([Math.floor(minutes / 60), 'hour'] as const)
        : ([Math.floor(minutes / 1440), 'day'] as const);
  return minutes < 1 ? 'ahora' : new Intl.RelativeTimeFormat('es-PE').format(-n, unit);
};

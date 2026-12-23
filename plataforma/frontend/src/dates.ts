/** La base escribe «2026-12-21 10:00:00+00», que Safari no siempre entiende. */
const at = (iso: string) =>
  new Date(
    iso
      .replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T')
      .replace(/([+-]\d{2})$/, (zone, _z, i: number) => (i > 10 ? `${zone}:00` : zone)),
  );

export const when = (iso: string) =>
  new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeStyle: 'short' }).format(at(iso));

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

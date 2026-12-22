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

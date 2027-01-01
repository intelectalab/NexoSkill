/** Las palabras de todas las listas: las mismas en cada pantalla. */
export const texts = {
  filters: 'Más filtros',
  clear: 'Quitar filtros',
  excel: 'Descargar para Excel',
  sortBy: (name: string) => `Ordenar por ${name.toLowerCase()}`,
  open: (name: string) => `Ver todo de ${name}`,
  actions: 'Acciones',
  /** `one` y `many`: cómo se llama lo que hay en la lista. */
  count: (n: number, one: string, many: string) =>
    `${n.toLocaleString('es-PE')} ${n === 1 ? one : many}`,
  cut: (shown: number, total: number) =>
    `Se muestran los primeros ${shown.toLocaleString('es-PE')} de ${total.toLocaleString('es-PE')}.`,
  cutLast: (shown: number, total: number) =>
    `Se muestran los últimos ${shown.toLocaleString('es-PE')} de ${total.toLocaleString('es-PE')}.`,
  narrow: 'Acota la búsqueda.',
};

import type { AccessKey } from '../api';

/** Un nombre que empieza con =, +, - o @ se ejecutaría como fórmula al abrirlo en Excel. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function keysCsv(keys: AccessKey[]): string {
  const rows = [
    ['Alumno', 'Código', 'Clave'],
    ...keys.map(({ name, code, key }) => [name, code ?? '', key]),
  ];
  // La marca inicial hace que Excel lea bien las tildes.
  return '\uFEFF' + rows.map((row) => row.map(cell).join(';')).join('\r\n');
}

export function downloadKeys(keys: AccessKey[]): void {
  const url = URL.createObjectURL(new Blob([keysCsv(keys)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'claves-de-ingreso.csv';
  link.click();
  URL.revokeObjectURL(url);
}

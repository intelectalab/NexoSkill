/** Un texto que empieza con =, +, - o @ se ejecutaría como fórmula al abrirlo en Excel. Un número negativo no. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-\d+(\.\d+)?$/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Una hoja que Excel abre con sus tildes: para eso es la marca inicial. */
export const csv = (rows: string[][]) =>
  '\uFEFF' + rows.map((row) => row.map(cell).join(';')).join('\r\n');

export function download(name: string, content: BlobPart, type = 'text/csv'): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

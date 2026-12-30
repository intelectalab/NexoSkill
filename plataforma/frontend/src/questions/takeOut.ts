import { download } from '../ui/csv';
import { type Exported, type ExportFormat, type Filter, questions } from './api';

const types: Record<ExportFormat, string> = {
  json: 'application/json',
  xml: 'text/xml',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  aiken: 'text/plain',
};

/** Deja en el equipo lo que se exportó. Sin preguntas no hay archivo. */
function takeOut(file: Exported, format: ExportFormat): void {
  if (file.count === 0) return;
  const content = file.base64
    ? Uint8Array.from(atob(file.text), (c) => c.charCodeAt(0))
    : file.text;
  download(file.name, content, types[format]);
}

/**
 * Pide las preguntas y las deja en el equipo. Un banco grande sale en varios archivos, cada uno del tamaño que se puede
 * volver a traer. Devuelve cuántas salieron en total.
 */
export async function takeAll(
  bank: string,
  format: ExportFormat,
  filter: Filter = {},
): Promise<{ count: number; left_out: Record<string, number>; files: number }> {
  const all = { count: 0, left_out: {} as Record<string, number>, files: 0 };
  let from: number | null = 0;
  while (from !== null) {
    const part: Exported = await questions.export(bank, format, filter, from);
    takeOut(part, format);
    all.count += part.count;
    all.files += part.count > 0 ? 1 : 0;
    for (const [kind, n] of Object.entries(part.left_out))
      all.left_out[kind] = (all.left_out[kind] ?? 0) + n;
    from = part.next ?? null;
  }
  return all;
}

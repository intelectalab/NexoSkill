import { download } from '../ui/csv';
import type { Exported, ExportFormat } from './api';

const types: Record<ExportFormat, string> = {
  xml: 'text/xml',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  aiken: 'text/plain',
};

/** Deja en el equipo lo que se exportó. Sin preguntas no hay archivo. */
export function takeOut(file: Exported, format: ExportFormat): void {
  if (file.count === 0) return;
  const content = file.base64
    ? Uint8Array.from(atob(file.text), (c) => c.charCodeAt(0))
    : file.text;
  download(file.name, content, types[format]);
}

import { csv, download } from '../../ui/csv';
import type { AccessKey } from '../api';

export function keysCsv(keys: AccessKey[]): string {
  return csv([
    ['Alumno', 'Código', 'Clave'],
    ...keys.map(({ name, code, key }) => [name, code ?? '', key]),
  ]);
}

export function downloadKeys(keys: AccessKey[]): void {
  download('claves-de-ingreso.csv', keysCsv(keys));
}

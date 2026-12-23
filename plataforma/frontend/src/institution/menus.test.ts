import { existsSync, readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { menus } from './menus';

// La tabla «Quién entra» de ALCANCE.md manda sobre los menús. El archivo está en el repositorio,
// fuera de esta carpeta: corre en GitHub y en tu equipo, no dentro del contenedor «web».
const SCOPE = '../../PROTPTIPO/NexoSkill_v21.1/prototipo-simple/ALCANCE.md';
const scope = existsSync(SCOPE) ? readFileSync(SCOPE, 'utf8') : null;

it.skipIf(scope === null).each([
  ['STUDENT', 'Alumno'],
  ['TEACHER', 'Docente'],
  ['COORDINATOR', 'Administrador'],
  ['PARENT', 'Familia'],
] as const)('el menú de %s es el de ALCANCE.md', (role, name) => {
  const row = new RegExp(`\\| \\*\\*${name}\\*\\* \\| (.+) \\|`).exec(scope ?? '')?.[1];
  expect(menus[role].map((item) => item.label)).toEqual(row?.split(' · '));
  expect(menus[role].length).toBeLessThanOrEqual(10);
});

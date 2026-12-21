import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { menus } from './menus';

// La tabla «Quién entra» de ALCANCE.md manda sobre los menús.
const scope = readFileSync('../../PROTPTIPO/NexoSkill_v21.1/prototipo-simple/ALCANCE.md', 'utf8');

it.each([
  ['STUDENT', 'Alumno'],
  ['TEACHER', 'Docente'],
  ['COORDINATOR', 'Administrador'],
] as const)('el menú de %s es el de ALCANCE.md', (role, name) => {
  const row = new RegExp(`\\| \\*\\*${name}\\*\\* \\| (.+) \\|`).exec(scope)?.[1];
  expect(menus[role].map((item) => item.label)).toEqual(row?.split(' · '));
  expect(menus[role].length).toBeLessThanOrEqual(10);
});

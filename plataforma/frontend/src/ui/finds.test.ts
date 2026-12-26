import { expect, it } from 'vitest';

import { finds } from './finds';

it('encuentra sin tildes, con una letra de error y por el comienzo de la palabra', () => {
  const text = 'Álgebra básica para la admisión';
  for (const search of [
    'algebra',
    'ALGEBRA',
    'algebr',
    'aljebra',
    'algbra',
    'algerba',
    'admision basica',
    '',
  ])
    expect([search, finds(text, search)]).toEqual([search, true]);
  // Dos letras de error, o una en una palabra corta, ya es otra cosa
  for (const search of ['aljevra', 'lx', 'química', 'algebra química'])
    expect([search, finds(text, search)]).toEqual([search, false]);
});

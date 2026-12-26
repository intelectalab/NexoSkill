import { expect, it } from 'vitest';

import { kinds } from './kinds';

/**
 * El servidor corrige con estos mismos ejemplos a quien prueba una actividad sin cuenta (Questions\Http\SampleController).
 * Si cambia el ejemplo de un tipo: npx vitest run src/questions/samples.test.ts -u
 */
it('el servidor tiene el ejemplo de cada tipo, igual al del editor', async () => {
  const samples = Object.fromEntries(
    Object.entries(kinds).map(([code, { sample }]) => [code, sample]),
  );
  await expect(`${JSON.stringify(samples, null, 1)}\n`).toMatchFileSnapshot('./samples.json');
});

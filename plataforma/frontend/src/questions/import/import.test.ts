import { expect, it } from 'vitest';

import { emphasized } from '../advice';
import { fromWord } from './fromWord';

it('de Word: las viñetas pasan a guion y la opción en negrita, a asterisco', () => {
  const html = `<html><body><!--StartFragment-->
    <p class="MsoNormal">¿Qué equipo   protege la vista?</p>
    <p class="MsoListParagraph">·&nbsp;&nbsp; Casco</p>
    <p class="MsoListParagraph">·&nbsp;&nbsp; <b><span style="font-weight:bold">Lentes</span></b></p>
    <p class="MsoNormal">¿Cuál sirve?</p>
    <ul><li><p>Uno</p></li><li><strong>Dos</strong></li></ul>
    <p>&gt; Porque sí</p></body></html>`;
  expect(fromWord(html)).toBe(
    '¿Qué equipo protege la vista?\n- Casco\n* Lentes\n\n¿Cuál sirve?\n- Uno\n* Dos\n> Porque sí',
  );
  // Si todo está en negrita, no se adivina
  expect(fromWord('<p>¿Y?</p><ul><li><b>Una</b></li><li><b>Otra</b></li></ul>')).toBe(
    '¿Y?\n- Una\n- Otra',
  );
  expect(fromWord('hola')).toBeNull();
});

it('propone destacar el «no» de lo que se pide', () => {
  expect(emphasized('El casco no vence. ¿Cuál NO es un riesgo?')).toEqual({
    word: 'NO',
    text: 'El casco no vence. ¿Cuál **NO** es un riesgo?',
  });
  expect(emphasized('El casco no vence. ¿Cuál es un riesgo?')).toBeNull();
  expect(emphasized('¿Cuál **no** es un riesgo?')).toBeNull();
  expect(emphasized('Todos, excepto:')?.word).toBe('excepto');
  expect(emphasized('¿Qué noticia trae?')).toBeNull();
});

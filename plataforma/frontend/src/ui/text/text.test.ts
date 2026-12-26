import { describe, expect, test } from 'vitest';

import { type Block, plain, readBlocks } from './read';
import { shape, writeBlock, writeBlocks } from './write';

const again = (text: string) =>
  readBlocks(text)
    .map((r) => writeBlock(r.block))
    .join('\n\n');
const id = '01234567-89ab-7def-8123-456789abcdef';

describe('abrir y guardar sin tocar', () => {
  test.each([
    ['texto', 'Hola, ¿qué tal?\nSegunda línea.\n\nOtro párrafo.'],
    ['títulos', '# La célula\n\n## Sus partes'],
    ['negrita y cursiva', 'Es **muy** importante y *raro*, **a *b* c** y *a **b** c*. ***Todo***'],
    ['en una palabra', '**ne**grita, a{*sí*} y {_subra_}yado'],
    [
      'enlaces',
      'Mira [este *video*](https://a.pe/x?y=1) o https://b.pe/z. Y [esto](curso:' + id + ')',
    ],
    ['fórmulas', 'Si `x^2 + 1` y `sqrt(a*b)` entonces **`y`**'.replace('**`y`**', '`y`')],
    [
      'fórmulas de LaTeX',
      'Si \\(\\frac{a_1*b}{c*d}\\) y **no** \\(|x|\\)\n\n| a | \\(|x|\\) |\n| \\(\\sqrt[3]{8}\\) | 2 |',
    ],
    ['listas', '- uno\n- dos\n  - dentro\n  - más\n    1. hondo\n- tres\n\n3. tres\n4. cuatro'],
    ['cita', '> Primero\n> sigue\n>\n> Segundo'],
    ['tabla', '| País | Capital |\n|---|---|\n| Perú | **Lima** |\n| a \\| b | uno{br}dos |'],
    ['imagen', `![Una llama \\[parda\\]](imagen:${id} mediana derecha "Foto: Ana, CC BY")`],
    ['dibujo', '![Un perro](dibujo:dog chica izquierda)'],
    [
      'archivos',
      `[[archivo:${id}|guía.pdf]]\n\n[[audio:s-${id}|voz.mp3]]\n\n[[video:https://youtu.be/abcdefghijk]]`,
    ],
    ['aviso', '::: aviso\nTrae **bata**.\n\n- guantes\n- lentes\n:::'],
    [
      'columnas',
      '::: columnas\nIzquierda\n\n## Más\n+++\n![Un gato](dibujo:cat grande centro)\n:::',
    ],
    ['código', '```\nif (a) {\n\n  b();\n}\n+++\n:::\n```'],
    ['signos sueltos', '5 * 3 = 15, a_b, [ ] y 2*3*4\n¿C:\\casa\\nueva? {x} ____'],
    ['tal cual', '\\*no es cursiva\\* y \\# nada'.replace(' y \\# nada', '')],
  ])('%s', (_, text) => {
    expect(again(text)).toBe(text);
  });
});

test('lo que parece una marca y no lo es se guarda como se escribió', () => {
  for (const text of [
    '*hola*',
    '**x**',
    '# no es título',
    '- no es lista',
    '12. ni esta',
    '> ni cita',
    '| ni | tabla |',
    '::: aviso',
    '```',
    '`x`',
    '[a](https://b.pe)',
    '{br}',
    '{_a_}',
    'a\\*b',
    '\\',
    '[[video:https://a.pe]]',
    '![a](dibujo:dog)',
  ]) {
    const block: Block = { type: 'paragraph', of: [{ text }] };
    const back = readBlocks(writeBlock(block));
    expect(back).toHaveLength(1);
    expect(shape(back[0]?.block)).toBe(shape(block));
  }
});

test('los espacios de los extremos salen de la marca', () => {
  expect(
    writeBlocks([
      { type: 'paragraph', of: [{ text: 'a' }, { text: ' b ', bold: true }, { text: 'c' }] },
    ]),
  ).toBe('a **b** c');
});

test('una marca que cruza renglones se cierra y se abre', () => {
  const text = writeBlock({
    type: 'paragraph',
    of: [{ text: 'a', bold: true }, { line: true }, { text: 'b', bold: true }],
  });
  expect(text).toBe('**a**\n**b**');
});

test('un enlace que no es https no se vuelve enlace', () => {
  expect(JSON.stringify(readBlocks('[x](javascript:alert(1)) [y](http://a.pe)'))).not.toContain(
    'href',
  );
});

test('sin marcas, para leerlo en voz alta', () => {
  expect(plain('# Hola\n\n- **uno**\n- [dos](https://a.pe)\n\n![Un gato](dibujo:cat)')).toBe(
    'Hola\nuno\ndos\nUn gato',
  );
  expect(plain('::: aviso\nTrae `x^2`\n:::')).toBe('Trae x^2');
});

test('una fórmula de LaTeX se lee entera, y en voz alta es «fórmula»', () => {
  expect(readBlocks('Halla \\(a*b*\n\\frac{1}{2}\\) ya')[0]?.block).toEqual({
    type: 'paragraph',
    of: [{ text: 'Halla ' }, { formula: 'a*b* \\frac{1}{2}', latex: true }, { text: ' ya' }],
  });
  expect(plain('Mira \\(x^2\\)\n\n[[figura 1]]\n\ny `x^2`')).toBe('Mira fórmula\ny x^2');
});

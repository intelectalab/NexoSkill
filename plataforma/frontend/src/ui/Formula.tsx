import { createElement, Fragment, type ReactNode } from 'react';

import { readLine, type Tree } from './readFormula';

/** MathML: lo dibuja el propio navegador y lo leen los lectores de pantalla. No hace falta otra librería. */
const tag = (name: string, ...children: ReactNode[]) => createElement(name, null, ...children);

const startsWithDigit = (tree: Tree): boolean =>
  tree.type === 'number' ||
  ((tree.type === 'join' || tree.type === 'power') && startsWithDigit(tree.of));

const isPlain = (tree: Tree) =>
  tree.type === 'number' || tree.type === 'name' || tree.type === 'group';
const fenced = (inside: ReactNode) => tag('mrow', tag('mo', '('), inside, tag('mo', ')'));

function draw(tree: Tree): ReactNode {
  switch (tree.type) {
    case 'number':
      return tag('mn', tree.text);
    case 'name':
      if (tree.text.endsWith('′')) {
        // La derivada: y′
        return tag('msup', tag('mi', tree.text.charAt(0)), tag('mo', tree.text.slice(1)));
      }
      return /^.\d$/.test(tree.text)
        ? tag('msub', tag('mi', tree.text.charAt(0)), tag('mn', tree.text.charAt(1)))
        : tag('mi', tree.text);
    case 'group':
      return tag('mrow', tag('mo', '('), draw(tree.of), tag('mo', ')'));
    case 'root':
      return tag('msqrt', draw(tree.of));
    case 'abs':
      return tag('mrow', tag('mo', '|'), draw(tree.of), tag('mo', '|'));
    case 'floor':
      return tag('mrow', tag('mo', '⌊'), draw(tree.of), tag('mo', '⌋'));
    case 'ceil':
      return tag('mrow', tag('mo', '⌈'), draw(tree.of), tag('mo', '⌉'));
    case 'factorial':
      return tag('mrow', isPlain(tree.of) ? draw(tree.of) : fenced(draw(tree.of)), tag('mo', '!'));
    case 'comb':
      return fenced(
        createElement(
          'mfrac',
          { linethickness: '0' },
          tag('mrow', draw(tree.of)),
          tag('mrow', draw(tree.by)),
        ),
      );
    case 'mod':
      return fenced(tag('mrow', draw(tree.of), tag('mtext', '\u00A0mod\u00A0'), draw(tree.by)));
    case 'minus':
      return tag('mrow', tag('mo', '−'), draw(tree.of));
    case 'plusMinus':
      return tag('mrow', tag('mo', '±'), draw(tree.of));
    case 'call':
      return tag('mrow', tag('mi', tree.name), tag('mo', '('), draw(tree.of), tag('mo', ')'));
    case 'fraction':
      return tag('mfrac', tag('mrow', draw(tree.of)), tag('mrow', draw(tree.by)));
    case 'power':
      return tag('msup', tag('mrow', draw(tree.of)), tag('mrow', draw(tree.by)));
    case 'join': {
      // 3·x se escribe 3x; 3·4 conserva su punto
      const sign = tree.sign === '·' && !startsWithDigit(tree.by) ? '' : tree.sign;
      return tag('mrow', draw(tree.of), sign && tag('mo', sign), draw(tree.by));
    }
  }
}

/** Una fórmula dibujada. Si no se entiende, se ve como se escribió. */
export function Formula({ text }: { text: string }) {
  const parts = readLine(text);
  if (parts === null) return <span className="font-mono break-words">{text}</span>;
  return createElement(
    'math',
    // Fracciones de tamaño normal también dentro de un párrafo
    { className: 'max-w-full text-[1.1em] [math-style:normal]' },
    ...parts.map((part, i) =>
      typeof part === 'string'
        ? /[a-zó]/.test(part)
          ? tag('mtext', `\u00A0${part}\u00A0`)
          : tag('mo', part)
        : createElement(Fragment, { key: i }, draw(part)),
    ),
  );
}

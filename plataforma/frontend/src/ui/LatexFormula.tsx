import { createElement, type ReactNode } from 'react';
import temml from 'temml';

/**
 * Una fórmula de LaTeX, dibujada con MathML como las demás. Lo que arma la librería se vuelve a escribir con
 * elementos de React, y solo los de esta lista: nunca entra HTML.
 */
const TAGS = new Set(
  'math mrow mi mo mn mtext mspace mfrac msqrt mroot msup msub msubsup mover munder munderover mtable mtr mtd mpadded mphantom mstyle'.split(
    ' ',
  ),
);
const ATTRIBUTES: Record<string, string> = {
  stretchy: 'stretchy',
  fence: 'fence',
  form: 'form',
  accent: 'accent',
  movablelimits: 'movablelimits',
  largeop: 'largeop',
  lspace: 'lspace',
  rspace: 'rspace',
  width: 'width',
  minsize: 'minsize',
  maxsize: 'maxsize',
  mathvariant: 'mathvariant',
  linethickness: 'linethickness',
};

function rebuild(node: Element, key: number): ReactNode {
  const name = node.localName;
  const inside = node.children.length
    ? [...node.children].map((child, i) => rebuild(child, i))
    : node.textContent;
  // Un elemento que no conocemos deja pasar lo que lleva dentro
  if (!TAGS.has(name)) return inside;
  const props: Record<string, unknown> = { key };
  for (const { name: from, value } of node.attributes) {
    const to = ATTRIBUTES[from];
    if (to !== undefined) props[to] = value;
  }
  return createElement(name, props, inside);
}

/** Null si está mal escrita: quien la usa decide qué mostrar. */
function read(latex: string): Element | null {
  try {
    const text = temml.renderToString(latex.replace(/\\var\{([^{}]+)\}/g, '{$1}'), {
      trust: false,
      throwOnError: true,
      maxExpand: 100,
    });
    const root = new DOMParser().parseFromString(text, 'application/xhtml+xml').documentElement;
    return root.localName === 'math' ? root : null;
  } catch {
    return null;
  }
}

export function LatexFormula({ latex }: { latex: string }) {
  const root = read(latex);
  if (root === null) return <span className="font-mono break-words">{latex}</span>;
  return createElement(
    'math',
    { className: 'max-w-full text-[1.1em] [math-style:normal]' },
    [...root.children].map((child, i) => rebuild(child, i)),
  );
}

import { readLine, type Tree } from '../readFormula';

const NAMES: Record<string, string> = { asin: 'arcsin', acos: 'arccos', atan: 'arctan' };
const SIGNS: Record<string, string> = { '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ' };

const startsWithDigit = (tree: Tree): boolean =>
  tree.type === 'number' ||
  ((tree.type === 'join' || tree.type === 'power') && startsWithDigit(tree.of));

function put(tree: Tree, names: string[]): string {
  const inside = (of: Tree) => put(of, names);
  switch (tree.type) {
    case 'number':
      return tree.text.replace(',', '{,}');
    case 'name': {
      const variable = /^r(\d)$/.exec(tree.text);
      if (variable && names.length > 0) return `\\var{${names[Number(variable[1])] ?? ''}}`;
      if (tree.text === 'π') return '\\pi ';
      return tree.text.replace(/^(.)(\d)$/, '$1_{$2}').replaceAll('′', "'");
    }
    case 'group':
      return `\\left(${inside(tree.of)}\\right)`;
    case 'root':
      return `\\sqrt{${inside(tree.of)}}`;
    case 'abs':
      return `\\left|${inside(tree.of)}\\right|`;
    case 'floor':
      return `\\lfloor ${inside(tree.of)}\\rfloor `;
    case 'ceil':
      return `\\lceil ${inside(tree.of)}\\rceil `;
    case 'factorial':
      return tree.of.type === 'number' || tree.of.type === 'name' || tree.of.type === 'group'
        ? `${inside(tree.of)}!`
        : `\\left(${inside(tree.of)}\\right)!`;
    case 'comb':
      return `\\binom{${inside(tree.of)}}{${inside(tree.by)}}`;
    case 'mod':
      return `\\operatorname{mod}\\left(${inside(tree.of)},${inside(tree.by)}\\right)`;
    case 'minus':
      return `-${inside(tree.of)}`;
    case 'plusMinus':
      return `\\pm ${inside(tree.of)}`;
    case 'call': {
      const name = /^(sen|asinh|acosh|atanh)$/.test(tree.name)
        ? `\\operatorname{${tree.name}}`
        : `\\${NAMES[tree.name] ?? tree.name}`;
      return `${name}\\left(${inside(tree.of)}\\right)`;
    }
    case 'fraction':
      return `\\frac{${inside(tree.of)}}{${inside(tree.by)}}`;
    case 'power':
      return `${inside(tree.of)}^{${inside(tree.by)}}`;
    case 'join': {
      const sign =
        tree.sign === '−'
          ? '-'
          : tree.sign === '±'
            ? '\\pm '
            : tree.sign === '+'
              ? '+'
              : tree.sign === '·' && startsWithDigit(tree.by)
                ? '\\cdot '
                : '';
      return inside(tree.of) + sign + inside(tree.by);
    }
  }
}

/** Una fórmula escrita en línea, para abrirla en el editor visual. Null si no se entiende. */
export function toLatex(text: string): string | null {
  // «{2*a}x»: cada variable ocupa un nombre mientras se lee
  const names: string[] = [];
  const bare = text.replace(
    /\{([^{}]+)\}/g,
    (_, inside: string) => ` r${String(names.push(inside) - 1)} `,
  );
  if (names.length > 0 && (names.length > 10 || /(?<![A-Za-z])r\d/.test(text))) return null;
  const parts = readLine(bare);
  if (parts === null) return null;
  return parts
    .map((p) =>
      typeof p === 'string'
        ? (SIGNS[p] ?? (/^[=<>;]$/.test(p) ? p : `\\text{ ${p} }`))
        : put(p, names),
    )
    .join('');
}

/** Lo que entrega el editor visual, con los nombres que se guardan. */
export const tidyLatex = (latex: string) =>
  latex
    .replace(/\\placeholder(?:\[[^\]]*\])?\{[^{}]*\}/g, '')
    .replace(/\\exponentialE(?![A-Za-z])\s*/g, 'e')
    .replace(/\\imaginaryI(?![A-Za-z])\s*/g, 'i')
    .replace(/\\differentialD(?![A-Za-z])\s*/g, 'd')
    .replace(/\\mleft/g, '\\left')
    .replace(/\\mright/g, '\\right')
    .trim();

/** Una respuesta escrita en el editor visual viaja así; la que se escribió como texto, tal cual. */
export const wrapLatex = (latex: string) => (latex === '' ? '' : `\\(${latex}\\)`);
export const unwrapLatex = (text: string) => /^\\\((.*)\\\)$/s.exec(text)?.[1] ?? null;

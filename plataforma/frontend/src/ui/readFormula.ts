/**
 * Lee una fórmula escrita como texto para dibujarla. La misma gramática del servidor, que es quien la
 * calcula y la compara: aquí nunca se corrige nada.
 */
export type Tree =
  | { type: 'number' | 'name'; text: string }
  | { type: 'group' | 'root' | 'abs' | 'minus' | 'plusMinus'; of: Tree }
  | { type: 'call'; name: string; of: Tree }
  | { type: 'fraction' | 'power'; of: Tree; by: Tree }
  | { type: 'join'; sign: string; of: Tree; by: Tree };

const FUNCTIONS = 'asin acos atan sqrt sin sen cos tan log exp abs ln'.split(' ');
const SYMBOLS: Record<string, string> = {
  '²': '^2',
  '³': '^3',
  '·': '*',
  '×': '*',
  '÷': '/',
  '−': '-',
  π: 'pi',
  '√': 'sqrt',
  '**': '^',
};

function tokens(text: string): string[] | null {
  const clean = text.replace(/\*\*|[²³·×÷−π√]/g, (s) => SYMBOLS[s] ?? s);
  const out: string[] = [];
  const token = /\s*(\d+(?:[.,]\d+)?|[A-Za-z]'{1,3}|r\d(?!\d)|[A-Za-z]+|[-+*/^()±])/y;
  while (token.lastIndex < clean.trimEnd().length) {
    const found = token.exec(clean)?.[1];
    if (found === undefined) return null;
    const read = /^[A-Za-z]{2,}$/.test(found) ? words(found) : [found];
    // Cuatro letras sueltas seguidas son una palabra, como «área» o «integral», y no un producto
    if (read.filter((word) => /^[A-Za-z]$/.test(word)).length > 3) return null;
    out.push(...read);
  }
  return out;
}

/** «xsin» es x por sin. */
function words(text: string): string[] {
  const out: string[] = [];
  for (let rest = text; rest !== '';) {
    const known = [...FUNCTIONS, 'pi'].find((k) => rest.startsWith(k)) ?? rest.charAt(0);
    out.push(known);
    rest = rest.slice(known.length);
  }
  return out;
}

/** Null si está a medio escribir o no es una fórmula. */
export function readFormula(text: string): Tree | null {
  const list = text.length > 400 ? null : tokens(text);
  if (list === null || list.length === 0) return null;
  let at = 0;
  let depth = 0;
  const next = () => list[at];

  const sum = (): Tree => {
    if (++depth > 30) throw new Error();
    let tree = term();
    for (let sign = next(); sign === '+' || sign === '-' || sign === '±'; sign = next()) {
      at++;
      tree = { type: 'join', sign: sign === '-' ? '−' : sign, of: tree, by: term() };
    }
    depth--;
    return tree;
  };
  const term = (): Tree => {
    let tree = signed();
    for (let sign = next(); sign !== undefined && !'+-±)^'.includes(sign); sign = next()) {
      if (sign === '/') {
        at++;
        tree = { type: 'fraction', of: bare(tree), by: bare(signed()) };
      } else if (sign === '*') {
        at++;
        tree = { type: 'join', sign: '·', of: tree, by: signed() };
      } else tree = { type: 'join', sign: '', of: tree, by: power() };
    }
    return tree;
  };
  const signed = (): Tree => {
    const sign = next();
    if (sign !== '-' && sign !== '+' && sign !== '±') return power();
    if (++depth > 30) throw new Error();
    at++;
    const of = signed();
    depth--;
    return sign === '+' ? of : { type: sign === '-' ? 'minus' : 'plusMinus', of };
  };
  const power = (): Tree => {
    const of = atom();
    if (next() !== '^') return of;
    at++;
    return { type: 'power', of, by: bare(signed()) };
  };
  const atom = (): Tree => {
    const token = list[at++];
    if (token === undefined || /^[-+*/^)±]$/.test(token)) throw new Error();
    if (token === '(') return { type: 'group', of: closed() };
    if (/^\d/.test(token)) return { type: 'number', text: token };
    if (!FUNCTIONS.includes(token))
      return { type: 'name', text: token === 'pi' ? 'π' : token.replace(/'/g, '′') };
    if (list[at++] !== '(') throw new Error();
    const of = closed();
    if (token === 'sqrt') return { type: 'root', of };
    if (token === 'abs') return { type: 'abs', of };
    if (token === 'exp') return { type: 'power', of: { type: 'name', text: 'e' }, by: of };
    return { type: 'call', name: token, of };
  };
  const closed = (): Tree => {
    const tree = sum();
    if (list[at++] !== ')') throw new Error();
    return tree;
  };

  try {
    const tree = sum();
    return at === list.length ? tree : null;
  } catch {
    return null;
  }
}

/** Entre los límites de una fracción o de un exponente, los paréntesis sobran. */
const bare = (tree: Tree): Tree => (tree.type === 'group' ? tree.of : tree);

/** Lo que va a los lados de «=», «<»… y las respuestas separadas por «o», como x = 2 o x = 3. */
export function readLine(text: string): (Tree | string)[] | null {
  const out: (Tree | string)[] = [];
  for (const part of text.split(/(<=|>=|!=|[=<>≤≥≠;]|\s(?:o|ó|u|y)\s)/)) {
    const sign = part.trim();
    if (/^(<=|>=|!=|[=<>≤≥≠;]|o|ó|u|y)$/.test(sign) && out.length % 2 === 1) {
      out.push({ '<=': '≤', '>=': '≥', '!=': '≠' }[sign] ?? sign);
      continue;
    }
    const tree = readFormula(part);
    if (tree === null) return null;
    out.push(tree);
  }
  return out;
}

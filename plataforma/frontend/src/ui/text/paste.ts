/**
 * Lo pegado de Word o de Google Docs: quedan títulos, listas, tablas, imágenes, negrita, cursiva, subrayado y enlaces.
 * El editor bota después lo que no conoce; aquí se arregla lo que esos programas escriben a su manera.
 */
const REPLACED: Record<string, string> = {
  H3: 'h2',
  H4: 'h2',
  H5: 'h2',
  H6: 'h2',
  B: 'strong',
  I: 'em',
};

const styleOf = (el: Element) => (el.getAttribute('style') ?? '').toLowerCase();

function rename(el: Element, name: string): Element {
  const next = el.ownerDocument.createElement(name);
  next.append(...el.childNodes);
  el.replaceWith(next);
  return next;
}

/** «mso-list:l0 level2 lfo1»: Word pega sus listas como párrafos sueltos. */
function wordLists(root: Element): void {
  const doc = root.ownerDocument;
  let lists: Element[] = [];
  let previous: Element | null = null;
  for (const p of [...root.querySelectorAll('p')]) {
    const level = Number(/mso-list:[^;]*level(\d)/.exec(styleOf(p))?.[1] ?? 0);
    if (level === 0) continue;
    const label = [...p.querySelectorAll('span')].find((s) => styleOf(s).includes('mso-list:'));
    const ordered = /^\s*(\d+|[a-z]{1,4})[.)]/i.test(label?.textContent ?? '');
    label?.remove();
    // Otra lista si en medio hubo otra cosa
    if (previous === null || lists[0]?.nextElementSibling !== p) lists = [];
    lists.length = Math.min(lists.length, level);
    while (lists.length < level) {
      const list = doc.createElement(ordered ? 'ol' : 'ul');
      const parent = lists.at(-1);
      if (!parent) p.before(list);
      else {
        if (!parent.lastElementChild) parent.append(doc.createElement('li'));
        parent.lastElementChild?.append(list);
      }
      lists.push(list);
    }
    const item = doc.createElement('li');
    item.append(...p.childNodes);
    lists.at(-1)?.append(item);
    p.remove();
    previous = item;
  }
}

/** Las fotos de Word no vienen en el HTML, que solo dice dónde estaban en su disco: vienen aparte, en RTF. */
export function rtfImages(rtf: string): string[] {
  const out: string[] = [];
  for (const [, kind, hex = ''] of rtf.matchAll(
    /\{\\pict(?:(?!\\pict)[\s\S])*?\\(png|jpeg)blip(?:(?!\\pict)[\s\S])*?[\s}]([0-9a-f\s]{64,})\}/gi,
  )) {
    const clean = hex.replace(/\s/g, '');
    const bytes = clean.match(/../g)?.map((b) => String.fromCharCode(parseInt(b, 16))) ?? [];
    out.push(`data:image/${kind ?? 'png'};base64,${btoa(bytes.join(''))}`);
  }
  return out;
}

export function clean(html: string, rtf = ''): Document {
  // Word marca lo que otros programas no deben mostrar
  const doc = new DOMParser().parseFromString(
    html.replace(/<!\[if [^\]]*\]>|<!\[endif\]>/g, ''),
    'text/html',
  );
  const { body } = doc;
  body
    .querySelectorAll('script, style, meta, link, title, iframe, object, form, input, button, svg')
    .forEach((el) => el.remove());
  const comments = doc.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const found: Node[] = [];
  while (comments.nextNode()) found.push(comments.currentNode);
  found.forEach((c) => c.parentNode?.removeChild(c));

  wordLists(body);
  for (const el of [...body.querySelectorAll('*')]) {
    const style = styleOf(el);
    const word = /mso(title|heading(\d))/i.exec(el.className);
    // Google envuelve todo en una negrita que no lo es
    if (el.tagName === 'B' && /font-weight:\s*(normal|400)/.test(style))
      el.replaceWith(...el.childNodes);
    else if (el.tagName === 'P' && word)
      rename(el, word[2] === undefined || word[2] === '1' ? 'h1' : 'h2');
    else if (REPLACED[el.tagName]) rename(el, REPLACED[el.tagName] ?? 'p');
    else if (el.tagName === 'SPAN') {
      const doc = el.ownerDocument;
      const around: string[] = [];
      if (/font-weight:\s*(bold|[6-9]00)/.test(style)) around.push('strong');
      if (/font-style:\s*italic/.test(style)) around.push('em');
      if (/text-decoration[^;]*underline/.test(style) && !el.closest('a')) around.push('u');
      for (const name of around) {
        const mark = doc.createElement(name);
        mark.append(...el.childNodes);
        el.append(mark);
      }
    }
  }
  // Un título ya es grueso
  body
    .querySelectorAll('h1 strong, h2 strong, a u')
    .forEach((el) => el.replaceWith(...el.childNodes));
  body.querySelectorAll('[style]').forEach((el) => el.removeAttribute('style'));

  const pictures = rtfImages(rtf);
  let at = 0;
  body.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') ?? '';
    if (src.startsWith('file:')) img.setAttribute('src', pictures[at++] ?? '');
  });
  return doc;
}

/** Google Docs no manda sus imágenes: manda sus direcciones, y el servidor las copia. */
export const fromGoogle = (src: string): boolean =>
  /^https:\/\/([a-z0-9-]+\.)+googleusercontent\.com\//i.test(src);

/** La imagen que viene dentro de lo pegado. */
export function inlineImage(src: string): File | null {
  const [, type, data] = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/s.exec(src) ?? [];
  if (type === undefined || data === undefined) return null;
  try {
    const bytes = Uint8Array.from(atob(data.trim()), (c) => c.charCodeAt(0));
    return new File([bytes], `imagen.${type.slice(6)}`, { type });
  } catch {
    return null;
  }
}

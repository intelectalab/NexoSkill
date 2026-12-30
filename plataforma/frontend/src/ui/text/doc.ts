import type { JSONContent } from '@tiptap/core';

import {
  type Block,
  type Embed,
  type Inline,
  join,
  type ListBlock,
  type Run,
  type Tone,
} from './read';

/** Lo que se lee del texto, como lo entiende el editor, y de vuelta. */
const inlineTo = (of: Inline[]): JSONContent[] =>
  of.map((r) => {
    if ('line' in r) return { type: 'hardBreak' };
    if ('formula' in r)
      return { type: 'formula', attrs: { text: r.formula, latex: r.latex ?? false } };
    const marks = [
      ...(r.href === undefined ? [] : [{ type: 'link', attrs: { href: r.href } }]),
      ...(r.bold ? [{ type: 'bold' }] : []),
      ...(r.italic ? [{ type: 'italic' }] : []),
      ...(r.under ? [{ type: 'underline' }] : []),
    ];
    return { type: 'text', text: r.text, ...(marks.length > 0 ? { marks } : {}) };
  });

const paragraph = (of: Inline[]): JSONContent => ({ type: 'paragraph', content: inlineTo(of) });

const listTo = (list: ListBlock): JSONContent => ({
  type: list.ordered ? 'orderedList' : 'bulletList',
  ...(list.ordered ? { attrs: { start: list.start } } : {}),
  content: list.items.map((item) => ({
    type: 'listItem',
    content: [paragraph(item.of), ...item.inside.map(listTo)],
  })),
});

const orEmpty = (content: JSONContent[]) =>
  content.length > 0 ? content : [{ type: 'paragraph' } as JSONContent];

export function toNode(block: Block): JSONContent {
  switch (block.type) {
    case 'heading':
      return { type: 'heading', attrs: { level: block.level }, content: inlineTo(block.of) };
    case 'paragraph':
      return paragraph(block.of);
    case 'list':
      return listTo(block);
    case 'quote':
      return { type: 'blockquote', content: orEmpty(block.of.map(paragraph)) };
    case 'table':
      return {
        type: 'table',
        content: block.rows.map((row, i) => ({
          type: 'tableRow',
          content: row.map((cell) => ({
            type: block.header && i === 0 ? 'tableHeader' : 'tableCell',
            content: [paragraph(cell)],
          })),
        })),
      };
    case 'callout':
      return {
        type: 'callout',
        attrs: { tone: block.tone },
        content: orEmpty(block.of.map(toNode)),
      };
    case 'columns':
      return {
        type: 'columns',
        content: block.of.map((c) => ({ type: 'column', content: orEmpty(c.map(toNode)) })),
      };
    case 'code':
      return {
        type: 'codeBlock',
        ...(block.text ? { content: [{ type: 'text', text: block.text }] } : {}),
      };
    default:
      return { type: 'embed', attrs: { block } };
  }
}

const kids = (node: JSONContent) => node.content ?? [];

const inlineFrom = (nodes: JSONContent[]): Inline[] =>
  join(
    nodes.flatMap((n): Inline[] => {
      if (n.type === 'hardBreak') return [{ line: true }];
      if (n.type === 'formula') {
        const { text, latex } = n.attrs as { text: string; latex?: boolean };
        return [latex ? { formula: text, latex } : { formula: text }];
      }
      const run: Run = { text: n.text ?? '' };
      for (const mark of n.marks ?? []) {
        if (mark.type === 'bold') run.bold = true;
        if (mark.type === 'italic') run.italic = true;
        if (mark.type === 'underline') run.under = true;
        if (mark.type === 'link') run.href = String(mark.attrs?.href);
      }
      return [run];
    }),
  );

/** Varios párrafos donde solo cabe uno: cada uno en su renglón. */
const together = (nodes: JSONContent[]): Inline[] =>
  nodes.flatMap((n, i) => [
    ...(i > 0 ? [{ line: true as const }] : []),
    ...(n.type === 'paragraph' ? inlineFrom(kids(n)) : [{ text: '' }]),
  ]);

function listFrom(node: JSONContent): ListBlock {
  const isList = (n: JSONContent) => n.type === 'bulletList' || n.type === 'orderedList';
  return {
    type: 'list',
    ordered: node.type === 'orderedList',
    start: node.type === 'orderedList' ? Number(node.attrs?.start ?? 1) : 1,
    items: kids(node).map((item) => ({
      of: together(kids(item).filter((n) => !isList(n))),
      inside: kids(item).filter(isList).map(listFrom),
    })),
  };
}

export function fromNode(node: JSONContent): Block {
  switch (node.type) {
    case 'heading':
      return {
        type: 'heading',
        level: node.attrs?.level === 1 ? 1 : 2,
        of: inlineFrom(kids(node)),
      };
    case 'bulletList':
    case 'orderedList':
      return listFrom(node);
    case 'blockquote':
      return { type: 'quote', of: kids(node).map((p) => inlineFrom(kids(p))) };
    case 'table':
      return {
        type: 'table',
        header: kids(kids(node)[0] ?? {}).every((c) => c.type === 'tableHeader'),
        rows: kids(node).map((row) => kids(row).map((cell) => together(kids(cell)))),
      };
    case 'callout':
      return {
        type: 'callout',
        tone: (node.attrs?.tone as Tone | undefined) ?? 'warn',
        of: kids(node).map(fromNode),
      };
    case 'columns':
      return { type: 'columns', of: kids(node).map((c) => kids(c).map(fromNode)) };
    case 'codeBlock':
      return {
        type: 'code',
        text: kids(node)
          .map((n) => n.text ?? '')
          .join(''),
      };
    case 'embed':
      return (node.attrs as { block: Embed }).block;
    default:
      return { type: 'paragraph', of: inlineFrom(kids(node)) };
  }
}

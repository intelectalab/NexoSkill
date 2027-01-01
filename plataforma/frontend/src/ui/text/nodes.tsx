import { Extension, mergeAttributes, Node } from '@tiptap/core';
import { Blockquote } from '@tiptap/extension-blockquote';
import { ListItem } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { createContext, useContext } from 'react';

import { Formula } from '../Formula';
import { toLatex } from '../formula/toLatex';
import { EmbedView, Latex } from '../RichText';
import { type Embed, readBlocks, type Tone, tones } from './read';
import { texts as t } from './texts';
import { writeBlock } from './write';

/** Abrir su ventana para cambiar lo que ya está puesto. */
export const EditThis = createContext<
  (what: Embed | { formula: string; latex: boolean }, at: number) => void
>(() => undefined);

const small = 'bg-surface border-line hover:bg-soft min-h-11 rounded-lg border px-3 font-semibold';

function EmbedBox({ node, getPos, deleteNode, selected }: NodeViewProps) {
  const edit = useContext(EditThis);
  const block = (node.attrs as { block: Embed }).block;
  return (
    <NodeViewWrapper
      contentEditable={false}
      data-drag-handle
      className={`my-3 flow-root rounded-xl border-2 border-dashed p-2 ${selected ? 'border-brand-ink' : 'border-line'}`}
    >
      <div inert={block.type === 'file'}>
        <EmbedView block={block} />
      </div>
      <div className="clear-both flex flex-wrap gap-2 pt-2 text-[0.9375rem]">
        {(block.type === 'image' || block.type === 'video' || block.type === 'site') && (
          <button type="button" className={small} onClick={() => edit(block, getPos() ?? 0)}>
            {t.change}
          </button>
        )}
        <button type="button" className={small} onClick={() => deleteNode()}>
          {t.remove}
        </button>
      </div>
    </NodeViewWrapper>
  );
}

function FormulaBox({ node, getPos, selected }: NodeViewProps) {
  const edit = useContext(EditThis);
  const { text, latex } = node.attrs as { text: string; latex: boolean };
  const look = `bg-soft inline rounded px-1.5 ${selected ? 'outline-brand-ink outline-2' : ''}`;
  // Una antigua con variables, como «{a}x», solo se puede dibujar así
  const drawn = latex ? text : text.includes('{') ? toLatex(text) : null;
  return (
    <NodeViewWrapper as="span" contentEditable={false}>
      <button
        type="button"
        aria-label={`${t.formula}: ${text}`}
        className={look}
        onClick={() => edit({ formula: text, latex }, getPos() ?? 0)}
      >
        {drawn === null ? <Formula text={text} /> : <Latex text={drawn} />}
      </button>
    </NodeViewWrapper>
  );
}

/** Al copiar y pegar dentro del editor viaja como su propio texto, y se vuelve a leer con las mismas reglas. */
function readEmbed(source: string | null): Embed | null {
  const block = source === null ? undefined : readBlocks(source)[0]?.block;
  return block && ['image', 'file', 'audio', 'movie', 'video', 'site'].includes(block.type)
    ? (block as Embed)
    : null;
}

const EmbedNode = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    block: {
      default: null,
      parseHTML: (el: HTMLElement) => readEmbed(el.getAttribute('data-embed')),
      renderHTML: (attrs: { block?: Embed }) => ({
        'data-embed': attrs.block ? writeBlock(attrs.block) : '',
      }),
    },
  }),
  parseHTML: () => [
    {
      tag: 'div[data-embed]',
      getAttrs: (el) => (readEmbed(el.getAttribute('data-embed')) ? null : false),
    },
  ],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(EmbedBox),
});

const FormulaNode = Node.create({
  name: 'formula',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    text: {
      default: '',
      parseHTML: (el: HTMLElement) => (el.getAttribute('data-formula') ?? '').replace(/[`\n]/g, ''),
      renderHTML: (attrs: { text?: string }) => ({ 'data-formula': attrs.text ?? '' }),
    },
    latex: {
      default: false,
      parseHTML: (el: HTMLElement) => el.hasAttribute('data-latex'),
      renderHTML: (attrs: { latex?: boolean }) => (attrs.latex ? { 'data-latex': '' } : {}),
    },
  }),
  parseHTML: () => [{ tag: 'span[data-formula]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(FormulaBox, { as: 'span' }),
});

const box = (name: string, content: string, group: string, className: string) =>
  Node.create({
    name,
    group,
    content,
    defining: true,
    isolating: name === 'column',
    parseHTML: () => [{ tag: `div[data-${name}]` }],
    renderHTML: ({ HTMLAttributes }) => [
      'div',
      mergeAttributes(HTMLAttributes, { [`data-${name}`]: '', class: className }),
      0,
    ],
  });

/** Lo que cabe dentro de un aviso o de una columna: ni otro aviso ni otras columnas. */
const INSIDE = '(paragraph | heading | bulletList | orderedList | blockquote | embed)+';

const starter = (code: boolean) =>
  StarterKit.configure({
    heading: { levels: [1, 2] },
    strike: false,
    code: false,
    ...(code ? {} : { codeBlock: false }),
    horizontalRule: false,
    blockquote: false,
    listItem: false,
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: 'https',
      HTMLAttributes: { class: 'text-brand-ink underline', target: null, rel: null },
      isAllowedUri: (url) => /^(https:\/\/[^\s)]+|curso:[0-9a-f-]{36})$/.test(url),
      shouldAutoLink: (url) => url.startsWith('https://'),
    },
  });

const common = [
  Blockquote.extend({ content: 'paragraph+' }),
  ListItem.extend({ content: 'paragraph (bulletList | orderedList)*' }),
  EmbedNode,
  FormulaNode,
];

export const shortNodes = [starter(false), ...common];
/** El de un correo: negrita, cursiva, listas, enlaces e imágenes. Lo demás que se pegue queda como texto. */
export const mailNodes = [
  starter(false).configure({ heading: false, underline: false }),
  ListItem.extend({ content: 'paragraph' }),
  EmbedNode,
];
export const fullNodes = [
  starter(true),
  ...common,
  // Sin el atributo «style», que la política de seguridad bloquea
  Table.extend({ renderHTML: () => ['table', ['tbody', 0]] }).configure({ resizable: false }),
  TableRow,
  TableHeader.extend({ content: 'paragraph+' }),
  TableCell.extend({ content: 'paragraph+' }),
  box('callout', INSIDE, 'block', 'text-callout').extend({
    addAttributes: () => ({
      tone: {
        default: 'warn',
        parseHTML: (el: HTMLElement) => {
          const tone = el.getAttribute('data-tone') ?? '';
          return tone in tones ? tone : 'warn';
        },
        renderHTML: (attrs: { tone?: Tone }) => ({ 'data-tone': attrs.tone ?? 'warn' }),
      },
    }),
  }),
  box('columns', 'column{2,3}', 'block', 'text-columns'),
  box('column', INSIDE, '', 'text-column'),
];

/** Resalta «{P}» y «[[figura 1]]», que siguen siendo texto: se escriben, se copian y se borran como cualquiera. */
const Marks = Extension.create({
  name: 'questionMarks',
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        decorations: ({ doc }) => {
          const found: Decoration[] = [];
          doc.descendants((node, at) => {
            for (const m of (node.text ?? '').matchAll(/\{(?![_*])[^{}\n]+\}|\[\[figura \d\]\]/g))
              found.push(
                Decoration.inline(at + m.index, at + m.index + m[0].length, {
                  class: 'bg-soft text-brand-ink rounded px-1 font-semibold',
                }),
              );
          });
          return DecorationSet.create(doc, found);
        },
      },
    }),
  ],
});
export const questionNodes = [...fullNodes, Marks];

import type { Editor } from '@tiptap/core';
import { Fragment, type Node as DocNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';

export type BoxName = 'callout' | 'columns' | 'table';

/** El bloque de ese nombre donde está el cursor, y en cuál de sus partes. */
function around(editor: Editor, name: BoxName) {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === name) return { node, at: $from.before(depth), part: $from.index(depth) };
  }
  return null;
}

const children = (node: DocNode) => node.content.content;
const hasText = (node: DocNode) => node.content.size > 0 || node.isAtom;

function put(editor: Editor, at: number, old: DocNode, nodes: DocNode[]) {
  const { state, view } = editor;
  const tr = state.tr.replaceWith(at, at + old.nodeSize, Fragment.from(nodes));
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(at + 1, tr.doc.content.size))));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** Quita el recuadro, no lo escrito: lo de dentro queda suelto en su lugar. */
export function unwrap(editor: Editor, name: BoxName) {
  const found = around(editor, name);
  if (!found) return;
  const { node, at } = found;
  const inside =
    name === 'callout'
      ? children(node)
      : name === 'columns'
        ? children(node).flatMap(children)
        : children(node).flatMap((row) => children(row).flatMap(children));
  const kept = inside.filter(hasText);
  const empty = editor.schema.nodes.paragraph?.create();
  put(editor, at, node, kept.length > 0 || !empty ? kept : [empty]);
}

/** Otra columna, vacía, al final. */
export function addColumn(editor: Editor) {
  const found = around(editor, 'columns');
  const { column, paragraph } = editor.schema.nodes;
  if (!found || !column || !paragraph || found.node.childCount > 2) return;
  const { node, at } = found;
  put(editor, at, node, [
    node.copy(node.content.append(Fragment.from(column.create(null, paragraph.create())))),
  ]);
}

/** Quita la columna donde está el cursor. Lo que tenía escrito pasa a la de al lado. */
export function dropColumn(editor: Editor) {
  const found = around(editor, 'columns');
  if (!found) return;
  const { node, at, part } = found;
  if (node.childCount < 3) return unwrap(editor, 'columns');
  const columns = children(node);
  const gone = children(node.child(part)).filter(hasText);
  const next = part === 0 ? 1 : part - 1;
  const content = columns.flatMap((column, i) =>
    i === part
      ? []
      : i === next
        ? [
            column.copy(
              Fragment.from(
                part === 0 ? [...gone, ...children(column)] : [...children(column), ...gone],
              ),
            ),
          ]
        : [column],
  );
  put(editor, at, node, [node.copy(Fragment.from(content))]);
}

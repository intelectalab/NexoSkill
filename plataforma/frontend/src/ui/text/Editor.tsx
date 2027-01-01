import type { Node as DocNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { type Editor as TipTap, EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { Redo2, Undo2 } from 'lucide-react';
import { type ReactNode, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { asApiError } from '../../http';
import { Button } from '../Button';
import { addColumn, dropColumn, unwrap } from './blocks';
import { problemIn } from './check';
import { fromNode, toNode } from './doc';
import { ImageDialog } from './ImageDialog';
import { EditThis, fullNodes, mailNodes, questionNodes, shortNodes } from './nodes';
import { clean, fromGoogle, inlineImage } from './paste';
import { type Embed, type ImageBlock, readBlocks, type Tone } from './read';
import { FormulaDialog, LinkDialog, OutsideDialog, RecordDialog } from './SmallDialogs';
import { texts as t } from './texts';
import { TextToolsContext, type UploadKind } from './upload';
import { writeBlock, writeBlocks } from './write';
import { TextWriterContext } from './writer';

export interface EditorProps {
  value: string;
  onChange: (text: string) => void;
  /** Corto: para conversar. Completo: para enseñar. */
  size: 'short' | 'full' | 'question' | 'mail';
  /** Solo en una pregunta o en un correo. */
  variables?: string[];
  onFigure?: ((put: (mark: string) => void) => void) | undefined;
  /** En una retroalimentación: también imágenes, audios y videos. */
  media?: boolean;
  labelledBy: string;
  describedBy: string | undefined;
  invalid: boolean;
  rows: number;
  autoFocus: boolean;
  disabled: boolean;
  maxLength: number | undefined;
  placeholder: string | undefined;
}

type Open =
  | { what: 'image'; editing: ImageBlock | null; at: number | null; dropped: File | null }
  | { what: 'video'; url: string; at: number | null }
  | { what: 'site'; url: string; at: number | null }
  | { what: 'media'; url: string; at: number | null }
  | { what: 'formula'; text: string; latex: boolean; at: number | null }
  | { what: 'link'; href: string | null; text: string }
  | { what: 'record' }
  | { what: 'write' };

/** Cómo estaba escrito cada bloque. Los que nadie toca siguen siendo el mismo nodo, y se guardan letra por letra. */
type Sources = WeakMap<DocNode, string>;

const contentOf = (text: string) => {
  const read = readBlocks(text);
  return {
    read,
    doc: {
      type: 'doc',
      content: read.length > 0 ? read.map((r) => toNode(r.block)) : [{ type: 'paragraph' }],
    },
  };
};

function textOf(editor: TipTap, sources: Sources): string {
  const parts: string[] = [];
  editor.state.doc.forEach((node) => {
    const known = sources.get(node);
    if (known !== undefined) parts.push(known);
    else {
      const block = fromNode(node.toJSON() as Parameters<typeof fromNode>[0]);
      const text = writeBlocks([block]);
      if (text !== '') parts.push(text);
    }
  });
  return parts.join('\n\n');
}

function remember(editor: TipTap, text: string, sources: Sources): void {
  const { read } = contentOf(text);
  editor.state.doc.forEach((node, _, i) => {
    const one = read[i];
    if (one) sources.set(node, one.source);
  });
}

export default function Editor(props: EditorProps) {
  const { value, size, maxLength } = props;
  const tools = useContext(TextToolsContext);
  const writer = useContext(TextWriterContext);
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Se está escribiendo con marcas, y cómo estaba al empezar. */
  const [source, setSource] = useState<{ text: string; before: string } | null>(null);
  const latest = useRef(props);
  const sources = useRef<Sources>(new WeakMap());
  /** Lo último que se avisó: si llega otra cosa, cambió desde afuera. */
  const told = useRef(value);
  /** Cómo se lee al abrirlo: abrir no es cambiar. */
  const opened = useRef({ text: '', value });
  useEffect(() => {
    latest.current = props;
  });

  const editor = useEditor({
    extensions: { full: fullNodes, short: shortNodes, question: questionNodes, mail: mailNodes }[
      size
    ],
    content: contentOf(value).doc,
    injectCSS: false,
    autofocus: props.autoFocus ? 'end' : false,
    editable: !props.disabled,
    // La barra se entera por su cuenta de lo que cambia
    shouldRerenderOnTransaction: false,
    onCreate: ({ editor }) => {
      remember(editor, latest.current.value, sources.current);
      opened.current = { text: textOf(editor, sources.current), value: latest.current.value };
    },
    onUpdate: ({ editor }) => {
      const text = textOf(editor, sources.current);
      // Abrir no es cambiar, y deshacerlo todo tampoco: se queda lo que estaba guardado
      const next = text === opened.current.text ? opened.current.value : text;
      if (next === told.current) return;
      told.current = next;
      latest.current.onChange(next);
    },
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': props.labelledBy,
        class: `text-editor ${rowsToHeight(props.rows)}`,
      },
      handlePaste: (_, event) => paste(event),
      handleDrop: (_, event, __, moved) => {
        if (moved || !event.dataTransfer?.files.length) return false;
        event.preventDefault();
        event.stopPropagation();
        void bring([...event.dataTransfer.files]);
        return true;
      },
    },
  });

  // Lo que se vació o se cargó desde afuera
  useEffect(() => {
    if (value === told.current) return;
    told.current = value;
    editor.commands.setContent(contentOf(value).doc, { emitUpdate: false });
    remember(editor, value, sources.current);
    opened.current = { text: textOf(editor, sources.current), value };
  }, [value, editor]);
  useEffect(() => editor.setEditable(!props.disabled, false), [editor, props.disabled]);
  useEffect(() => {
    const at = editor.view.dom;
    at.setAttribute('aria-invalid', String(props.invalid));
    if (props.describedBy) at.setAttribute('aria-describedby', props.describedBy);
    else at.removeAttribute('aria-describedby');
  }, [editor, props.describedBy, props.invalid]);

  const insert = (block: Embed, at: number | null = null) => {
    const node = { type: 'embed', attrs: { block } };
    if (at !== null)
      editor.chain().focus().setNodeSelection(at).updateAttributes('embed', { block }).run();
    else
      editor
        .chain()
        .focus()
        .insertContent([node, { type: 'paragraph' }])
        .run();
  };

  const send = async (file: File, kind: UploadKind) => {
    setProblem(null);
    setBusy(t.uploading(file.name));
    try {
      const stored = await tools.upload(file, kind);
      if (stored.status === 'CLEAN') return stored;
      setProblem(stored.status === 'INFECTED' ? t.infected : t.slow);
    } catch (e) {
      const error = asApiError(e);
      setProblem(error.fields.file ?? error.message);
    } finally {
      setBusy(null);
    }
    return null;
  };

  const bring = async (files: File[]) => {
    // Las figuras de una pregunta van aparte, con su autor
    if (size === 'question' && !props.media) return setProblem(t.onlyText);
    const [first] = files;
    if (files.length === 1 && first?.type.startsWith('image/'))
      return setOpen({ what: 'image', editing: null, at: null, dropped: first });
    // A un correo no va un archivo: muchos programas lo toman por basura
    if (size === 'mail') return setProblem(t.onlyImages);
    for (const file of files) {
      const kind = file.type.startsWith('image/')
        ? 'image'
        : file.type.startsWith('audio/') && (size === 'full' || props.media)
          ? 'audio'
          : file.type.startsWith('video/') && props.media
            ? 'video'
            : 'file';
      const stored = await send(file, kind);
      if (!stored) continue;
      if (kind === 'image') insert(newImage(stored.id, file.name.replace(/\.\w+$/, '')));
      else insert({ type: typeOf(kind), id: stored.id, name: file.name });
    }
  };

  const paste = (event: ClipboardEvent): boolean => {
    const data = event.clipboardData;
    if (!data) return false;
    const html = data.getData('text/html');
    const files = [...data.files];
    // Word también manda una foto de lo copiado: solo vale si no hay texto
    if (html === '' || (files.length > 0 && !/<(p|li|td|h\d|span)[\s>]/i.test(html))) {
      if (files.length === 0) return false;
      event.preventDefault();
      event.stopPropagation();
      void bring(files);
      return true;
    }
    event.preventDefault();
    void putHtml(clean(html, data.getData('text/rtf')));
    return true;
  };

  const putHtml = async (doc: Document) => {
    let lost = 0;
    if (doc.body.querySelector('img')) setBusy(t.bringing);
    for (const img of doc.body.querySelectorAll('img')) {
      const src = img.getAttribute('src') ?? '';
      const file = inlineImage(src);
      const stored =
        size === 'question' && !props.media
          ? null
          : file
            ? await send(file, 'image')
            : fromGoogle(src) && tools.bring
              ? await tools.bring(src).catch(() => null)
              : null;
      if (!stored) {
        lost++;
        img.remove();
        continue;
      }
      const box = doc.createElement('div');
      box.setAttribute('data-embed', writeBlock(newImage(stored.id, img.alt)));
      // Una imagen es su propio bloque: no puede quedar dentro de un párrafo
      const holder = img.closest('p, h1, h2');
      if (holder && !holder.closest('td, th, li')) holder.after(box);
      else img.before(box);
      img.remove();
    }
    setBusy(null);
    editor
      .chain()
      .focus()
      .insertContent(doc.body.innerHTML, { parseOptions: { preserveWhitespace: false } })
      .run();
    if (lost > 0) setProblem(t.lost(lost));
  };

  const link = () => {
    const { from, to } = editor.state.selection;
    const href = editor.isActive('link')
      ? String((editor.getAttributes('link') as { href?: string }).href)
      : null;
    if (href !== null) editor.commands.extendMarkRange('link');
    const now = href === null ? { from, to } : editor.state.selection;
    setOpen({ what: 'link', href, text: editor.state.doc.textBetween(now.from, now.to, ' ') });
  };

  const close = () => {
    setOpen(null);
    editor.commands.focus();
  };
  const foot =
    busy ??
    (size === 'mail'
      ? t.footPlain
      : size !== 'question'
        ? t.foot
        : props.variables?.length
          ? t.footQuestion(props.variables[0] ?? '')
          : null);
  const count = value.length;
  const near = maxLength !== undefined && count > maxLength * 0.8;

  return (
    <EditThis
      value={(what, at) => {
        if ('formula' in what)
          setOpen({ what: 'formula', text: what.formula, latex: what.latex, at });
        else if (what.type === 'image')
          setOpen({ what: 'image', editing: what, at, dropped: null });
        else if (what.type === 'video' || what.type === 'site')
          setOpen({ what: what.type, url: what.url, at });
      }}
    >
      <div
        className={`bg-surface min-w-0 overflow-hidden rounded-xl border ${props.invalid ? 'border-bad' : 'border-muted'} focus-within:outline-brand-ink focus-within:outline-2`}
      >
        {source && (
          <Source
            text={source.text}
            rows={props.rows}
            onChange={(text) => {
              setSource({ ...source, text });
              // Se guarda solo lo que se puede leer: mientras tanto queda lo anterior
              if (problemIn(text) === null) props.onChange(text);
            }}
            onUndo={() => {
              setSource({ ...source, text: source.before });
              props.onChange(source.before);
            }}
            onClose={() => setSource(null)}
          />
        )}
        <div hidden={source !== null}>
          <Toolbar
            editor={editor}
            size={size}
            media={props.media ?? false}
            variables={props.variables ?? []}
            onFigure={
              props.onFigure &&
              (() => props.onFigure?.((mark) => editor.chain().focus().insertContent(mark).run()))
            }
            disabled={props.disabled || busy !== null}
            onOpen={setOpen}
            onSource={() => setSource({ text: value, before: value })}
            onLink={link}
            writes={writer !== null}
            onFile={(file, kind) => {
              void send(file, kind).then((stored) => {
                if (stored) insert({ type: typeOf(kind), id: stored.id, name: file.name });
              });
            }}
          />
          <div className="relative">
            <Placeholder editor={editor} text={props.placeholder} />
            <EditorContent editor={editor} />
          </div>
        </div>
        <div className="border-line text-muted flex flex-wrap justify-between gap-x-4 border-t px-4 py-2 text-[0.9375rem] empty:hidden">
          {foot && <span role="status">{foot}</span>}
          {near && (
            <span className={count > maxLength ? 'text-bad font-semibold' : ''}>
              {count > maxLength ? t.tooLong(count - maxLength) : t.letters(count, maxLength)}
            </span>
          )}
        </div>
      </div>
      {problem && (
        <p role="alert" className="text-bad font-semibold">
          {problem}
        </p>
      )}
      {open &&
        createPortal(
          open.what === 'image' ? (
            <ImageDialog
              plain={size === 'mail'}
              editing={open.editing}
              dropped={open.dropped}
              onClose={close}
              onDone={(block) => {
                setOpen(null);
                insert(block, open.at);
              }}
            />
          ) : open.what === 'video' || open.what === 'site' || open.what === 'media' ? (
            <OutsideDialog
              what={open.what}
              url={open.url}
              onClose={close}
              onDone={(block) => {
                setOpen(null);
                insert(block, open.at);
              }}
            />
          ) : open.what === 'formula' ? (
            <FormulaDialog
              text={open.text}
              latex={open.latex}
              variables={props.variables ?? []}
              onClose={close}
              onDone={(text, latex) => {
                setOpen(null);
                const { at } = open;
                if (at === null)
                  editor
                    .chain()
                    .focus()
                    .insertContent({ type: 'formula', attrs: { text, latex } })
                    .run();
                else
                  editor
                    .chain()
                    .focus()
                    .setNodeSelection(at)
                    .updateAttributes('formula', { text, latex })
                    .run();
              }}
            />
          ) : open.what === 'record' ? (
            <RecordDialog
              onClose={close}
              onDone={(audio) => {
                setOpen(null);
                void send(audio, 'audio').then((stored) => {
                  if (stored) insert({ type: 'audio', id: stored.id, name: t.recordings.name });
                });
              }}
            />
          ) : open.what === 'write' ? (
            // Su formulario está dentro del que se edita: lo que se envía ahí no lo guarda
            <div onSubmit={(e) => e.stopPropagation()}>
              {writer?.({
                onClose: close,
                onDone: (text) => {
                  setOpen(null);
                  editor.chain().focus().insertContent(contentOf(text).doc.content).run();
                },
              })}
            </div>
          ) : (
            <LinkDialog
              href={open.href}
              text={open.text}
              onClose={close}
              onRemove={() => {
                setOpen(null);
                editor.chain().focus().unsetLink().run();
              }}
              onDone={(href, text) => {
                setOpen(null);
                // Si no cambió el texto, conserva su negrita o sus fórmulas
                if (text === open.text) editor.chain().focus().setLink({ href }).run();
                else
                  editor
                    .chain()
                    .focus()
                    .insertContent({
                      type: 'text',
                      text,
                      marks: [{ type: 'link', attrs: { href } }],
                    })
                    .run();
              }}
            />
          ),
          document.body,
        )}
    </EditThis>
  );
}

/** Cuántas columnas tiene donde está el cursor. */
function partsOf({ state }: { state: TipTap['state'] }): number {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--)
    if ($from.node(depth).type.name === 'columns') return $from.node(depth).childCount;
  return 0;
}

/** El mismo texto, con las marcas con que se guarda. No es HTML: lo lee el mismo lector de siempre. */
function Source({
  text,
  rows,
  onChange,
  onUndo,
  onClose,
}: {
  text: string;
  rows: number;
  onChange: (text: string) => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const problem = problemIn(text);
  return (
    <div className="grid gap-2 p-3">
      <p id={`${id}-hint`} className="text-muted text-[0.9375rem]">
        {t.source.hint}
      </p>
      <textarea
        autoFocus
        aria-label={t.source.label}
        aria-describedby={`${id}-hint`}
        aria-invalid={problem ? true : undefined}
        value={text}
        rows={Math.max(rows, 12)}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        className={`bg-soft w-full rounded-lg border p-3 font-mono text-[0.9375rem] ${problem ? 'border-bad' : 'border-line'}`}
      />
      {problem && (
        <p role="alert" className="text-bad font-semibold">
          {problem} {t.source.kept}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={problem !== null} onClick={onClose}>
          {t.source.close}
        </Button>
        <Button look="plain" onClick={onUndo}>
          {t.source.undo}
        </Button>
      </div>
    </div>
  );
}

const typeOf = (kind: 'file' | 'audio' | 'video') => (kind === 'video' ? 'movie' : kind);

const newImage = (id: string, alt: string): ImageBlock => ({
  type: 'image',
  ref: `imagen:${id}`,
  alt,
  size: 'mediana',
  place: 'centro',
  credit: '',
});

const rowsToHeight = (rows: number) =>
  rows <= 3 ? 'min-h-24' : rows <= 6 ? 'min-h-36' : 'min-h-72';

function Placeholder({ editor, text }: { editor: TipTap; text: string | undefined }) {
  const empty = useEditorState({ editor, selector: ({ editor }) => editor.isEmpty });
  return text && empty ? (
    <p aria-hidden="true" className="text-muted pointer-events-none absolute px-4 py-3">
      {text}
    </p>
  ) : null;
}

const key =
  'hover:bg-surface aria-pressed:bg-brand aria-pressed:text-on-brand grid min-h-11 min-w-11 place-items-center rounded-lg px-2.5 font-semibold disabled:opacity-50';

function Key({
  label,
  on,
  children,
  ...props
}: {
  label?: string;
  on?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      // No quita la selección del texto
      onMouseDown={(e) => e.preventDefault()}
      className={key}
      {...props}
    >
      {children}
    </button>
  );
}

function FileKey({
  label,
  accept,
  disabled,
  onFile,
}: {
  label: string;
  accept: string;
  disabled: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Key disabled={disabled} onClick={() => input.current?.click()}>
        {label}
      </Key>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={label}
        accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}

function Toolbar({
  editor,
  size,
  media,
  variables,
  onFigure,
  disabled,
  writes,
  onOpen,
  onSource,
  onLink,
  onFile,
}: {
  editor: TipTap;
  size: EditorProps['size'];
  media: boolean;
  variables: string[];
  onFigure: (() => void) | undefined;
  disabled: boolean;
  /** Se puede pedir un texto a la IA. */
  writes: boolean;
  onOpen: (open: Open) => void;
  onSource: () => void;
  onLink: () => void;
  onFile: (file: File, kind: 'file' | 'audio' | 'video') => void;
}) {
  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: e.isActive('heading', { level: 1 })
        ? '1'
        : e.isActive('heading', { level: 2 })
          ? '2'
          : e.isActive('blockquote')
            ? 'quote'
            : 'p',
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      under: e.isActive('underline'),
      bullets: e.isActive('bulletList'),
      numbers: e.isActive('orderedList'),
      link: e.isActive('link'),
      table: e.isActive('table'),
      callout: e.isActive('callout'),
      columns: e.isActive('columns'),
      tone: (e.getAttributes('callout') as { tone?: Tone }).tone ?? 'warn',
      parts: e.isActive('columns') ? partsOf(e) : 0,
      code: e.isActive('codeBlock'),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  const [full, question, mail] = [size === 'full', size === 'question', size === 'mail'];
  const line = <span aria-hidden="true" className="bg-line mx-1 my-2 w-px self-stretch" />;
  const boxed = now.callout || now.columns || now.table;

  const restyle = (style: string) => {
    const chain = run();
    if (now.style === 'quote') chain.toggleBlockquote();
    if (style === '1') chain.setHeading({ level: 1 });
    else if (style === '2') chain.setHeading({ level: 2 });
    else {
      chain.setParagraph();
      if (style === 'quote') chain.toggleBlockquote();
    }
    chain.run();
  };
  /** Dos columnas, o un aviso, con lo que ya estaba escrito en ese renglón. */
  const wrap = (name: 'callout' | 'columns', tone?: string) => {
    const empty = { type: 'paragraph' };
    run()
      .insertContent(
        name === 'callout'
          ? { type: 'callout', attrs: { tone }, content: [empty] }
          : {
              type: 'columns',
              content: [
                { type: 'column', content: [empty] },
                { type: 'column', content: [empty] },
              ],
            },
      )
      .command(({ tr }) => {
        // Se sigue escribiendo adentro de lo que se acaba de poner
        let at: number | null = null;
        tr.doc.nodesBetween(0, tr.selection.to, (node, pos) => {
          if (node.type.name === name) at = pos;
        });
        if (at !== null) tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)));
        return true;
      })
      .run();
  };

  return (
    <div className="bg-soft border-line border-b px-1.5 py-1">
      <div
        role="toolbar"
        aria-label={t.toolbar}
        className="flex items-center gap-0.5 max-sm:overflow-x-auto max-sm:*:shrink-0 sm:flex-wrap"
      >
        {!mail && (
          <select
            aria-label={t.style}
            value={now.style}
            disabled={disabled}
            onChange={(e) => restyle(e.target.value)}
            className="bg-surface border-line min-h-11 rounded-lg border px-2 font-semibold"
          >
            {Object.entries(t.styles).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        )}
        <Key
          label={t.bold}
          on={now.bold}
          disabled={disabled}
          onClick={() => run().toggleBold().run()}
        >
          <b>N</b>
        </Key>
        <Key
          label={t.italic}
          on={now.italic}
          disabled={disabled}
          onClick={() => run().toggleItalic().run()}
        >
          <i>K</i>
        </Key>
        {!mail && (
          <Key
            label={t.under}
            on={now.under}
            disabled={disabled}
            onClick={() => run().toggleUnderline().run()}
          >
            <u>S</u>
          </Key>
        )}
        {line}
        <Key
          label={t.bullets[1] ?? ''}
          on={now.bullets}
          disabled={disabled}
          onClick={() => run().toggleBulletList().run()}
        >
          {t.bullets[0]}
        </Key>
        <Key
          label={t.numbers[1] ?? ''}
          on={now.numbers}
          disabled={disabled}
          onClick={() => run().toggleOrderedList().run()}
        >
          {t.numbers[0]}
        </Key>
        {line}
        {!question && (
          <>
            <Key on={now.link} disabled={disabled} onClick={onLink}>
              {t.link}
            </Key>
            <Key
              disabled={disabled}
              onClick={() => onOpen({ what: 'image', editing: null, at: null, dropped: null })}
            >
              {t.image}
            </Key>
            {!mail && (
              <>
                <FileKey
                  label={t.file}
                  accept=".pdf,.docx,.xlsx,.pptx,.txt"
                  disabled={disabled}
                  onFile={(f) => onFile(f, 'file')}
                />
                <Key
                  disabled={disabled}
                  onClick={() => onOpen({ what: 'video', url: '', at: null })}
                >
                  {t.video}
                </Key>
              </>
            )}
            {full && (
              <Key disabled={disabled} onClick={() => onOpen({ what: 'site', url: '', at: null })}>
                {t.site}
              </Key>
            )}
          </>
        )}
        {media && (
          <>
            {question && (
              <Key
                disabled={disabled}
                onClick={() => onOpen({ what: 'image', editing: null, at: null, dropped: null })}
              >
                {t.image}
              </Key>
            )}
            <FileKey
              label={t.audio}
              accept="audio/*,.m4a"
              disabled={disabled}
              onFile={(f) => onFile(f, 'audio')}
            />
            <Key disabled={disabled} onClick={() => onOpen({ what: 'record' })}>
              {t.record}
            </Key>
            {question && (
              <FileKey
                label={t.video}
                accept="video/mp4,video/webm"
                disabled={disabled}
                onFile={(f) => onFile(f, 'video')}
              />
            )}
            <Key disabled={disabled} onClick={() => onOpen({ what: 'media', url: '', at: null })}>
              {t.linked}
            </Key>
          </>
        )}
        {onFigure && (
          <Key disabled={disabled} onClick={onFigure}>
            {t.image}
          </Key>
        )}
        {!mail && (
          <Key
            label={t.formula}
            disabled={disabled}
            onClick={() => onOpen({ what: 'formula', text: '', latex: true, at: null })}
          >
            <span aria-hidden="true">√x {t.formula}</span>
          </Key>
        )}
        {variables.length > 0 && (
          <select
            aria-label={mail ? t.datum : t.variable}
            value=""
            disabled={disabled}
            onChange={(e) => run().insertContent(`{${e.target.value}}`).run()}
            className="bg-surface border-line min-h-11 rounded-lg border px-2 font-semibold"
          >
            <option value="">{mail ? t.datum : t.variable}</option>
            {variables.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
        {(full || question) && (
          <Key
            disabled={disabled || boxed}
            onClick={() => run().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}
          >
            {t.table}
          </Key>
        )}
        {full && (
          <>
            {line}
            <FileKey
              label={t.audio}
              accept="audio/*"
              disabled={disabled}
              onFile={(f) => onFile(f, 'audio')}
            />
            <Key disabled={disabled} onClick={() => onOpen({ what: 'record' })}>
              {t.record}
            </Key>
            <select
              aria-label={t.callout}
              value=""
              disabled={disabled || boxed}
              onChange={(e) => {
                const box = (t.boxes as Record<string, [string, string]>)[e.target.value];
                if (box) run().insertContent(contentOf(box[1]).doc.content).run();
                else wrap('callout', e.target.value);
              }}
              className="bg-surface border-line min-h-11 w-24 rounded-lg border px-2 font-semibold disabled:opacity-50"
            >
              <option value="">{t.callout}</option>
              {Object.entries(t.tones).map(([tone, name]) => (
                <option key={tone} value={tone}>
                  {name}
                </option>
              ))}
              <optgroup label={t.boxesTitle}>
                {Object.entries(t.boxes).map(([key, [name]]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </optgroup>
            </select>
            <Key on={now.columns} disabled={disabled || boxed} onClick={() => wrap('columns')}>
              {t.columns}
            </Key>
            <Key
              on={now.code}
              disabled={disabled || boxed}
              onClick={() => run().toggleCodeBlock().run()}
            >
              {t.code}
            </Key>
            <Key disabled={disabled} onClick={onSource}>
              {t.source.open}
            </Key>
            {writes && (
              <Key disabled={disabled || boxed} onClick={() => onOpen({ what: 'write' })}>
                {t.write}
              </Key>
            )}
          </>
        )}
        {line}
        <Key label={t.undo} disabled={disabled || !now.undo} onClick={() => run().undo().run()}>
          <Undo2 aria-hidden="true" className="size-5" />
        </Key>
        <Key label={t.redo} disabled={disabled || !now.redo} onClick={() => run().redo().run()}>
          <Redo2 aria-hidden="true" className="size-5" />
        </Key>
      </div>
      {now.table && (
        <div
          role="toolbar"
          aria-label={t.tableTools}
          className="border-line mt-1 flex flex-wrap gap-0.5 border-t pt-1"
        >
          <Key disabled={disabled} onClick={() => run().addRowAfter().run()}>
            {t.addRow}
          </Key>
          <Key disabled={disabled} onClick={() => run().addColumnAfter().run()}>
            {t.addColumn}
          </Key>
          <Key disabled={disabled} onClick={() => run().toggleHeaderRow().run()}>
            {t.header}
          </Key>
          <Key disabled={disabled} onClick={() => run().deleteRow().run()}>
            {t.dropRow}
          </Key>
          <Key disabled={disabled} onClick={() => run().deleteColumn().run()}>
            {t.dropColumn}
          </Key>
          <Key disabled={disabled} onClick={() => unwrap(editor, 'table')}>
            {t.dropTable}
          </Key>
        </div>
      )}
      {(now.callout || now.columns) && (
        <div
          role="toolbar"
          aria-label={now.callout ? t.blockTools.callout : t.blockTools.columns}
          className="border-line mt-1 flex flex-wrap gap-0.5 border-t pt-1"
        >
          {now.callout ? (
            <>
              <select
                aria-label={t.calloutLook}
                value={now.tone}
                disabled={disabled}
                onChange={(e) => run().updateAttributes('callout', { tone: e.target.value }).run()}
                className="bg-surface border-line min-h-11 rounded-lg border px-2 font-semibold"
              >
                {Object.entries(t.tones).map(([tone, name]) => (
                  <option key={tone} value={tone}>
                    {name}
                  </option>
                ))}
              </select>
              <Key disabled={disabled} onClick={() => unwrap(editor, 'callout')}>
                {t.dropCallout}
              </Key>
            </>
          ) : (
            <>
              <Key disabled={disabled || now.parts > 2} onClick={() => addColumn(editor)}>
                {t.addColumn}
              </Key>
              {now.parts > 2 && (
                <Key disabled={disabled} onClick={() => dropColumn(editor)}>
                  {t.dropOneColumn}
                </Key>
              )}
              <Key disabled={disabled} onClick={() => unwrap(editor, 'columns')}>
                {t.dropColumns}
              </Key>
            </>
          )}
        </div>
      )}
    </div>
  );
}

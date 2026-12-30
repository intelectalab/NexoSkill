import { ArrowDown, ArrowUp, EyeOff, GripVertical, Palette, Plus, Trash2 } from 'lucide-react';
import { type DragEvent, type ReactNode, useContext, useState } from 'react';

import { Button } from '../ui/Button';
import { Swap } from '../ui/live/Swap';
import { useReach, Words } from '../ui/live/Words';
import { RichText } from '../ui/RichText';
import { TextEditor } from '../ui/TextEditor';
import { TextToolsContext } from '../ui/text/upload';
import type { Item, Page, Section } from './api';
import { Design } from './Design';
import { nameOf, ONCE } from './sections';
import { texts } from './texts';

const t = texts.live;
const MOVING = 'application/x-nexoskill-parte';

/** Lo que la página puede hacer mientras se arma: cada cosa se cambia donde está. */
export interface PageEdit {
  /** Con marca propia en su plan se cambian también las fotos y las secciones. */
  own: boolean;
  chosen: string;
  onChoose: (id: string) => void;
  /** `tag`: qué se está escribiendo, para deshacerlo junto. */
  onSection: (id: string, change: Partial<Section>, tag?: string) => void;
  onPage: (change: Partial<Page>, tag?: string) => void;
  onMove: (id: string, to: string) => void;
  onStep: (id: string, by: -1 | 1) => void;
  onHide: (id: string) => void;
  onRemove: (id: string) => void;
  onAdd: (after: string) => void;
  /** Null: de esta va una sola. */
  onCopy: ((id: string) => void) | null;
  onKeep: (id: string) => void;
}

/** Una sección con sus botones. Se elige al tocarla. */
export function Around({
  edit,
  section,
  first,
  last,
  children,
}: {
  edit: PageEdit;
  section: Section;
  first: boolean;
  last: boolean;
  children: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const [designing, setDesigning] = useState(false);
  const on = edit.chosen === section.id;
  const name = nameOf(section);
  const act = 'hover:bg-soft grid size-10 place-items-center rounded-full disabled:opacity-30';
  const mine = (e: DragEvent) => e.dataTransfer.types.includes(MOVING);
  return (
    <div
      onPointerDownCapture={() => {
        if (!on) edit.onChoose(section.id);
      }}
      onFocusCapture={() => {
        if (!on) edit.onChoose(section.id);
      }}
      onDragOver={(e) => {
        if (!mine(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(MOVING);
        if (!id) return;
        e.preventDefault();
        if (id !== section.id) edit.onMove(id, section.id);
      }}
      className={`group/part relative ${over ? 'ring-brand-ink ring-4 ring-inset' : on ? 'outline-brand-ink outline-2 -outline-offset-2' : 'hover:outline-brand-ink/50 hover:outline-2 hover:-outline-offset-2 hover:outline-dashed'}`}
    >
      {children}
      {edit.own && (
        <div
          role="group"
          aria-label={t.section(name)}
          className={`border-line bg-surface text-ink absolute top-2 right-2 z-10 flex items-center gap-0.5 rounded-full border px-1 font-sans text-base shadow-md ${on ? '' : 'opacity-0 group-hover/part:opacity-100 focus-within:opacity-100'}`}
        >
          <span
            aria-hidden="true"
            title={t.drag}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(MOVING, section.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            className="text-muted grid size-10 cursor-grab place-items-center max-sm:hidden"
          >
            <GripVertical className="size-5" />
          </span>
          <button
            type="button"
            aria-expanded={designing && on}
            aria-label={texts.design.of(name)}
            onClick={() => setDesigning(!(designing && on))}
            className="text-brand-ink hover:bg-soft flex min-h-10 items-center gap-1.5 rounded-full px-3 font-semibold"
          >
            <Palette aria-hidden="true" className="size-5" /> {texts.design.open}
          </button>
          {(
            [
              [t.up(name), ArrowUp, first, () => edit.onStep(section.id, -1)],
              [t.down(name), ArrowDown, last, () => edit.onStep(section.id, 1)],
              [t.hide(name), EyeOff, false, () => edit.onHide(section.id)],
              [t.remove(name), Trash2, false, () => edit.onRemove(section.id)],
            ] as const
          ).map(([label, Icon, off, press]) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              title={label}
              disabled={off}
              onClick={press}
              className={act}
            >
              <Icon aria-hidden="true" className="size-5" />
            </button>
          ))}
        </div>
      )}
      {edit.own && on && designing && (
        <Design
          section={section}
          onChange={(change) => edit.onSection(section.id, change)}
          onCopy={
            ONCE.includes(section.kind) || !edit.onCopy ? null : () => edit.onCopy?.(section.id)
          }
          onKeep={() => edit.onKeep(section.id)}
          onClose={() => setDesigning(false)}
        />
      )}
      {edit.own && on && (
        <button
          type="button"
          onClick={() => edit.onAdd(section.id)}
          className="border-line bg-surface text-brand-ink hover:bg-soft absolute -bottom-5 left-1/2 z-20 inline-flex min-h-10 -translate-x-1/2 items-center gap-1.5 rounded-full border px-4 font-sans text-base font-semibold whitespace-nowrap shadow-md"
        >
          <Plus aria-hidden="true" className="size-5" /> {t.addHere}
        </button>
      )}
    </div>
  );
}

/** El texto con formato de una sección: al tocarlo se abre el editor ahí mismo. */
export function Prose({
  text,
  label,
  onChange,
}: {
  text: string | null;
  label: string;
  onChange: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useReach<HTMLDivElement>(open);
  if (open)
    return (
      <div
        ref={box}
        className="bg-surface text-ink grid gap-3 rounded-2xl p-3 font-sans text-base shadow-md"
      >
        <TextEditor
          label={label}
          rows={4}
          maxLength={10000}
          value={text ?? ''}
          onChange={onChange}
        />
        <Button className="justify-self-start" onClick={() => setOpen(false)}>
          {t.done}
        </Button>
      </div>
    );
  return (
    <div className="outline-brand-ink/60 relative rounded-md outline-offset-4 hover:outline-2 hover:outline-dashed has-focus-visible:outline-2">
      {text ? (
        <div className="pointer-events-none">
          <RichText text={text} />
        </div>
      ) : (
        <p className="opacity-70">{t.addText}</p>
      )}
      <button
        type="button"
        aria-label={text ? t.changeText(label) : t.writeText(label)}
        onClick={() => setOpen(true)}
        className="absolute inset-0 size-full cursor-text outline-none"
      />
    </div>
  );
}

/** Subir una foto de la página. */
export function usePhoto() {
  const tools = useContext(TextToolsContext);
  return (put: (id: string) => void) => async (file: File) => {
    put((await tools.upload(file, 'image')).id);
  };
}

/** Lo que se escribe de cada docente, opinión, pregunta o foto, y sus botones. */
export function useItems(section: Section, edit: PageEdit | undefined) {
  const photo = usePhoto();
  if (!edit) return null;
  const set = (at: number, change: Partial<Item>, tag?: string) =>
    edit.onSection(
      section.id,
      { items: section.items.map((item, i) => (i === at ? { ...item, ...change } : item)) },
      tag,
    );
  return {
    words: (
      at: number,
      field: 'title' | 'detail' | 'text',
      placeholder: string,
      className?: string,
    ) => (
      <Words
        label={t.itemField(at + 1, placeholder)}
        placeholder={placeholder}
        value={section.items[at]?.[field] ?? ''}
        maxLength={field === 'text' ? 1500 : 160}
        multiline={field === 'text'}
        {...(className && { className })}
        onChange={(text) => set(at, { [field]: text }, `${section.id}.${String(at)}.${field}`)}
      />
    ),
    allow: (at: number, allowed: boolean) => set(at, { allowed }),
    photo: (at: number, className?: string) =>
      edit.own && (
        <Swap
          label={t.photoOf(at + 1)}
          has={Boolean(section.items[at]?.image)}
          send={photo((image) => set(at, { image }))}
          onRemove={() => set(at, { image: null })}
          {...(className && { className })}
        />
      ),
    remove: (at: number) => (
      <button
        type="button"
        aria-label={t.removeItem(at + 1)}
        title={t.removeItem(at + 1)}
        onClick={() =>
          edit.onSection(section.id, { items: section.items.filter((_, i) => i !== at) })
        }
        className="border-line bg-surface text-ink hover:bg-soft absolute -top-3 -right-3 z-10 grid size-10 place-items-center rounded-full border shadow-sm"
      >
        <Trash2 aria-hidden="true" className="size-4" />
      </button>
    ),
  };
}

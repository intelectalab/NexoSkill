import { useContext, useState } from 'react';

import { Field } from '../../ui/Field';
import { ImageField } from '../ImageField';
import { texts } from '../texts';
import { isYoung, levelOfStudents } from '../../theme/level';
import type { Level } from '../../theme/palette';
import { backgrounds, drawing, drawingsBeyond, drawingsFor, shapes } from './catalog';
import { type Draft, draw, newKey, type Piece, shape, write } from './draft';
import type { Template } from './lookOnly';
import { Fields, isWritten, Look, placed, Stage } from './Stage';

const t = texts.board;
type Tab = keyof typeof t.tabs;

const simple = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const tile =
  'border-line hover:border-brand-ink aria-pressed:border-brand-ink bg-surface rounded-xl border-2';

/** Lo que se puede poner en la lámina. */
export function Tools({
  draft,
  templates: given,
  wide,
  paper = false,
  level = levelOfStudents(),
  onAdd,
  onDraft,
}: {
  draft: Draft;
  templates: Template[];
  wide: boolean;
  paper?: boolean;
  /** El de los alumnos del curso, si no es el de la institución. */
  level?: Level;
  onAdd: (piece: Piece) => void;
  /** Con indicación, si es una plantilla. */
  onDraft: (next: Draft, stem?: string) => void;
}) {
  const young = isYoung(level);
  const templates = young
    ? given
    : [...given].sort((a, b) => Number(b.first ?? false) - Number(a.first ?? false));
  const [tab, setTab] = useState<Tab>(
    draft.elements.length === 0 ? 'templates' : young ? 'drawings' : 'photos',
  );
  // Una de cada plantilla, para dibujarla en pequeño
  const [looks] = useState(() => templates.map((x) => x.make()));
  const [q, setQ] = useState('');
  /** Eligió «Foto para rotular» y falta la foto. */
  const [labeling, setLabeling] = useState<string | null>(null);
  const fields = useContext(Fields);
  // A los adultos, primero las fotos y las formas, y los dibujos después
  const order = Object.keys(t.tabs) as Tab[];
  const tabs = (
    young ? order : [...new Set<Tab>(['templates', 'photos', 'shapes', ...order])]
  ).filter((x) => x !== 'fields' || Object.keys(fields).length > 0);
  // Primero los de la edad de sus alumnos
  const found = [...drawingsFor(level), ...drawingsBeyond(level)]
    .map(({ name, drawings }) => ({
      name,
      codes: Object.keys(drawings).filter((code) =>
        simple(drawings[code] ?? '').includes(simple(q.trim())),
      ),
    }))
    .filter((g) => g.codes.length > 0);

  return (
    <div
      role="group"
      aria-label={t.tools}
      className="border-line grid content-start gap-4 rounded-2xl border p-3"
    >
      <div className="flex flex-wrap gap-1">
        {tabs.map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={tab === x}
            onClick={() => setTab(x)}
            className="rounded-button aria-pressed:bg-brand aria-pressed:text-on-brand hover:bg-soft min-h-11 px-3 font-semibold"
          >
            {t.tabs[x]}
          </button>
        ))}
      </div>

      {tab === 'templates' && labeling !== null && draft.image === null && (
        <div role="status" className="bg-soft grid gap-3 rounded-xl p-3">
          <ImageField
            label={t.labelPhoto}
            value={null}
            onChange={(image) => onDraft({ ...draft, image })}
          />
          <p>{labeling}</p>
        </div>
      )}
      {tab === 'templates' && (
        <>
          <p className="text-muted text-[0.9375rem]">{t.templateHint}</p>
          <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @3xl:grid-cols-2">
            {templates.map((template, i) => {
              const look = looks[i];
              return (
                <li key={template.name} className={`${tile} relative grid content-start gap-1 p-2`}>
                  {look && (
                    <div aria-hidden="true">
                      <Stage
                        background={look.background}
                        image={null}
                        things={[]}
                        wide={wide}
                        paper={paper}
                      >
                        {look.elements.map((e) => (
                          <div key={e.key} style={placed(e)} className="absolute">
                            <Look thing={e} hidden />
                          </div>
                        ))}
                      </Stage>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const made = template.make();
                      // La foto que ya está puesta se queda
                      onDraft(
                        template.photo ? { ...made, image: draft.image } : made,
                        template.stem,
                      );
                      if (template.photo && draft.image === null)
                        setLabeling(template.hint ?? t.labelHint);
                      else setLabeling(null);
                    }}
                    className="text-left leading-snug font-semibold after:absolute after:inset-0"
                  >
                    {template.name}
                  </button>
                  <span className="text-muted text-[0.9375rem] leading-snug">
                    {template.detail}
                  </span>
                </li>
              );
            })}
            <li className={`${tile} relative grid content-start gap-1 p-2`}>
              <div
                className={`border-line rounded-xl border-2 border-dashed ${paper ? 'aspect-[297/210]' : wide ? 'aspect-video' : 'aspect-4/3'}`}
              />
              <button
                type="button"
                onClick={() => onDraft({ background: 'white', image: null, elements: [] }, '')}
                className="text-left leading-snug font-semibold after:absolute after:inset-0"
              >
                {t.blank}
              </button>
              <span className="text-muted text-[0.9375rem] leading-snug">{t.blankDetail}</span>
            </li>
          </ul>
        </>
      )}

      {tab === 'drawings' && (
        <>
          <Field
            label={t.search}
            type="search"
            value={q}
            maxLength={40}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              // Que buscar no envíe la pregunta
              if (e.key === 'Enter') e.preventDefault();
            }}
          />
          <div className="grid max-h-[26rem] gap-4 overflow-y-auto p-1">
            {found.length === 0 && <p>{t.noDrawings}</p>}
            {found.map(({ name, codes }) => (
              <div key={name} role="group" aria-label={name} className="grid gap-2">
                <p className="text-muted font-semibold">{name}</p>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-2">
                  {codes.map((code) => (
                    <button
                      key={code}
                      type="button"
                      aria-label={t.add(drawing(code).name)}
                      title={drawing(code).name}
                      onClick={() => onAdd(draw(code, 50, 50, 20))}
                      className={`${tile} p-1.5`}
                    >
                      {/* Claro también en modo oscuro: los contornos son oscuros */}
                      <img
                        src={drawing(code).url}
                        alt=""
                        draggable={false}
                        className="w-full rounded-lg"
                        style={{ background: backgrounds.white?.color }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'words' && (
        <div className="grid gap-2">
          {(
            [
              [t.addTitle, 'text-2xl', () => write(t.titleText, 50, 50, 9)],
              [t.addWord, 'text-xl', () => write(t.wordText, 50, 50, 7, { plate: true })],
              [
                t.addNumber,
                'text-xl',
                () => write('1', 50, 50, 13, { plate: true, color: 'blue' }),
              ],
            ] as const
          ).map(([label, look, make]) => (
            <button
              key={label}
              type="button"
              onClick={() => onAdd(make())}
              className={`${tile} ${look} font-board min-h-14 px-4 text-left font-bold`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'photos' && (
        <div className="grid gap-2">
          <ImageField
            label={t.addPhoto}
            value={null}
            onChange={(image) => {
              if (image)
                onAdd({
                  key: newKey(),
                  type: 'image',
                  image,
                  x: 50,
                  y: 50,
                  size: 32,
                  turn: 0,
                  role: 'decor',
                  to: null,
                });
            }}
          />
          <p className="text-muted text-[0.9375rem]">{t.photoHint}</p>
        </div>
      )}

      {tab === 'shapes' && (
        <>
          <div className="grid grid-cols-4 gap-2">
            {Object.entries(shapes).map(([code, { name, tall }]) => (
              <button
                key={code}
                type="button"
                aria-label={t.add(name)}
                title={name}
                onClick={() =>
                  onAdd(
                    shape(code, 50, 50, code === 'line' ? 60 : 24, code === 'line' ? 0.01 : tall),
                  )
                }
                className={`${tile} @container grid aspect-square place-items-center p-2`}
              >
                <span className="w-full">
                  <Look thing={{ ...shape(code, 0, 0, 0, tall), color: 'ink' }} hidden />
                </span>
              </button>
            ))}
          </div>
          <p className="text-muted text-[0.9375rem]">{t.shapesHint}</p>
        </>
      )}

      {tab === 'fields' && (
        <div className="grid gap-2">
          <p className="text-muted text-[0.9375rem]">{t.fieldsHint}</p>
          {Object.entries(fields).map(([code, { name }]) => {
            const there = draft.elements.some((e) => e.field === code);
            const written = isWritten({ type: 'field', field: code });
            return (
              <button
                key={code}
                type="button"
                disabled={there}
                onClick={() =>
                  onAdd({
                    ...write('', 50, 50, 2.4),
                    type: 'field',
                    field: code,
                    ...(written ? {} : { size: 12 }),
                  })
                }
                className={`${tile} flex min-h-12 items-center justify-between gap-2 px-4 text-left font-semibold disabled:opacity-60`}
              >
                {name}
                {there && <span className="text-muted font-normal">{t.fieldOn}</span>}
              </button>
            );
          })}
        </div>
      )}

      {tab === 'background' && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(backgrounds).map(([code, { name, color, url }]) => (
              <button
                key={code}
                type="button"
                aria-pressed={draft.image === null && draft.background === code}
                onClick={() => onDraft({ ...draft, background: code, image: null })}
                className={`${tile} grid gap-1 p-1 text-[0.9375rem] aria-pressed:font-bold`}
              >
                <span
                  className="block aspect-4/3 w-full overflow-hidden rounded-lg"
                  style={{ background: color }}
                >
                  {url && <img src={url} alt="" className="size-full object-cover" />}
                </span>
                {name}
              </button>
            ))}
          </div>
          <ImageField
            label={t.backgroundPhoto}
            optional
            value={draft.image}
            onChange={(image) => onDraft({ ...draft, image })}
          />
        </>
      )}
    </div>
  );
}

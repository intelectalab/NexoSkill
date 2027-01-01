import {
  ArrowDown,
  ArrowUp,
  Copy,
  EyeOff,
  GripVertical,
  KeyRound,
  Lock,
  Plus,
  X,
} from 'lucide-react';
import { type DragEvent, type ReactNode, useContext, useState } from 'react';

import { WriteMaterial } from '../ai/WriteMaterial';
import { asApiError } from '../http';
import { isShared } from '../participation/api';
import { useMay } from '../permissions';
import { kinds } from '../questions/kinds';
import { NewHere } from '../questions/NewHere';
import type { Picked } from '../questions/QuestionPicker';
import { isPackage } from '../scorm/api';
import { TemplateContext, useSay } from '../template';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { IconButton } from '../ui/IconButton';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { RichText } from '../ui/RichText';
import { AddDialog } from './AddDialog';
import { courses, type Draft, type DraftItem, type ItemType } from './api';
import { BringDialog } from './BringDialog';
import { conditionTexts, namesIn } from './conditionTexts';
import { isMaterial } from './Content';
import { SectionConditions } from './form/SectionConditions';
import { startValues, toInput } from './form/values';
import { columns, CourseIndex, EditBox, ItemLine, SectionBox } from './sections';
import { readShare } from './share';
import { ShareBox } from './ShareBox';
import { texts } from './texts';
import { addPackage, send } from './uploads';

const t = texts.editor;
const MOVING = 'application/x-nexoskill-item';
const SECTION = 'application/x-nexoskill-section';

type Section = Draft['sections'][number];
type Open =
  | { kind: 'pick'; section: Section }
  | { kind: 'game'; section: Section; game: string }
  | { kind: 'write' | 'bring' | 'conditions'; section: Section }
  | { kind: 'delete-section' | 'delete-item'; id: string; title: string };

/** Lo que pide, si es corto. Si no, de qué juego se trata. */
const gameTitle = ({ kind, stem }: Picked) => {
  const asks = plain(stem).trim();
  return asks !== '' && asks.length <= 80 ? asks : (kinds[kind]?.name ?? texts.types.ACTIVITY[0]);
};

/** El contenido del curso para quien lo dicta: se comparte siempre, y con el modo edición se arma. */
export function CourseContent({
  course,
  level,
  edits,
  editing,
  onEditing,
  onForm,
  onChange,
}: {
  course: Draft;
  level: Level;
  /** Tiene permiso para cambiarlo. */
  edits: boolean;
  editing: boolean;
  onEditing: () => void;
  /** Abre el formulario de un elemento, nuevo o no. */
  onForm: (section: string, type: ItemType, item: DraftItem | null) => void;
  onChange: (draft: Draft) => void;
}) {
  const say = useSay();
  const writes = useMay('bank.edit');
  const { ai = false } = useContext(TemplateContext);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [receiving, setReceiving] = useState<string | null>(null);

  const change = (next: Promise<Draft>, then?: (draft: Draft) => void) => {
    setError(null);
    next.then(
      (draft) => {
        onChange(draft);
        then?.(draft);
      },
      (e: unknown) => {
        const { fields, message } = asApiError(e);
        setError(Object.values(fields)[0] ?? message);
      },
    );
  };
  const all = course.sections.flatMap((s) => s.items);
  const { titles, groups: names } = namesIn(course);
  const asks = (section: Section) => {
    const key = course.keys?.modules[section.id];
    const loose = key !== undefined && key.part === null && !key.free;
    const { line, freeLine, noneLine } = conditionTexts.pay;
    return (
      <>
        {key && (
          <p
            className={`flex items-center gap-1.5 text-[0.9375rem] ${loose ? 'text-warn font-semibold' : 'text-muted'}`}
          >
            <KeyRound aria-hidden="true" className="size-4 shrink-0" />
            {key.free ? freeLine : key.part === null ? noneLine : line(key.part)}
          </p>
        )}
        {section.conditions && (
          <p className="text-muted flex items-center gap-1.5 text-[0.9375rem]">
            <Lock aria-hidden="true" className="size-4 shrink-0" />
            {conditionTexts.summary(section.conditions, titles, names)}
          </p>
        )}
      </>
    );
  };

  /** Suelta un elemento antes de `at`, o archivos al final. */
  const drop = (event: DragEvent, section: Section, at: number) => {
    const moving = event.dataTransfer.getData(MOVING);
    const files = [...event.dataTransfer.files];
    if (!moving && files.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (moving) {
      const from = section.items.findIndex((i) => i.id === moving);
      const position = from !== -1 && from < at ? at - 1 : at;
      if (position !== from) change(courses.placeItem(moving, section.id, position));
      return;
    }
    setReceiving(section.id);
    const [one] = files;
    if (one && files.length === 1 && isPackage(one) && course.offers_scorm === true) {
      void addPackage(course.id, section.id, one)
        .then(onChange, (e: unknown) => {
          const { fields, message } = asApiError(e);
          setError(Object.values(fields)[0] ?? message);
        })
        .finally(() => setReceiving(null));
      return;
    }
    void Promise.all(files.slice(0, 15).map(async (file) => ({ file, sent: await send(file) })))
      .then((all) => {
        const bad = all.find(({ sent }) => 'problem' in sent);
        if (bad && 'problem' in bad.sent) {
          setError(`${bad.file.name}: ${bad.sent.problem}`);
          return;
        }
        const ready = all.flatMap(({ file, sent }) =>
          'problem' in sent ? [] : [{ id: sent.file.id, name: file.name, kind: sent.kind }],
        );
        change(
          courses
            .share(course.id, section.id, readShare('', ready), false)
            .then(({ draft }) => draft),
        );
      })
      .finally(() => setReceiving(null));
  };
  /** Una sección se suelta sobre otra y ocupa su lugar. */
  const dropSection = (event: DragEvent, s: number) => {
    const moving = event.dataTransfer.getData(SECTION);
    if (!moving) return;
    event.preventDefault();
    if (course.sections[s]?.id !== moving) change(courses.placeSection(moving, s));
  };
  const accepts = (event: DragEvent) => {
    const { types } = event.dataTransfer;
    if (types.includes(MOVING) || types.includes('Files')) event.preventDefault();
  };

  const notesOf = (item: DraftItem): ReactNode => {
    const notes = [
      !item.rule.visible && t.hidden,
      item.type !== 'LABEL' && !item.rule.required && t.optional,
      item.rule.opens_at && t.opens(item.rule.opens_at),
      item.rule.closes_at && t.closes(item.rule.closes_at),
      item.rule.after && titles[item.rule.after] && t.after(titles[item.rule.after] ?? ''),
      item.rule.conditions && conditionTexts.summary(item.rule.conditions, titles, names),
    ].filter((note) => typeof note === 'string');
    const waiting = item.shared?.waiting ?? 0;
    return (
      <>
        <span className="flex flex-wrap gap-x-3">
          <span>{texts.types[item.type][0]}</span>
          {notes.map((note) => (
            <span key={note} className="inline-flex items-center gap-1">
              {note === t.hidden ? (
                <EyeOff aria-hidden="true" className="size-4" />
              ) : note !== t.optional ? (
                <Lock aria-hidden="true" className="size-4" />
              ) : null}
              {note}
            </span>
          ))}
        </span>
        {waiting > 0 && <span className="text-warn block font-semibold">{t.waiting(waiting)}</span>}
      </>
    );
  };
  const form = (section: Section, item: DraftItem) => () => onForm(section.id, item.type, item);
  /** Lo que se puede mirar tal como lo ve el alumno. */
  const pathOf = (item: DraftItem) =>
    (((isShared(item.type) && item.type !== 'VIDEO') ||
      item.type === 'SCORM' ||
      item.type === 'EXTERNAL' ||
      item.type === 'TASK' ||
      item.type === 'QUIZ') &&
      course.version !== null) ||
    isMaterial(item.type)
      ? `/cursos/${course.id}/${item.id}`
      : null;

  const reading = (section: Section) => (
    <SectionBox
      key={section.id}
      title={section.title}
      count={
        section.hidden ? (
          <span className="flex items-center gap-1.5">
            <EyeOff aria-hidden="true" className="size-4" /> {t.hiddenSection}
          </span>
        ) : (
          t.count(section.items.length)
        )
      }
    >
      {asks(section)}
      {section.items.length === 0 ? (
        <p className="text-muted py-3">{t.emptySection}</p>
      ) : (
        <ul className="divide-line divide-y">
          {section.items.map((item) =>
            item.type === 'LABEL' && item.text !== null && item.rule.visible ? (
              // Un texto se lee aquí mismo, como lo ve el alumno
              <li key={item.id} id={`elemento-${item.id}`} className="py-4">
                <RichText text={item.text} />
              </li>
            ) : (
              <li key={item.id}>
                <ItemLine
                  id={item.id}
                  type={item.type}
                  title={item.title}
                  notes={notesOf(item)}
                  to={pathOf(item)}
                  onOpen={edits ? form(section, item) : null}
                />
              </li>
            ),
          )}
        </ul>
      )}
    </SectionBox>
  );

  const changing = (section: Section, s: number) => (
    <EditBox
      key={section.id}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(SECTION)) e.preventDefault();
      }}
      onDrop={(e) => dropSection(e, s)}
    >
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        {/* Con teclado o lector de pantalla se mueve con «Subir» y «Bajar» */}
        <span
          aria-hidden="true"
          title={t.drag}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(SECTION, section.id);
            e.dataTransfer.effectAllowed = 'move';
            const whole = e.currentTarget.closest('section');
            if (whole) e.dataTransfer.setDragImage(whole, 20, 20);
          }}
          className="text-muted grid min-h-11 cursor-grab place-items-center active:cursor-grabbing max-sm:hidden"
        >
          <GripVertical className="size-5" />
        </span>
        <SectionName
          key={section.title}
          title={section.title}
          focus={fresh === section.id}
          onSave={(title) => change(courses.renameSection(section.id, title))}
        />
        <IconButton
          label={`${texts.up}: ${section.title}`}
          icon={ArrowUp}
          disabled={s === 0}
          onClick={() => change(courses.moveSection(section.id, 'up'))}
        />
        <IconButton
          label={`${texts.down}: ${section.title}`}
          icon={ArrowDown}
          disabled={s === course.sections.length - 1}
          onClick={() => change(courses.moveSection(section.id, 'down'))}
        />
        <IconButton
          label={`${t.copy}: ${section.title}`}
          icon={Copy}
          onClick={() => change(courses.copySection(section.id))}
        />
        <IconButton
          label={`${conditionTexts.title}: ${section.title}`}
          icon={KeyRound}
          onClick={() => setOpen({ kind: 'conditions', section })}
        />
        <button
          type="button"
          aria-label={`${section.hidden ? t.show : t.hide}: ${section.title}`}
          onClick={() => change(courses.hideSection(section.id, !section.hidden))}
          className="border-line hover:bg-soft min-h-11 rounded-md border-2 px-3 font-semibold"
        >
          {section.hidden ? t.show : t.hide}
        </button>
        <IconButton
          label={`${t.deleteSection}: ${section.title}`}
          icon={X}
          onClick={() => setOpen({ kind: 'delete-section', id: section.id, title: section.title })}
        />
      </div>
      {section.hidden && <p className="text-warn font-semibold">{say(t.hiddenDetail)}</p>}
      {asks(section)}
      <ul className="divide-line divide-y">
        {section.items.map((item, i) => (
          <li
            key={item.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(MOVING, item.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={accepts}
            onDrop={(e) => drop(e, section, i)}
            className="cursor-grab active:cursor-grabbing"
          >
            <ItemLine id={item.id} type={item.type} title={item.title} notes={notesOf(item)}>
              <div className="flex flex-wrap items-center">
                <IconButton
                  label={`${texts.up}: ${item.title}`}
                  icon={ArrowUp}
                  disabled={i === 0}
                  onClick={() => change(courses.moveItem(item.id, 'up'))}
                />
                <IconButton
                  label={`${texts.down}: ${item.title}`}
                  icon={ArrowDown}
                  disabled={i === section.items.length - 1}
                  onClick={() => change(courses.moveItem(item.id, 'down'))}
                />
                <IconButton
                  label={`${t.copy}: ${item.title}`}
                  icon={Copy}
                  onClick={() => change(courses.copyItem(item.id))}
                />
                <Button
                  look="plain"
                  className="min-h-11 px-4"
                  aria-label={`${texts.edit}: ${item.title}`}
                  onClick={form(section, item)}
                >
                  {texts.edit}
                </Button>
                <IconButton
                  label={`${t.deleteItem}: ${item.title}`}
                  icon={X}
                  onClick={() => setOpen({ kind: 'delete-item', id: item.id, title: item.title })}
                />
              </div>
            </ItemLine>
          </li>
        ))}
      </ul>
      <div
        onDragOver={accepts}
        onDrop={(e) => drop(e, section, section.items.length)}
        className="border-muted flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 border-dashed px-4 py-3"
      >
        <Button
          aria-label={`${t.addItem}: ${section.title}`}
          onClick={() => setOpen({ kind: 'pick', section })}
          className="inline-flex items-center gap-2"
        >
          <Plus aria-hidden="true" className="size-5" /> {t.addItem}
        </Button>
        {ai && (
          <button
            type="button"
            aria-label={`${t.write}: ${section.title}`}
            onClick={() => setOpen({ kind: 'write', section })}
            className="text-brand-ink min-h-11 font-semibold hover:underline"
          >
            {t.write}
          </button>
        )}
        <button
          type="button"
          aria-label={`${t.bring}: ${section.title}`}
          onClick={() => setOpen({ kind: 'bring', section })}
          className="text-brand-ink min-h-11 font-semibold hover:underline"
        >
          {t.bring}
        </button>
        <span className="text-muted max-sm:hidden" role="status">
          {receiving === section.id ? t.receiving : t.dropHere}
        </span>
      </div>
    </EditBox>
  );

  return (
    <div className={columns}>
      <CourseIndex
        sections={course.sections.map((s) => ({
          ...s,
          items: s.items.filter((i) => i.type !== 'LABEL'),
        }))}
      />
      <div className="grid content-start gap-4">
        {edits && course.sections.length > 0 && (
          <ShareBox course={course} young={level === 'KINDER'} onShared={onChange} />
        )}
        {course.summary && (
          <div className="text-lg">
            <RichText text={course.summary} />
          </div>
        )}
        {error && <Notice>{error}</Notice>}
        {all.length === 0 && !editing && (
          <div className="bg-soft grid justify-items-start gap-3 rounded-2xl p-5">
            <p>
              <strong className="block text-lg">{t.emptyCourse}</strong>
              {edits ? t.emptyCourseDetail : t.emptyCourseWait}
            </p>
            {edits && <Button onClick={onEditing}>{t.startEditing}</Button>}
          </div>
        )}
        {course.sections.map(editing ? changing : reading)}
        {editing && (
          <Button
            look="plain"
            className="flex items-center gap-2 justify-self-start"
            onClick={() =>
              change(
                courses.addSection(course.id, t.newSection(course.sections.length + 1)),
                (draft) => setFresh(draft.sections.at(-1)?.id ?? null),
              )
            }
          >
            <Plus aria-hidden="true" className="-ml-1 size-5" /> {t.addSection}
          </Button>
        )}
      </div>

      {open?.kind === 'pick' && (
        <AddDialog
          section={open.section.title}
          level={level}
          frequent={course.frequent}
          taken={[
            ...(course.offers_scorm === true ? [] : (['SCORM'] as const)),
            ...(course.offers_external === true ? [] : (['EXTERNAL'] as const)),
          ]}
          onPick={(type) => {
            setOpen(null);
            onForm(open.section.id, type, null);
          }}
          onGame={writes ? (game) => setOpen({ kind: 'game', section: open.section, game }) : null}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'game' && (
        <NewHere
          courseId={course.id}
          kind={open.game}
          onSaved={(question) => {
            const { section } = open;
            setOpen(null);
            change(
              courses.addItem(
                course.id,
                toInput('ACTIVITY', {
                  ...startValues('ACTIVITY', section.id, null),
                  title: gameTitle(question),
                  chosen: [question],
                }),
              ),
            );
          }}
          onOther={() => setOpen({ kind: 'pick', section: open.section })}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'bring' && (
        <BringDialog
          course={course}
          section={open.section}
          level={level}
          onBrought={(draft) => {
            onChange(draft);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'conditions' && (
        <SectionConditions
          course={course}
          section={open.section}
          onSaved={(draft) => {
            onChange(draft);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'write' && (
        <WriteMaterial
          courseId={course.id}
          level={level}
          onAdd={async ({ title, text }, kind) => {
            const rule = {
              // La sesión de clase es para quien dicta, no para los alumnos
              visible: kind !== 'PLAN',
              required: true,
              completion: 'VIEW' as const,
              opens_at: null,
              closes_at: null,
              after: null,
            };
            onChange(
              await courses.addItem(course.id, {
                section_id: open.section.id,
                type: 'TEXT',
                title,
                text,
                rule,
              }),
            );
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {(open?.kind === 'delete-section' || open?.kind === 'delete-item') && (
        <Confirm
          title={`${open.kind === 'delete-section' ? t.deleteSection : t.deleteItem}: ${open.title}`}
          detail={say(open.kind === 'delete-section' ? t.deleteSectionDetail : t.deleteItemDetail)}
          action={texts.confirm}
          onConfirm={async () =>
            onChange(
              await (open.kind === 'delete-section'
                ? courses.deleteSection(open.id)
                : courses.deleteItem(open.id)),
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** El nombre de la sección se cambia donde está: se guarda al salir del campo o con Intro. */
function SectionName({
  title,
  focus,
  onSave,
}: {
  title: string;
  focus: boolean;
  onSave: (title: string) => void;
}) {
  const [value, setValue] = useState(title);
  return (
    <input
      aria-label={`${t.sectionName}: ${title}`}
      value={value}
      maxLength={160}
      autoFocus={focus}
      onFocus={(e) => {
        if (focus) e.target.select();
      }}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setValue(title);
      }}
      onBlur={() => {
        const next = value.trim();
        if (next === '') setValue(title);
        else if (next !== title) onSave(next);
      }}
      className="border-line bg-surface font-display min-h-11 min-w-0 flex-1 basis-full rounded-lg border px-3 text-lg sm:basis-52 font-bold"
    />
  );
}

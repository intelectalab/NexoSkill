import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useContext, useEffect, useState } from 'react';

import { Attendance } from '../agenda/Attendance';
import { CourseCertificate } from '../certificates/CourseCertificate';
import { asApiError } from '../http';
import { type Permission, Permissions, allows } from '../permissions';
import { hrefOf, navigate, useOpening } from '../router';
import { useFeature } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { tabLook, tabRow } from '../ui/tab';
import { useSubmit } from '../ui/useSubmit';
import { GradeBook } from '../grades/GradeBook';
import { Weights } from '../grades/Weights';
import { Areas } from '../kinder/Areas';
import { DayAgenda } from '../kinder/DayAgenda';
import { isShared } from '../participation/api';
import { BankView } from '../questions/BankView';
import { CourseReport } from '../reports/CourseReport';
import { levelOfStudents } from '../theme/level';
import { courses, type Draft, type DraftItem, type ItemType } from './api';
import { icons } from './icons';
import { ItemForm } from './ItemForm';
import { Participants } from './Participants';
import { Settings } from './Settings';
import { texts } from './texts';
import { allowedIn } from './world';

const t = texts.editor;

type Open =
  | { kind: 'section'; id: string | null; title: string }
  | { kind: 'pick'; section: string }
  | { kind: 'item'; section: string; type: ItemType; item: DraftItem | null }
  | { kind: 'delete-section' | 'delete-item'; id: string; title: string };

/** Lo que hace falta para abrir cada pestaña. */
const needs: Partial<Record<keyof typeof t.tabs, Permission>> = {
  weights: 'grades.change',
  grades: 'grades.change',
  attendance: 'attendance.take',
  day: 'attendance.take',
  areas: 'attendance.take',
  report: 'reports.view',
  settings: 'courses.edit',
};

function IconButton({
  label,
  icon: Icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="text-muted hover:bg-soft hover:text-ink grid size-11 place-items-center rounded-full disabled:opacity-30"
    >
      <Icon aria-hidden="true" className="size-5" />
    </button>
  );
}

export function CourseEditor({ id }: { id: string }) {
  const [course, setWhole] = useState<Draft | null>(null);
  // Al guardar no vuelven los docentes, que solo vienen al abrir el curso
  const setCourse = (next: Draft) => setWhole((now) => ({ ...now, ...next }));
  const [error, setError] = useState<string | null>(null);
  const certificates = useFeature('certificates');
  const [tab, setTab] = useState<keyof typeof t.tabs>('content');
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const permissions = useContext(Permissions);
  const edits = allows(permissions, 'courses.edit');

  useEffect(() => {
    const controller = new AbortController();
    courses.get(id, controller.signal).then(setWhole, (e: unknown) => {
      if (!controller.signal.aborted) setError(asApiError(e).message);
    });
    return () => controller.abort();
  }, [id, attempt]);
  // Desde el panel se llega directo a la asistencia o a la agenda
  useOpening(course !== null, (what) => {
    if (typeof what === 'string' && what in t.tabs) setTab(what as keyof typeof t.tabs);
  });

  const publish = useSubmit(async () => {
    const { version } = await courses.publish(id);
    setCourse(await courses.get(id));
    setNotice(t.publishedNow(version));
  });
  const change = (next: Promise<Draft>) => {
    setNotice(null);
    next.then(setCourse, (e: unknown) => setError(asApiError(e).message));
  };

  if (course === null) {
    return error ? (
      <div className="grid justify-items-start gap-3">
        <Notice>{error}</Notice>
        <Button look="plain" onClick={() => setAttempt((n) => n + 1)}>
          {texts.retry}
        </Button>
      </div>
    ) : (
      <p role="status">{texts.loading}</p>
    );
  }

  const titles = Object.fromEntries(
    course.sections.flatMap((s) => s.items).map((i) => [i.id, i.title]),
  );
  const publishProblems = publish.fields.publish;
  const level = course.level ?? levelOfStudents();
  const families = Object.entries(texts.families)
    .map(([family, types]) => [family, types.filter((type) => allowedIn(level, type))] as const)
    .filter(([, types]) => types.length > 0);

  return (
    <section className="grid gap-6">
      <a
        href={hrefOf('/cursos')}
        onClick={(e) => {
          e.preventDefault();
          navigate('/cursos');
        }}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </a>
      <header className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="grid flex-1 basis-72 gap-1">
            <h1 className="text-4xl font-bold break-words">{course.title}</h1>
            <p className="flex flex-wrap gap-x-4">
              <span className={course.version === null ? 'text-warn font-semibold' : 'text-muted'}>
                {course.version === null ? t.neverPublished : t.published(course.version)}
              </span>
              {course.version !== null && (
                <span className={course.has_changes ? 'text-warn font-semibold' : 'text-muted'}>
                  {course.has_changes ? t.changes : t.upToDate}
                </span>
              )}
            </p>
          </div>
          {edits && (
            <Button onClick={publish.run} disabled={publish.busy || !course.has_changes}>
              {t.publish}
            </Button>
          )}
        </div>
        <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
          {notice}
        </p>
        {(publishProblems || publish.message) && (
          <Notice>{publishProblems ?? publish.message}</Notice>
        )}
        {error && <Notice>{error}</Notice>}
      </header>

      <div role="tablist" aria-label={course.title} className={tabRow}>
        {(Object.keys(t.tabs) as (keyof typeof t.tabs)[])
          .filter((key) => key !== 'certificate' || certificates)
          .filter((key) => level === 'KINDER' || (key !== 'day' && key !== 'areas'))
          .filter((key) => {
            const need = needs[key];
            return need === undefined || allows(permissions, need);
          })
          .map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tabLook(tab === key)}
              onClick={(e) => {
                setTab(key);
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
              }}
            >
              {t.tabs[key]}
            </button>
          ))}
      </div>

      {tab === 'content' && (
        <div className="grid gap-8">
          {edits && <p className="text-muted">{t.publishDetail}</p>}
          {course.sections.map((section, s) => (
            <section
              key={section.id}
              className="border-line grid gap-x-10 gap-y-2 border-t pt-5 lg:grid-cols-[14rem_1fr]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 lg:grid lg:content-start">
                <h2 className="text-2xl font-bold break-words">{section.title}</h2>
                {edits && (
                  <div className="-ml-3 flex flex-wrap">
                    <IconButton
                      label={`${t.renameSection}: ${section.title}`}
                      icon={Pencil}
                      onClick={() =>
                        setOpen({ kind: 'section', id: section.id, title: section.title })
                      }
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
                      label={`${t.deleteSection}: ${section.title}`}
                      icon={Trash2}
                      onClick={() =>
                        setOpen({ kind: 'delete-section', id: section.id, title: section.title })
                      }
                    />
                  </div>
                )}
              </div>
              <div className="grid content-start gap-2">
                {section.items.length === 0 ? (
                  <p className="text-muted px-3 py-3">{t.emptySection}</p>
                ) : (
                  <ul className="divide-line divide-y">
                    {section.items.map((item, i) => {
                      const Icon = icons[item.type];
                      const notes = [
                        !item.rule.visible && t.hidden,
                        item.type !== 'LABEL' && !item.rule.required && t.optional,
                        item.rule.opens_at && t.opens(item.rule.opens_at),
                        item.rule.closes_at && t.closes(item.rule.closes_at),
                        item.rule.after &&
                          titles[item.rule.after] &&
                          t.after(titles[item.rule.after] ?? ''),
                      ].filter((note) => typeof note === 'string');
                      const edit = () =>
                        setOpen({ kind: 'item', section: section.id, type: item.type, item });
                      const waiting = item.shared?.waiting ?? 0;
                      return (
                        <li
                          key={item.id}
                          className="hover:bg-soft flex flex-wrap items-center justify-between gap-x-2 py-1"
                        >
                          <div className="relative flex min-h-14 min-w-0 flex-1 basis-56 items-center gap-4 px-3 py-2">
                            <Icon aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
                            <div className="min-w-0">
                              {edits ? (
                                // El renglón entero abre el elemento
                                <button
                                  type="button"
                                  aria-label={`${texts.edit}: ${item.title}`}
                                  onClick={edit}
                                  className="text-left font-semibold break-words after:absolute after:inset-0 hover:underline"
                                >
                                  {item.title}
                                </button>
                              ) : (
                                <p className="font-semibold break-words">{item.title}</p>
                              )}
                              <p className="text-muted flex flex-wrap gap-x-4 text-[15px]">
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
                              </p>
                              {waiting > 0 && (
                                <p className="text-warn font-semibold">{t.waiting(waiting)}</p>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap">
                            {isShared(item.type) &&
                              item.type !== 'VIDEO' &&
                              course.version !== null && (
                                <IconButton
                                  label={`${t.see}: ${item.title}`}
                                  icon={Eye}
                                  onClick={() => navigate(`/cursos/${course.id}/${item.id}`)}
                                />
                              )}
                            {edits && (
                              <>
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
                                  label={`${t.deleteItem}: ${item.title}`}
                                  icon={Trash2}
                                  onClick={() =>
                                    setOpen({ kind: 'delete-item', id: item.id, title: item.title })
                                  }
                                />
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {edits && (
                  <button
                    type="button"
                    aria-label={`${t.addItem}: ${section.title}`}
                    className="text-brand-ink hover:bg-soft flex min-h-12 items-center gap-4 px-3 text-left font-semibold"
                    onClick={() => setOpen({ kind: 'pick', section: section.id })}
                  >
                    <Plus aria-hidden="true" className="size-6 shrink-0" /> {t.addItem}
                  </button>
                )}
              </div>
            </section>
          ))}
          {edits && (
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() => setOpen({ kind: 'section', id: null, title: '' })}
            >
              <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.addSection}
            </Button>
          )}
        </div>
      )}

      {tab === 'weights' && (
        <Weights courseId={course.id} onSaved={() => change(courses.get(course.id))} />
      )}
      {tab === 'grades' && <GradeBook courseId={course.id} />}
      {tab === 'bank' && <BankView courseId={course.id} />}
      {tab === 'people' && <Participants courseId={course.id} />}
      {tab === 'attendance' && <Attendance courseId={course.id} />}
      {tab === 'day' && <DayAgenda courseId={course.id} />}
      {tab === 'areas' && <Areas courseId={course.id} />}
      {tab === 'certificate' && <CourseCertificate courseId={course.id} />}
      {tab === 'report' && <CourseReport courseId={course.id} />}
      {tab === 'settings' && <Settings course={course} onSaved={setCourse} />}

      {open?.kind === 'section' && (
        <SectionName
          title={open.title}
          onSave={async (title) =>
            setCourse(
              await (open.id
                ? courses.renameSection(open.id, title)
                : courses.addSection(course.id, title)),
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'pick' && (
        <Dialog title={t.addItemTitle} onClose={() => setOpen(null)} wide>
          <div className="grid gap-5">
            {level === 'KINDER' && <p className="text-muted">{t.kinderItems}</p>}
            {families.map(([family, types]) => (
              <section key={family} className="grid gap-2">
                <h3 className="text-lg font-bold">{family}</h3>
                <ul className="grid gap-x-6 sm:grid-cols-2">
                  {types.map((type) => {
                    const Icon = icons[type];
                    return (
                      <li key={type}>
                        <button
                          type="button"
                          onClick={() =>
                            setOpen({ kind: 'item', section: open.section, type, item: null })
                          }
                          className="border-line hover:bg-soft flex h-full min-h-14 w-full items-start gap-3 border-t px-2 py-3 text-left"
                        >
                          <Icon aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
                          <span>
                            <span className="block font-semibold">{texts.types[type][0]}</span>
                            <span className="text-muted block">{texts.types[type][1]}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <Button look="plain" className="mt-4" onClick={() => setOpen(null)}>
            {texts.cancel}
          </Button>
        </Dialog>
      )}
      {open?.kind === 'item' && (
        <ItemForm
          course={course}
          sectionId={open.section}
          type={open.type}
          item={open.item}
          onSaved={(next) => {
            setCourse(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {(open?.kind === 'delete-section' || open?.kind === 'delete-item') && (
        <Confirm
          title={`${open.kind === 'delete-section' ? t.deleteSection : t.deleteItem}: ${open.title}`}
          detail={open.kind === 'delete-section' ? t.deleteSectionDetail : t.deleteItemDetail}
          action={texts.confirm}
          onConfirm={async () =>
            setCourse(
              await (open.kind === 'delete-section'
                ? courses.deleteSection(open.id)
                : courses.deleteItem(open.id)),
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

function SectionName({
  title: initial,
  onSave,
  onClose,
}: {
  title: string;
  onSave: (title: string) => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initial);
  const form = useSubmit(async () => {
    await onSave(title);
    onClose();
  });
  return (
    <Dialog title={initial ? t.renameSection : t.addSection} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.sectionName}
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
          autoFocus
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {texts.save}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

import { useState } from 'react';

import { fromLocal, toLocal } from '../../dates';
import { Button } from '../../ui/Button';
import { Cancel } from '../../ui/Cancel';
import { Check } from '../../ui/Check';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { More } from '../../ui/More';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { TextEditor } from '../../ui/TextEditor';
import { useSubmit } from '../../ui/useSubmit';
import { ImageField } from '../../web/ImageField';
import { type Page, type PopupInput, type PopupList, popups, type PopupOptions } from './api';
import { Preview } from './Preview';
import { texts } from './texts';

const t = texts.form;
/** Lo que de verdad hay que elegir es qué dice y para quién. Lo demás empieza con lo más usado. */
const blank: PopupInput = {
  title: '',
  kind: 'IMAGE_TEXT',
  body: '',
  image: null,
  image_alt: '',
  image_to: '',
  video: '',
  goes_to: '',
  goes_text: '',
  new_tab: false,
  position: 'BOTTOM_RIGHT',
  size: 'MEDIUM',
  style: 'LIGHT',
  backdrop: false,
  queue: 'TOGETHER',
  trigger: 'LOAD',
  trigger_at: 1,
  frequency: 'SESSION',
  every_days: null,
  until: null,
  pages: [],
  course_id: null,
  from: null,
  priority: 0,
  audience: 'SIGNED',
  category_id: null,
  interest: null,
  target_course_id: null,
  target_in: null,
};
const inMore = [
  'image_to',
  'goes_to',
  'goes_text',
  'trigger_at',
  'every_days',
  'from',
  'until',
  'priority',
];

export function PopupForm({
  id,
  start,
  options,
  onDone,
  onClose,
}: {
  /** Null: uno nuevo, quizá copiado de otro. */
  id: string | null;
  start: PopupInput | null;
  options: PopupOptions;
  onDone: (next: PopupList) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<PopupInput>(start ?? blank);
  const [some, setSome] = useState(
    (draft.category_id ?? draft.interest ?? draft.target_course_id) !== null,
  );
  const [place, setPlace] = useState<keyof typeof t.wheres>(
    draft.course_id ? 'COURSE' : draft.pages.length > 0 ? 'SOME' : 'ALL',
  );
  const set = (change: Partial<PopupInput>) => setDraft((now) => ({ ...now, ...change }));
  const known = draft.audience === 'SIGNED';
  const where = place === 'COURSE' && !known ? 'ALL' : place;
  const form = useSubmit(async () => {
    const segment = known && some;
    onDone(
      await popups.save(id, {
        ...draft,
        course_id: known && where === 'COURSE' ? (draft.course_id ?? '') || null : null,
        pages: where === 'SOME' ? draft.pages : [],
        category_id: segment ? draft.category_id : null,
        interest: segment ? draft.interest : null,
        target_course_id: segment ? draft.target_course_id : null,
        target_in: segment && draft.target_course_id ? (draft.target_in ?? false) : null,
      }),
    );
  });
  const e = form.fields;
  const courses = Object.fromEntries(options.courses.map((c) => [c.id, c.title]));
  const pages = (Object.keys(t.pages) as Page[]).filter(
    (page) => draft.audience !== 'VISITORS' || page === 'WEB' || page === 'LOGIN',
  );
  const { WEB, LOGIN, ...signedPages } = t.pages;
  const names: Partial<Record<Page, string>> = known ? { ...signedPages, WEB, LOGIN } : t.pages;
  const noCourse = known && where === 'COURSE' && !draft.course_id;
  const noPage = where === 'SOME' && draft.pages.filter((p) => pages.includes(p)).length === 0;
  const noTarget = known && some && draft.target_in !== null && !draft.target_course_id;
  return (
    <Dialog title={id ? t.edit : t.create} size="full" onClose={onClose}>
      <form
        onSubmit={form.onSubmit}
        noValidate
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
      >
        <div className="grid min-w-0 content-start gap-5">
          {form.message && <Notice>{form.message}</Notice>}
          <Select
            label={t.kind}
            options={t.kinds}
            value={draft.kind}
            onChange={(x) => set({ kind: x.target.value as PopupInput['kind'] })}
          />
          <Field
            label={t.title}
            hint={draft.kind === 'IMAGE' ? t.titleHint : undefined}
            maxLength={160}
            value={draft.title}
            onChange={(x) => set({ title: x.target.value })}
            error={e.title}
          />
          {draft.kind === 'VIDEO' && (
            <Field
              label={t.video}
              hint={t.videoHint}
              type="url"
              maxLength={500}
              value={draft.video ?? ''}
              onChange={(x) => set({ video: x.target.value })}
              error={e.video}
            />
          )}
          {draft.kind !== 'IMAGE' && (
            <TextEditor
              label={draft.kind === 'VIDEO' ? t.bodyMaybe : t.body}
              rows={4}
              maxLength={4000}
              value={draft.body ?? ''}
              onChange={(body) => set({ body })}
              error={e.body}
            />
          )}
          {draft.kind !== 'VIDEO' && (
            <div className="grid gap-3">
              <ImageField
                label={draft.kind === 'IMAGE' ? t.image : t.imageMaybe}
                hint={t.imageHint}
                value={draft.image}
                onChange={(image) => set({ image })}
              />
              {e.image && (
                <p role="alert" className="text-bad">
                  {e.image}
                </p>
              )}
              {(draft.image !== null || draft.kind === 'IMAGE') && (
                <Field
                  label={t.alt}
                  hint={t.altHint}
                  maxLength={300}
                  value={draft.image_alt ?? ''}
                  onChange={(x) => set({ image_alt: x.target.value })}
                  error={e.image_alt}
                />
              )}
            </div>
          )}
          <Select
            label={t.position}
            options={t.positions}
            value={draft.position}
            onChange={(x) => {
              const position = x.target.value as PopupInput['position'];
              // En el centro tapa lo que se está leyendo: se entiende mejor con lo de atrás oscuro
              set({ position, backdrop: position === 'CENTER' });
            }}
          />
          <Select
            label={t.who}
            options={t.whos}
            value={known && some ? 'SOME' : draft.audience}
            onChange={(x) => {
              const who = x.target.value;
              setSome(who === 'SOME');
              set({ audience: who === 'SOME' ? 'SIGNED' : (who as PopupInput['audience']) });
            }}
          />
          {known && some && (
            <fieldset className="border-line grid gap-4 rounded-xl border p-4">
              <legend className="sr-only">{t.whos.SOME}</legend>
              <p className="text-muted">{t.someHint}</p>
              {options.interest ? (
                <Select
                  label={t.interest(options.interest.name)}
                  options={{
                    '': t.any,
                    ...Object.fromEntries(options.interest.choices.map((c) => [`=${c}`, c])),
                  }}
                  value={draft.interest === null ? '' : `=${draft.interest}`}
                  onChange={(x) => set({ interest: x.target.value.slice(1) || null })}
                  error={e.interest}
                />
              ) : (
                <p>{t.noInterest}</p>
              )}
              {options.categories.length > 0 && (
                <Select
                  label={t.category}
                  options={{
                    '': t.any,
                    ...Object.fromEntries(options.categories.map((c) => [c.id, c.name])),
                  }}
                  value={draft.category_id ?? ''}
                  onChange={(x) => set({ category_id: x.target.value || null })}
                  error={e.category_id}
                />
              )}
              <Select
                label={t.target}
                options={t.sides}
                value={draft.target_in === null ? '' : draft.target_in ? 'IN' : 'OUT'}
                onChange={(x) =>
                  set(
                    x.target.value === ''
                      ? { target_in: null, target_course_id: null }
                      : { target_in: x.target.value === 'IN' },
                  )
                }
              />
              {draft.target_in !== null && (
                <Select
                  label={t.course}
                  options={{ '': t.choose, ...courses }}
                  value={draft.target_course_id ?? ''}
                  onChange={(x) => set({ target_course_id: x.target.value || null })}
                  error={e.target_course_id}
                />
              )}
            </fieldset>
          )}
          <Select
            label={t.where}
            hint={t.quiet}
            options={known ? t.wheres : { ALL: t.wheres.ALL, SOME: t.wheres.SOME }}
            value={where}
            onChange={(x) => setPlace(x.target.value as keyof typeof t.wheres)}
          />
          {where === 'COURSE' && (
            <Select
              label={t.wheres.COURSE}
              options={{ '': t.choose, ...courses }}
              value={draft.course_id ?? ''}
              onChange={(x) => set({ course_id: x.target.value || null })}
              error={e.course_id}
            />
          )}
          {where === 'SOME' && (
            <fieldset className="flex flex-wrap gap-x-6">
              <legend className="sr-only">{t.where}</legend>
              {(Object.keys(names) as Page[])
                .filter((page) => pages.includes(page))
                .map((page) => (
                  <Check
                    key={page}
                    checked={draft.pages.includes(page)}
                    onChange={(x) =>
                      set({
                        pages: x.target.checked
                          ? [...draft.pages, page]
                          : draft.pages.filter((p) => p !== page),
                      })
                    }
                  >
                    {names[page]}
                  </Check>
                ))}
            </fieldset>
          )}
          <More used={Boolean(draft.goes_to)} wrong={inMore.some((k) => k in e)}>
            {draft.kind !== 'VIDEO' && draft.image !== null && (
              <Field
                label={t.imageTo}
                hint={t.linkHint}
                maxLength={500}
                value={draft.image_to ?? ''}
                onChange={(x) => set({ image_to: x.target.value })}
                error={e.image_to}
              />
            )}
            <Field
              label={t.goesTo}
              hint={t.linkHint}
              maxLength={500}
              value={draft.goes_to ?? ''}
              onChange={(x) => set({ goes_to: x.target.value })}
              error={e.goes_to}
            />
            {draft.goes_to && (
              <Field
                label={t.goesText}
                maxLength={40}
                placeholder={t.goesUsual}
                value={draft.goes_text ?? ''}
                onChange={(x) => set({ goes_text: x.target.value })}
                error={e.goes_text}
              />
            )}
            {(draft.goes_to ?? draft.image_to) && (
              <Check checked={draft.new_tab} onChange={(x) => set({ new_tab: x.target.checked })}>
                {t.newTab}
              </Check>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label={t.size}
                options={t.sizes}
                value={draft.size}
                onChange={(x) => set({ size: x.target.value as PopupInput['size'] })}
              />
              <Select
                label={t.style}
                options={t.styles}
                value={draft.style}
                onChange={(x) => set({ style: x.target.value as PopupInput['style'] })}
              />
            </div>
            <Check
              checked={draft.backdrop}
              hint={t.backdropHint}
              onChange={(x) => set({ backdrop: x.target.checked })}
            >
              {t.backdrop}
            </Check>
            <Select
              label={t.trigger}
              hint={draft.trigger === 'LEAVE' ? t.leaveHint : undefined}
              options={t.triggers}
              value={draft.trigger}
              onChange={(x) => {
                const trigger = x.target.value as PopupInput['trigger'];
                set({ trigger, trigger_at: { LOAD: 1, SCROLL: 50, LEAVE: 0 }[trigger] });
              }}
            />
            {draft.trigger !== 'LEAVE' && (
              <Field
                label={draft.trigger === 'LOAD' ? t.seconds : t.percent}
                hint={draft.trigger === 'SCROLL' ? t.percentHint : undefined}
                type="number"
                min={draft.trigger === 'LOAD' ? 0 : 1}
                max={draft.trigger === 'LOAD' ? 600 : 100}
                value={draft.trigger_at}
                onChange={(x) => set({ trigger_at: Number(x.target.value) })}
                error={e.trigger_at}
              />
            )}
            <Select
              label={t.frequency}
              hint={draft.frequency === 'ALWAYS' ? undefined : t.remember}
              options={t.frequencies}
              value={draft.frequency}
              onChange={(x) => {
                const frequency = x.target.value as PopupInput['frequency'];
                set({ frequency, every_days: frequency === 'DAYS' ? 7 : null });
              }}
            />
            {draft.frequency === 'DAYS' && (
              <Field
                label={t.days}
                type="number"
                min={1}
                max={365}
                value={draft.every_days ?? ''}
                onChange={(x) => set({ every_days: Number(x.target.value) || null })}
                error={e.every_days}
              />
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={t.from}
                type="datetime-local"
                value={toLocal(draft.from)}
                onChange={(x) => set({ from: fromLocal(x.target.value) })}
                error={e.from}
              />
              <Field
                label={t.until}
                type="datetime-local"
                value={toLocal(draft.until)}
                onChange={(x) => set({ until: fromLocal(x.target.value) })}
                error={e.until}
              />
            </div>
            <Select
              label={t.queue}
              options={t.queues}
              value={draft.queue}
              onChange={(x) => set({ queue: x.target.value as PopupInput['queue'] })}
            />
            <Field
              label={t.priority}
              hint={t.priorityHint}
              type="number"
              min={0}
              max={100}
              value={draft.priority}
              onChange={(x) => set({ priority: Number(x.target.value) })}
              error={e.priority}
            />
          </More>
        </div>
        <Preview draft={draft} />
        <div className="flex flex-wrap items-start gap-3 lg:col-span-2">
          <Button
            type="submit"
            disabled={form.busy || noCourse || noTarget || noPage}
            reason={noCourse || noTarget ? t.choose : noPage && t.wheres.SOME}
            needs={noCourse ? t.wheres.COURSE : noTarget ? t.course : undefined}
          >
            {id ? t.saveEdit : t.save}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

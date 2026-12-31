import type { ReactNode } from 'react';

import { moved, Rows } from '../questions/kinds/rows';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import type { Item, Section, Shown } from './api';
import { ImageField } from './ImageField';
import { blankItem, CARDS, listed, sameCard } from './sections';
import { texts } from './texts';

const t = texts.fields;
const lists = {
  TEACHERS: [t.teachers, t.teacher],
  REVIEWS: [t.reviews, t.review],
  FAQ: [t.questions, t.question],
  GALLERY: [t.gallery, t.addPhoto],
  WHY: [t.reasons, t.reason],
  HERO: [t.slides, t.addPhoto],
  STATS: [t.stats, t.stat],
  LOGOS: [t.logos, t.logo],
  EVENTS: [t.events, t.event],
} as const;

/** Lo que se escribe en una sección. */
export function SectionForm({
  section,
  images,
  sells,
  error,
  onChange,
}: {
  section: Section;
  /** Con marca propia en su plan se cambian también las imágenes. */
  images: boolean;
  sells: boolean;
  /** Qué está mal, por el nombre del dato dentro de la sección. */
  error: (field: string) => string | undefined;
  onChange: (change: Partial<Section>) => void;
}) {
  const { kind, items } = section;
  const withButton = kind === 'HERO' || kind === 'WHY' || kind === 'TEXT';
  const list = listed(section) ? lists[kind as keyof typeof lists] : null;
  const setItem = (at: number, change: Partial<Item>) =>
    onChange({ items: items.map((item, i) => (i === at ? { ...item, ...change } : item)) });
  const goes = Object.fromEntries(
    Object.entries(t.goes).filter(([to]) => sells || to !== 'COURSES'),
  );

  const fields = (at: number): ReactNode => {
    const item = items[at];
    if (!item) return null;
    const text = (field: 'title' | 'detail' | 'text') => ({
      value: item[field] ?? '',
      error: error(`items.${String(at)}.${field}`),
      maxLength: field === 'text' ? 1500 : 160,
      onChange: (e: { target: { value: string } }) => setItem(at, { [field]: e.target.value }),
    });
    const photo = images && (
      <ImageField
        label={kind === 'GALLERY' ? t.onePhoto : t.photo}
        value={item.image}
        onChange={(image) => setItem(at, { image })}
      />
    );
    switch (kind) {
      case 'TEACHERS':
        return (
          <>
            <Field label={t.name} {...text('title')} />
            <Field label={t.detail} placeholder={t.detailExample} {...text('detail')} />
            <TextArea label={t.more} rows={2} {...text('text')} />
            {photo}
          </>
        );
      case 'REVIEWS':
        return (
          <>
            <Field label={t.author} {...text('title')} />
            <Field label={t.authorDetail} placeholder={t.authorExample} {...text('detail')} />
            <TextArea label={t.said} rows={3} {...text('text')} />
            <Check
              checked={item.allowed}
              error={error(`items.${String(at)}.allowed`)}
              onChange={(e) => setItem(at, { allowed: e.target.checked })}
            >
              {t.allowed}
            </Check>
          </>
        );
      case 'FAQ':
        return (
          <>
            <Field label={t.ask} {...text('title')} />
            <TextArea label={t.answer} rows={3} {...text('text')} />
          </>
        );
      case 'WHY':
        return (
          <>
            <Field label={texts.live.reason} {...text('title')} />
            <TextArea label={texts.live.explain} rows={2} {...text('text')} />
          </>
        );
      case 'STATS':
        return (
          <>
            <Field label={texts.live.number} {...text('title')} />
            <Field label={texts.live.counts} {...text('detail')} />
          </>
        );
      case 'EVENTS':
        return (
          <>
            <Field label={texts.live.when} {...text('detail')} />
            <Field label={texts.live.event} {...text('title')} />
            <TextArea label={t.more} rows={2} {...text('text')} />
          </>
        );
      default:
        return (
          <>
            {photo}
            {kind !== 'HERO' && (
              <Field label={kind === 'LOGOS' ? texts.live.logoName : t.shows} {...text('title')} />
            )}
          </>
        );
    }
  };

  return (
    <>
      <Field
        label={t.title}
        maxLength={120}
        value={section.title ?? ''}
        error={error('title')}
        onChange={(e) => onChange({ title: e.target.value })}
      />
      <TextEditor
        key={section.id}
        label={t.text}
        rows={3}
        maxLength={10000}
        value={section.text ?? ''}
        error={error('text')}
        onChange={(text) => onChange({ text })}
      />
      {kind === 'VIDEO' && (
        <Field
          label={texts.live.video}
          hint={texts.live.videoHint}
          type="url"
          maxLength={500}
          value={section.link ?? ''}
          error={error('link')}
          onChange={(e) => onChange({ link: e.target.value || null })}
        />
      )}
      {withButton && images && (
        <ImageField
          label={section.image ? t.changeImage : t.image}
          value={section.image}
          onChange={(image) => onChange({ image })}
        />
      )}
      {withButton && (
        <Field
          label={t.button}
          hint={t.buttonHint}
          maxLength={40}
          value={section.button ?? ''}
          error={error('button')}
          onChange={(e) => onChange({ button: e.target.value })}
        />
      )}
      {withButton && images && section.button && (
        <Select
          label={t.to}
          options={goes}
          value={section.to}
          onChange={(e) => onChange({ to: e.target.value as Section['to'] })}
        />
      )}
      {kind === 'COURSES' && (
        <>
          {images && (
            <Select
              label={t.which}
              options={{ all: t.whichAll, featured: t.whichFeatured }}
              value={section.all ? 'all' : 'featured'}
              onChange={(e) => onChange({ all: e.target.value === 'all' })}
            />
          )}
          <p className="text-muted">
            {t.whichAbout} <Link to="/cursos">{t.courses}</Link>.
          </p>
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-semibold">{t.card}</legend>
            {(Object.keys(CARDS) as (keyof typeof CARDS)[]).map((one) => (
              <button
                key={one}
                type="button"
                aria-pressed={sameCard(section.show, CARDS[one])}
                onClick={() => onChange({ show: CARDS[one] })}
                className="border-line hover:bg-soft aria-pressed:border-brand-ink aria-pressed:bg-soft grid min-h-11 rounded-xl border-2 px-3 py-2 text-left"
              >
                <b>{t.cards[one][0]}</b>
                <span className="text-muted text-[0.9375rem]">{t.cards[one][1]}</span>
              </button>
            ))}
          </fieldset>
          <fieldset className="grid gap-1">
            <legend className="mb-1 font-semibold">{t.show}</legend>
            <p className="text-muted">{t.showNote}</p>
            {(Object.keys(t.cardShows) as Shown[]).map((one) => (
              <Check
                key={one}
                checked={section.show.includes(one)}
                hint={one === 'PRICE' && !section.show.includes(one) ? t.noPrice : undefined}
                onChange={(e) =>
                  onChange({
                    show: e.target.checked
                      ? [...section.show, one]
                      : section.show.filter((s) => s !== one),
                  })
                }
              >
                {t.cardShows[one]}
              </Check>
            ))}
          </fieldset>
        </>
      )}
      {kind === 'CAMPUSES' && (
        <p className="text-muted">
          {t.campuses} <Link to="/sedes">{t.campusesPage}</Link>.
        </p>
      )}
      {kind === 'CONTACT' && <p className="text-muted">{t.contact}</p>}
      {list && (
        <Rows
          label={list[0]}
          error={error('items')}
          count={items.length}
          min={0}
          max={30}
          add={list[1]}
          onAdd={() => onChange({ items: [...items, blankItem] })}
          onRemove={(at) => onChange({ items: items.filter((_, i) => i !== at) })}
          onMove={(from, to) => onChange({ items: moved(items, from, to) })}
        >
          {fields}
        </Rows>
      )}
    </>
  );
}

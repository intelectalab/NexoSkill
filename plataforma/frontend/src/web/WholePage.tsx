import { ChevronRight } from 'lucide-react';
import { useContext, useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { SaveButton } from '../ui/SaveButton';
import { SavePageContext } from '../ui/saving';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import { type Goes, NETWORKS, type Page } from './api';
import { ImageField } from './ImageField';
import { menuName } from './sections';
import { texts } from './texts';

const t = texts.whole;
const panels = ['menu', 'colors', 'contact', 'entrance', 'seo', 'legal'] as const;
type Panel = Exclude<(typeof panels)[number], 'colors' | 'entrance'>;
/** Esto ya tiene su pantalla, y se cambia en un solo lugar. */
const elsewhere = { colors: '/apariencia', entrance: '/plantilla' };

/** Lo que es de toda la página y no de una sección. */
export function WholePage({
  page,
  own,
  fields,
  onChange,
}: {
  page: Page;
  own: boolean;
  fields: Record<string, string>;
  onChange: (change: Partial<Page>) => void;
}) {
  const saving = useContext(SavePageContext);
  const [open, setOpen] = useState<Panel | null>(null);
  const row =
    'border-line hover:bg-soft flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left font-semibold no-underline';
  const input = (
    field: keyof Omit<Page, 'sections' | 'float' | 'motion' | 'notice_to'>,
    max: number,
  ) => ({
    value: page[field] ?? '',
    maxLength: max,
    error: fields[field],
    onChange: (e: { target: { value: string } }) => onChange({ [field]: e.target.value }),
  });
  return (
    <>
      <ul className="grid gap-2">
        {panels.map((panel) => {
          const inside = (
            <>
              <span className="min-w-0">{t[panel]}</span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
            </>
          );
          return (
            <li key={panel}>
              {panel === 'colors' || panel === 'entrance' ? (
                <Link to={elsewhere[panel]} className={row}>
                  {inside}
                </Link>
              ) : (
                <button type="button" className={row} onClick={() => setOpen(panel)}>
                  {inside}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {open && (
        <Dialog
          title={t[open]}
          size={open === 'legal' ? 'full' : 'normal'}
          autosaved
          onClose={() => setOpen(null)}
        >
          <div className="grid gap-5">
            {open === 'menu' && (
              <>
                <Field label={t.noticeText} hint={t.noticeHint} {...input('notice', 160)} />
                {page.notice && (
                  <Select
                    label={t.noticeTo}
                    options={{ '': t.noticeStays, ...texts.fields.goes }}
                    value={page.notice_to ?? ''}
                    onChange={(e) =>
                      onChange({ notice_to: (e.target.value || null) as Goes | null })
                    }
                  />
                )}
                <Check checked={page.float} onChange={(e) => onChange({ float: e.target.checked })}>
                  {t.float}
                  {page.float && !page.whatsapp && (
                    <span className="text-warn block">{t.floatNeeds}</span>
                  )}
                </Check>
                <Check
                  checked={page.motion}
                  onChange={(e) => onChange({ motion: e.target.checked })}
                >
                  {t.motion}
                  <span className="text-muted block">{t.motionHint}</span>
                </Check>
                {own && (
                  <fieldset>
                    <legend className="mb-1 font-semibold">{t.menuPick}</legend>
                    {page.sections
                      .filter((s) => s.kind !== 'HERO')
                      .map((section) => (
                        <Check
                          key={section.id}
                          checked={section.menu}
                          onChange={(e) =>
                            onChange({
                              sections: page.sections.map((s) =>
                                s.id === section.id ? { ...s, menu: e.target.checked } : s,
                              ),
                            })
                          }
                        >
                          {menuName(section)}
                        </Check>
                      ))}
                  </fieldset>
                )}
                <TextArea label={t.foot} hint={t.footHint} rows={2} {...input('foot', 300)} />
                <p className="text-muted">{t.book}</p>
              </>
            )}
            {open === 'contact' && (
              <>
                <Field
                  label={t.whatsapp}
                  hint={t.whatsappHint}
                  type="tel"
                  {...input('whatsapp', 20)}
                />
                <Field label={t.phone} type="tel" {...input('phone', 20)} />
                <Field label={t.email} type="email" {...input('email', 254)} />
                <Field label={t.address} {...input('address', 200)} />
                {NETWORKS.map((network) => (
                  <Field
                    key={network}
                    label={t.network(texts.networks[network])}
                    type="url"
                    placeholder={`https://www.${network}.com/…`}
                    {...input(network, 200)}
                  />
                ))}
              </>
            )}
            {open === 'seo' && (
              <>
                <Field label={t.seoTitle} hint={t.seoTitleHint} {...input('seo_title', 70)} />
                <TextArea
                  label={t.seoText}
                  hint={t.seoTextHint}
                  rows={3}
                  {...input('seo_text', 170)}
                />
                {own && (
                  <ImageField
                    label={t.seoImage}
                    hint={t.seoImageHint}
                    value={page.seo_image}
                    onChange={(id) => onChange({ seo_image: id })}
                  />
                )}
              </>
            )}
            {open === 'legal' &&
              (['terms', 'privacy'] as const).map((which) => (
                <TextEditor
                  key={which}
                  size="full"
                  label={t[which]}
                  hint={t.legalHint}
                  rows={6}
                  maxLength={20000}
                  value={page[which] ?? ''}
                  error={fields[which]}
                  onChange={(text) => onChange({ [which]: text })}
                />
              ))}
            <div className="flex flex-wrap items-start gap-3">
              {saving && <SaveButton page={saving} />}
              <Button look="plain" onClick={() => setOpen(null)}>
                {texts.edit.done}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

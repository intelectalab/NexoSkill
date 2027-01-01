import { Plus } from 'lucide-react';
import { useState } from 'react';

import { ColorField } from '../institution/ColorField';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { PageActions, PageNote, PageTitle } from '../ui/PageTitle';
import { useSubmit } from '../ui/useSubmit';
import { StylePicker, StyleSample } from './StylePicker';
import {
  type BuiltIn,
  drawPaint,
  looksLikeVerdict,
  type OwnStyle,
  type Paint,
  paints,
  styles,
  unread,
  useOwnStyles,
} from './styles';
import { styleTexts as t } from './styleTexts';
import { texts } from './texts';

type Active = OwnStyle & { paint: Paint };

/** Los estilos de la institución: se parte de uno y se le cambian los colores. */
export function StylesPage() {
  const own = useOwnStyles();
  const [open, setOpen] = useState<Active | 'new' | null>(null);
  const [leaving, setLeaving] = useState<Active | null>(null);
  const mine = (own ?? []).filter((s): s is Active => s.paint !== null);
  const names = texts.face.styles;

  if (open !== null)
    return (
      <Editor
        key={open === 'new' ? 'new' : open.id}
        from={open === 'new' ? null : open}
        onClose={() => setOpen(null)}
      />
    );
  return (
    <section className="grid gap-6">
      <PageTitle>{t.title}</PageTitle>
      <PageNote>{t.detail}</PageNote>
      <PageActions>
        <Button onClick={() => setOpen('new')}>
          <span className="inline-flex items-center gap-2">
            <Plus aria-hidden="true" className="size-5" />
            {t.create}
          </span>
        </Button>
      </PageActions>
      {own === null ? (
        <p role="status">{t.loading}</p>
      ) : mine.length === 0 ? (
        <p className="text-lg">{t.none}</p>
      ) : (
        <ul
          aria-label={t.mine}
          className="grid grid-cols-[repeat(auto-fill,minmax(min(15rem,100%),1fr))] gap-4"
        >
          {mine.map((s) => (
            <li
              key={s.id}
              className="border-line bg-surface grid grid-rows-[1fr_auto] overflow-hidden rounded-2xl border"
            >
              <div className="[zoom:0.6]">
                <StyleSample drawn={drawPaint(s.paint, s.base)} />
              </div>
              <div className="border-line grid gap-2 border-t p-4">
                <h2 className="text-lg leading-tight font-bold break-words">{s.name}</h2>
                <p className="text-muted">{t.fromBase(names[s.base])}</p>
                <div className="flex flex-wrap gap-2">
                  <Button look="plain" onClick={() => setOpen(s)}>
                    {t.change}
                    <span className="sr-only">: {s.name}</span>
                  </Button>
                  <Button look="plain" onClick={() => setLeaving(s)}>
                    {t.remove}
                    <span className="sr-only">: {s.name}</span>
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {leaving && (
        <Confirm
          title={t.removeTitle(leaving.name)}
          detail={t.removeDetail(names[leaving.base])}
          action={t.remove}
          cancel={t.cancel}
          onConfirm={() => styles.remove(leaving.id)}
          onClose={() => setLeaving(null)}
        />
      )}
    </section>
  );
}

const read = (paint: Paint, slot: string): string =>
  slot.startsWith('options.')
    ? (paint.options[Number(slot.slice(8))] ?? '')
    : (paint[slot as 'background'] ?? '');
const write = (paint: Paint, slot: string, color: string): Paint =>
  slot.startsWith('options.')
    ? { ...paint, options: paint.options.map((o, i) => (i === Number(slot.slice(8)) ? color : o)) }
    : { ...paint, [slot]: color };

function Editor({ from, onClose }: { from: Active | null; onClose: () => void }) {
  const [base, setBase] = useState<BuiltIn>(from?.base ?? 'VIVID');
  const [paint, setPaint] = useState<Paint>(from?.paint ?? paints.VIVID);
  const [name, setName] = useState(from?.name ?? '');
  const form = useSubmit(async () => {
    await styles.save(from?.id ?? null, { name, base, paint });
    onClose();
  });
  const bad = unread(paint, base);
  const slots = Object.keys(t.slots).filter((s) => s !== 'background2' || paint.background2);
  const drawn = drawPaint(paint, base);
  return (
    <form
      onSubmit={form.onSubmit}
      noValidate
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]"
    >
      <div className="lg:col-span-2">
        <PageTitle>{from ? t.changeTitle(from.name) : t.createTitle}</PageTitle>
      </div>
      <div className="grid min-w-0 gap-6">
        {form.message && <Notice>{form.message}</Notice>}
        {from === null && (
          <StylePicker
            only
            label={t.from}
            value={base}
            onChange={(next) => {
              setBase(next as BuiltIn);
              setPaint(paints[next as BuiltIn]);
            }}
          />
        )}
        <Field
          label={t.name}
          hint={t.nameHint}
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          error={form.fields.name}
        />
        <fieldset className="grid min-w-0 gap-4">
          <legend className="mb-1 font-semibold">{t.colors}</legend>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            {slots.map((slot) => {
              const near = bad[slot];
              const color = read(paint, slot);
              return (
                <div key={slot} className="grid gap-1">
                  <ColorField
                    names={t.slots[slot] ?? []}
                    value={color}
                    onChange={(next) => {
                      form.clear();
                      setPaint((now) => write(now, slot, next));
                    }}
                    error={
                      near === undefined
                        ? form.fields[`paint.${slot}`]
                        : near === ''
                          ? t.unreadNone
                          : t.unread
                    }
                  />
                  {near && (
                    <Button
                      look="plain"
                      className="inline-flex items-center gap-2 justify-self-start text-left"
                      onClick={() => setPaint((now) => write(now, slot, near))}
                    >
                      <span
                        aria-hidden="true"
                        className="border-line size-6 shrink-0 rounded-full border"
                        style={{ background: near }}
                      />
                      {t.use(near)}
                    </Button>
                  )}
                  {near === undefined &&
                    paint.card !== null &&
                    slot.startsWith('options.') &&
                    looksLikeVerdict(color) && (
                      <p className="text-warn font-semibold">{t.verdict}</p>
                    )}
                </div>
              );
            })}
          </div>
          <p className="text-muted">{t.badge}</p>
        </fieldset>
      </div>
      <div className="grid gap-3 lg:sticky lg:top-24">
        <p className="font-semibold">{t.look}</p>
        <div className="border-line overflow-hidden rounded-2xl border">
          <StyleSample drawn={drawn}>
            <div className="flex items-center gap-3">
              <span className="bg-soft h-3 flex-1 rounded-full">
                <span className="bg-brand block h-full w-2/3 rounded-full" />
              </span>
              <span className="text-brand-ink text-2xl font-bold tabular-nums">{t.clock}</span>
            </div>
            <span className="bg-brand text-on-brand rounded-button justify-self-start px-5 py-2.5 font-semibold">
              {t.check}
            </span>
          </StyleSample>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-3 lg:col-span-2">
        <Button
          type="submit"
          disabled={form.busy || Object.keys(bad).length > 0}
          reason={Object.keys(bad).length > 0 && t.fix}
        >
          {t.save}
        </Button>
        <Button look="plain" onClick={onClose}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}

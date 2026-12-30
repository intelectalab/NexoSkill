import { useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Section, web } from './api';
import { nameOf, ONCE } from './sections';
import { texts } from './texts';

const t = texts.design;

/** Las que guardó la institución, para agregarlas otra vez. Si no hay ninguna, no ocupa lugar. */
export function MySections({
  sections,
  sells,
  onPick,
}: {
  sections: Section[];
  sells: boolean;
  onPick: (section: Section) => void;
}) {
  const [designs, , setDesigns] = useLoad(web.designs, 'designs');
  const mine = (designs?.data ?? []).filter(
    (d) =>
      d.kind === 'SECTION' &&
      (!ONCE.includes(d.body.section.kind) ||
        sections.every((s) => s.kind !== d.body.section.kind)) &&
      (sells || !['COURSES', 'PLANS', 'ASK'].includes(d.body.section.kind)),
  );
  if (mine.length === 0) return null;
  return (
    <div className="mb-5 grid gap-2">
      <h3 className="text-lg font-bold">{texts.ready.sections}</h3>
      <ul className="grid gap-2">
        {mine.map(
          (design) =>
            design.kind === 'SECTION' && (
              <li key={design.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPick(design.body.section)}
                  className="border-line hover:bg-soft grid min-h-14 min-w-0 flex-1 rounded-xl border px-4 py-2 text-left"
                >
                  <b className="break-words">{design.name}</b>
                  <span className="text-muted">{texts.kinds[design.body.section.kind][0]}</span>
                </button>
                <button
                  type="button"
                  aria-label={texts.ready.remove(design.name)}
                  onClick={() => void web.drop(design.id).then(setDesigns, () => undefined)}
                  className="text-bad min-h-11 font-semibold underline"
                >
                  {texts.ready.removeYes}
                </button>
              </li>
            ),
        )}
      </ul>
      <h3 className="mt-2 text-lg font-bold">{texts.ready.new}</h3>
    </div>
  );
}

/** Guardar una sección armada, con sus textos y sus fotos. */
export function KeepSection({ section, onClose }: { section: Section; onClose: () => void }) {
  const [name, setName] = useState(nameOf(section).slice(0, 60));
  const [kept, setKept] = useState(false);
  const form = useSubmit(async () => {
    await web.keep({ kind: 'SECTION', name: name.trim(), body: { section } });
    setKept(true);
  });
  return (
    <Dialog title={t.keepTitle} onClose={onClose}>
      {kept ? (
        <p role="status" className="text-lg font-semibold">
          {t.kept(name.trim())}
        </p>
      ) : (
        <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
          <p>{t.keepAbout}</p>
          {form.message && <Notice>{form.message}</Notice>}
          <Field
            label={t.name}
            maxLength={60}
            value={name}
            error={form.fields.name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" className="justify-self-start" disabled={form.busy}>
            {t.save}
          </Button>
        </form>
      )}
    </Dialog>
  );
}

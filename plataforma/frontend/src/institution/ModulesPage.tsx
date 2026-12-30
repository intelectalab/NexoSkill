import { useState } from 'react';

import { EnrollWays } from './EnrollWays';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { asApiError, request } from '../http';
import { useMay } from '../permissions';
import { money, sales } from '../sales/api';
import { FEATURES, type Feature, PLAIN, type Template, uses } from '../template';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import type { Institution } from './api';
import { texts as t } from './templateTexts';

const m = t.modules;

/** Qué partes usa la institución. Se enciende al tocar; apagar pide confirmación y no borra nada. */
export function ModulesPage({
  institution,
  onSaved,
}: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  const [now, setNow] = useState<Template>(institution.template ?? PLAIN);
  const [leaving, setLeaving] = useState<Feature | null>(null);
  const beyond = institution.beyond_plan ?? [];
  const sells = useMay('sales.manage') && uses(now, 'sales') && !beyond.includes('sales');
  const [selling] = useLoad(
    (signal) => (sells ? sales.summary(30, signal) : Promise.resolve(null)),
    `ventas:${String(sells)}`,
  );
  const save = async (off: Feature[]) => {
    const { data } = await request<{ data: Template }>('PUT', '/institution/template', {
      body: { words: now.words, off, home: now.home },
    });
    setNow(data);
    onSaved({ template: data });
  };
  const [error, setError] = useState<string | null>(null);
  const pending =
    leaving === 'sales' && selling && (selling.waiting > 0 || selling.late.orders > 0)
      ? m.selling(selling.waiting, selling.late.orders, money(String(selling.late.amount)))
      : null;
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-1">
        <PageTitle>{m.title}</PageTitle>
        <PageNote>{m.about}</PageNote>
      </header>
      {error && <Notice>{error}</Notice>}
      <ul className="sheet divide-line divide-y">
        {FEATURES.map((feature) => {
          const [name, detail] = t.feature[feature];
          const on = uses(now, feature);
          return (
            <li key={feature} className="py-2">
              <Check
                checked={on}
                onChange={() => {
                  setError(null);
                  if (on) {
                    setLeaving(feature);
                    return;
                  }
                  const off = now.off.filter((other) => other !== feature);
                  save(off).catch((e: unknown) => setError(asApiError(e).message));
                }}
              >
                <span className="block font-semibold">{name}</span>
                <span className="text-muted block">
                  {detail} {beyond.includes(feature) && m.beyond}
                </span>
              </Check>
            </li>
          );
        })}
      </ul>
      <EnrollWays />
      {leaving && (
        <Confirm
          title={m.ask(t.feature[leaving][0])}
          detail={pending ? `${pending} ${m.kept}` : m.kept}
          action={m.turnOff}
          onConfirm={async () => {
            await save([...now.off, leaving]);
            setLeaving(null);
          }}
          onClose={() => setLeaving(null)}
        />
      )}
    </section>
  );
}

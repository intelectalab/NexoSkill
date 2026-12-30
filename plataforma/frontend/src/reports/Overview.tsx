import { useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { Tabs } from '../ui/Tabs';
import { Compare } from './Compare';
import { FollowUp } from './FollowUp';
import { texts } from './texts';

const t = texts.compare;

/** «Avance de los alumnos» de la administración: a quién llamar y, aparte, un curso al lado de otro. */
export function Overview({ title }: { title: string }) {
  const [view, setView] = useState<keyof typeof t.tabs>('people');
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-2">
        <PageTitle>{title}</PageTitle>
        <PageNote>{view === 'people' ? texts.followUp.detail : t.detail}</PageNote>
      </header>
      <Tabs label={title} names={t.tabs} now={view} onPick={setView} />
      {view === 'people' ? <FollowUp /> : <Compare />}
    </section>
  );
}

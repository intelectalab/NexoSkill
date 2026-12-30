import { useState } from 'react';

import { Link } from '../ui/Link';
import type { Column, Lead, Stage } from './api';
import { NextTag, soles, titleOf, underOf } from './look';
import { texts, type Whose } from './texts';

const t = texts.board;

/** Una columna por etapa. Una tarjeta se arrastra con el mouse, o se mueve con su lista «Mover a…». */
export function Board({
  columns,
  stages,
  whose,
  path,
  onMove,
  first = false,
}: {
  columns: Column[];
  stages: Stage[];
  whose: Whose;
  path: string;
  onMove: (lead: Lead, stage: string) => void;
  /** Sin filtros: si no hay nadie es porque todavía no llegó el primero. */
  first?: boolean;
}) {
  const [dragged, setDragged] = useState<Lead | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const empty = first && columns.every((c) => c.count === 0);
  return (
    <>
      {empty && <p className="bg-soft max-w-prose rounded-xl p-4">{t.first}</p>}
      <div
        role="group"
        aria-label={t.label}
        tabIndex={0}
        className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:thin] sm:mx-0 sm:px-0"
      >
        {columns.map((column, at) => {
          const stage = stages.find((s) => s.id === column.id);
          return (
            <section
              key={column.id}
              aria-label={stage?.name}
              onDragOver={(e) => {
                if (dragged === null || dragged.stage_id === column.id) return;
                e.preventDefault();
                setOver(column.id);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (dragged !== null) onMove(dragged, column.id);
                setDragged(null);
                setOver(null);
              }}
              className={`bg-soft grid w-64 min-w-56 flex-1 shrink-0 snap-start content-start gap-2 rounded-xl p-2 ${
                over === column.id ? 'outline-brand outline-2 outline-dashed' : ''
              }`}
            >
              <header className="grid gap-0.5 px-1 pt-1">
                <h2 className="flex items-start justify-between gap-2 font-bold">
                  <span className="min-w-0 break-words">{stage?.name}</span>
                  <span className="text-muted font-semibold tabular-nums">{column.count}</span>
                </h2>
                {Number(column.amount) > 0 && (
                  <p className="text-muted text-[0.9375rem]">{soles(column.amount)}</p>
                )}
              </header>
              {empty && at === 0 ? (
                <div aria-hidden="true" className="grid gap-1.5 opacity-60 select-none">
                  <p className="text-muted px-1 text-[0.9375rem]">{t.example}</p>
                  <div className="border-line bg-surface grid gap-1.5 rounded-xl border border-dashed p-3">
                    <p className="font-bold">{t.sample.name}</p>
                    <p className="text-muted text-[0.9375rem]">{t.sample.interest}</p>
                    <p className="bg-soft justify-self-start rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold">
                      {t.sample.next}
                    </p>
                  </div>
                </div>
              ) : (
                column.data.length === 0 && (
                  <p className="text-muted px-1 py-3 text-[0.9375rem]">{t.empty}</p>
                )
              )}
              <ul className="grid gap-2">
                {column.data.map((lead) => (
                  <Card
                    key={lead.id}
                    lead={lead}
                    stages={stages}
                    whose={whose}
                    to={`${path}/${lead.id}`}
                    onDrag={setDragged}
                    onMove={(to) => onMove(lead, to)}
                  />
                ))}
              </ul>
              {column.count > column.data.length && (
                <p className="text-muted px-1 text-[0.9375rem]">
                  {t.more(column.count - column.data.length)}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

function Card({
  lead,
  stages,
  whose,
  to,
  onDrag,
  onMove,
}: {
  lead: Lead;
  stages: Stage[];
  whose: Whose;
  to: string;
  onDrag: (lead: Lead | null) => void;
  onMove: (stage: string) => void;
}) {
  const title = titleOf(lead, whose);
  const closed = ['WON', 'LOST'].includes(stages.find((s) => s.id === lead.stage_id)?.kind ?? '');
  const under = [underOf(lead, whose), lead.size && texts.card.students(lead.size)];
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', title);
        onDrag(lead);
      }}
      onDragEnd={() => onDrag(null)}
      className="border-line bg-surface grid cursor-grab gap-1.5 rounded-xl border p-3"
    >
      <Link
        to={to}
        draggable={false}
        className="flex min-h-11 items-center font-bold break-words no-underline hover:underline"
      >
        <span className="min-w-0 break-words">{title}</span>
      </Link>
      {under.some(Boolean) && (
        <p className="text-muted text-[0.9375rem] break-words">
          {under.filter(Boolean).join(' · ')}
        </p>
      )}
      {lead.amount !== null && (
        <p className="text-[0.9375rem]">{texts.words[whose].money(soles(lead.amount))}</p>
      )}
      {!closed && (
        <p>
          <NextTag step={lead.next} />
        </p>
      )}
      <p className="text-muted text-[0.9375rem] break-words">{lead.owner ?? t.nobody}</p>
      <select
        aria-label={t.move(title)}
        value=""
        onChange={(e) => onMove(e.target.value)}
        className="border-line text-muted bg-surface min-h-11 w-full rounded-lg border px-2 text-[0.9375rem]"
      >
        <option value="">{t.moveTo}</option>
        {stages
          .filter((s) => s.id !== lead.stage_id)
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
      </select>
    </li>
  );
}

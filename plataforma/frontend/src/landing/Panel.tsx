import { Award, BarChart3, BookOpen, ClipboardCheck, LayoutDashboard, Users } from 'lucide-react';

import type { Pending, SolutionKind } from './api';
import { Logo } from './parts';
import { solutionFor } from './solutions';
import { texts } from './texts';

const t = texts.panel;
const ICONS = [LayoutDashboard, BookOpen, Users, ClipboardCheck, Award, BarChart3];
const DOTS = ['bg-site-carmine', 'bg-site-mint', 'bg-site-amber', 'bg-site-violet'];
const LINE =
  'M8 114L28 100L48 104L68 88L88 84L108 67L128 73L148 60L168 74L188 81L208 69L228 50L248 56L268 37L288 43L308 35L328 44L348 26L368 14L388 25L410 19';

/** El panel de una institución, dibujado con datos inventados. Al costado de un texto se muestra `small`. */
export function Panel({
  kind,
  ready,
  small = false,
}: {
  kind: SolutionKind;
  ready: Pending[];
  small?: boolean;
}) {
  const { name, who, numbers, progress } = solutionFor(kind, ready);
  return (
    <div
      role="img"
      aria-label={t.label(name)}
      className={`border-site-hair bg-surface text-ink grid w-full overflow-hidden rounded-2xl border text-left text-[0.94rem] shadow-2xl ${small ? '' : '@[820px]:grid-cols-[12.25rem_minmax(0,1fr)]'}`}
    >
      {!small && (
        <div className="bg-site-deep text-site-lilac hidden content-start gap-0.5 px-3 py-5 @[820px]:grid">
          <span className="px-2 pb-4">
            <Logo className="text-lg text-white" />
          </span>
          {t.menu(kind).map((item, i) => {
            const Icon = ICONS[i] ?? BookOpen;
            return (
              <span
                key={item}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2.5 ${i === 0 ? 'border-site-amber border-l-3 bg-white/12 text-white' : ''}`}
              >
                <Icon className="size-4.5" />
                {item}
              </span>
            );
          })}
        </div>
      )}
      <div className="grid gap-4.5 p-4.5 @[560px]:px-7 @[560px]:pt-6 @[560px]:pb-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[1.3rem] font-bold tracking-[-0.02em]">{who}</p>
          <p className="text-site-faint text-sm">{t.sample}</p>
        </div>
        <div
          className={`border-site-hair grid grid-cols-2 border-y ${small ? '' : 'divide-site-hair @[820px]:grid-cols-4 @[820px]:divide-x'}`}
        >
          {numbers.map(([label, value], i) => (
            <div key={label} className="grid gap-0.5 px-4 py-3.5">
              <span className="text-site-faint flex items-center gap-1.5 text-sm">
                <span className={`size-2 rounded-full ${DOTS[i] ?? ''}`} />
                {label}
              </span>
              <b className="text-[1.8rem] leading-tight font-bold tracking-[-0.03em]">{value}</b>
            </div>
          ))}
        </div>
        <div className={`grid gap-3.5 ${small ? '' : '@[820px]:grid-cols-[1.45fr_1fr]'}`}>
          {!small && (
            <div className="border-site-hair rounded-lg border p-4">
              <b className="font-semibold">{t.activity}</b>
              <svg viewBox="0 0 420 150" className="mt-2 w-full">
                <path d="M8 25H412M8 60H412M8 95H412M8 130H412" className="stroke-site-hair" />
                <path d={`${LINE}V130H8Z`} className="fill-site-carmine opacity-10" />
                <path d={LINE} className="stroke-site-carmine fill-none stroke-[2.5]" />
              </svg>
            </div>
          )}
          <div className="border-site-hair grid gap-3 rounded-lg border p-4">
            <b className="font-semibold">{t.progress(kind === 'kinder')}</b>
            {progress.map(([label, value], i) => (
              <div key={label} className="grid gap-1 text-sm">
                <span className="flex justify-between gap-2.5">
                  <span>{label}</span>
                  <span className="text-site-faint">{value} %</span>
                </span>
                <span className="bg-site-veil h-1.75 overflow-hidden rounded-sm">
                  <span
                    className={`block h-full ${DOTS[i] ?? ''}`}
                    style={{ width: `${String(value)}%` }}
                  />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';

import type { Mark } from '../agenda/api';
import { texts as agenda } from '../agenda/texts';
import { briefDay, plainDay } from '../dates';
import { HowToButton } from '../institution/HowTo';
import { toolGuides } from '../institution/itemGuides';
import { hrefOf } from '../router';
import { texts as lists } from '../ui/listTexts';
import { Empty } from '../ui/Empty';
import { Loaded } from '../ui/Loaded';
import { Ring } from '../ui/Pen';
import { useLoad } from '../ui/useLoad';
import { attendanceReports, type CourseSheet, sheets } from './attendanceApi';
import { texts } from './attendanceTexts';
import { WhoseTools } from './Whose';

const t = texts.table;
const marks = agenda.attendance.marks;

/** Los alumnos del curso contra sus sesiones, como el registro de papel. Se desliza de lado; el nombre no se mueve. */
export function AttendanceTable({ courseId, version }: { courseId: string; version: string }) {
  const [group, setGroup] = useState('');
  const [data, error] = useLoad(
    (signal) => attendanceReports.course(courseId, group, signal),
    [courseId, group, version].join('|'),
  );
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3">
          <h2 className="text-2xl font-bold">{t.title}</h2>
          <HowToButton guide={toolGuides.attendanceTable} name={t.title} />
        </div>
        {data && data.sessions.length > 0 && (
          <a
            href={hrefOf(sheets.course(courseId, group))}
            download
            className="rounded-button border-line bg-surface hover:bg-soft inline-flex min-h-11 items-center border-2 px-5 font-semibold no-underline"
          >
            {lists.excel}
          </a>
        )}
      </header>
      <Loaded value={data} error={error}>
        {(sheet) => (
          <>
            {sheet.groups.length > 0 && (
              <div className="tools">
                <WhoseTools
                  groups={sheet.groups}
                  fields={[]}
                  value={{ group, own: {} }}
                  onChange={(next) => setGroup(next.group)}
                />
              </div>
            )}
            {sheet.sessions.length === 0 ? (
              <Empty>{t.empty}</Empty>
            ) : (
              <>
                <p className="text-muted">{t.detail}</p>
                <Cells sheet={sheet} />
                <p aria-hidden="true" className="text-muted flex flex-wrap gap-x-4 gap-y-1">
                  {(Object.keys(t.letters) as Mark[]).map((m) => (
                    <span key={m}>
                      <strong>{t.letters[m]}</strong> {marks[m]}
                    </span>
                  ))}
                </p>
              </>
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}

function Cells({ sheet }: { sheet: CourseSheet }) {
  return (
    <div
      role="region"
      aria-label={t.title}
      tabIndex={0}
      className="border-line bg-surface relative max-h-[75dvh] overflow-auto rounded-xl border"
    >
      <table className="min-w-full border-separate border-spacing-0 text-left">
        <thead>
          <tr>
            <th scope="col" className={`${corner} top-0 z-20 align-bottom`}>
              {t.student}
            </th>
            <th scope="col" className={head}>
              {t.share}
            </th>
            {sheet.graded && (
              <th scope="col" className={head}>
                {t.grade}
              </th>
            )}
            {sheet.sessions.map((s) => (
              <th key={s.id} scope="col" className={head} title={s.title ?? undefined}>
                <span aria-hidden="true" className="whitespace-nowrap">
                  {briefDay(s.date)}
                </span>
                <span className="sr-only">
                  {plainDay(s.date)} {s.title}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.people.map((p) => (
            <tr key={p.id}>
              <th scope="row" className={`${corner} z-10 font-semibold`}>
                {p.name}
                <span className="text-muted block text-[0.9375rem] font-normal">
                  {p.present + p.late + p.absent + p.excused === 0
                    ? t.none
                    : agenda.attendance.counts({
                        PRESENT: p.present,
                        LATE: p.late,
                        ABSENT: p.absent,
                        EXCUSED: p.excused,
                        percent: p.percent,
                      })}
                </span>
              </th>
              <td className={`${box} font-bold whitespace-nowrap tabular-nums`}>
                {texts.percent(p.percent)}
              </td>
              {sheet.graded && (
                <td className={`${box} whitespace-nowrap tabular-nums`}>{p.grade ?? '—'}</td>
              )}
              {sheet.sessions.map((s) => (
                <td key={s.id} className={box}>
                  <Cell mark={p.marks[s.id]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className={`${corner} z-10`}>
              {t.whole}
            </th>
            <td className={`${foot} font-bold`}>{texts.percent(sheet.percent)}</td>
            {sheet.graded && <td className={foot} />}
            {sheet.sessions.map((s) => (
              <td key={s.id} className={foot}>
                {texts.percent(s.percent)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

const corner =
  'border-line bg-soft sticky left-0 min-w-36 max-w-44 sm:min-w-64 sm:max-w-72 break-words border-r border-b px-3 py-2';
const head =
  'border-line bg-soft sticky top-0 z-10 border-b px-3 py-2 text-center align-bottom text-[0.9375rem] font-semibold';
const box = 'border-line border-b px-3 py-2 text-center';
const foot = 'bg-soft px-3 py-2 text-center whitespace-nowrap tabular-nums';

/** La falta va encerrada, como se marca en el papel: no depende solo del color. */
function Cell({ mark }: { mark: Mark | undefined }) {
  return (
    <span title={mark ? marks[mark] : t.noMark}>
      <span aria-hidden="true" className={mark === 'PRESENT' ? 'text-muted' : 'font-semibold'}>
        {mark === undefined ? '' : mark === 'ABSENT' ? <Ring>F</Ring> : t.letters[mark]}
      </span>
      <span className="sr-only">{mark ? marks[mark] : t.noMark}</span>
    </span>
  );
}

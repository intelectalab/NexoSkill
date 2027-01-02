import { useState } from 'react';

import { api } from '../institution/api';
import { hrefOf } from '../router';
import { Pager } from '../support/Tabs';
import { useSay } from '../template';
import { type Column, DataTable } from '../ui/DataTable';
import { Empty } from '../ui/Empty';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { ListBar } from '../ui/ListBar';
import { Loaded } from '../ui/Loaded';
import { MoreFilters } from '../ui/MoreFilters';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { Select } from '../ui/Select';
import { Tabs } from '../ui/Tabs';
import { useKeptFilters } from '../ui/useKeptFilters';
import { useLater } from '../ui/useLater';
import { useLoad } from '../ui/useLoad';
import { wantedOf } from '../ui/wantedOf';
import type { Whose } from './api';
import {
  attendanceReports,
  type CourseRow,
  type LowRow,
  sheets,
  type TeacherRow,
  type View,
} from './attendanceApi';
import { texts } from './attendanceTexts';
import { WhoseTools } from './Whose';

const t = texts.page;
const c = t.columns;

/** Con tres de cada diez faltas se puede perder el año. */
const BELOW = '70';
const NONE = { from: '', to: '', course: '', teacher: '', below: BELOW, group: '', own: {} };
type Filters = Omit<typeof NONE, 'own'> & { own: Whose['own'] };

const at = (course: string) => `/cursos/${course}/asistencia`;
const percent = {
  key: 'percent',
  name: c.percent,
  phone: true,
  amount: true,
  cell: (r: { percent: number | null }) => (
    <span className="font-bold whitespace-nowrap">
      {r.percent === null ? t.noList : texts.percent(r.percent)}
    </span>
  ),
};
const number = <K extends string>(key: K, name: string) => ({
  key,
  name,
  amount: true,
  cell: (r: Record<K, number>) => r[key],
});
const low: Column<LowRow>[] = [
  { key: 'name', name: c.student, cell: (r) => <span className="font-semibold">{r.name}</span> },
  { key: 'course', name: c.course, cell: (r) => <Link to={at(r.course_id)}>{r.course}</Link> },
  percent,
  number('absent', c.absent),
  number('late', c.late),
  number('excused', c.excused),
];
const courses: Column<CourseRow>[] = [
  { key: 'title', name: c.course, cell: (r) => <Link to={at(r.id)}>{r.title}</Link> },
  { key: 'teachers', name: c.teachers, cell: (r) => r.teachers || '—' },
  number('sessions', c.sessions),
  percent,
  number('low', c.low),
];
const teachers: Column<TeacherRow>[] = [
  { key: 'name', name: c.teacher, cell: (r) => <span className="font-semibold">{r.name}</span> },
  number('courses', c.courses),
  number('sessions', c.sessions),
  percent,
  number('low', c.low),
];

/** «Asistencia» de quien administra, y de un docente con lo suyo: quién falta más y cómo va cada curso. */
export function AttendancePage() {
  const say = useSay();
  const [view, setView] = useState<View>('low');
  const [filters, setFilters] = useKeptFilters<Filters>('/asistencia', NONE);
  const [page, setPage] = useState(1);
  const below = useLater(filters.below);
  const { own, ...plain } = filters;
  const asked = wantedOf({
    ...plain,
    below: Number(below) >= 1 ? below : BELOW,
    ...Object.fromEntries(Object.entries(own).map(([id, v]) => [`own[${id}]`, v])),
  });
  const wanted = `${wantedOf({ view })}&${asked}`;
  const [shown, error] = useLoad(
    (signal) =>
      attendanceReports
        .list(`${wantedOf({ page: String(page) })}&${wanted}`, signal)
        // Lo que se pidió viaja con la respuesta: al cambiar de pestaña no se dibujan columnas de otra
        .then((r) => ({ ...r, view, asked })),
    [wanted, page].join('|'),
  );
  // Los datos propios, para mirar solo una sede. Si no se pueden leer, la pantalla se ve igual
  const [asks] = useLoad((signal) => api.ownFields('people', signal), 'datos');
  const set = (change: Partial<Filters>) => {
    setFilters({ ...filters, ...change });
    setPage(1);
  };
  const more =
    Object.values(own).some(Boolean) ||
    (['from', 'to', 'below', 'group'] as const).some((k) => filters[k] !== NONE[k]);
  const choices = (asks?.data ?? []).filter((f) => f.kind === 'CHOICE');
  const groups = shown?.data.groups ?? [];
  const narrowed = more || filters.course !== '' || filters.teacher !== '';

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-2">
        <PageTitle>{t.title}</PageTitle>
        <PageNote>{say(t.detail)}</PageNote>
      </header>
      {shown && (
        <dl className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
          <Figure name={t.figures.percent} value={texts.percent(shown.data.numbers.percent)} />
          <Figure name={t.figures.sessions} value={String(shown.data.numbers.sessions)} />
          <Figure
            name={t.figures.low(Number(below) >= 1 ? below : BELOW)}
            value={String(shown.data.numbers.low)}
          />
        </dl>
      )}
      <div className="tools">
        <Select
          label={t.course}
          options={{ '': t.allCourses, ...shown?.data.courses }}
          value={filters.course}
          // La sección es de ese curso: con otro ya no dice nada
          onChange={(e) => set({ course: e.target.value, group: '' })}
        />
        {shown && Object.keys(shown.data.teachers).length > 1 && (
          <Select
            label={t.teacher}
            options={{ '': t.allTeachers, ...shown.data.teachers }}
            value={filters.teacher}
            onChange={(e) => set({ teacher: e.target.value })}
          />
        )}
      </div>
      <MoreFilters used={more}>
        <Field
          label={t.from}
          type="date"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(e) => set({ from: e.target.value })}
        />
        <Field
          label={t.to}
          type="date"
          value={filters.to}
          min={filters.from || undefined}
          onChange={(e) => set({ to: e.target.value })}
        />
        <Field
          label={t.below}
          type="number"
          min={1}
          max={100}
          value={filters.below}
          onChange={(e) => set({ below: e.target.value })}
        />
        <WhoseTools
          groups={groups}
          fields={choices}
          value={{ group: filters.group, own }}
          onChange={set}
        />
      </MoreFilters>
      <Tabs
        label={t.title}
        names={t.views}
        now={view}
        onPick={(next) => {
          setView(next);
          setPage(1);
        }}
      />
      <ListBar
        narrowed={narrowed}
        onClear={() => set(NONE)}
        excel={shown && shown.meta.total > 0 ? sheets.list(wanted) : null}
        more={
          shown &&
          shown.data.numbers.sessions > 0 && (
            <a
              href={hrefOf(sheets.months(asked))}
              download
              className="rounded-button border-line bg-surface hover:bg-soft inline-flex min-h-11 items-center border-2 px-5 font-semibold no-underline"
            >
              {t.months}
            </a>
          )
        }
      >
        {shown && shown.meta.total > 0 && say(t.count[shown.view](shown.meta.total))}
      </ListBar>
      <Loaded value={shown} error={error}>
        {({ data, meta, view: of }) => (
          <>
            {data.numbers.sessions === 0 && of === 'low' ? (
              <Empty>{t.noLists}</Empty>
            ) : data.rows.length === 0 ? (
              <Empty>{t.empty[of]}</Empty>
            ) : of === 'low' ? (
              <Rows rows={data.rows as LowRow[]} columns={low} titleOf={(r) => r.name} />
            ) : of === 'courses' ? (
              <Rows rows={data.rows as CourseRow[]} columns={courses} titleOf={(r) => r.title} />
            ) : (
              <Rows rows={data.rows as TeacherRow[]} columns={teachers} titleOf={(r) => r.name} />
            )}
            <Pager page={page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </Loaded>
    </section>
  );
}

/** El orden es siempre el mismo: primero quien peor va. */
function Rows<T extends { id: string }>({
  rows,
  columns,
  titleOf,
}: {
  rows: T[];
  columns: Column<T>[];
  titleOf: (row: T) => string;
}) {
  return (
    <DataTable
      label={t.title}
      rows={rows}
      columns={columns}
      chosen={columns.map((x) => x.key)}
      sort={{ by: '', down: false }}
      onSort={() => undefined}
      titleOf={titleOf}
    />
  );
}

function Figure({ name, value }: { name: string; value: string }) {
  return (
    <div className="border-line bg-surface grid gap-1.5 rounded-2xl border p-4 max-sm:last:col-span-2 sm:min-w-48">
      <dt className="text-muted text-[0.9375rem] font-medium">{name}</dt>
      <dd className="text-2xl leading-tight font-bold tabular-nums sm:text-[1.8125rem]">{value}</dd>
    </div>
  );
}

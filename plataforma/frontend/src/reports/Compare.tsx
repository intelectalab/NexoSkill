import { areaOptions, within } from '../courses/areas';
import { useState } from 'react';

import { useSay } from '../template';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Empty } from '../ui/Empty';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { type ComparedCourse, reports } from './api';
import { texts } from './texts';

const t = texts.compare;
const cell = 'border-line border-b px-3 py-3';
const percent = (part: number, of: number) =>
  of === 0 ? '—' : `${String(Math.round((100 * part) / of))} %`;

/** Un curso al lado de otro: quién lo dicta, cuántos terminan, aprueban y se certifican. */
export function Compare() {
  const [scope, setScope] = useState({ from: '', to: '' });
  const [data, error] = useLoad((signal) => reports.courses(scope, signal), JSON.stringify(scope));
  const [teacher, setTeacher] = useState('');
  const [category, setCategory] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [narrow, setNarrow] = useState(false);
  const say = useSay();
  return (
    <Loaded value={data} error={error}>
      {({ courses, teachers, categories, areas = [] }) => {
        const names = (c: ComparedCourse) => c.teachers.map((id) => teachers[id] ?? '').join(', ');
        const list = courses.filter(
          (c) =>
            (teacher === '' || c.teachers.includes(teacher)) &&
            (category === '' ||
              (c.category != null && within(areas, category).includes(c.category))) &&
            (!narrow || chosen.includes(c.id)),
        );
        const head = [
          t.course,
          t.teacher,
          t.category,
          say(t.students),
          t.progress,
          t.finished,
          t.passing,
          t.mean,
          t.certified,
          t.days,
        ];
        const rows = list.map((c) => [
          c.title,
          names(c),
          c.category ?? '',
          String(c.students),
          c.progress === null ? '' : `${String(c.progress)} %`,
          String(c.finished),
          texts.report.done(c.passing, c.graded),
          c.mean ?? '',
          String(c.certified),
          String(c.days ?? ''),
        ]);
        return (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
            <div className="tools">
              {Object.keys(teachers).length > 1 && (
                <Select
                  label={t.teacher}
                  options={{ '': t.allTeachers, ...teachers }}
                  value={teacher}
                  onChange={(e) => setTeacher(e.target.value)}
                />
              )}
              {categories.length > 1 && (
                <Select
                  label={t.category}
                  options={{
                    '': t.allCategories,
                    // Las que tienen algún curso aquí, y las que contienen a una de esas
                    ...(areas.length > 0
                      ? areaOptions(
                          areas.filter((a) =>
                            within(areas, a.name).some((x) => categories.includes(x)),
                          ),
                        )
                      : Object.fromEntries(categories.map((c) => [c, c]))),
                  }}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              )}
              <Field
                label={t.from}
                type="date"
                value={scope.from}
                max={scope.to || undefined}
                onChange={(e) => setScope({ ...scope, from: e.target.value })}
              />
              <Field
                label={texts.to}
                type="date"
                value={scope.to}
                min={scope.from || undefined}
                onChange={(e) => setScope({ ...scope, to: e.target.value })}
              />
            </div>
            {list.length === 0 ? (
              <Empty>{t.none}</Empty>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p role="status" className="font-semibold">
                    {t.total(list.length)}
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {narrow ? (
                      <Button
                        look="plain"
                        onClick={() => {
                          setNarrow(false);
                          setChosen([]);
                        }}
                      >
                        {t.every}
                      </Button>
                    ) : (
                      chosen.length > 1 && (
                        <Button
                          onClick={() => {
                            // Los elegidos se ven todos, aunque otro filtro los quitara
                            setTeacher('');
                            setCategory('');
                            setNarrow(true);
                          }}
                        >
                          {t.only(chosen.length)}
                        </Button>
                      )
                    )}
                    <Button look="plain" onClick={() => download(t.file, csv([head, ...rows]))}>
                      {texts.report.download}
                    </Button>
                  </div>
                </div>
                <div
                  role="region"
                  aria-label={t.title}
                  tabIndex={0}
                  className="sheeted relative overflow-x-auto"
                >
                  <table className="w-full min-w-5xl border-separate border-spacing-0 text-left">
                    <thead className="text-muted text-[0.9375rem]">
                      <tr>
                        {head.map((name) => (
                          <th
                            key={name}
                            scope="col"
                            className={`${cell} align-bottom font-semibold`}
                          >
                            {name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {list.map((c) => (
                        <tr key={c.id}>
                          <th scope="row" className={`${cell} min-w-48 font-semibold break-words`}>
                            <span className="flex items-start gap-3">
                              {!narrow && courses.length > 2 && (
                                <input
                                  type="checkbox"
                                  aria-label={t.choose(c.title)}
                                  checked={chosen.includes(c.id)}
                                  onChange={() =>
                                    setChosen(
                                      chosen.includes(c.id)
                                        ? chosen.filter((id) => id !== c.id)
                                        : [...chosen, c.id],
                                    )
                                  }
                                  className="accent-brand size-6 shrink-0"
                                />
                              )}
                              <Link to={`/cursos/${c.id}`}>{c.title}</Link>
                            </span>
                          </th>
                          <td className={`${cell} min-w-36 break-words`}>{names(c) || '—'}</td>
                          <td className={`${cell} break-words`}>{c.category ?? '—'}</td>
                          <td className={cell}>{c.students}</td>
                          <td className={cell}>
                            {c.progress === null ? '—' : `${String(c.progress)} %`}
                          </td>
                          <td className={cell}>
                            <Part n={c.finished} of={c.students} />
                          </td>
                          <td className={cell}>
                            <Part n={c.passing} of={c.graded} />
                          </td>
                          <td className={`${cell} whitespace-nowrap`}>{c.mean ?? '—'}</td>
                          <td className={cell}>
                            <Part n={c.certified} of={c.students} />
                          </td>
                          <td className={cell}>{c.days ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

function Part({ n, of }: { n: number; of: number }) {
  return (
    <span className="whitespace-nowrap">
      {of === 0 ? '—' : n} {of > 0 && <span className="text-muted">({percent(n, of)})</span>}
    </span>
  );
}

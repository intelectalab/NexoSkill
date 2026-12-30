import { useState } from 'react';

import { useSay } from '../template';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';

/** Una categoría y los cursos publicados que tiene hoy. */
export interface ScopeCategory {
  id: string;
  name: string;
  courses: string[];
}

const t = {
  categories: 'Categorías enteras',
  courses: 'Cursos sueltos',
  search: 'Buscar un curso',
  count: (n: number) => (n === 1 ? '1 curso' : `${String(n)} cursos`),
  inside: 'ya entra por su categoría',
  none: 'Todavía no eliges ningún curso.',
  sum: (names: string[], loose: number, all: number) =>
    [...names, ...(loose > 0 ? [loose === 1 ? '1 suelto' : `${String(loose)} sueltos`] : [])].join(
      ' + ',
    ) + ` = ${all === 1 ? '1 curso' : `${String(all)} cursos`}`,
  /** Lo que pasa después: es lo que hay que leer antes de elegir. */
  grows: 'Los cursos que publiques después en esta categoría entrarán solos.',
  fixed: 'Entran los cursos que la categoría tiene hoy. Los que publiques después no se agregan.',
};

/** Todos los cursos que resultan de lo elegido. */
export const reached = (
  value: { courses: string[]; categories: string[] },
  categories: ScopeCategory[],
) => [
  ...new Set([
    ...value.courses,
    ...categories.filter((c) => value.categories.includes(c.id)).flatMap((c) => c.courses),
  ]),
];

/**
 * Qué cursos lleva algo que se vende: por categoría, sueltos o las dos cosas. Es el mismo en planes, paquetes y cupones.
 * Con `grows`, la categoría queda viva; sin él, solo sirve para marcar de una vez los que tiene hoy.
 */
export function CourseScope({
  legend,
  courses,
  categories,
  value,
  grows,
  error,
  onChange,
}: {
  legend: string;
  courses: { id: string; title: string }[];
  categories: ScopeCategory[];
  value: { courses: string[]; categories: string[] };
  grows: boolean;
  error?: string | undefined;
  onChange: (next: { courses: string[]; categories: string[] }) => void;
}) {
  const say = useSay();
  const [query, setQuery] = useState('');
  const used = categories.filter((c) => c.courses.length > 0 || value.categories.includes(c.id));
  const chosen = used.filter((c) =>
    grows
      ? value.categories.includes(c.id)
      : c.courses.length > 0 && c.courses.every((id) => value.courses.includes(id)),
  );
  const inside = new Set(chosen.flatMap((c) => c.courses));
  const all = reached(value, categories);
  const loose = all.filter((id) => !inside.has(id));
  const found = courses.filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 font-semibold">{legend}</legend>
      {used.length > 0 && (
        <div className="grid gap-1">
          <p className="font-semibold">{t.categories}</p>
          {used.map((c) => (
            <Check
              key={c.id}
              checked={chosen.includes(c)}
              onChange={(e) =>
                onChange(
                  grows
                    ? {
                        ...value,
                        categories: e.target.checked
                          ? [...value.categories, c.id]
                          : value.categories.filter((id) => id !== c.id),
                      }
                    : {
                        ...value,
                        courses: e.target.checked
                          ? [...new Set([...value.courses, ...c.courses])]
                          : value.courses.filter((id) => !c.courses.includes(id)),
                      },
                )
              }
            >
              {c.name} <span className="text-muted">({say(t.count(c.courses.length))})</span>
            </Check>
          ))}
          {chosen.length > 0 && <p className="text-muted">{say(grows ? t.grows : t.fixed)}</p>}
        </div>
      )}
      <div className="grid gap-1">
        <p className="font-semibold">{say(t.courses)}</p>
        {courses.length > 8 && (
          <Field
            label={say(t.search)}
            type="search"
            value={query}
            maxLength={80}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <div className="grid max-h-56 gap-1 overflow-y-auto">
          {found.map((course) => {
            const covered = grows && inside.has(course.id);
            return (
              <Check
                key={course.id}
                checked={covered || value.courses.includes(course.id)}
                disabled={covered}
                onChange={(e) =>
                  onChange({
                    ...value,
                    courses: e.target.checked
                      ? [...value.courses, course.id]
                      : value.courses.filter((id) => id !== course.id),
                  })
                }
              >
                {course.title}
                {covered && <span className="text-muted"> · {say(t.inside)}</span>}
              </Check>
            );
          })}
        </div>
      </div>
      <p role="status" className="font-semibold">
        {all.length === 0
          ? say(t.none)
          : say(
              t.sum(
                chosen.map((c) => `${c.name} (${String(c.courses.length)})`),
                loose.length,
                all.length,
              ),
            )}
      </p>
      {error && (
        <p role="alert" className="text-bad font-semibold">
          {error}
        </p>
      )}
    </fieldset>
  );
}

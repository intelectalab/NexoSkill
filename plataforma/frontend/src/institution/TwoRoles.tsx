import { type ReactNode, useEffect, useState } from 'react';

import { useSay, type Template } from '../template';
import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import { api, type Me, type Places, type Role } from './api';
import { itemFor } from './menus';
import { texts } from './texts';

const t = texts.shell.turn;

/** El otro rol de quien tiene dos: enseña o administra, y además estudia. */
export const otherRole = (me: Me) => me.roles?.find((r) => r.role !== me.role);

/**
 * Con qué rol se abre una dirección. Un curso, según lo que esa persona es en él; una pantalla que solo tiene el otro rol, con ese.
 * Así un aviso o un enlace abren lo que toca sin elegir nada. Null: con el de ahora.
 */
export function roleFor(
  me: Me,
  path: string,
  places: Places | null,
  template: Template,
): Role | null {
  const other = otherRole(me);
  if (!other) return null;
  const course = /^\/cursos\/([0-9a-f-]{36})(\/|$)/.exec(path)?.[1];
  if (course !== undefined) {
    if (places === null) return null;
    const studies = places.studies.some((c) => c.id === course);
    if (me.role === 'TEACHER') return studies ? 'STUDENT' : null;
    // Quien administra abre cualquiera sin cambiar
    if (me.role !== 'STUDENT' || studies) return null;
    return other.role === 'COORDINATOR' || places.teaches.some((c) => c.id === course)
      ? other.role
      : null;
  }
  const lost = path !== '/' && itemFor(me, path, template).path === '/';
  return lost && itemFor(other, path, template).path !== '/' ? other.role : null;
}

/** Para quien tiene dos roles: espera a saber con cuál se abre la dirección, y cambia si hace falta. */
export function useRightRole(me: Me, path: string, template: Template, onTurn: (me: Me) => void) {
  const two = otherRole(me) !== undefined;
  const inCourse = two && /^\/cursos\/[0-9a-f-]{36}(\/|$)/.test(path);
  const [places, error] = useLoad(
    (signal) => (two ? api.places(signal) : Promise.resolve(null)),
    // Un curso recién creado o recién comprado también cuenta
    inCourse ? (path.split('/')[2] ?? '') : '',
  );
  const [failed, setFailed] = useState<string | null>(null);
  const role = failed === path ? null : roleFor(me, path, places, template);
  useEffect(() => {
    if (role === null) return;
    let gone = false;
    api.turn(role).then(
      (next) => {
        if (!gone) onTurn(next);
      },
      () => {
        if (!gone) setFailed(path);
      },
    );
    return () => {
      gone = true;
    };
    // Una vez por dirección y rol
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, path]);
  return { places, waiting: role !== null || (inCourse && places === null && error === null) };
}

/** Bajo la lista de cursos y el inicio: los que ve con su otro rol, a un toque. */
export function OtherCourses({ me, places }: { me: Me; places: Places | null }) {
  const say = useSay();
  const studying = me.role === 'STUDENT';
  const list = studying ? places?.teaches : places?.studies;
  if (!list || list.length === 0) return null;
  const title = say(studying ? t.teaches : t.studies);
  return (
    <section aria-label={title} className="mt-8 grid gap-3">
      <h2 className="text-xl font-bold">{title}</h2>
      <ul className="divide-line border-line bg-surface grid divide-y rounded-2xl border">
        {list.map((c) => (
          <li key={c.id}>
            <Link
              to={`/cursos/${c.id}`}
              className="hover:bg-soft flex min-h-12 items-center px-4 py-2 font-semibold break-words no-underline"
            >
              {c.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Arriba del menú: con qué rol mira, y el otro a un toque. Quien tiene uno solo no lo ve. */
export function RoleSwitch({
  me,
  onChoose,
}: {
  me: Me;
  onChoose: (role: Role) => void;
}): ReactNode {
  const say = useSay();
  if (!me.roles || me.roles.length < 2) return null;
  return (
    <div role="group" aria-label={t.label} className="mx-2.5 mb-2 grid grid-cols-2 gap-1">
      {me.roles.map((r) => (
        <button
          key={r.role}
          type="button"
          aria-pressed={r.role === me.role}
          onClick={() => r.role !== me.role && onChoose(r.role)}
          className={`min-h-11 min-w-0 rounded-lg px-2 leading-tight break-words ${
            r.role === me.role
              ? 'nav-on font-semibold'
              : 'text-frame-ink border-frame-muted hover:bg-frame-active border'
          }`}
        >
          {say(r.name)}
        </button>
      ))}
    </div>
  );
}

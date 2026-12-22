import { GraduationCap, type LucideIcon, Palette, Scale, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';

import { navigate } from '../router';
import { api, type Role } from './api';
import { texts } from './texts';

const t = texts.adminHome;

function Tile({
  icon: Icon,
  title,
  detail,
  path,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  path: string;
}) {
  return (
    <a
      href={path}
      onClick={(event) => {
        event.preventDefault();
        navigate(path);
      }}
      className="border-line bg-surface hover:border-brand-ink grid content-start gap-2 rounded-2xl border-2 p-5 no-underline"
    >
      <Icon aria-hidden="true" className="text-brand-ink size-7" />
      <span className="text-xl font-bold">{title}</span>
      <span className="text-muted">{detail}</span>
    </a>
  );
}

export function AdminHome() {
  const [counts, setCounts] = useState<Partial<Record<Role, number>>>({});

  useEffect(() => {
    const controller = new AbortController();
    for (const role of ['STUDENT', 'TEACHER'] as const) {
      api.people(role, '', 1, controller.signal).then(
        ({ meta }) => setCounts((current) => ({ ...current, [role]: meta.total })),
        () => undefined,
      );
    }
    return () => controller.abort();
  }, []);

  const count = (role: Role, [one, many]: readonly [string, string]) => {
    const n = counts[role];
    return n === undefined ? texts.loading : `${String(n)} ${n === 1 ? one : many}`;
  };

  return (
    <section className="grid gap-6">
      <h1 className="text-4xl font-bold">{t.title}</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Tile
          icon={GraduationCap}
          title={t.students}
          detail={count('STUDENT', t.studentCount)}
          path="/alumnos"
        />
        <Tile
          icon={UsersRound}
          title={t.teachers}
          detail={count('TEACHER', t.teacherCount)}
          path="/docentes"
        />
        <Tile icon={Palette} title={t.appearance} detail={t.appearanceDetail} path="/apariencia" />
        <Tile icon={Scale} title={t.scale} detail={t.scaleDetail} path="/cursos/escala" />
      </div>
    </section>
  );
}

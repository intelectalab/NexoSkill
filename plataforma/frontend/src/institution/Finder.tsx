import { BookOpen, Plus, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { courses, learn, type MyCourse } from '../courses/api';
import { allows } from '../permissions';
import { reports } from '../reports/api';
import { navigate } from '../router';
import type { Template } from '../template';
import { FinderBox, type Hit, matching } from '../ui/FinderBox';
import { finds } from '../ui/finds';
import type { Me } from './api';
import { Create } from './Create';
import { type Creation, createsOf } from './creates';
import { screensOf } from './menus';
import { texts } from './texts';

const t = texts.shell;

/** Buscador general, con Ctrl K: pantallas, lo que se puede crear, cursos y personas. */
export function Finder({
  me,
  template,
  onClose,
}: {
  me: Me;
  template: Template | undefined;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Hit[]>([]);
  /** Sus cursos, que no cambian mientras escribe. */
  const mine = useRef<Promise<MyCourse[]> | null>(null);
  const [choosing, setChoosing] = useState<Creation | null>(null);
  const words = query.trim();
  const student = me.role === 'STUDENT';
  const staff = me.role === 'TEACHER' || me.role === 'COORDINATOR';
  const go = (path: string, open: boolean | string = false) => {
    onClose();
    navigate(path, { open });
  };

  useEffect(() => {
    if ((!staff && !student) || words.length < 2) return;
    const controller = new AbortController();
    const people = allows(me.permissions, 'reports.view');
    const timer = setTimeout(() => {
      if (student) {
        void Promise.all([
          mine.current ?? (mine.current = learn.list(controller.signal).catch(() => [])),
          learn.find(words, controller.signal).catch(() => []),
        ]).then(([list, people]) => {
          // Lo que se dejó a medias no sirve para la próxima
          if (controller.signal.aborted) {
            if (list.length === 0) mine.current = null;
            return;
          }
          setFound([
            ...list
              .filter((c) => finds(c.title, words))
              .slice(0, 6)
              .map((c) => ({
                key: c.id,
                title: c.title,
                detail: t.kinds.course,
                icon: BookOpen,
                go: () => go(`/cursos/${c.id}`),
              })),
            ...people.map((p, i) => ({
              key: `${p.course_id} ${String(i)}`,
              title: p.name,
              detail: (p.teacher ? t.kinds.teacher : t.kinds.mate)(p.course),
              icon: UserRound,
              go: () => go(`/cursos/${p.course_id}/companeros`),
            })),
          ]);
        });
        return;
      }
      void Promise.all([
        courses.list(words, controller.signal).catch(() => []),
        people ? reports.people(words, controller.signal).catch(() => []) : [],
      ]).then(([mine, persons]) => {
        if (controller.signal.aborted) return;
        const root = me.role === 'TEACHER' ? '/alumnos' : '/avance';
        setFound([
          ...mine.slice(0, 6).map((c) => ({
            key: c.id,
            title: c.title,
            detail: t.kinds.course,
            icon: BookOpen,
            go: () => go(`/cursos/${c.id}`),
          })),
          ...persons.map((p) => ({
            key: p.id,
            title: p.name,
            detail: p.detail ?? t.kinds.person,
            icon: UserRound,
            go: () => go(`${root}/${p.id}`),
          })),
        ]);
      });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // Lo demás no cambia mientras el buscador está abierto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);

  const own = matching(
    [
      ...screensOf(me, template).map((s) => ({
        key: s.path,
        title: s.label,
        detail: s.about,
        icon: s.icon,
        go: () => go(s.path),
      })),
      ...(words === ''
        ? []
        : createsOf(me, template).map((c) => ({
            key: c.kind,
            title: `${t.create}: ${c.label.toLowerCase()}`,
            detail: '',
            icon: Plus,
            go: () => (c.path === null ? setChoosing(c) : go(c.path, c.open)),
          }))),
    ],
    words,
  );
  const hits = words.length < 2 ? own : [...own, ...found];

  if (choosing) return <Create choosing={choosing} me={me} template={template} onClose={onClose} />;
  return (
    <FinderBox
      label={t.searchShort}
      hint={t.searchHint}
      nothing={t.nothing}
      query={query}
      onQuery={setQuery}
      hits={hits}
      onClose={onClose}
    />
  );
}

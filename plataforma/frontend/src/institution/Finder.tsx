import { BookOpen, Plus, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';

import { courses } from '../courses/api';
import { allows } from '../permissions';
import { reports } from '../reports/api';
import { navigate } from '../router';
import type { Template } from '../template';
import { FinderBox, type Hit, matching } from '../ui/FinderBox';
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
  const [choosing, setChoosing] = useState<Creation | null>(null);
  const words = query.trim();
  const staff = me.role === 'TEACHER' || me.role === 'COORDINATOR';
  const go = (path: string, open: boolean | string = false) => {
    onClose();
    navigate(path, { open });
  };

  useEffect(() => {
    if (!staff || words.length < 2) return;
    const controller = new AbortController();
    const people = allows(me.permissions, 'reports.view');
    const timer = setTimeout(() => {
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

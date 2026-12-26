import { BookOpen, type LucideIcon, Plus, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { courses } from '../courses/api';
import { allows } from '../permissions';
import { reports } from '../reports/api';
import { navigate } from '../router';
import type { Template } from '../template';
import type { Me } from './api';
import { Create } from './Create';
import { type Creation, createsOf } from './creates';
import { screensOf } from './menus';
import { texts } from './texts';

const t = texts.shell;

interface Hit {
  key: string;
  title: string;
  detail: string;
  icon: LucideIcon;
  go: () => void;
}

/** Sin tildes ni mayúsculas: «Óscar» se encuentra escribiendo «oscar». */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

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
  const [at, setAt] = useState(0);
  const [choosing, setChoosing] = useState<Creation | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useId();
  const words = query.trim();
  const staff = me.role === 'TEACHER' || me.role === 'COORDINATOR';
  const go = (path: string, open: boolean | string = false) => {
    onClose();
    navigate(path, { open });
  };

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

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

  const own: Hit[] = [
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
  ].filter((h) => plain(`${h.title} ${h.detail}`).includes(plain(words)));
  const hits = words.length < 2 ? own : [...own, ...found];
  const chosen = Math.min(at, hits.length - 1);

  if (choosing) return <Create choosing={choosing} me={me} template={template} onClose={onClose} />;
  return (
    <dialog
      ref={dialog}
      aria-label={t.searchShort}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="bg-surface text-ink mx-auto mt-[10dvh] w-[min(36rem,calc(100vw-1.5rem))] rounded-2xl backdrop:bg-black/60"
    >
      <div className="grid gap-2.5 p-4">
        <input
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={hits[chosen] ? `${list}-${String(chosen)}` : undefined}
          aria-label={t.searchHint}
          placeholder={t.searchHint}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
          }}
          onKeyDown={(event) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (step !== undefined && hits.length > 0) {
              event.preventDefault();
              const next = (chosen + step + hits.length) % hits.length;
              setAt(next);
              document.getElementById(`${list}-${String(next)}`)?.scrollIntoView?.({
                block: 'nearest',
              });
            } else if (event.key === 'Enter') {
              event.preventDefault();
              hits[chosen]?.go();
            }
          }}
          className="border-line bg-surface min-h-12 w-full rounded-xl border-2 px-3.5"
        />
        <ul id={list} role="listbox" className="max-h-[min(27rem,60dvh)] overflow-y-auto">
          {hits.map((h, i) => (
            <li
              key={h.key}
              id={`${list}-${String(i)}`}
              role="option"
              aria-selected={i === chosen}
              onClick={h.go}
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 ${i === chosen ? 'bg-soft' : 'hover:bg-soft'}`}
            >
              <h.icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} />
              <span className="leading-tight">
                <span className="block font-semibold break-words">{h.title}</span>
                {h.detail && (
                  <span className="text-muted block text-sm break-words">{h.detail}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p role="status" className={hits.length === 0 ? 'text-muted px-3 pb-2' : 'sr-only'}>
          {hits.length === 0 && t.nothing}
        </p>
      </div>
    </dialog>
  );
}

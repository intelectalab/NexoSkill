import {
  BookOpen,
  FileQuestion,
  FileSearch,
  type LucideIcon,
  Sparkles,
  SquarePen,
} from 'lucide-react';

import { useMay } from '../permissions';
import { Link } from '../ui/Link';
import { texts as t } from './texts';

/** Todo lo que la IA sabe hacer, con la puerta a cada cosa. Solo lo que esta persona puede usar. */
export function Tasks() {
  const creates = useMay('courses.create');
  const edits = useMay('courses.edit');
  const writes = useMay('bank.edit');
  const list: [of: keyof typeof t.tasks.list, icon: LucideIcon, to: string, show: boolean][] = [
    ['course', Sparkles, '/cursos/crear-con-ia', creates],
    ['questions', FileQuestion, '/banco', writes],
    ['exam', FileSearch, '/banco', writes],
    ['material', SquarePen, '/cursos', edits],
    ['review', BookOpen, '/cursos', edits],
  ];
  const mine = list.filter(([, , , show]) => show);
  if (mine.length === 0) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{t.tasks.title}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {mine.map(([of, Icon, to]) => {
          const [name, about] = t.tasks.list[of];
          return (
            <li key={of} className="grid">
              <Link
                to={to}
                open={of === 'exam' && 'import'}
                className="border-line bg-surface hover:bg-soft grid content-start gap-1.5 rounded-2xl border p-5 no-underline"
              >
                <span className="flex items-center gap-3 text-lg font-bold">
                  <Icon aria-hidden="true" className="text-muted size-6 shrink-0" /> {name}
                </span>
                <span className="text-muted">{about}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

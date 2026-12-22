import { ArrowLeft } from 'lucide-react';

import { courses } from '../courses/api';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { isShared, type SharedType } from './api';
import { Choice } from './Choice';
import { Forum } from './Forum';
import { Glossary } from './Glossary';
import { LiveClass } from './LiveClass';
import { Survey } from './Survey';
import { texts } from './texts';
import { Video } from './Video';
import { Wall } from './Wall';

export function SharedView({
  type,
  title,
  ...at
}: {
  type: SharedType;
  title: string;
  courseId: string;
  itemId: string;
}) {
  switch (type) {
    case 'FORUM':
      return <Forum {...at} />;
    case 'WALL':
      return <Wall {...at} />;
    case 'CHOICE':
      return <Choice {...at} />;
    case 'SURVEY':
      return <Survey {...at} />;
    case 'GLOSSARY':
      return <Glossary {...at} />;
    case 'LIVE':
      return <LiveClass {...at} />;
    case 'VIDEO':
      return <Video {...at} title={title} />;
  }
}

/** Lo mismo que ve el alumno, para su docente: con quién participó y qué falta revisar. */
export function StaffItem({ courseId, itemId }: { courseId: string; itemId: string }) {
  const [course, error] = useLoad((signal) => courses.get(courseId, signal), courseId);
  const item = course?.sections.flatMap((s) => s.items).find((i) => i.id === itemId);
  return (
    <section className="grid gap-6">
      <Link
        to={`/cursos/${courseId}`}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {texts.back}
      </Link>
      {error && <Notice>{error}</Notice>}
      {course === null && !error && <p role="status">{texts.loading}</p>}
      {course && (!item || !isShared(item.type) || item.type === 'VIDEO') && (
        <Notice>{texts.notPublished}</Notice>
      )}
      {item && isShared(item.type) && item.type !== 'VIDEO' && (
        <>
          <h1 className="text-4xl font-bold break-words">{item.title}</h1>
          <SharedView type={item.type} title={item.title} courseId={courseId} itemId={itemId} />
        </>
      )}
    </section>
  );
}

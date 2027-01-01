import { ArrowLeft } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { useContext, useState } from 'react';

import { courses, type DraftItem } from '../courses/api';
import { Content, isMaterial } from '../courses/Content';
import { ExamBoard } from '../grades/ExamBoard';
import { TaskBoard } from '../grades/TaskBoard';
import { GameItem } from '../live/GameItem';
import { Permissions, within } from '../permissions';
import { PackageResults } from '../scorm/PackageResults';
import { ToolResults } from '../tools/ToolResults';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { isShared, roomOf, type SharedType } from './api';
import { Choice } from './Choice';
import { ItemComments } from './Comments';
import { Forum } from './Forum';
import { Glossary } from './Glossary';
import { LiveClass } from './LiveClass';
import { Survey } from './Survey';
import { texts } from './texts';
import { Video } from './Video';
import { Wall } from './Wall';
import { useSay } from '../template';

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
    case 'GAME':
      return <GameItem {...at} />;
    case 'VIDEO':
      return <Video {...at} title={title} />;
  }
}

/** Lo que se lee o se mira, tal como está en el borrador. */
function Material({ courseId, item }: { courseId: string; item: DraftItem }) {
  const [page, setPage] = useState(0);
  const own = item.file ? [item.file] : item.files;
  const [links, error] = useLoad(
    () => Promise.all(own.map((file) => courses.fileLinks(courseId, file.id))),
    `${item.id}/${own.map((file) => file.id).join()}`,
  );
  if (links === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  const files = own.map((file, i) => {
    const { url = '', view } = links[i] ?? {};
    // Lo demás no se dibuja en el navegador: se descarga
    const shows = file.mime === 'application/pdf' || file.mime.startsWith('image/');
    return { ...file, url, ...(shows && view ? { view } : {}) };
  });
  const [first] = files;
  return (
    <Content
      page={page}
      setPage={setPage}
      item={{
        id: item.id,
        level: null,
        type: item.type,
        title: item.title,
        completion: item.rule.completion,
        done: false,
        content: {
          files,
          pages: item.pages,
          ...(item.text !== null && { text: item.text }),
          ...(item.url !== null && { url: item.url }),
          show: item.show ?? 'TAB',
          ...(item.file && first && { file: first }),
          ...(item.slides && { slides: item.slides }),
        },
      }}
    />
  );
}

/** Lo mismo que ve el alumno, para su docente: el material, o con quién participó y qué falta revisar. */
export function StaffItem({ courseId, itemId }: { courseId: string; itemId: string }) {
  const say = useSay();
  const [course, error] = useLoad((signal) => courses.get(courseId, signal), courseId);
  const mine = useContext(Permissions);
  const item = course?.sections.flatMap((s) => s.items).find((i) => i.id === itemId);
  const material = item !== undefined && isMaterial(item.type);
  const shared = item && isShared(item.type) && item.type !== 'VIDEO' ? item.type : null;
  const scorm = item?.type === 'SCORM' && course?.version != null ? item.scorm : null;
  const external = item?.type === 'EXTERNAL' && course?.version != null;
  const task = item?.type === 'TASK' && course?.version != null;
  const exam = item?.type === 'QUIZ' && course?.version != null;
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
      {course && !material && shared === null && !scorm && !external && !task && !exam && (
        <Notice>{say(texts.notPublished)}</Notice>
      )}
      {item && (material || shared || scorm || external || task || exam) && (
        <>
          <PageTitle>{item.title}</PageTitle>
          {scorm ? (
            <PackageResults
              courseId={courseId}
              itemId={itemId}
              packageId={scorm.package_id}
              title={item.title}
            />
          ) : external ? (
            <ToolResults courseId={courseId} itemId={itemId} />
          ) : task ? (
            <TaskBoard courseId={courseId} itemId={itemId} />
          ) : exam ? (
            <ExamBoard courseId={courseId} itemId={itemId} />
          ) : shared ? (
            <Permissions value={within(mine, course?.my_role)}>
              <SharedView type={shared} title={item.title} courseId={courseId} itemId={itemId} />
            </Permissions>
          ) : (
            <Material courseId={courseId} item={item} />
          )}
          {item.rule.comments && course?.version != null && (
            <ItemComments path={roomOf('comments', courseId, itemId)} />
          )}
        </>
      )}
    </section>
  );
}

import { navigate } from '../router';
import { RichText } from '../ui/RichText';
import type { LearnCourse } from './api';
import { ItemLine } from './sections';
import { texts } from './texts';

const t = texts.learn;

/** Lo que trae una sección, en su orden. Con `onLook`, lo mira un docente: nada se abre ni se registra. */
export function SectionItems({
  courseId,
  section,
  current,
  quiet = false,
  onLook,
}: {
  courseId: string;
  section: LearnCourse['sections'][number];
  /** Por dónde sigue el curso. */
  current: string | undefined;
  /** Lo que la cierra entera ya está dicho arriba, una sola vez. */
  quiet?: boolean;
  onLook?: ((item: string) => void) | undefined;
}) {
  return (
    <ul className="divide-line divide-y">
      {section.items.map((item) =>
        item.type === 'LABEL' ? (
          item.text !== null && (
            <li key={item.id} id={`elemento-${item.id}`} className="grid gap-2 py-4">
              {item.new && (
                <span className="bg-accent text-on-accent justify-self-start rounded-full px-2 text-[0.8125rem] font-bold">
                  {t.isNew}
                </span>
              )}
              <RichText text={item.text} />
            </li>
          )
        ) : (
          <li key={item.id} aria-current={item.id === current ? 'step' : undefined}>
            <ItemLine
              id={item.id}
              type={item.type}
              title={item.title}
              to={item.lock || onLook ? null : `/cursos/${courseId}/${item.id}`}
              // Lo cerrado también se puede mirar: es su propio curso
              onOpen={onLook ? () => onLook(item.id) : null}
              done={item.done}
              locked={item.lock !== null}
              isNew={item.new ?? false}
              notes={
                item.lock && !quiet ? (
                  t.locked(item.lock)
                ) : (
                  <>
                    {texts.types[item.type][0]}
                    {!item.required && ` · ${texts.editor.optional.toLowerCase()}`}
                    {item.done && <span className="sr-only">, {t.done}</span>}
                  </>
                )
              }
            />
          </li>
        ),
      )}
    </ul>
  );
}

/** Abre un elemento, o lo muestra si quien mira es su docente. */
export const openItem = (courseId: string, item: string, onLook?: (item: string) => void) =>
  onLook ? onLook(item) : navigate(`/cursos/${courseId}/${item}`);

import { RichText } from '../ui/RichText';
import type { Prompt } from './api';
import { Picture } from './Picture';
import { texts } from './texts';

/** Lo que se lee antes de responder: el caso, la pregunta y sus figuras, cada una en su lugar. */
export function Stem({ prompt }: { prompt: Prompt }) {
  const { case: story, stem, figures = [] } = prompt;
  // Lo que queda en un lugar impar es el número de una figura
  const parts = stem.split(/\[\[figura (\d)\]\]/);
  const placed = parts.filter((_, i) => i % 2 === 1).map((n) => Number(n) - 1);
  const loose = figures.map((_, i) => i).filter((i) => !placed.includes(i));
  const figure = (at: number) => {
    const image = figures[at]?.image;
    return image && <Picture key={`figura-${String(at)}`} image={image} />;
  };
  if (!story && figures.length === 0)
    return <RichText text={parts.filter((_, i) => i % 2 === 0).join('')} />;
  return (
    <div className="grid w-full min-w-0 gap-4">
      {story && (
        <section className="bg-soft rounded-xl p-4 text-base font-normal">
          <p className="font-bold">{texts.player.case}</p>
          <RichText text={story} />
        </section>
      )}
      {parts.map((part, i) =>
        i % 2 === 1
          ? figure(Number(part) - 1)
          : part.trim() !== '' && <RichText key={i} text={part.trim()} />,
      )}
      {loose.map(figure)}
    </div>
  );
}

import { RichText } from '../ui/RichText';
import { ideaOf } from './ideaOf';
import { texts } from './texts';

/** La idea del tema y su ejemplo, paso a paso. */
export function Idea({ concept }: { concept: string }) {
  const { idea, example } = ideaOf(concept);
  return (
    <div className="grid gap-5">
      {idea !== '' && <RichText text={idea} />}
      {example !== '' && (
        <div className="bg-soft grid gap-2 rounded-xl p-4 sm:p-5">
          <p className="font-bold">{texts.session.example}</p>
          <div className="numbered">
            <RichText text={example} />
          </div>
        </div>
      )}
    </div>
  );
}

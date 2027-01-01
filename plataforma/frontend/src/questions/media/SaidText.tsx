import { EmbedView, WithFormulas } from '../../ui/RichText';
import { partsOf } from './said';

/** Una retroalimentación o una pista corta, con sus audios, videos e imágenes si los lleva. */
export const SaidText = ({ text }: { text: string }) =>
  partsOf(text).map((part, i) =>
    'embed' in part ? (
      <EmbedView key={i} block={part.embed} />
    ) : (
      <p key={i} className="break-words">
        <WithFormulas text={part.text.trim()} />
      </p>
    ),
  );

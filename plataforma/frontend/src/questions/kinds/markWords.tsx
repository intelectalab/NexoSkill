import { Highlighter } from 'lucide-react';
import { Fragment } from 'react';

import { TextArea } from '../../ui/TextArea';
import { texts } from '../texts';
import { type Chip, define } from './define';
import { useRoving } from './useRoving';

const t = texts.mark;

interface Prompt {
  tokens: (string | Chip)[];
  total: number;
}
interface Marked {
  marked: string[];
}

export const markWords = define<{ text: string }, Prompt, Marked, Marked>({
  name: 'Marcar palabras',
  detail: 'Tocar en un texto las que correspondan',
  icon: Highlighter,
  empty: { text: '' },
  stemHint: 'Por ejemplo: «Marca los verbos». El texto va más abajo.',
  sample: {
    stem: 'Marca los verbos.',
    hint: 'Un verbo dice lo que alguien hace.',
    explanation: '«Corre», «salta» y «descansa» dicen lo que hace el perro.',
    content: {
      text: 'El perro [corre] por el parque, [salta] la cerca y [descansa] bajo un árbol.',
    },
  },
  Form: ({ value, onChange, errors }) => (
    <TextArea
      label={t.text}
      hint={t.textHint}
      rows={6}
      maxLength={4000}
      value={value.text}
      onChange={(e) => onChange({ text: e.target.value })}
      error={errors.text}
    />
  ),
  Answer: function Answer({ prompt, value, onChange, disabled }) {
    const marked = value?.marked ?? [];
    const words = prompt.tokens.filter((x) => typeof x !== 'string');
    const roving = useRoving(words.length);
    return (
      <div className="grid gap-3">
        {!disabled && <p className="text-muted">{t.help}</p>}
        <div {...roving.box} role="group" className="text-lg leading-[2.4] whitespace-pre-line">
          {prompt.tokens.map((token, i) => {
            if (typeof token === 'string') return <Fragment key={i}>{token}</Fragment>;
            const on = marked.includes(token.id);
            return (
              <button
                key={token.id}
                type="button"
                disabled={disabled}
                aria-pressed={on}
                {...roving.item(words.indexOf(token))}
                onClick={() =>
                  onChange({
                    marked: on ? marked.filter((id) => id !== token.id) : [...marked, token.id],
                  })
                }
                className={`rounded-lg border-b-4 px-0.5 leading-9 ${on ? 'bg-brand text-on-brand border-transparent font-semibold' : 'border-line enabled:hover:bg-soft'}`}
              >
                {token.text}
              </button>
            );
          })}
        </div>
        {!disabled && (
          <p role="status" className="font-semibold">
            {t.count(marked.length, prompt.total)}
          </p>
        )}
      </div>
    );
  },
  ready: (_, value) => value.marked.length > 0,
  Solution: ({ prompt, solution }) => (
    <p className="whitespace-pre-line">
      {prompt.tokens.map((x, i) =>
        typeof x === 'string' ? (
          <Fragment key={i}>{x}</Fragment>
        ) : solution.marked.includes(x.id) ? (
          <strong key={i} className="underline decoration-2">
            {x.text}
          </strong>
        ) : (
          <Fragment key={i}>{x.text}</Fragment>
        ),
      )}
    </p>
  ),
});

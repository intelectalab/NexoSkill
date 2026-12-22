import { Fragment, type ReactNode, useContext } from 'react';

import { ChildContext } from '../theme/child';
import { Formula } from './Formula';

/**
 * Texto con formato simple, como lo escribe un docente:
 *   # Título · ## Subtítulo · - lista · 1. lista numerada · **negrita** · *cursiva* · [texto](https://…) · `x^2 + 1`
 * Se convierte en elementos de React, nunca en HTML: no hay forma de colar un <script>.
 */
export function RichText({ text }: { text: string }) {
  const blocks = text.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  return (
    <div className="grid gap-4 leading-relaxed">
      {blocks.map((block, i) => (
        <Block key={i} block={block.trim()} />
      ))}
    </div>
  );
}

/** Para una lista: el texto tal cual, solo con sus fórmulas dibujadas. */
export function WithFormulas({ text }: { text: string }) {
  return text
    .split(/`([^`]+)`/)
    .map((part, i) => (i % 2 === 1 ? <Formula key={i} text={part} /> : part));
}

function Block({ block }: { block: string }) {
  if (block === '') return null;
  const heading = /^(#{1,2})\s+(.*)$/.exec(block);
  if (heading && !block.includes('\n')) {
    const content = inline(heading[2] ?? '');
    return heading[1] === '#' ? (
      <h2 className="text-2xl font-bold">{content}</h2>
    ) : (
      <h3 className="text-xl font-bold">{content}</h3>
    );
  }

  const lines = block.split('\n');
  if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
    return (
      <ul className="list-disc space-y-1 pl-6">
        {lines.map((line, i) => (
          <li key={i}>{inline(line.replace(/^\s*[-*]\s+/, ''))}</li>
        ))}
      </ul>
    );
  }
  if (lines.every((line) => /^\s*\d+[.)]\s+/.test(line))) {
    return (
      <ol className="list-decimal space-y-1 pl-6">
        {lines.map((line, i) => (
          <li key={i}>{inline(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>
        ))}
      </ol>
    );
  }

  return (
    <p>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {inline(line)}
        </Fragment>
      ))}
    </p>
  );
}

/** Un enlace a otra página. A un niño no lo saca de aquí: queda solo el texto. */
function Outside({ href, children }: { href: string | undefined; children: ReactNode }) {
  if (useContext(ChildContext)) return children;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand-ink underline">
      {children}
    </a>
  );
}

const TOKEN = /`([^`]+)`|\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const at = match.index;
    if (at > last) out.push(text.slice(last, at));
    const [, formula, bold, italic, label, href] = match;
    if (formula !== undefined) out.push(<Formula key={at} text={formula} />);
    else if (bold !== undefined) out.push(<strong key={at}>{bold}</strong>);
    else if (italic !== undefined) out.push(<em key={at}>{italic}</em>);
    else
      out.push(
        <Outside key={at} href={href}>
          {label}
        </Outside>,
      );
    last = at + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

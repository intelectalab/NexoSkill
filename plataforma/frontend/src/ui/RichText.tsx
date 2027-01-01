import { CircleAlert, CircleCheck, Download, Info, Lightbulb } from 'lucide-react';
import { Fragment, lazy, type ReactNode, Suspense, useContext, useMemo } from 'react';

import { ChildContext } from '../theme/child';
import { Formula } from './Formula';
import { Link } from './Link';
import { coursePart, fileUrl, places, TextFiles, widths } from './text/place';
import {
  type Block,
  type Embed,
  type ImageBlock,
  type Inline,
  type ListBlock,
  readBlocks,
  type Run,
  type Tone,
} from './text/read';
import { SiteView } from './text/SiteView';

// La librería que las dibuja solo se baja donde hay una
const LatexFormula = lazy(() =>
  import('./LatexFormula').then((m) => ({ default: m.LatexFormula })),
);

/** Una fórmula de LaTeX; mientras llega, como está escrita. */
export const Latex = ({ text }: { text: string }) => (
  <Suspense fallback={<span className="font-mono break-words">{text}</span>}>
    {/* La envoltura, porque a <math> no todo navegador le puede ocultar el contenido mientras espera */}
    <span>
      <LatexFormula latex={text} />
    </span>
  </Suspense>
);

const Media = lazy(() => import('./text/Media').then((m) => ({ default: m.Media })));

/**
 * Texto con formato, como lo guarda el editor: las marcas están en ui/text/read.ts.
 * Se convierte en elementos de React, nunca en HTML: no hay forma de colar un <script>.
 */
export function RichText({ text }: { text: string }) {
  const blocks = useMemo(() => readBlocks(text), [text]);
  return (
    <div className="flow-root space-y-4 leading-relaxed break-words">
      {blocks.map(({ block }, i) => (
        <Drawn key={i} block={block} />
      ))}
    </div>
  );
}

/** Para una lista o una opción: el texto tal cual, solo con sus fórmulas y negritas. De un enunciado con tabla o figuras, lo demás. */
export function WithFormulas({ text }: { text: string }) {
  const bare = text
    .replace(/\[\[figura \d\]\]/g, '')
    .replace(/^\|.*\|$/gm, '')
    .trim();
  return (bare || text).split(/(\\\(.+?\\\)|`[^`]+`|\*\*(?=\S).+?(?<=\S)\*\*)/s).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : part.startsWith('`') ? (
      <Formula key={i} text={part.slice(1, -1)} />
    ) : part.startsWith('*') ? (
      <strong key={i}>
        <WithFormulas text={part.slice(2, -2)} />
      </strong>
    ) : (
      <Latex key={i} text={part.slice(2, -2)} />
    ),
  );
}

const inner = 'flow-root space-y-3';

/** Cada aviso, con los colores de la institución y su dibujo. */
const callouts: Record<Tone, [box: string, icon: string, Icon: typeof Info]> = {
  warn: ['bg-warn-soft border-warn', 'text-warn', Info],
  info: ['bg-brand-tint border-brand-ink', 'text-brand-ink', Lightbulb],
  ok: ['bg-ok-soft border-ok', 'text-ok', CircleCheck],
  bad: ['bg-bad-soft border-bad', 'text-bad', CircleAlert],
};

function Drawn({ block }: { block: Block }) {
  switch (block.type) {
    case 'heading':
      return block.level === 1 ? (
        <h2 className="text-2xl font-bold">
          <Line of={block.of} />
        </h2>
      ) : (
        <h3 className="text-xl font-bold">
          <Line of={block.of} />
        </h3>
      );
    case 'paragraph':
      return (
        <p>
          <Line of={block.of} />
        </p>
      );
    case 'list':
      return <List list={block} />;
    case 'quote':
      return (
        <blockquote className="border-brand-ink grid gap-3 border-l-4 pl-4">
          {block.of.map((p, i) => (
            <p key={i}>
              <Line of={p} />
            </p>
          ))}
        </blockquote>
      );
    case 'table': {
      const [first, ...rest] = block.rows;
      const cell = 'border-line border px-3 py-2 text-left align-top';
      return (
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Tabla">
          <table className="border-collapse">
            {block.header && first && (
              <thead>
                <tr>
                  {first.map((c, i) => (
                    <th key={i} scope="col" className={`${cell} bg-soft font-bold`}>
                      <Line of={c} />
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {(block.header ? rest : block.rows).map((row, i) => (
                <tr key={i}>
                  {row.map((c, j) => (
                    <td key={j} className={cell}>
                      <Line of={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case 'callout': {
      const [box, icon, Icon] = callouts[block.tone];
      return (
        <div role="note" className={`${box} flex gap-3 rounded-xl border-l-4 p-4`}>
          <Icon aria-hidden="true" className={`${icon} mt-0.5 size-6 shrink-0`} />
          <div className={`${inner} min-w-0 flex-1`}>
            <All of={block.of} />
          </div>
        </div>
      );
    }
    case 'columns':
      return (
        <div className={`grid gap-5 ${block.of.length > 2 ? 'md:grid-cols-3' : 'sm:grid-cols-2'}`}>
          {block.of.map((column, i) => (
            <div key={i} className={`${inner} min-w-0`}>
              <All of={column} />
            </div>
          ))}
        </div>
      );
    case 'code':
      return (
        <pre
          tabIndex={0}
          className="bg-soft overflow-x-auto rounded-xl p-4 font-mono text-[0.9375rem] leading-normal"
        >
          <code>{block.text}</code>
        </pre>
      );
    default:
      return <EmbedView block={block} />;
  }
}

const All = ({ of }: { of: Block[] }) => of.map((block, i) => <Drawn key={i} block={block} />);

/** Una imagen, un archivo, un audio, un video o algo de otro sitio dentro del texto. */
export function EmbedView({ block }: { block: Embed }) {
  const base = useContext(TextFiles);
  const child = useContext(ChildContext);
  switch (block.type) {
    case 'image':
      return <Figure block={block} />;
    case 'audio':
      return (
        <figure className="grid gap-1">
          <audio
            controls
            preload="metadata"
            aria-label={block.name || undefined}
            src={fileUrl(base, block.id)}
            className="w-full"
          />
          <figcaption className="text-muted break-words">{block.name}</figcaption>
        </figure>
      );
    case 'movie':
      return (
        <figure className="grid gap-1">
          <video
            controls
            playsInline
            preload="metadata"
            aria-label={block.name || undefined}
            src={fileUrl(base, block.id)}
            className="bg-soft max-h-[75dvh] w-full rounded-xl"
          />
          <figcaption className="text-muted break-words">{block.name}</figcaption>
        </figure>
      );
    case 'file':
      return child ? null : (
        <a
          href={fileUrl(base, block.id)}
          download={block.name}
          className="border-line hover:bg-soft flex min-h-14 max-w-xl items-center gap-3 rounded-xl border px-4 py-2 font-semibold no-underline"
        >
          <Download aria-hidden="true" className="text-brand-ink size-5 shrink-0" />
          <span className="min-w-0 break-words">{block.name}</span>
        </a>
      );
    case 'video':
      return (
        <Suspense fallback={<div className="bg-soft aspect-video rounded-xl" />}>
          <Media video={block.url} />
        </Suspense>
      );
    case 'site':
      return <SiteView url={block.url} />;
  }
}

function Figure({ block }: { block: ImageBlock }) {
  const base = useContext(TextFiles);
  const [kind, name = ''] = block.ref.split(':');
  return (
    <figure className={`grid gap-1 ${widths[block.size]} ${places[block.place]}`}>
      {kind === 'dibujo' ? (
        <div {...(block.alt ? { role: 'img', 'aria-label': block.alt } : { 'aria-hidden': true })}>
          <Suspense fallback={<div className="h-40" />}>
            <Media drawn={name} />
          </Suspense>
        </div>
      ) : (
        <img
          src={fileUrl(base, name)}
          alt={block.alt}
          loading="lazy"
          className="max-h-[75dvh] w-full rounded-xl object-contain"
        />
      )}
      {block.credit && <TextCredit credit={block.credit} />}
    </figure>
  );
}

/** «Imagen: Ana Ruiz · CC BY · https://…»: la dirección se muestra como un enlace. */
function TextCredit({ credit }: { credit: string }) {
  const [, about, page] = / · https:\/\//.test(credit)
    ? (/^(.*) · (https:\/\/\S+)$/.exec(credit) ?? [])
    : [];
  return (
    <figcaption className="text-muted text-[0.9375rem] break-words">
      {about === undefined || page === undefined ? (
        credit
      ) : (
        <>
          {about} · <Goes to={page}>fuente</Goes>
        </>
      )}
    </figcaption>
  );
}

function List({ list }: { list: ListBlock }) {
  const items = list.items.map((item, i) => (
    <li key={i}>
      <Line of={item.of} />
      {item.inside.map((l, j) => (
        <List key={j} list={l} />
      ))}
    </li>
  ));
  return list.ordered ? (
    <ol start={list.start} className="list-decimal space-y-1 pl-6">
      {items}
    </ol>
  ) : (
    <ul className="list-disc space-y-1 pl-6">{items}</ul>
  );
}

const Line = ({ of }: { of: Inline[] }) =>
  of.map((run, i) => (
    <Fragment key={i}>
      {'line' in run ? (
        <br />
      ) : 'formula' in run ? (
        run.latex ? (
          <Latex text={run.formula} />
        ) : (
          <Formula text={run.formula} />
        )
      ) : (
        marked(run)
      )}
    </Fragment>
  ));

function marked(run: Run): ReactNode {
  let out: ReactNode = run.text;
  if (run.under) out = <u>{out}</u>;
  if (run.italic) out = <em>{out}</em>;
  if (run.bold) out = <strong>{out}</strong>;
  return run.href === undefined ? out : <Goes to={run.href}>{out}</Goes>;
}

/** Un enlace. A un niño no lo saca de aquí: queda solo el texto. */
function Goes({ to, children }: { to: string; children: ReactNode }) {
  const child = useContext(ChildContext);
  const look = 'text-brand-ink underline';
  if (child) return children;
  if (to.startsWith('curso:')) {
    const path = coursePart(to);
    return path === null ? (
      children
    ) : (
      <Link to={path} className={look}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} target="_blank" rel="noopener noreferrer nofollow" className={look}>
      {children}
    </a>
  );
}

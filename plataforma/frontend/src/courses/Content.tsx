import { Download, ExternalLink, Eye, FileText, Printer } from 'lucide-react';

import { SceneView } from '../questions/board/SceneView';
import { Button } from '../ui/Button';
import { RichText } from '../ui/RichText';
import type { ItemType, OpenItem } from './api';
import { size, texts } from './texts';

const t = texts.learn;

const fileLink =
  'text-brand-ink hover:bg-soft inline-flex min-h-11 items-center gap-2 rounded-button px-3 font-semibold';

const materials: ItemType[] = [
  'LABEL',
  'TEXT',
  'LINK',
  'DOCUMENT',
  'AUDIO',
  'FOLDER',
  'BOOK',
  'SLIDES',
];
export const isMaterial = (type: ItemType) => materials.includes(type);

/** Lo que se lee, se mira o se descarga de un elemento. Lo demás tiene su propia pantalla. */
export function Content({
  item,
  page,
  setPage,
}: {
  item: OpenItem;
  page: number;
  setPage: (n: number) => void;
}) {
  const { content } = item;
  const card = 'border-line bg-surface rounded-2xl border p-5 sm:p-8';
  const about = content.text ? <RichText text={content.text} /> : null;

  switch (item.type) {
    case 'ACTIVITY':
    case 'QUIZ':
    case 'TASK':
    case 'FORUM':
    case 'WALL':
    case 'CHOICE':
    case 'SURVEY':
    case 'GLOSSARY':
    case 'VIDEO':
    case 'LIVE':
    case 'PRACTICE':
    case 'SCORM':
    case 'EXTERNAL':
    case 'CERTIFICATE':
      return null;
    case 'TEXT':
      return (
        <div className="grid gap-3">
          {/* Una ficha o una guía también se llevan en papel o en PDF */}
          <Button
            look="plain"
            className="flex items-center gap-2 justify-self-end print:hidden"
            onClick={() => window.print()}
          >
            <Printer aria-hidden="true" className="size-5" /> {t.print}
          </Button>
          <div className={card}>
            <RichText text={content.text ?? ''} />
          </div>
        </div>
      );
    case 'LABEL':
      return (
        <div className={card}>
          <RichText text={content.text ?? ''} />
        </div>
      );
    case 'LINK':
      return (
        <div className={`${card} grid justify-items-start gap-3`}>
          <p className="text-muted break-all">{content.url && new URL(content.url).hostname}</p>
          {about}
          <a
            href={content.url}
            {...(content.new_tab !== false && { target: '_blank' })}
            rel="noopener noreferrer"
            className="bg-brand text-on-brand flex min-h-12 items-center gap-2 rounded-full px-6 font-semibold no-underline"
          >
            {content.new_tab === false ? t.openHere : t.openLink}{' '}
            <ExternalLink aria-hidden="true" className="size-5" />
          </a>
          <p className="text-muted text-[15px]">
            {content.new_tab === false ? t.linkHere : t.linkNote}
          </p>
        </div>
      );
    case 'AUDIO':
      return content.file?.url ? (
        <div className={`${card} grid gap-3`}>
          <audio controls preload="metadata" src={content.file.url} className="w-full" />
          <p className="text-muted">{content.file.name}</p>
          {about && (
            <details>
              <summary className="min-h-11 cursor-pointer content-center font-semibold">
                {t.transcript}
              </summary>
              {about}
            </details>
          )}
        </div>
      ) : null;
    case 'DOCUMENT':
    case 'FOLDER': {
      const list = content.file ? [content.file] : (content.files ?? []);
      return (
        <div className="grid gap-4">
          {about}
          <ul className="divide-line border-line divide-y border-y">
            {list.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 py-3">
                <FileText aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-semibold break-all">{file.name}</span>
                  <span className="text-muted block text-[15px]">{size(file.size)}</span>
                </span>
                {file.view && (
                  <a
                    href={file.view}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t.viewOne(file.name)}
                    className={fileLink}
                  >
                    <Eye aria-hidden="true" className="size-5" /> {t.view}
                  </a>
                )}
                {file.url && (
                  <a
                    href={file.url}
                    download={file.name}
                    aria-label={t.downloadOne(file.name)}
                    className={fileLink}
                  >
                    <Download aria-hidden="true" className="size-5" /> {t.download}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'BOOK': {
      const pages = content.pages ?? [];
      const current = pages[page];
      return (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
            {pages.length > 1 && (
              <details className="border-line bg-surface min-w-0 flex-1 rounded-xl border px-4 py-1">
                <summary className="min-h-11 cursor-pointer content-center font-semibold">
                  {t.chapters(pages.length)}
                </summary>
                <ol className="grid pb-3">
                  {pages.map((p, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        aria-current={i === page ? 'page' : undefined}
                        onClick={() => setPage(i)}
                        className={`hover:bg-soft min-h-11 w-full rounded-lg px-3 text-left ${i === page ? 'bg-brand-tint font-semibold' : ''}`}
                      >
                        {i + 1}. {p.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </details>
            )}
            <Button look="plain" className="flex items-center gap-2" onClick={() => window.print()}>
              <Printer aria-hidden="true" className="size-5" /> {t.print}
            </Button>
          </div>
          {/* Al imprimir sale el libro entero, no solo el capítulo abierto */}
          <div className="hidden gap-6 print:grid">
            {pages.map((p, i) => (
              <article key={i} className="grid gap-3">
                <h2 className="text-2xl font-bold">{p.title}</h2>
                <RichText text={p.body} />
              </article>
            ))}
          </div>
          {current && (
            <article className={`${card} grid gap-4 print:hidden`}>
              <h2 className="text-2xl font-bold">{current.title}</h2>
              <RichText text={current.body} />
            </article>
          )}
          <Pages
            title={item.title}
            at={page}
            total={content.pages?.length ?? 0}
            go={setPage}
            previous={t.previous}
            next={t.next}
            pageOf={t.pageOf}
          />
        </div>
      );
    }
    case 'SLIDES': {
      const total = content.slides?.length ?? 0;
      const current = content.slides?.[page];
      return (
        <div className="grid gap-4">
          {current && (
            <article key={page} className={`${card} grid gap-4`}>
              <SceneView scene={current} />
              {current.text && <p className="text-lg whitespace-pre-wrap">{current.text}</p>}
            </article>
          )}
          {total > 1 && (
            <Pages
              title={item.title}
              at={page}
              total={total}
              go={setPage}
              previous={texts.slides.previous}
              next={texts.slides.next}
              pageOf={texts.slides.of}
            />
          )}
        </div>
      );
    }
  }
}

/** Pasar páginas o láminas. */
const Pages = ({
  title,
  at,
  total,
  go: open,
  previous,
  next,
  pageOf,
}: {
  title: string;
  at: number;
  total: number;
  go: (n: number) => void;
  previous: string;
  next: string;
  pageOf: (n: number, total: number) => string;
}) => (
  <nav className="flex flex-wrap items-center gap-3 print:hidden" aria-label={title}>
    <Button look="plain" disabled={at === 0} onClick={() => open(at - 1)}>
      {previous}
    </Button>
    <span role="status" className="tabular-nums">
      {pageOf(at + 1, total)}
    </span>
    <Button look="plain" disabled={at >= total - 1} onClick={() => open(at + 1)}>
      {next}
    </Button>
  </nav>
);

import { Download, ExternalLink } from 'lucide-react';

import { SceneView } from '../questions/board/SceneView';
import { Button } from '../ui/Button';
import { RichText } from '../ui/RichText';
import type { ItemType, OpenItem } from './api';
import { size, texts } from './texts';

const t = texts.learn;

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
    case 'CERTIFICATE':
      return null;
    case 'TEXT':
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
          <a
            href={content.url}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-brand text-on-brand flex min-h-12 items-center gap-2 rounded-full px-6 font-semibold no-underline"
          >
            {t.openLink} <ExternalLink aria-hidden="true" className="size-5" />
          </a>
          <p className="text-muted text-[15px]">{t.linkNote}</p>
        </div>
      );
    case 'AUDIO':
      return content.file?.url ? (
        <div className={`${card} grid gap-3`}>
          <audio controls preload="metadata" src={content.file.url} className="w-full" />
          <p className="text-muted">{content.file.name}</p>
        </div>
      ) : null;
    case 'DOCUMENT':
    case 'FOLDER': {
      const list = content.file ? [content.file] : (content.files ?? []);
      return (
        <ul className="divide-line border-line divide-y border-y">
          {list.map((file) => (
            <li key={file.id}>
              <a
                href={file.url}
                download={file.name}
                className="hover:bg-soft flex min-h-16 items-center gap-4 px-2 py-3 no-underline"
              >
                <Download aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold break-all">{file.name}</span>
                  <span className="text-muted block text-[15px]">{size(file.size)}</span>
                </span>
                <span className="sr-only">{t.download}</span>
              </a>
            </li>
          ))}
        </ul>
      );
    }
    case 'BOOK': {
      const current = content.pages?.[page];
      return (
        <div className="grid gap-4">
          {current && (
            <article className={`${card} grid gap-4`}>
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
  <nav className="flex flex-wrap items-center gap-3" aria-label={title}>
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

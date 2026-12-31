import { Download, Eye, FileText, Printer } from 'lucide-react';

import { useState } from 'react';

import { ReadAloud } from '../questions/audio';
import { SceneView } from '../questions/board/SceneView';
import { Button } from '../ui/Button';
import { plain } from '../ui/plain';
import { RichText } from '../ui/RichText';
import { LinkOpener } from './LinkOpener';
import type { ItemType, OpenItem } from './api';
import { hostOf, LinkCard } from './LinkCard';
import { PdfView, showsPdf } from './PdfView';
import { size, texts } from './texts';
import { WordView } from './WordView';

const t = texts.learn;

const fileLink =
  'text-brand-ink hover:bg-soft inline-flex min-h-11 items-center gap-2 rounded-button px-3 font-semibold';

const isPdf = (file: { mime: string }) => file.mime === 'application/pdf';
const isPicture = (file: { mime: string }) => file.mime.startsWith('image/');
/** Un archivo que se puede mostrar en la página, en una ventana o aparte. */
export const isSeen = (file: { mime: string }) => isPdf(file) || isPicture(file);
/** En la dirección: el elemento se abrió en su propia pestaña. */
export const ALONE = 'aparte';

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
  zip,
  apart,
}: {
  item: OpenItem;
  page: number;
  setPage: (n: number) => void;
  /** De dónde se bajan juntos los archivos de una carpeta. */
  zip?: string;
  /** La dirección de este elemento solo, para abrirlo en otra pestaña. */
  apart?: string;
}) {
  const { content } = item;
  /** Los que se marcaron para bajar juntos. Ninguno: todos. */
  const [marked, setMarked] = useState<string[]>([]);
  const [reading, setReading] = useState<{ name: string; read: string } | null>(null);
  /** De una carpeta, el PDF que se está mirando. */
  const [shown, setShown] = useState<string | null>(null);
  // En el jardín se escucha: todo queda a la vista. Y en la pestaña aparte ya no se abre nada más
  const alone = new URLSearchParams(location.search).has(ALONE);
  const show = item.level === 'KINDER' || alone ? 'PAGE' : (content.show ?? 'PAGE');
  const card = 'border-line bg-surface rounded-2xl border p-5 sm:p-8';
  const about = content.text ? <RichText text={content.text} /> : null;
  // En el jardín todavía no se lee: cada material se escucha
  const aloud = (text: string | undefined) =>
    item.level === 'KINDER' &&
    plain(text ?? '').trim() !== '' && <ReadAloud key={text} text={plain(text ?? '')} />;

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
    case 'GAME':
    case 'PRACTICE':
    case 'SCORM':
    case 'EXTERNAL':
    case 'CERTIFICATE':
      return null;
    case 'TEXT': {
      const text = (
        <div className="grid gap-3">
          {/* Una ficha o una guía también se llevan en papel o en PDF */}
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            {aloud(content.text)}
            <Button
              look="plain"
              className="ml-auto flex items-center gap-2"
              onClick={() => window.print()}
            >
              <Printer aria-hidden="true" className="size-5" /> {t.print}
            </Button>
          </div>
          <div className={card}>
            <RichText text={content.text ?? ''} />
          </div>
        </div>
      );
      return show === 'PAGE' ? (
        text
      ) : (
        <div className={`${card} grid justify-items-start gap-3`}>
          <LinkOpener url={apart ?? ''} title={item.title} show={show}>
            {text}
          </LinkOpener>
        </div>
      );
    }
    case 'LABEL':
      return (
        <div className={`${card} grid gap-3`}>
          {aloud(content.text)}
          <RichText text={content.text ?? ''} />
        </div>
      );
    case 'LINK':
      return (
        <div className={`${card} grid justify-items-start gap-3`}>
          {content.preview ? (
            <LinkCard preview={content.preview} url={content.url ?? ''} />
          ) : (
            <p className="text-muted break-all">{hostOf(content.url ?? '')}</p>
          )}
          {about}
          <LinkOpener
            url={content.url ?? ''}
            title={content.preview?.title ?? item.title}
            show={content.show ?? (content.new_tab === false ? 'SAME' : 'TAB')}
            refused={content.preview?.frames === false}
          />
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
      // Solo un archivo que el navegador sabe mostrar; una carpeta se mira uno por uno
      const one = content.file;
      const seen = !one?.view
        ? null
        : isPicture(one)
          ? 'picture'
          : isPdf(one) && showsPdf()
            ? 'pdf'
            : null;
      const together = zip !== undefined && content.download !== false && list.length > 1;
      return (
        <div className="grid gap-4">
          {about}
          {together && (
            <a
              href={`${zip}${marked.length > 0 ? `?${marked.map((id) => `only[]=${id}`).join('&')}` : ''}`}
              download
              className={`${fileLink} border-line justify-self-start border`}
            >
              <Download aria-hidden="true" className="size-5" />
              {marked.length > 0 ? t.zipSome(marked.length) : t.zipAll}
            </a>
          )}
          <ul className="sheet divide-line divide-y">
            {list.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 py-3">
                {together && (
                  <input
                    type="checkbox"
                    aria-label={t.zipOne(file.name)}
                    checked={marked.includes(file.id)}
                    onChange={() =>
                      setMarked((now) =>
                        now.includes(file.id)
                          ? now.filter((id) => id !== file.id)
                          : [...now, file.id],
                      )
                    }
                    className="accent-brand size-6 shrink-0"
                  />
                )}
                <FileText aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-semibold break-all">{file.name}</span>
                  <span className="text-muted block text-[0.9375rem]">{size(file.size)}</span>
                </span>
                {file.read && (
                  <button
                    type="button"
                    aria-label={t.viewOne(file.name)}
                    onClick={() => setReading({ name: file.name, read: file.read ?? '' })}
                    className={fileLink}
                  >
                    <Eye aria-hidden="true" className="size-5" /> {t.view}
                  </button>
                )}
                {file.view && isPdf(file) && showsPdf() && !seen && shown !== file.id && (
                  <button
                    type="button"
                    aria-label={t.viewOne(file.name)}
                    onClick={() => setShown(file.id)}
                    className={fileLink}
                  >
                    <Eye aria-hidden="true" className="size-5" /> {t.view}
                  </button>
                )}
                {file.view && !(isPdf(file) && showsPdf()) && !(seen && file.id === one?.id) && (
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
          {one?.view && seen && (
            <div className="grid justify-items-start gap-2">
              <LinkOpener url={one.view} title={one.name} show={show}>
                {seen === 'pdf' ? (
                  <div className="w-full">
                    <PdfView name={one.name} link={one.view} />
                  </div>
                ) : (
                  <img
                    src={one.view}
                    alt={item.title}
                    className="border-line max-h-[80dvh] max-w-full rounded-xl border object-contain"
                  />
                )}
              </LinkOpener>
            </div>
          )}
          {(content.files ?? [])
            .filter((file) => !one && file.id === shown && isPdf(file) && showsPdf())
            .map(
              (file) => file.view && <PdfView key={file.id} name={file.name} link={file.view} />,
            )}
          {reading && (
            <WordView name={reading.name} link={reading.read} onClose={() => setReading(null)} />
          )}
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
              {aloud(`${current.title}. ${current.body}`)}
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

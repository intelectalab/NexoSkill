import { X } from 'lucide-react';
import { type CSSProperties, type ReactNode, type Ref, useContext } from 'react';

import { readSource } from '../../participation/players';
import { VideoFrame } from '../../participation/VideoFrame';
import { hrefOf, navigate } from '../../router';
import { RichText } from '../../ui/RichText';
import { fileUrl, TextFiles } from '../../ui/text/place';
import type { Popup, Position } from './api';
import { texts } from './texts';

/** Cada sitio ocupa todo el ancho y deja pasar los toques: solo el aviso los recibe. */
const places: Record<Position, string> = {
  CENTER: 'inset-0 items-center justify-center p-3',
  TOP_LEFT: 'inset-x-0 top-0 items-start p-3',
  TOP_CENTER: 'inset-x-0 top-0 items-center p-3',
  TOP_RIGHT: 'inset-x-0 top-0 items-end p-3',
  MIDDLE_LEFT: 'inset-0 items-start justify-center p-3',
  MIDDLE_RIGHT: 'inset-0 items-end justify-center p-3',
  BOTTOM_LEFT: 'inset-x-0 bottom-0 items-start p-3',
  BOTTOM_CENTER: 'inset-x-0 bottom-0 items-center p-3',
  BOTTOM_RIGHT: 'inset-x-0 bottom-0 items-end p-3',
  BAR_TOP: 'inset-x-0 top-0 items-stretch',
  BAR_BOTTOM: 'inset-x-0 bottom-0 items-stretch',
};
// En un teléfono, de borde a borde
const sizes: Record<Popup['size'], string> = {
  SMALL: '@md:w-72',
  MEDIUM: '@md:w-96',
  LARGE: '@md:w-[34rem]',
};
/** Sobre un fondo de color, los enlaces llevan el mismo color del texto; lo que trae su propio fondo, el suyo. */
const onColor =
  '[&_a]:text-inherit [&_.text-muted]:text-inherit [&_[role=note]]:text-ink [&_pre]:text-ink [&_th]:text-ink';
const styles: Record<Popup['style'], string> = {
  LIGHT: 'bg-surface text-ink border-line',
  DARK: `bg-hero text-hero-ink border-hero ${onColor}`,
  BRAND: `bg-brand text-on-brand border-brand ${onColor}`,
};
const buttons: Record<Popup['style'], string> = {
  LIGHT: 'bg-brand text-on-brand',
  DARK: 'bg-surface text-ink!',
  BRAND: 'bg-surface text-ink!',
};

const isInside = (to: string) => /^\/(?![/\\])/.test(to);
const isWeb = (to: string) => /^https?:\/\//.test(to);

/** Lleva a una pantalla de aquí o a una página web, aunque el servidor ya lo comprobó. */
function Goes({
  to,
  newTab,
  onGo,
  className,
  children,
}: {
  to: string;
  newTab: boolean;
  onGo: () => void;
  className?: string;
  children: ReactNode;
}) {
  if (!isInside(to) && !isWeb(to)) return children;
  const apart = newTab ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {};
  return (
    <a
      href={isInside(to) ? hrefOf(to) : to}
      {...apart}
      onClick={(event) => {
        onGo();
        if (newTab || !isInside(to) || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

const nothing = () => undefined;

/** Un aviso, tal como lo ve la gente. El mismo en la vista previa. */
export function PopupCard({
  popup,
  modal = false,
  sample = false,
  onClose,
}: {
  popup: Popup;
  /** Ya está dentro de una ventana, con su nombre. */
  modal?: boolean;
  /** En la vista previa se marca lo que falta. */
  sample?: boolean;
  onClose: () => void;
}) {
  const base = useContext(TextFiles);
  const bar = popup.position.startsWith('BAR');
  const source = popup.kind === 'VIDEO' ? readSource(popup.video ?? '') : null;
  const go = { newTab: popup.new_tab, onGo: onClose };
  const missing = (text: string) => (
    <div className="bg-soft text-ink grid aspect-video place-items-center p-4">{text}</div>
  );
  const picture = popup.image ? (
    <img
      src={fileUrl(base, popup.image)}
      alt={popup.image_alt ?? ''}
      className={
        bar
          ? 'mx-auto max-h-24 w-auto object-contain'
          : 'max-h-[calc(var(--alto)*0.7)] w-full object-contain'
      }
    />
  ) : (
    sample && popup.kind === 'IMAGE' && missing(texts.preview.noImage)
  );
  return (
    <section
      {...(modal ? {} : { role: 'dialog', 'aria-label': popup.title })}
      className={`pointer-events-auto relative shrink-0 border shadow-lg ${styles[popup.style]} ${
        bar
          ? 'max-h-[calc(var(--alto)*0.4)] w-full overflow-y-auto'
          : `max-h-[calc(var(--alto)*0.85)] w-full overflow-y-auto rounded-2xl ${sizes[popup.size]}`
      }`}
    >
      <div className="sticky top-0 z-10 h-0 text-right">
        <button
          type="button"
          onClick={onClose}
          aria-label={texts.close(popup.title)}
          className="border-line bg-surface text-ink hover:bg-soft m-1.5 inline-grid size-11 place-items-center rounded-full border"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div
        className={bar ? 'flex flex-col gap-x-6 @2xl:flex-row @2xl:items-center @2xl:pl-4' : 'grid'}
      >
        {picture &&
          (popup.image_to ? (
            <Goes to={popup.image_to} {...go} className="block">
              {picture}
            </Goes>
          ) : (
            picture
          ))}
        {popup.kind === 'VIDEO' && (
          <div className={`px-4 pt-14 ${bar ? 'w-full max-w-80 self-center pb-3' : ''}`}>
            {source ? (
              <VideoFrame
                key={popup.video}
                source={source}
                title={popup.title}
                onTime={nothing}
                onControl={nothing}
              />
            ) : (
              sample && missing(texts.preview.noVideo)
            )}
          </div>
        )}
        {(popup.kind !== 'IMAGE' || (popup.goes_to && popup.goes_text)) && (
          <div
            className={`grid min-w-0 flex-1 gap-3 p-4 ${bar ? 'pr-16 @2xl:grid-cols-[1fr_auto] @2xl:items-center' : ''}`}
          >
            {popup.kind !== 'IMAGE' && (
              <div className="grid min-w-0 gap-1.5">
                <h2
                  className={`text-xl leading-tight font-bold break-words ${picture || popup.kind === 'VIDEO' ? '' : 'pr-12'}`}
                >
                  {popup.title}
                </h2>
                {popup.body && <RichText text={popup.body} />}
              </div>
            )}
            {popup.goes_to && popup.goes_text && (
              <Goes
                to={popup.goes_to}
                {...go}
                className={`rounded-button grid min-h-11 place-items-center px-5 text-center font-semibold break-words no-underline hover:brightness-105 ${buttons[popup.style]}`}
              >
                {popup.goes_text}
              </Goes>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Los avisos abiertos, cada uno en su sitio. Los del mismo sitio se apilan. */
export function Stage({
  popups,
  modal,
  sample,
  onClose,
  height,
  className = '',
  style,
  bars,
}: {
  popups: Popup[];
  modal?: boolean;
  sample?: boolean;
  onClose: (popup: Popup) => void;
  /** El alto del que disponen. */
  height: string;
  className?: string;
  style?: CSSProperties;
  /** Para que la página deje sitio a una barra. */
  bars?: Partial<Record<Position, Ref<HTMLDivElement>>>;
}) {
  const used = [...new Set(popups.map((p) => p.position))];
  return (
    <div
      className={`pointer-events-none @container ${className}`}
      style={{ ...style, '--alto': height } as CSSProperties}
    >
      {used.map((position) => (
        <div
          key={position}
          ref={bars?.[position] ?? null}
          className={`absolute flex max-h-full flex-col gap-3 ${position.startsWith('BAR') ? 'gap-0!' : ''} ${places[position]}`}
        >
          {popups
            .filter((p) => p.position === position)
            .map((popup) => (
              <PopupCard
                key={popup.id}
                popup={popup}
                modal={modal ?? false}
                sample={sample ?? false}
                onClose={() => onClose(popup)}
              />
            ))}
        </div>
      ))}
    </div>
  );
}

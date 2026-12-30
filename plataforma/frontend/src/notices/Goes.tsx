import { hrefOf, navigate } from '../router';

/** Solo una pantalla de la plataforma o una página segura, aunque el servidor ya lo comprobó. */
const isInside = (to: string) => /^\/(?![/\\])/.test(to);
const isWeb = (to: string) => to.startsWith('https://');

/** El botón con que un anuncio lleva a algún sitio. No confirma nada: solo lleva. */
export function Goes({
  to,
  text,
  onInside,
}: {
  to: string | null | undefined;
  text: string | null | undefined;
  /** Se fue a otra pantalla de aquí. Una página web se abre aparte. */
  onInside?: () => void;
}) {
  if (!to || !text || !(isInside(to) || isWeb(to))) return null;
  return (
    <a
      {...(isInside(to)
        ? {
            href: hrefOf(to),
            onClick: (event) => {
              if (event.ctrlKey || event.metaKey || event.shiftKey) return;
              event.preventDefault();
              onInside?.();
              navigate(to);
            },
          }
        : { href: to, target: '_blank', rel: 'noopener noreferrer nofollow' })}
      className="border-line bg-surface rounded-button hover:bg-soft grid min-h-11 place-items-center justify-self-start border-2 px-5 text-center font-semibold break-words no-underline"
    >
      {text}
    </a>
  );
}

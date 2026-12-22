/**
 * La etiqueta de un cuaderno: blanca, con su recuadro. Va siempre sobre un forro.
 * Con `own` es la de la institución, y en los diseños sin cuaderno queda solo su nombre.
 */
export function NameTag({
  title,
  detail,
  logo,
  onLogoError,
  large = false,
  own = false,
}: {
  title: string;
  detail?: string | undefined;
  logo?: string | null | undefined;
  onLogoError?: () => void;
  large?: boolean;
  own?: boolean;
}) {
  return (
    <span
      className={`bg-label text-label-ink block rounded-md p-1 ${own ? 'flat:text-side-ink flat:bg-transparent flat:p-0' : ''}`}
    >
      <span
        className={`border-label-ink grid justify-items-start rounded-sm border-2 ${large ? 'gap-2 px-4 py-2 sm:gap-3 sm:px-5 sm:py-4' : 'gap-2 px-3 py-2'} ${own ? 'flat:border-0 flat:p-0' : ''}`}
      >
        {logo && (
          <img
            src={logo}
            alt=""
            onError={onLogoError}
            className={`max-w-full object-contain ${large ? 'max-h-12 sm:max-h-20' : 'max-h-12'} ${own ? 'flat:bg-label flat:rounded-md flat:p-1' : ''}`}
          />
        )}
        <span
          className={`font-display leading-tight font-bold break-words hyphens-auto ${large ? 'text-xl sm:text-3xl' : 'text-lg'}`}
        >
          {title}
        </span>
        {detail && (
          <span className="border-label-ink/40 w-full border-t pt-1 leading-snug">{detail}</span>
        )}
      </span>
    </span>
  );
}

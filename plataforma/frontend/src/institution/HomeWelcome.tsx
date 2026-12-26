import { request } from '../http';
import { useLoad } from '../ui/useLoad';

export interface HomeWelcome {
  text: string | null;
  photo: string | null;
}
export const welcome = {
  show: (signal: AbortSignal) =>
    request<{ data: HomeWelcome }>('GET', '/institution/welcome', { signal }).then(
      ({ data }) => data,
    ),
};

/** La bienvenida de la institución. Si no escribió ni subió nada, no está. */
export function Welcome() {
  const [now] = useLoad(welcome.show, 'welcome');
  if (!now?.text && !now?.photo) return null;
  if (!now.text)
    return <img src={now.photo ?? ''} alt="" className="h-40 w-full rounded-2xl object-cover" />;
  return (
    <section className="border-box-line bg-box grid items-center overflow-hidden rounded-2xl border sm:grid-cols-[1fr_16rem]">
      <p className="p-5 text-xl leading-snug font-semibold text-balance break-words whitespace-pre-line">
        {now.text}
      </p>
      {now.photo ? (
        <img src={now.photo} alt="" className="h-36 w-full object-cover sm:h-full sm:max-h-48" />
      ) : (
        <Hills />
      )}
    </section>
  );
}

/** Sin foto, un paisaje con los colores de la institución. */
function Hills() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 256 144"
      preserveAspectRatio="xMidYMax slice"
      className="h-28 w-full sm:h-36"
    >
      <circle cx="176" cy="52" r="26" className="fill-accent" />
      <path d="M0 104C48 66 96 72 140 98s84 18 116-14v60H0Z" className="fill-brand" />
      <path d="M0 124c64-26 112-20 156-6s72 8 100-4v30H0Z" className="fill-hero" />
    </svg>
  );
}

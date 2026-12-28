import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { request } from '../http';
import type { Page } from './api';
import { texts } from './texts';

const t = texts.learn;

/** Un Word, leído en la página. Sus imágenes solo están en el archivo. */
export function WordView({
  name,
  link,
  onClose,
}: {
  name: string;
  /** El enlace firmado que dio el servidor, sin lo que va delante de la institución. */
  link: string;
  onClose: () => void;
}) {
  const [shown, error] = useLoad(
    (signal) =>
      request<{ data: { chapters: Page[]; images: number } }>(
        'GET',
        link.replace(/^\/api\/v1/, ''),
        { signal },
      ).then(({ data }) => data),
    link,
  );
  return (
    <Dialog title={name} size="full" onClose={onClose}>
      <Loaded value={shown} error={error}>
        {({ chapters, images }) => (
          <div className="grid gap-6">
            {images > 0 && <p className="bg-soft rounded-xl px-4 py-3">{t.wordImages(images)}</p>}
            {chapters.map((c, i) => (
              <article key={i} className="grid gap-3">
                {c.title && <h3 className="text-xl font-bold break-words">{c.title}</h3>}
                <RichText text={c.body} />
              </article>
            ))}
            <Button look="plain" className="justify-self-start" onClick={onClose}>
              {texts.categories.close}
            </Button>
          </div>
        )}
      </Loaded>
    </Dialog>
  );
}

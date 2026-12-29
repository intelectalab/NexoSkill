import { useContext, useState } from 'react';

import { fileUrl, TextFiles } from '../ui/text/place';
import type { LinkPreview } from './api';

/** Cómo se presenta el sitio de un enlace: su imagen, su título y de quién es. */
export function LinkCard({ preview, url }: { preview: LinkPreview; url: string }) {
  const base = useContext(TextFiles);
  const [broken, setBroken] = useState(false);
  return (
    <div className="border-line flex w-full max-w-xl flex-wrap overflow-hidden rounded-xl border">
      {preview.image && !broken && (
        <img
          src={fileUrl(base, preview.image)}
          alt=""
          onError={() => setBroken(true)}
          className="bg-soft aspect-video w-full object-cover sm:w-52"
        />
      )}
      <div className="grid min-w-0 flex-1 basis-52 content-center gap-1 px-4 py-3">
        <p className="font-semibold break-words">{preview.title}</p>
        <p className="text-muted text-[0.9375rem] break-all">{hostOf(url)}</p>
      </div>
    </div>
  );
}

export const hostOf = (url: string) =>
  URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : '';

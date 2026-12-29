import { useState } from 'react';

import { Button } from '../ui/Button';
import { texts } from './texts';

const t = texts.learn;

/** Los celulares no dibujan un PDF dentro de una página: ahí se abre con «Ver». */
export const showsPdf = () => navigator.pdfViewerEnabled;

/** El PDF, en la misma página, con el visor del navegador. En un marco: es lo que la política de seguridad permite. */
export function PdfView({ name, link }: { name: string; link: string }) {
  const [tall, setTall] = useState(false);
  return (
    <div className="grid gap-2">
      <iframe
        src={link}
        title={name}
        className={`border-line bg-soft w-full rounded-xl border ${tall ? 'h-[88dvh]' : 'h-[60dvh]'}`}
      />
      <Button look="plain" className="justify-self-end" onClick={() => setTall(!tall)}>
        {tall ? t.shorter : t.taller}
      </Button>
    </div>
  );
}
